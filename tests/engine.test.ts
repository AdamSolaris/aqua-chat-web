import { ApiError, type ChannelApi, type Credentials } from '../src/api';
import type { Bridge } from '../src/bridge';
import { ChatEngine, POLL_OPEN_MS } from '../src/engine';
import type { FeedItem, OpenResponse, PollResponse } from '../src/types';

const msg = (id: string, role: 'client' | 'assistant', event_id: number, cmid: string | null = null): FeedItem => ({
  id,
  event_id,
  conversation_id: 'c',
  client_message_id: cmid,
  message: { id, sender_role: role, text: id, created_at: '2026-12-23T10:00:00+05:00' },
});

const opened = (over: Partial<OpenResponse> = {}): OpenResponse => ({
  mode: 'guest',
  guest_id: 'g_new',
  merged: false,
  feed: { items: [], next_cursor: null },
  last_event_id: 10,
  unread_count: 0,
  handoff: null,
  start: { quick_replies: [{ id: 'q', label: 'Доставка', payload: 'Доставка' }] },
  limits: { text_max_length: 4000 },
  ...over,
});

function setup(opts: { token?: string | null; stored?: string | null } = {}) {
  let creds: () => Credentials = () => ({ token: null, guestId: null });
  const seen: Credentials[] = [];
  const api = {
    open: vi.fn(async (_b: { merge_guest_id?: string | null }) => {
      seen.push(creds());
      return opened();
    }),
    older: vi.fn(),
    send: vi.fn(async (b: { client_message_id: string }) => ({ item: msg('c1', 'client', 11, b.client_message_id), event_id: 11 })),
    poll: vi.fn(async (_after: number): Promise<PollResponse> => ({ events: [], reset: false })),
    read: vi.fn(async () => ({ unread_count: 0 })),
  } satisfies Record<keyof ChannelApi, unknown>;
  let stored = opts.stored ?? null;
  const guests = { get: () => stored, set: (v: string | null) => (stored = v) };
  const unread: number[] = [];
  const bridge: Bridge = {
    embedded: false,
    requestToken: vi.fn(async () => opts.token ?? null),
    close: vi.fn(),
    unread: (n) => unread.push(n),
    onVisible: () => () => {},
  };
  const engine = new ChatEngine({
    api: (c) => {
      creds = c;
      return api as unknown as ChannelApi;
    },
    bridge,
    guests,
    uuid: () => 'cmid-0001',
  });
  return { engine, api, bridge, seen, guests: () => stored, unread };
}

