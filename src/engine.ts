import { ApiError, tokenExp, type ChannelApi, type Credentials } from './api';
import type { Bridge } from './bridge';
import { activeId, addOlder, answeredAfter, fromPage, lastReadable, localRow, setLocal, upsert, type Row } from './feed';
import type { Handoff, QuickReply, ReplyTo } from './types';

/**
 * Состояние окна и работа с каналом: `open`, опрос событий (`/events/poll`, 3 с при открытом окне, 15 с при свёрнутом),
 * отправка с повтором тем же `client_message_id`, отметка прочтения, обновление токена чата.
 * Вошедший — по токену со страницы (`bridge.requestToken`); токена нет или он не принят дважды — гость.
 */

export type Status = 'loading' | 'ready' | 'error' | 'unavailable';
export type Notice = 'busy' | 'offline' | null;

export interface ChatState {
  readonly status: Status;
  readonly mode: 'client' | 'guest' | null;
  readonly rows: readonly Row[];
  readonly activeId: string | null;
  readonly start: readonly QuickReply[];
  readonly handoff: Handoff | null;
  readonly typing: boolean;
  readonly hasOlder: boolean;
  readonly notice: Notice;
  readonly textMax: number;
}

export const POLL_OPEN_MS = 3000;
export const POLL_HIDDEN_MS = 15000;
export const TYPING_MAX_MS = 90_000;
const RETRY_MS = 5000;

interface GuestStore {
  get(): string | null;
  set(value: string | null): void;
}

export interface EngineDeps {
  readonly api: (creds: () => Credentials) => ChannelApi;
  readonly bridge: Bridge;
  readonly guests: GuestStore;
  readonly uuid?: () => string;
  readonly now?: () => number;
}

export class ChatEngine {
  private state: ChatState = {
    status: 'loading',
    mode: null,
    rows: [],
    activeId: null,
    start: [],
    handoff: null,
    typing: false,
    hasOlder: false,
    notice: null,
    textMax: 4000,
  };
  private readonly listeners = new Set<() => void>();
  private readonly api: ChannelApi;
  private token: string | null = null;
  private guestId: string | null = null;
  private cursor: string | null = null;
  private lastEvent = 0;
  private gen = 0;
  private pollTimer: ReturnType<typeof setTimeout> | undefined;
  private typingTimer: ReturnType<typeof setTimeout> | undefined;
  private tokenTimer: ReturnType<typeof setTimeout> | undefined;
  private typingSince: number | null = null;
  private refreshHint = 300;
  private visible: boolean;
  private lastRead: string | null = null;
  private readonly bodies = new Map<string, { text: string; reply_to: ReplyTo | null }>();
  private stopped = false;
  private readonly uuid: () => string;
  private readonly now: () => number;

  constructor(private readonly deps: EngineDeps) {
    this.api = deps.api(() => this.creds());
    this.uuid = deps.uuid ?? (() => crypto.randomUUID());
    this.now = deps.now ?? (() => Date.now());
    this.visible = !deps.bridge.embedded;
    deps.bridge.onVisible((open) => {
      this.visible = open;
      if (open) {
        this.markRead();
        this.schedulePoll(0);
      }
    });
  }

