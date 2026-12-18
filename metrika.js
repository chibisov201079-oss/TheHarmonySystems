// Shared, opt-in analytics for public THS pages and RADAR LITE.
(() => {
  'use strict';
  const id = 109840293;
  const key = 'ths_metrika_109840293_v2';
  const previousKey = 'ths_metrika_109840293_v1';
  const settings = document.getElementById('privacySettings');
  if (!settings) return;

  function readChoice() {
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'granted' || saved === 'denied') return saved;
      // Respect an earlier refusal. Ask again for the new Yandex-only scope.
      if (localStorage.getItem(previousKey) === 'denied' || localStorage.getItem('ths_analytics_consent') === 'denied') return 'denied';
    } catch { /* Storage can be unavailable in private mode. */ }
    return null;
  }

  const goals = new Set(['catalog_free','plan_free','plan_start','plan_pro','plan_max_alpha','book_repaint','book_rsi','book_harmony','book_bundle','book_checklist','radar_open','argus_open','radar_symbol','radar_timeframe','radar_layers','argus_refresh','argus_symbol','vector_open','vector_request','ths_bot']);
  let active = false;
  function goal(name, params) {
    if (!active || !goals.has(name) || typeof window.ym !== 'function') return;
    const safe = {};
    if ((name === 'radar_symbol' || name === 'argus_symbol') && typeof params?.symbol === 'string' && /^[A-Za-z0-9]{1,20}$/.test(params.symbol)) safe.symbol = params.symbol;
    if (name === 'radar_timeframe' && ['15m','1h','4h','1d'].includes(params?.timeframe)) safe.timeframe = params.timeframe;
    if (name === 'radar_layers' && ['sr','day','vol','events','bos','liq','sweep','flow','mtf','ema20','ema50','ema200','vwap','bb'].includes(params?.layer)) {
      safe.layer = params.layer;
      if (typeof params.enabled === 'boolean') safe.state = params.enabled ? 'on' : 'off';
    }
    if ((name === 'vector_open' || name === 'vector_request') && ['site','radar'].includes(params?.surface)) safe.surface = params.surface;
    try {
      if (Object.keys(safe).length) window.ym(id, 'reachGoal', name, safe);
      else window.ym(id, 'reachGoal', name);
    } catch { /* Analytics must not interrupt product behavior. */ }
  }
  window.thsGoal = goal;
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
    if (document.body.dataset.analyticsPage === 'radar') {
      goal('radar_open');
      if (!document.getElementById('argus')?.hidden) goal('argus_open');
    }
  }

  document.addEventListener('click', event => {
    const target = event.target?.closest?.('[data-goal]');
    if (target) goal(target.dataset.goal);
  });
  const box = document.createElement('aside');
  box.id = 'consentBanner';
  box.className = 'consent-banner show';
  box.setAttribute('aria-label', 'Аналитика сайта');
  box.innerHTML = `
    <p class="consent-text">С вашего согласия Яндекс Метрика использует cookie для статистики посещений, переходов и использования инструментов THS (монеты, интервалы, слои, факт запроса без его текста). Вебвизор выключен. Выбор можно изменить внизу страницы.</p>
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
      try { window.ym(id, 'destruct'); } catch { /* Reload still stops collection. */ }
      location.reload();
    }
  }
  function choose(choice) {
    try {
      localStorage.setItem(key, choice);
      if (choice === 'denied') localStorage.setItem(previousKey, 'denied');
    } catch { /* Current page only. */ }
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
    if (event.key === key || event.key === previousKey || event.key === null) apply(readChoice());
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) apply(readChoice());
  });
  apply(readChoice());
})();
