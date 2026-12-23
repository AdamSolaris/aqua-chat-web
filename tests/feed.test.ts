import { activeId, addOlder, answeredAfter, fromPage, lastReadable, localRow, setLocal, upsert, type Row } from '../src/feed';
import type { FeedItem, SenderRole } from '../src/types';

const item = (id: string, role: SenderRole, event_id = 0, cmid: string | null = null): FeedItem => ({
  id,
  event_id,
  conversation_id: 'c',
  client_message_id: cmid,
  message: { id, sender_role: role, text: id, created_at: '2026-12-23T10:00:00+05:00' },
});

describe('лента', () => {
  it('страница от новых к старым ложится от старых к новым, локальные остаются внизу', () => {
    const local = localRow('cm-1', 'привет');
    const rows = fromPage([item('b', 'assistant'), item('a', 'client')], [local]);
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'local:cm-1']);
  });

  it('подтверждённая реплика заменяет локальную на её месте', () => {
    let rows: Row[] = [item('a', 'assistant', 1), localRow('cm-1', 'x')];
    rows = upsert(rows, item('c1', 'client', 5, 'cm-1'));
    expect(rows.map((r) => r.id)).toEqual(['a', 'c1']);
    // повтор того же события не дублирует
    rows = upsert(rows, item('c1', 'client', 5, 'cm-1'));
    expect(rows).toHaveLength(2);
  });

  it('ответ, пришедший раньше подтверждения, не теряется', () => {
    let rows: Row[] = [localRow('cm-1', 'x')];
    rows = upsert(rows, item('c1', 'client', 5, 'cm-1'));
    rows = upsert(rows, item('r1', 'assistant', 6));
    rows = upsert(rows, item('c1', 'client', 5, 'cm-1'));
    expect(rows.map((r) => r.id)).toEqual(['c1', 'r1']);
  });

  it('старые страницы — в начало, без повторов', () => {
    const rows = addOlder([item('c', 'client'), item('d', 'assistant')], [item('c', 'client'), item('b', 'assistant'), item('a', 'client')]);
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('кнопки активны только у последнего ответа ассистента без реплики клиента после него', () => {
    expect(activeId([item('a', 'assistant'), item('b', 'specialist')])).toBe('a');
    expect(activeId([item('a', 'assistant'), item('b', 'client')])).toBeNull();
    expect(activeId([])).toBeNull();
  });

  it('прочитанным отмечается новейшее не от клиента, без временных p_ и локальных', () => {
    expect(lastReadable([item('a', 'assistant'), item('p_1', 'assistant'), localRow('x', 'y')])).toBe('a');
    expect(lastReadable([item('a', 'client')])).toBeNull();
  });

  it('состояние локальной реплики и «ответ пришёл»', () => {
    let rows: Row[] = [localRow('cm', 't')];
    rows = setLocal(rows, 'cm', 'failed');
    expect(rows[0].local).toBe('failed');
    expect(setLocal(rows, 'cm', null)).toHaveLength(0);
    expect(answeredAfter([item('a', 'assistant', 4)], 5)).toBe(false);
    expect(answeredAfter([item('a', 'assistant', 6)], 5)).toBe(true);
  });
});
