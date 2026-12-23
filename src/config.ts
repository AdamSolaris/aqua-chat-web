/**
 * Настройки окна приходят от загрузчика `widget.js` во фрагменте адреса фрейма (`frame.html#key=…&theme=…`): фрагмент не
 * уходит на сервер и в журналы. Ключ канала — не секрет (он и так на странице сайта), он только называет организацию.
 */

export type ThemeName = 'light' | 'dark' | 'auto';

export interface WidgetConfig {
  readonly key: string;
  readonly theme: ThemeName;
  readonly title: string;
  readonly subtitle: string;
  readonly greeting: string;
  readonly placeholder: string;
  /** Цвет кнопок и реплик клиента (`#rgb` / `#rrggbb`); пусто — цвет темы. */
  readonly accent: string | null;
  /** Логотип в шапке: только `https:`; нет — кружок с первой буквой названия. */
  readonly logo: string | null;
}

export const DEFAULTS = {
  title: 'Чат с поддержкой',
  subtitle: 'на связи',
  greeting: 'Здравствуйте! Спросите о доставке, ценах или вашем заказе — я помогу.',
  placeholder: 'Напишите сообщение',
} as const;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const clip = (value: string | null, max: number) => (value ?? '').trim().slice(0, max);

export function readConfig(hash: string): WidgetConfig {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const theme = p.get('theme');
  const accent = p.get('accent');
  const logo = p.get('logo');
  let logoUrl: string | null = null;
  if (logo) {
    try {
      const u = new URL(logo);
      if (u.protocol === 'https:') logoUrl = u.href;
    } catch {
      /* не адрес — без логотипа */
    }
  }
  return {
    key: clip(p.get('key'), 200),
    theme: theme === 'dark' || theme === 'auto' ? theme : 'light',
    title: clip(p.get('title'), 60) || DEFAULTS.title,
    subtitle: p.has('subtitle') ? clip(p.get('subtitle'), 80) : DEFAULTS.subtitle,
    greeting: p.has('greeting') ? clip(p.get('greeting'), 400) : DEFAULTS.greeting,
    placeholder: clip(p.get('placeholder'), 60) || DEFAULTS.placeholder,
    accent: accent && HEX.test(accent) ? accent : null,
    logo: logoUrl,
  };
}