describe('окно чата', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('гость: запоминает выданный id и показывает меню тем', async () => {
    const t = setup();
    await t.engine.start();
    expect(t.guests()).toBe('g_new');
    expect(t.engine.get()).toMatchObject({ status: 'ready', mode: 'guest' });
    expect(t.engine.get().start.map((q) => q.label)).toEqual(['Доставка']);
  });

  it('вошедший: токен в заголовке, гостевая переписка присоединяется и id забывается', async () => {
    const t = setup({ token: 'h.eyJleHAiOjk5OTk5OTk5OTl9.s', stored: 'g_old' });
    t.api.open.mockImplementationOnce(async (b) => {
      t.seen.push({ token: 'x', guestId: null });
      expect(b.merge_guest_id).toBe('g_old');
      return opened({ mode: 'client', guest_id: null, merged: true });
    });
    await t.engine.start();
    expect(t.guests()).toBeNull();
    expect(t.engine.get().mode).toBe('client');
  });

  it('токен не принят дважды — чат продолжает как гость', async () => {
    const t = setup({ token: 'bad' });
    t.api.open
      .mockRejectedValueOnce(new ApiError(401, 'TOKEN_INVALID'))
      .mockRejectedValueOnce(new ApiError(401, 'TOKEN_INVALID'));
    await t.engine.start();
    expect(t.bridge.requestToken).toHaveBeenCalledTimes(2);
    expect(t.seen.at(-1)).toEqual({ token: null, guestId: null });
    expect(t.engine.get()).toMatchObject({ status: 'ready', mode: 'guest' });
  });

  it('неизвестный гость — id сбрасывается и чат открывается заново', async () => {
    const t = setup({ stored: 'g_gone' });
    t.api.open.mockRejectedValueOnce(new ApiError(403, 'GUEST_INVALID'));
    await t.engine.start();
    expect(t.api.open).toHaveBeenCalledTimes(2);
    expect(t.seen.at(-1)).toEqual({ token: null, guestId: null });
  });

  it('ключ не подходит — «недоступен», без повторов', async () => {
    const t = setup();
    t.api.open.mockRejectedValue(new ApiError(403, 'CHANNEL_KEY_INVALID'));
    await t.engine.start();
    expect(t.engine.get().status).toBe('unavailable');
    expect(t.api.open).toHaveBeenCalledTimes(1);
  });

  it('отправка: локальная реплика → подтверждённая, «печатает…» до ответа из опроса', async () => {
    const t = setup();
    await t.engine.start();
    t.engine.send('Где заказ?');
    expect(t.engine.get().rows[0].local).toBe('sending');
    await vi.waitFor(() => expect(t.engine.get().rows[0].id).toBe('c1'));
    expect(t.engine.get().typing).toBe(true);
    t.api.poll.mockResolvedValueOnce({ events: [{ id: 12, event: 'message.created', data: { item: msg('r1', 'assistant', 12) } }], reset: false });
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.engine.get().rows.map((r) => r.id)).toEqual(['c1', 'r1']);
    expect(t.engine.get().typing).toBe(false);
    expect(t.api.poll).toHaveBeenLastCalledWith(10); // номер двигают только события опроса: своя реплика придёт в нём же и не задвоится
  });

  it('не ушло — «отправить ещё раз» тем же client_message_id', async () => {
    const t = setup();
    await t.engine.start();
    t.api.send.mockRejectedValueOnce(new ApiError(0, 'NETWORK'));
    t.engine.send('Привет');
    await vi.waitFor(() => expect(t.engine.get().rows[0].local).toBe('failed'));
    expect(t.engine.get().notice).toBe('offline');
    t.engine.resend('cmid-0001');
    await vi.waitFor(() => expect(t.engine.get().rows[0].local).toBeUndefined());
    expect(t.api.send).toHaveBeenCalledTimes(2);
    expect(t.api.send.mock.calls[1][0]).toMatchObject({ client_message_id: 'cmid-0001', text: 'Привет' });
  });

  it('кнопка уходит как reply_to с пустым текстом', async () => {
    const t = setup();
    await t.engine.start();
    t.engine.send('', { kind: 'quick_reply', id: 'q', payload: 'Доставка' });
    await vi.waitFor(() => expect(t.api.send).toHaveBeenCalled());
    expect(t.api.send.mock.calls[0][0]).toMatchObject({ text: '', reply_to: { kind: 'quick_reply', id: 'q', payload: 'Доставка' } });
  });

  it('reset в опросе — чат открывается заново; события двигают номер', async () => {
    const t = setup();
    await t.engine.start();
    t.api.poll.mockResolvedValueOnce({ events: [], reset: true });
    await vi.advanceTimersByTimeAsync(POLL_OPEN_MS);
    expect(t.api.open).toHaveBeenCalledTimes(2);
  });

  it('передача специалисту и счётчик непрочитанных из событий', async () => {
    const t = setup();
    await t.engine.start();
    t.api.poll.mockResolvedValueOnce({
      events: [
        { id: 11, event: 'handoff.changed', data: { handoff: { status: 'waiting', after_hours: false } } },
        { id: 12, event: 'unread.changed', data: { unread_count: 3 } },
      ],
      reset: false,
    });
    await vi.advanceTimersByTimeAsync(POLL_OPEN_MS);
    expect(t.engine.get().handoff?.status).toBe('waiting');
    expect(t.unread).toContain(3);
  });
});
