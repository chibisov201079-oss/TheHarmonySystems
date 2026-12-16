// Loaded on both public THS pages. No third-party request until opt-in.
(() => {
  'use strict';
  const id = 109840293;
  const key = 'ths_metrika_109840293_v1';
  const settings = document.getElementById('privacySettings');
  if (!settings) return;

  function readChoice() {
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'granted' || saved === 'denied') return saved;
      // Respect an earlier refusal. Ask again for the new Yandex-only scope.
      if (localStorage.getItem('ths_analytics_consent') === 'denied') return 'denied';
    } catch { /* Storage can be unavailable in private mode. */ }
    return null;
  }

  let active = false;
  function start() {
    if (active) return;
    active = true;
    window.ym = window.ym || function () {
      (window.ym.a = window.ym.a || []).push(arguments);
    };
    window.ym.l = Date.now();
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://mc.yandex.ru/metrika/tag.js?id=' + id;
    document.head.appendChild(tag);
    window.ym(id, 'init', {
      webvisor: false, clickmap: false, trackLinks: true,
      accurateTrackBounce: true, trackHash: false
    });
  }

  document.addEventListener('click', event => {
    if (!active || typeof window.ym !== 'function') return;
    const target = event.target.closest('[data-goal]');
    if (target) window.ym(id, 'reachGoal', target.dataset.goal);
  });
  const box = document.createElement('aside');
  box.id = 'consentBanner';
  box.className = 'consent-banner show';
  box.setAttribute('aria-label', 'Аналитика сайта');
  box.innerHTML = `
    <p class="consent-text">С вашего согласия Яндекс Метрика использует cookie для статистики посещений и переходов по ссылкам. Вебвизор выключен. Выбор можно изменить внизу страницы.</p>
    <div class="consent-btns">
      <button type="button" class="consent-btn" id="ymAllow">Разрешить</button>
      <button type="button" class="consent-btn" id="ymDeny">Отказаться</button>
    </div>`;
  document.body.appendChild(box);
  settings.hidden = false;
  function show(open) {
    box.hidden = !open;
    settings.setAttribute('aria-expanded', String(open));
  }
  function apply(choice) {
    show(!choice);
    if (choice === 'granted') start();
    else if (active) {
      active = false;
      window['disableYaCounter' + id] = true;
      window.ym(id, 'destruct');
      location.reload();
    }
  }
  function choose(choice) {
    try { localStorage.setItem(key, choice); } catch { /* Current page only. */ }
    apply(choice);
    if (fromSettings) settings.focus({preventScroll:true});
    fromSettings = false;
  }
  const allow = box.querySelector('#ymAllow');
  const deny = box.querySelector('#ymDeny');
  allow.onclick = () => choose('granted');
  deny.onclick = () => choose('denied');
  let fromSettings = false;
  settings.onclick = () => {
    fromSettings = true;
    show(true);
    (active ? deny : allow).focus({preventScroll:true});
  };
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(readChoice());
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) apply(readChoice());
  });
  apply(readChoice());
})();
