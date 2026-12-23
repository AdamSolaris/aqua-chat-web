import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../src/App';
import { readConfig } from '../src/config';
import type { ChatEngine, ChatState } from '../src/engine';

function fakeEngine(state: Partial<ChatState>) {
  const full: ChatState = {
    status: 'ready',
    mode: 'guest',
    rows: [],
    activeId: null,
    start: [],
    handoff: null,
    typing: false,
    hasOlder: false,
    notice: null,
    textMax: 4000,
    ...state,
  };
  return {
    subscribe: () => () => {},
    get: () => full,
    send: vi.fn(),
    resend: vi.fn(),
    retry: vi.fn(),
    loadOlder: vi.fn(),
  } as unknown as ChatEngine & { send: ReturnType<typeof vi.fn> };
}

const config = readConfig('#key=ck_x&title=Ниагара&greeting=Привет!');

describe('окно', () => {
  it('шапка, приветствие, меню тем; Enter отправляет', () => {
    const engine = fakeEngine({ start: [{ id: 'd', label: 'Доставка', payload: 'Доставка' }] });
    render(<App engine={engine} config={config} onClose={() => {}} />);
    expect(screen.getByText('Ниагара')).toBeTruthy();
    expect(screen.getByText('Привет!')).toBeTruthy();
    fireEvent.click(screen.getByText('Доставка'));
    expect(engine.send).toHaveBeenCalledWith('', { kind: 'quick_reply', id: 'd', payload: 'Доставка' });
    const input = screen.getByLabelText('Напишите сообщение');
    fireEvent.change(input, { target: { value: 'Где заказ?' } });
    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    expect(engine.send).toHaveBeenCalledWith('Где заказ?');
  });

  it('кнопки ответа — только у активного элемента; специалист подписан', () => {
    const engine = fakeEngine({
      activeId: 'a2',
      rows: [
        { id: 'a1', event_id: 1, conversation_id: 'c', message: { id: 'a1', sender_role: 'assistant', text: 'старый', created_at: '' }, quick_replies: [{ id: 'x', label: 'Старая', payload: 'x' }] },
        { id: 'a2', event_id: 2, conversation_id: 'c', message: { id: 'a2', sender_role: 'assistant', text: 'новый', created_at: '' }, quick_replies: [{ id: 'y', label: 'Новая', payload: 'y' }] },
        { id: 's1', event_id: 3, conversation_id: 'c', message: { id: 's1', sender_role: 'specialist', text: 'я тут', created_at: '' } },
      ],
    });
    render(<App engine={engine} config={config} onClose={() => {}} />);
    expect(screen.queryByText('Старая')).toBeNull();
    expect(screen.getByText('Новая')).toBeTruthy();
    expect(screen.getByText('Специалист')).toBeTruthy();
  });

  it('нерабочее время у передачи специалисту и ошибка с повтором', () => {
    const engine = fakeEngine({ status: 'error', handoff: { status: 'waiting', after_hours: true, opens_at: null } });
    render(<App engine={engine} config={config} onClose={() => {}} />);
    expect(screen.getByText(/нерабочее время/)).toBeTruthy();
    fireEvent.click(screen.getByText('Повторить'));
    expect(engine.retry).toHaveBeenCalled();
  });

  it('Escape и кнопка сворачивают окно', () => {
    const onClose = vi.fn();
    render(<App engine={fakeEngine({})} config={config} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText('Закрыть чат'));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
