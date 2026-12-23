// Скриншоты окна без сервера: страница сайта https://site.test, виджет с https://assistant.test/widget/ (dist),
// ответы /channel/v1 — подставные. Запуск (образ mcr.microsoft.com/playwright): node scripts/shots.mjs <dist> <out>
import { readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';

const [dist, out] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const at = (min) => new Date(Date.UTC(2026, 11, 23, 7, min)).toISOString();
const msg = (id, role, text, min, extra = {}) => ({
  id, event_id: 0, conversation_id: 'c1', client_message_id: null,
  message: { id, sender_role: role, sender_label: role === 'specialist' ? 'Специалист' : null, text, created_at: at(min) },
  status_banner: null, cards: [], quick_replies: [], actions: [], attachments: [], ...extra,
});
const CHAT = [
  msg('m5', 'specialist', 'Добрый день! Курьер будет у вас с 14:00 до 16:00, позвонит за 30 минут.', 9),
  msg('m4', 'assistant', 'Уточню у специалиста время прибытия курьера — он ответит прямо здесь.', 8),
  msg('m3', 'client', 'А во сколько привезут заказ сегодня?', 8),
  msg('m2', 'assistant',
    'Доставка по городу **бесплатная** от 2 бутылей 19 л.\n\n- Заказ до 12:00 — привезём сегодня\n- После 12:00 — завтра с 9:00\n\nПодробнее: https://example.ru/dostavka',
    2, { quick_replies: [{ id: 'q1', label: 'Цены на воду', payload: 'Цены на воду' }, { id: 'q2', label: 'Оформить заказ', payload: 'Оформить заказ' }] }),
  msg('m1', 'client', 'Сколько стоит доставка?', 1),
];
const START = [
  { id: 's1', label: 'Условия доставки', payload: 'Условия доставки' },
  { id: 's2', label: 'Цены на воду', payload: 'Цены на воду' },
  { id: 's3', label: 'Где мой заказ?', payload: 'Где мой заказ?' },
];
const SITE = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#1b1f24}header{background:#0b5cad;color:#fff;padding:18px 24px;font-weight:700;font-size:20px}
main{max-width:980px;margin:0 auto;padding:24px}.hero{height:260px;border-radius:16px;background:linear-gradient(135deg,#cfe6ff,#eaf4ff)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px;margin-top:24px}.grid div{height:160px;border-radius:12px;background:#f4f5f7}</style></head>
<body><header>Сайт доставки воды</header><main><div class="hero"></div><div class="grid"><div></div><div></div><div></div><div></div><div></div><div></div></div></main>
<script src="https://assistant.test/widget/widget.js" data-key="ck_demo_x" data-theme="__THEME__"
 data-greeting="С заказом что-то пошло не так или просто что-то непонятно? Пишите, мы поможем!"></script></body></html>`;

async function shot(browser, { name, theme, mobile, feed, open = true, handoff = null }) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.route('https://site.test/**', (r) => r.fulfill({ contentType: 'text/html', body: SITE.replace('__THEME__', theme) }));
  await page.route('https://assistant.test/**', (r) => {
    const url = new URL(r.request().url());
    if (url.pathname.startsWith('/widget/')) {
      const file = url.pathname.slice('/widget/'.length);
      return r.fulfill({ contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(join(dist, file)) });
    }
    const json = (body) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/channel/v1/open')
      return json({ mode: 'guest', guest_id: 'g_' + 'a'.repeat(43), merged: false, feed: { items: feed ? CHAT : [], next_cursor: null }, last_event_id: 5, unread_count: 0, handoff, start: { quick_replies: START }, limits: { text_max_length: 4000 }, token_refresh_hint_s: 300 });
    if (url.pathname === '/channel/v1/events/poll') return json({ events: [], reset: false });
    if (url.pathname === '/channel/v1/read') return json({ unread_count: 0 });
    return json({});
  });
  await page.emulateMedia({ colorScheme: theme === 'dark' ? 'dark' : 'light' });
  await page.goto('https://site.test/');
  await page.waitForTimeout(400);
  if (open) {
    await page.evaluate(() => window.AquaChat.open());
    await page.waitForTimeout(1200);
  }
  await page.screenshot({ path: join(out, `${name}.png`) });
  await ctx.close();
}

const browser = await chromium.launch();
for (const theme of ['light', 'dark']) {
  await shot(browser, { name: `0-${theme}-site-closed`, theme, mobile: false, feed: false, open: false });
  await shot(browser, { name: `1-${theme}-desktop-start`, theme, mobile: false, feed: false });
  await shot(browser, { name: `2-${theme}-desktop-chat`, theme, mobile: false, feed: true, handoff: { status: 'in_progress', after_hours: false } });
  await shot(browser, { name: `3-${theme}-mobile-start`, theme, mobile: true, feed: false });
  await shot(browser, { name: `4-${theme}-mobile-chat`, theme, mobile: true, feed: true, handoff: { status: 'in_progress', after_hours: false } });
}
await browser.close();
console.log('ok');
