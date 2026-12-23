/**
 * Связь окна (фрейм на хосте ассистента) со страницей сайта, где стоит `widget.js`. Протокол — `postMessage`
 * с полем `aquaChat`:
 * - окно → страница: `ready`, `token-request` (`id`), `close`, `unread` (`count`); секретов в них нет, адресат `*`;
 * - страница → окно: `token` (`id`, `token` | null), `visible` (`open`). Принимаются только от `window.parent`.
 * Токен чата подписан партнёром: подставить чужой страница не может, подделать — тоже.
 */

export interface Bridge {
  readonly embedded: boolean;
  requestToken(): Promise<string | null>;
  close(): void;
  unread(count: number): void;
  onVisible(cb: (open: boolean) => void): () => void;
}

export const TOKEN_WAIT_MS = 5000;

export function createBridge(win: Window = window): Bridge {
  const parent = win.parent && win.parent !== win ? win.parent : null;
  let seq = 0;
  const waiting = new Map<number, (token: string | null) => void>();
  const visible = new Set<(open: boolean) => void>();

  win.addEventListener('message', (e: MessageEvent) => {
    if (!parent || e.source !== parent) return;
    const d = e.data as { aquaChat?: unknown; id?: unknown; token?: unknown; open?: unknown } | null;
    if (!d || typeof d !== 'object') return;
    if (d.aquaChat === 'token' && typeof d.id === 'number') {
      const done = waiting.get(d.id);
      if (!done) return;
      waiting.delete(d.id);
      done(typeof d.token === 'string' && d.token.length > 0 && d.token.length <= 4096 ? d.token : null);
    } else if (d.aquaChat === 'visible') {
      for (const cb of visible) cb(d.open === true);
    }
  });

  const post = (msg: Record<string, unknown>) => parent?.postMessage({ ...msg }, '*');
  if (parent) post({ aquaChat: 'ready' });

  return {
    embedded: parent !== null,
    requestToken() {
      if (!parent) return Promise.resolve(null);
      const id = ++seq;
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiting.delete(id);
          resolve(null);
        }, TOKEN_WAIT_MS);
        waiting.set(id, (token) => {
          clearTimeout(timer);
          resolve(token);
        });
        post({ aquaChat: 'token-request', id });
      });
    },
    close: () => post({ aquaChat: 'close' }),
    unread: (count) => post({ aquaChat: 'unread', count }),
    onVisible(cb) {
      visible.add(cb);
      return () => visible.delete(cb);
    },
  };
}

/** Гостевой id — в `localStorage` окна (у фрейма он свой на каждый сайт); недоступен — только в памяти. */
export function guestStore(key: string, storage: Storage | null = safeStorage()) {
  const name = `aquaChat.guest.${key.slice(-12)}`;
  let memory: string | null = null;
  return {
    get(): string | null {
      try {
        return storage?.getItem(name) ?? memory;
      } catch {
        return memory;
      }
    },
    set(value: string | null) {
      memory = value;
      try {
        if (value) storage?.setItem(name, value);
        else storage?.removeItem(name);
      } catch {
        /* хранилище закрыто — остаётся память */
      }
    },
  };
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
