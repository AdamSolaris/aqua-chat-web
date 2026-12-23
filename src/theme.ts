import type { WidgetConfig } from './config';

/** Тема — атрибут `data-theme` (`light` | `dark`); `auto` следует системной и меняется вместе с ней. Цвет — `--accent`. */
export function applyTheme(el: HTMLElement, config: WidgetConfig, media: MediaQueryList | null = darkQuery()) {
  const set = () => {
    el.dataset.theme = config.theme === 'auto' ? (media?.matches ? 'dark' : 'light') : config.theme;
  };
  set();
  if (config.theme === 'auto') media?.addEventListener?.('change', set);
  if (config.accent) {
    el.style.setProperty('--accent', config.accent);
    el.style.setProperty('--on-accent', onColor(config.accent));
  }
}

function darkQuery(): MediaQueryList | null {
  return typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
}

/** Текст на цвете: белый, пока его контраст с цветом не ниже 3:1 (крупные кнопки и пузыри), иначе почти чёрный. */
export function onColor(hex: string): string {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05) >= 3 ? '#ffffff' : '#111418';
}
