(() => {
  'use strict';
  const id = 109840293;
  window.ym = window.ym || function () {
    (window.ym.a = window.ym.a || []).push(arguments);
  };
  window.ym.l = Date.now();
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://mc.yandex.ru/metrika/tag.js?id=' + id;
  document.head.appendChild(tag);
  window.ym(id, 'init', {
    webvisor: false,
    clickmap: false,
    trackLinks: true,
    accurateTrackBounce: true,
    trackHash: true
  });
})();