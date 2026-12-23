// Демо-страница виджета: ключ канала — во фрагменте адреса (#key=…&theme=…), на сервер он не уходит.
(function () {
  var hash = new URLSearchParams(location.hash.slice(1));
  var key = hash.get('key');
  var theme = hash.get('theme') || 'light';
  var TOKEN = 'aquaChatDemo.token';
  document.querySelectorAll('input[name=theme]').forEach(function (r) {
    r.checked = r.value === theme;
    r.addEventListener('change', function () {
      hash.set('theme', r.value);
      location.hash = hash.toString();
      location.reload();
    });
  });
  var area = document.getElementById('token');
  area.value = sessionStorage.getItem(TOKEN) || '';
  document.getElementById('apply').onclick = function () {
    sessionStorage.setItem(TOKEN, area.value.trim());
    location.reload();
  };
  document.getElementById('guest').onclick = function () {
    sessionStorage.removeItem(TOKEN);
    location.reload();
  };
  if (!key) {
    document.getElementById('nokey').hidden = false;
    return;
  }
  window.AquaChatConfig = {
    getToken: function () {
      return Promise.resolve(sessionStorage.getItem(TOKEN) || null);
    },
  };
  var s = document.createElement('script');
  s.src = './widget.js';
  s.async = true;
  s.dataset.key = key;
  s.dataset.theme = theme;
  s.dataset.color = hash.get('color') || '#14638f';
  s.dataset.title = 'Чат с поддержкой';
  s.dataset.subtitle = 'Всегда на связи!';
  s.dataset.greeting = 'С заказом что-то пошло не так или просто что-то непонятно? Пишите, мы поможем!';
  document.body.appendChild(s);
})();