  private creds(): Credentials {
    return this.token ? { token: this.token, guestId: null } : { token: null, guestId: this.guestId };
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  get = () => this.state;

  private set(patch: Partial<ChatState>) {
    const next = { ...this.state, ...patch };
    if (patch.rows) next.activeId = activeId(patch.rows);
    this.state = next;
    for (const cb of this.listeners) cb();
  }

  async start() {
    this.token = await this.deps.bridge.requestToken();
    await this.open();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    clearTimeout(this.typingTimer);
    clearTimeout(this.tokenTimer);
  }

  /** Открыть чат; ошибки токена и гостя — один повтор с исправленными удостоверениями. */
  async open(attempt = 0): Promise<void> {
    const gen = ++this.gen;
    clearTimeout(this.pollTimer);
    const stored = this.deps.guests.get();
    this.guestId = this.token ? null : stored;
    const merge = this.token && stored ? stored : null;
    try {
      const r = await this.api.open({ merge_guest_id: merge });
      if (gen !== this.gen) return;
      if (r.mode === 'guest') {
        if (r.guest_id) this.deps.guests.set(r.guest_id);
        this.guestId = r.guest_id ?? this.guestId;
      } else if (merge) {
        this.deps.guests.set(null); // присоединена или уже была — гостевой id больше не нужен
      }
      this.cursor = r.feed.next_cursor;
      this.lastEvent = r.last_event_id;
      this.refreshHint = r.token_refresh_hint_s ?? 300;
      const locals = this.state.rows.filter((row) => row.local);
      const rows = fromPage(r.feed.items, locals);
      this.set({
        status: 'ready',
        mode: r.mode,
        rows,
        start: r.start?.quick_replies ?? [],
        handoff: r.handoff ?? null,
        hasOlder: r.feed.next_cursor !== null,
        notice: null,
        textMax: r.limits?.text_max_length ?? 4000,
      });
      this.deps.bridge.unread(r.unread_count);
      this.checkTyping(rows);
      this.scheduleToken();
      this.markRead();
      this.schedulePoll();
    } catch (e) {
      if (gen !== this.gen) return;
      const err = e instanceof ApiError ? e : new ApiError(0, 'NETWORK');
      if (attempt < 2 && (err.code === 'GUEST_INVALID' || err.code === 'GUEST_MERGED_ELSEWHERE')) {
        this.deps.guests.set(null);
        return this.open(attempt + 1);
      }
      if (attempt < 2 && err.isToken) {
        // первый раз — новый токен, второй — гость: сайт без рабочего токена всё равно отвечает о компании
        this.token = attempt === 0 ? await this.deps.bridge.requestToken() : null;
        return this.open(attempt + 1);
      }
      if (err.code === 'NOT_AVAILABLE' || err.code === 'CHANNEL_KEY_INVALID' || err.status === 404) {
        this.set({ status: 'unavailable' });
        return;
      }
      this.set({ status: 'error' });
    }
  }

  retry = () => {
    this.set({ status: 'loading' });
    void this.open();
  };

  private schedulePoll(delay?: number) {
    clearTimeout(this.pollTimer);
    if (this.stopped || this.state.status !== 'ready') return;
    const wait = delay ?? (this.visible ? POLL_OPEN_MS : POLL_HIDDEN_MS);
    this.pollTimer = setTimeout(() => void this.poll(), wait);
  }

  private async poll() {
    const gen = this.gen;
    try {
      const r = await this.api.poll(this.lastEvent);
      if (gen !== this.gen) return;
      if (r.reset) return void this.open();
      let rows = this.state.rows;
      let handoff = this.state.handoff;
      for (const ev of r.events) {
        this.lastEvent = Math.max(this.lastEvent, ev.id);
        if (ev.event === 'message.created' && ev.data.item) rows = upsert(rows, ev.data.item);
        else if (ev.event === 'handoff.changed') handoff = ev.data.handoff ?? null;
        else if (ev.event === 'unread.changed' && typeof ev.data.unread_count === 'number') this.deps.bridge.unread(ev.data.unread_count);
      }
      if (r.events.length) {
        this.set({ rows, handoff, notice: null });
        this.checkTyping(rows);
        this.markRead();
      } else if (this.state.notice === 'offline') this.set({ notice: null });
      this.schedulePoll();
    } catch (e) {
      if (gen !== this.gen) return;
      const err = e instanceof ApiError ? e : new ApiError(0, 'NETWORK');
      if (err.isToken || err.code === 'GUEST_INVALID' || err.code === 'TOKEN_REQUIRED') {
        if (err.isToken) this.token = await this.deps.bridge.requestToken();
        return void this.open();
      }
      if (err.status === 0) this.set({ notice: 'offline' });
      this.schedulePoll(err.retryAfter ? err.retryAfter * 1000 : RETRY_MS);
    }
  }

  private checkTyping(rows: readonly Row[]) {
    if (this.typingSince !== null && answeredAfter(rows, this.typingSince)) this.setTyping(null);
  }

  private setTyping(since: number | null) {
    clearTimeout(this.typingTimer);
    this.typingSince = since;
    if (since !== null) this.typingTimer = setTimeout(() => this.setTyping(null), TYPING_MAX_MS);
    if (this.state.typing !== (since !== null)) this.set({ typing: since !== null });
  }

  /** Отправить текст или ответ кнопкой (`reply_to.payload` становится текстом реплики). */
  send = (text: string, replyTo: ReplyTo | null = null) => {
    const shown = replyTo ? replyTo.payload : text.trim();
    if (!shown || this.state.status !== 'ready') return;
    const cmid = this.uuid();
    this.bodies.set(cmid, { text: replyTo ? '' : shown, reply_to: replyTo });
    this.set({ rows: upsert(this.state.rows, localRow(cmid, shown)), notice: null });
    void this.deliver(cmid);
  };

  resend = (cmid: string) => {
    if (!this.bodies.has(cmid)) return;
    this.set({ rows: setLocal(this.state.rows, cmid, 'sending'), notice: null });
    void this.deliver(cmid);
  };

  private async deliver(cmid: string, attempt = 0): Promise<void> {
    const body = this.bodies.get(cmid);
    if (!body) return;
    try {
      const r = await this.api.send({ client_message_id: cmid, ...body });
      this.bodies.delete(cmid);
      const rows = upsert(this.state.rows, r.item);
      this.set({ rows });
      this.setTyping(r.event_id);
      this.checkTyping(rows);
      this.schedulePoll(1000);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, 'NETWORK');
      if (err.isToken && attempt === 0) {
        this.token = await this.deps.bridge.requestToken();
        return this.deliver(cmid, 1);
      }
      this.set({ rows: setLocal(this.state.rows, cmid, 'failed'), notice: err.status === 429 ? 'busy' : err.status === 0 ? 'offline' : null });
    }
  }

  loadOlder = async () => {
    if (!this.cursor) return;
    const cursor = this.cursor;
    try {
      const r = await this.api.older(cursor);
      if (this.cursor !== cursor) return;
      this.cursor = r.next_cursor;
      this.set({ rows: addOlder(this.state.rows, r.items), hasOlder: r.next_cursor !== null });
    } catch {
      /* кнопка «Показать раньше» остаётся — можно нажать ещё раз */
    }
  };

  private markRead() {
    if (!this.visible) return;
    const id = lastReadable(this.state.rows);
    if (!id || id === this.lastRead) return;
    this.lastRead = id;
    this.api.read(id).then(
      (r) => this.deps.bridge.unread(r.unread_count),
      () => {
        this.lastRead = null;
      },
    );
  }

  private scheduleToken() {
    clearTimeout(this.tokenTimer);
    if (!this.token) return;
    const exp = tokenExp(this.token);
    if (exp === null) return;
    const wait = Math.max(30_000, exp * 1000 - this.now() - this.refreshHint * 1000);
    this.tokenTimer = setTimeout(async () => {
      const had = this.token;
      this.token = await this.deps.bridge.requestToken();
      if (had && !this.token) return void this.open(); // клиент вышел на сайте — дальше как гость
      this.scheduleToken();
    }, wait);
  }
}
