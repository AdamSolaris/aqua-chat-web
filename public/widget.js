/*! Виджет чата Aqua Delivery для сайта партнёра, загрузчик 0.2.0.
 *
 * <script src="https://<хост ассистента>/widget/widget.js" data-key="ck_…" async></script>
 *
 * data-key        ключ канала организации (обязателен; не секрет — он только называет организацию)
 * data-theme      light (по умолчанию) | dark | auto (как в системе)
 * data-color      цвет буквы-аватара в шапке окна, #rrggbb (кнопка и свои реплики — графит, как на премиум-сайте)
 * data-title, data-subtitle, data-greeting, data-placeholder — тексты окна; data-logo — адрес логотипа (https)
 * data-position   right (по умолчанию) | left
 * data-token-url  адрес на вашем сайте, который для вошедшего клиента отдаёт {"token": "<токен чата>"}
 *                 (файл aqua-chat-token.php для 1С-Битрикс); без него чат работает как с гостем.
 * Вместо data-token-url можно задать до загрузчика window.AquaChatConfig = { getToken: () => Promise<string|null> }.
 * Управление: window.AquaChat.open(), .close(), .toggle().
 */
(function () {
  'use strict';
  var script = document.currentScript;
  if (!script || (window.AquaChat && window.AquaChat.__loaded)) return;
  var d = script.dataset || {};
  if (!d.key) {
    if (window.console) console.warn('[aqua-chat] не задан data-key');
    return;
  }
  var src = new URL(script.src, location.href);
  var origin = src.origin;
  var frameSrc = new URL('frame.html', src).href;
  var extra = window.AquaChatConfig || {};
  var accent = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(d.color || '') ? d.color : '#14638f';
  var theme = d.theme === 'dark' || d.theme === 'auto' ? d.theme : 'light';
  var side = d.position === 'left' ? 'left' : 'right';
  var USED = 'aquaChat.used';

  var params = new URLSearchParams();
  params.set('key', d.key);
  params.set('theme', theme);
  params.set('accent', accent);
  ['title', 'subtitle', 'greeting', 'placeholder'].forEach(function (k) {
    if (d[k] != null) params.set(k, d[k]);
  });
  if (d.logo) {
    try {
      params.set('logo', new URL(d.logo, location.href).href);
    } catch (e) {}
  }

  var host = document.createElement('div');
  host.setAttribute('data-aqua-chat', '');
  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  // Кнопка и окно — как чат премиум-сайта (макет 7a): тёмное стекло 58px со светящимся ободком и бегущим кольцом; окно
  // 360px со скруглением 26px вырастает из кнопки и сворачивается в неё (кнопка остаётся под окном). Цвет data-color —
  // только буква-аватар и мелочи внутри окна: кнопка и свои реплики, как в 7a, графитовые.
  var o = side === 'right' ? 'calc(100% - 29px)' : '29px';
  var clipFrom = side === 'right' ? 'inset(calc(100% - 58px) 0 0 calc(100% - 58px) round 9px)' : 'inset(calc(100% - 58px) calc(100% - 58px) 0 0 round 9px)';
  var ringMask =
    'padding:var(--w);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;' +
    'mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);overflow:hidden;' +
    'animation:aq-flash 1.7s ease-in-out infinite;';
  var css =
    ':host{all:initial}' +
    '.wrap{position:fixed;' + side + ':24px;bottom:24px;z-index:2147483000;width:58px;height:58px;transition:opacity .2s ease}' +
    '.wrap.under{opacity:0;visibility:hidden;transition:opacity .15s ease,visibility 0s .15s}' +
    '.btn{position:relative;width:58px;height:58px;border:0;border-radius:8px;padding:0;cursor:pointer;display:grid;place-items:center;' +
    'color:#fff;background:rgba(14,30,48,.9);-webkit-backdrop-filter:blur(18px) saturate(1.2);backdrop-filter:blur(18px) saturate(1.2);' +
    'box-shadow:inset 0 0 0 1.5px rgba(190,230,255,.95),0 0 24px rgba(120,200,255,.85),0 0 6px rgba(190,230,255,1);' +
    'transition:background .15s ease,transform .15s ease}' +
    '.btn:hover{background:rgba(14,30,48,.97);transform:translateY(-1px)}' +
    '.btn:focus-visible{outline:2px solid #78c8ff;outline-offset:4px}' +
    '.ring{position:absolute;inset:0;pointer-events:none;border-radius:8px}' +
    '.blur{position:absolute;inset:-8px;filter:blur(8px)}' +
    '.outer{position:absolute;inset:4px;border-radius:8px;--w:5px;' + ringMask + '}' +
    '.inner{position:absolute;inset:-2px;border-radius:10px;--w:2px;' + ringMask + '}' +
    '.outer::before,.inner::before{content:"";position:absolute;left:50%;top:50%;width:160%;aspect-ratio:1;translate:-50% -50%;' +
    'animation:aq-spin 2.4s linear infinite}' +
    '.outer::before{background:conic-gradient(transparent 0deg 170deg,#78c8ff 260deg,#fff 318deg,#78c8ff 350deg,transparent 360deg)}' +
    '.inner::before{background:conic-gradient(transparent 0deg 190deg,#b4e1ff 280deg,#fff 320deg,#b4e1ff 350deg,transparent 360deg)}' +
    '@keyframes aq-spin{to{rotate:360deg}}' +
    '@keyframes aq-flash{0%,100%{opacity:.6}18%{opacity:1}30%{opacity:.75}52%{opacity:1}70%{opacity:.65}84%{opacity:1}}' +
    '.badge{position:absolute;z-index:2;top:-7px;' + (side === 'right' ? 'left' : 'right') + ':-7px;min-width:20px;height:20px;padding:0 5px;' +
    'border-radius:10px;background:#c5352b;color:#fff;font:600 12px/20px system-ui,sans-serif;text-align:center;box-sizing:border-box;' +
    'box-shadow:0 0 0 2px #fff}' +
    '.badge[hidden]{display:none}' +
    '.panel{position:fixed;' + side + ':24px;bottom:24px;z-index:2147483001;width:360px;max-width:calc(100vw - 48px);' +
    'height:min(560px,calc(100vh - 48px));border-radius:26px;overflow:hidden;background:#fff;' +
    'box-shadow:0 16px 48px rgba(18,24,32,.22),0 2px 10px rgba(18,24,32,.08);visibility:hidden;transform-origin:' + o + ' calc(100% - 29px)}' +
    '.panel.dark{background:#1e2128}' +
    '.panel.open{visibility:visible;animation:aq-grow .62s cubic-bezier(.3,1.25,.5,1) both}' +
    '.panel.out{visibility:visible;animation:aq-shrink .36s cubic-bezier(.55,0,.75,.35) both}' +
    '@keyframes aq-grow{0%{clip-path:' + clipFrom + ';transform:scale(.25);opacity:0}40%{opacity:1}' +
    '55%{clip-path:inset(-80px round 106px);transform:scale(1.03)}75%{transform:scale(.99)}100%{clip-path:inset(-80px round 106px);transform:none;opacity:1}}' +
    '@keyframes aq-shrink{0%{clip-path:inset(-80px round 106px);transform:none;opacity:1}15%{clip-path:inset(-80px round 106px);transform:scale(1.02);opacity:1}' +
    '60%{opacity:.45}100%{clip-path:' + clipFrom.replace('round 9px', 'round 29px') + ';transform:scale(.25);opacity:0}}' +
    '.panel iframe{width:100%;height:100%;border:0;display:block;color-scheme:normal}' +
    '@media (max-width:600px){.wrap{' + side + ':12px;bottom:calc(16px + env(safe-area-inset-bottom))}' +
    '.panel{inset:8px;width:auto;height:auto;max-width:none;border-radius:22px}}' +
    '@media (prefers-reduced-motion:reduce){.panel.open,.panel.out,.outer,.inner,.outer::before,.inner::before{animation:none}.btn{transition:none}}';
  var style = document.createElement('style');
  style.textContent = css;
  var panel = document.createElement('div');
  panel.className = 'panel';
  if (theme === 'dark' || (theme === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches)) panel.classList.add('dark');
  var wrap = document.createElement('div');
  wrap.className = 'wrap';
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn';
  btn.setAttribute('aria-label', 'Открыть чат');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5z"/></svg>';
  var ring = document.createElement('span');
  ring.className = 'ring';
  ring.setAttribute('aria-hidden', 'true');
  ring.innerHTML = '<span class="blur"><span class="outer"></span></span><span class="inner"></span>';
  var badge = document.createElement('span');
  badge.className = 'badge';
  badge.hidden = true;
  wrap.appendChild(btn);
  wrap.appendChild(ring);
  wrap.appendChild(badge);
  root.appendChild(style);
  root.appendChild(wrap);
  root.appendChild(panel);

  var frame = null;
  var isOpen = false;
  var outTimer = null;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ensureFrame() {
    if (frame) return;
    frame = document.createElement('iframe');
    frame.title = d.title || 'Чат с поддержкой';
    frame.setAttribute('allow', 'clipboard-write');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.src = frameSrc + '#' + params.toString();
    panel.appendChild(frame);
  }
  function post(msg) {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage(msg, origin);
  }
  function open() {
    ensureFrame();
    isOpen = true;
    clearTimeout(outTimer);
    panel.classList.remove('out');
    panel.classList.add('open');
    // кнопка прячется под окном: иначе её угол и свечение видны из-за скругления окна
    wrap.classList.add('under');
    badge.hidden = true;
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-label', 'Свернуть чат');
    try {
      localStorage.setItem(USED, '1');
    } catch (e) {}
    post({ aquaChat: 'visible', open: true });
    setTimeout(function () {
      if (frame) frame.focus();
    }, 50);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    panel.classList.remove('open');
    wrap.classList.remove('under');
    // окно сворачивается в кнопку за 0,36 с (как 7a); без движения — сразу
    if (!still) {
      panel.classList.add('out');
      outTimer = setTimeout(function () {
        panel.classList.remove('out');
      }, 360);
    }
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Открыть чат');
    post({ aquaChat: 'visible', open: false });
    btn.focus();
  }
  btn.addEventListener('click', function () {
    isOpen ? close() : open();
  });

  function getToken() {
    try {
      if (typeof extra.getToken === 'function') {
        return Promise.resolve(extra.getToken()).then(
          function (t) { return typeof t === 'string' && t ? t : null; },
          function () { return null; }
        );
      }
    } catch (e) {
      return Promise.resolve(null);
    }
    if (!d.tokenUrl) return Promise.resolve(null);
    return fetch(new URL(d.tokenUrl, location.href).href, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && typeof j.token === 'string' && j.token ? j.token : null; })
      .catch(function () { return null; });
  }

  window.addEventListener('message', function (e) {
    if (!frame || e.source !== frame.contentWindow || e.origin !== origin) return;
    var m = e.data || {};
    if (m.aquaChat === 'ready') post({ aquaChat: 'visible', open: isOpen });
    else if (m.aquaChat === 'token-request') {
      getToken().then(function (t) {
        post({ aquaChat: 'token', id: m.id, token: t });
      });
    } else if (m.aquaChat === 'close') close();
    else if (m.aquaChat === 'unread') {
      var n = Number(m.count) || 0;
      badge.hidden = isOpen || n <= 0;
      badge.textContent = n > 9 ? '9+' : String(n);
    }
  });

  function mount() {
    document.body.appendChild(host);
    // кто уже писал в чат — окно загружается сразу (свёрнутым): ответ специалиста покажет счётчик на кнопке
    var used = false;
    try {
      used = localStorage.getItem(USED) === '1';
    } catch (e) {}
    if (used) setTimeout(ensureFrame, 1500);
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);

  window.AquaChat = {
    __loaded: true,
    open: open,
    close: close,
    toggle: function () {
      isOpen ? close() : open();
    }
  };
})();
