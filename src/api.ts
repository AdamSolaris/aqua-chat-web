import type { FeedItem, OpenResponse, PollResponse, ReplyTo, SendResponse } from './types';

export const WIDGET_VERSION = '0.2.0';

/** Ошибка канала: HTTP-код и `error.code` из тела; сеть — `status 0`, `code 'NETWORK'`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly retryAfter: number | null = null,
  ) {
    super(`channel ${status} ${code}`);
    this.name = 'ApiError';
  }
  get isToken(): boolean {
    return this.status === 401 && this.code.startsWith('TOKEN_') && this.code !== 'TOKEN_REQUIRED';
  }
}

/** Кто пишет: токен чата (вошедший) или гость. Токен идёт только в заголовке. */
export interface Credentials {
  readonly token: string | null;
  readonly guestId: string | null;
}

export interface ChannelApi {
  open(body: { merge_guest_id?: string | null }): Promise<OpenResponse>;
  older(before: string): Promise<{ items: FeedItem[]; next_cursor: string | null }>;
  send(body: { client_message_id: string; text: string; reply_to?: ReplyTo | null }): Promise<SendResponse>;
  poll(after: number): Promise<PollResponse>;
  read(lastReadId: string): Promise<{ unread_count: number }>;
}

export function createApi(base: string, key: string, creds: () => Credentials, fetcher: typeof fetch = fetch): ChannelApi {
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const c = creds();
    const headers: Record<string, string> = {
      'X-Channel-Key': key,
      'X-SDK-Platform': 'web',
      'X-SDK-Version': WIDGET_VERSION,
      'X-App-Version': 'site-widget',
      Accept: 'application/json',
    };
    if (c.token) headers['X-Chat-Token'] = c.token;
    else if (c.guestId) headers['X-Guest-Id'] = c.guestId;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await fetcher(`${base}/channel/v1${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
        credentials: 'omit',
      });
    } catch {
      throw new ApiError(0, 'NETWORK');
    }
    if (!res.ok) {
      let code = 'INTERNAL';
      try {
        const data = (await res.json()) as { error?: { code?: unknown } };
        if (typeof data?.error?.code === 'string') code = data.error.code;
      } catch {
        /* тело не JSON */
      }
      const ra = Number(res.headers.get('Retry-After'));
      throw new ApiError(res.status, code, Number.isFinite(ra) && ra > 0 ? ra : null);
    }
    return (await res.json()) as T;
  }
  return {
    open: (body) => call('POST', '/open', { merge_guest_id: body.merge_guest_id ?? null }),
    older: (before) => call('GET', `/messages?before=${encodeURIComponent(before)}&limit=50`),
    send: (body) => call('POST', '/messages', { attachment_ids: [], reply_to: null, ...body }),
    poll: (after) => call('GET', `/events/poll?after=${after}`),
    read: (lastReadId) => call('POST', '/read', { last_read_id: lastReadId }),
  };
}

/** `exp` из тела JWT без проверки подписи — только чтобы вовремя попросить новый токен (проверяет сервер). */
export function tokenExp(token: string): number | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp : null;
  } catch {
    return null;
  }
}
