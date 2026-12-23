import type { FeedItem } from './types';

/**
 * Лента окна, от старых к новым. Сервер отдаёт страницы от новых к старым; события `message.created` — по одному.
 * Своя реплика сначала локальная (`local`), подтверждённая сервером заменяет её на месте по `client_message_id`.
 */

export type LocalState = 'sending' | 'failed';

export interface Row extends FeedItem {
  /** Только у реплики, которую сервер ещё не подтвердил. */
  readonly local?: LocalState;
}

export const LOCAL_PREFIX = 'local:';

export function localRow(cmid: string, text: string): Row {
  return {
    id: `${LOCAL_PREFIX}${cmid}`,
    event_id: 0,
    conversation_id: '',
    client_message_id: cmid,
    message: { id: `${LOCAL_PREFIX}${cmid}`, sender_role: 'client', text, created_at: new Date().toISOString() },
    local: 'sending',
  };
}

/** Первая страница при открытии; локальные реплики, которых сервер не знает, остаются внизу. */
export function fromPage(newestFirst: readonly FeedItem[], keepLocals: readonly Row[] = []): Row[] {
  let rows: Row[] = [...newestFirst].reverse();
  for (const local of keepLocals) rows = upsert(rows, local);
  return rows;
}

/** Страница старше всего, что есть. */
export function addOlder(rows: readonly Row[], newestFirst: readonly FeedItem[]): Row[] {
  const known = new Set(rows.map((r) => r.id));
  const older = [...newestFirst].reverse().filter((i) => !known.has(i.id));
  return [...older, ...rows];
}

export function upsert(rows: readonly Row[], item: Row): Row[] {
  const out = [...rows];
  const cmid = item.client_message_id;
  if (cmid && !item.local) {
    const at = out.findIndex((r) => r.local && r.client_message_id === cmid);
    if (at >= 0) {
      out.splice(at, 1);
      const dup = out.findIndex((r) => r.id === item.id);
      if (dup >= 0) out[dup] = item;
      else out.splice(at, 0, item);
      return out;
    }
  }
  const same = out.findIndex((r) => r.id === item.id);
  if (same >= 0) out[same] = item;
  else out.push(item);
  return out;
}

export function setLocal(rows: readonly Row[], cmid: string, state: LocalState | null): Row[] {
  if (state === null) return rows.filter((r) => !(r.local && r.client_message_id === cmid));
  return rows.map((r) => (r.local && r.client_message_id === cmid ? { ...r, local: state } : r));
}

/** Кнопки и карточки активны только у последнего ответа ассистента, пока после него нет реплики клиента. */
export function activeId(rows: readonly Row[]): string | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const role = rows[i].message?.sender_role;
    if (role === 'client') return null;
    if (role === 'assistant') return rows[i].id;
  }
  return null;
}

/** Что отмечать прочитанным: новейшее не от клиента, не локальное и не временное (`p_`). */
export function lastReadable(rows: readonly Row[]): string | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (r.local || r.id.startsWith('p_') || !r.message || r.message.sender_role === 'client') continue;
    return r.id;
  }
  return null;
}

/** Ответ пришёл после реплики клиента — «печатает…» снимается. */
export function answeredAfter(rows: readonly Row[], sinceEvent: number): boolean {
  return rows.some((r) => !r.local && r.event_id > sinceEvent && r.message && r.message.sender_role !== 'client');
}
