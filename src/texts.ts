export const T = {
  close: 'Закрыть чат',
  send: 'Отправить',
  typing: 'Печатает…',
  older: 'Показать раньше',
  specialist: 'Специалист',
  loading: 'Подключаемся…',
  error: 'Чат временно недоступен.',
  retry: 'Повторить',
  unavailable: 'Чат сейчас недоступен. Позвоните нам или загляните позже.',
  failed: 'Не отправлено.',
  resend: 'Отправить ещё раз',
  busy: 'Слишком много сообщений подряд — подождите немного.',
  offline: 'Нет связи. Ждём сеть…',
  handoffWaiting: 'Передали вопрос специалисту — ответ придёт сюда.',
  handoffAfterHours: 'Сейчас нерабочее время: специалист ответит',
  handoffProgress: 'Специалист подключился к чату.',
  photo: 'Фото',
} as const;

/** «с 08:00» сегодня или «23.12 с 08:00» — время рабочего окна в часовом поясе клиента. */
export function opensAtText(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return 'в рабочее время';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'в рабочее время';
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? `с ${time}` : `${d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })} с ${time}`;
}
