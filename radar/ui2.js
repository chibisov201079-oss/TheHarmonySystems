(() => {
  'use strict';

  function el(tag, attrs = {}, children = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else n.setAttribute(k, v);
    }
    for (const c of children) if (c) n.append(c);
    return n;
  }

  /* 8 Curated Terminal & Chart Themes (Dark + Light) */
  const THEMES = [
    {
      id: 'gold',
      name: 'THS Золото',
      mode: 'dark',
      previewBg: 'radial-gradient(circle at 75% 16%, rgba(232, 198, 122, 0.28), transparent 56%), linear-gradient(155deg, #171614 0%, #090b0e 82%)',
      chartBg: 'transparent',
      textColor: '#b6ad9d',
      gridColor: 'rgba(223, 189, 124, 0.06)',
      crossColor: 'rgba(232, 198, 122, 0.48)',
      crossLabelBg: '#241f16',
      upColor: '#22d39c',
      downColor: '#f25767'
    },
    {
      id: 'sapphire',
      name: 'Полночь',
      mode: 'dark',
      previewBg: 'linear-gradient(155deg, #162842 0%, #0e1621 75%)',
      chartBg: 'transparent',
      textColor: '#9fb3cb',
      gridColor: 'rgba(118, 155, 198, 0.09)',
      crossColor: 'rgba(239, 208, 148, 0.45)',
      crossLabelBg: '#1f3047',
      upColor: '#18d49c',
      downColor: '#f24e63'
    },
    {
      id: 'night',
      name: 'Ночь',
      mode: 'dark',
      previewBg: 'linear-gradient(155deg, #1b1d22 0%, #0b0c0e 80%)',
      chartBg: 'transparent',
      textColor: '#9aa2af',
      gridColor: 'rgba(255, 255, 255, 0.055)',
      crossColor: 'rgba(239, 208, 148, 0.42)',
      crossLabelBg: '#23262e',
      upColor: '#1ad19a',
      downColor: '#f05265'
    },
    {
      id: 'aurora',
      name: 'Сияние',
      mode: 'dark',
      previewBg: 'radial-gradient(circle at 75% 15%, rgba(139, 92, 246, 0.42), transparent 55%), radial-gradient(circle at 22% 20%, rgba(16, 185, 129, 0.34), transparent 55%), #0a101d',
      chartBg: 'transparent',
      textColor: '#a6b7d4',
      gridColor: 'rgba(148, 178, 224, 0.085)',
      crossColor: 'rgba(167, 139, 250, 0.55)',
      crossLabelBg: '#1c2440',
      upColor: '#1ee3ab',
      downColor: '#ff5874'
    },
    {
      id: 'emerald',
      name: 'Изумруд',
      mode: 'dark',
      previewBg: 'radial-gradient(circle at 30% 18%, rgba(20, 145, 110, 0.36), transparent 60%), #091613',
      chartBg: 'transparent',
      textColor: '#98beb3',
      gridColor: 'rgba(92, 196, 165, 0.085)',
      crossColor: 'rgba(239, 208, 148, 0.48)',
      crossLabelBg: '#143028',
      upColor: '#22e0a8',
      downColor: '#f45b69'
    },
    {
      id: 'linen',
      name: 'Лён',
      mode: 'light',
      previewBg: 'linear-gradient(155deg, #f8f2e4 0%, #ebe2cf 100%)',
      chartBg: 'transparent',
      textColor: '#4b5563',
      gridColor: 'rgba(75, 65, 45, 0.09)',
      crossColor: 'rgba(138, 102, 40, 0.45)',
      crossLabelBg: '#2f3744',
      upColor: '#0fa678',
      downColor: '#d9384e'
    },
    {
      id: 'paper',
      name: 'Бумага',
      mode: 'light',
      previewBg: 'linear-gradient(155deg, #ffffff 0%, #eef2f6 100%)',
      chartBg: 'transparent',
      textColor: '#475569',
      gridColor: 'rgba(15, 23, 42, 0.07)',
      crossColor: 'rgba(59, 130, 246, 0.45)',
      crossLabelBg: '#1e293b',
      upColor: '#0ea574',
      downColor: '#dc3545'
    },
    {
      id: 'silver',
      name: 'Серебро',
      mode: 'light',
      previewBg: 'linear-gradient(155deg, #eef4fc 0%, #dce5f2 100%)',
      chartBg: 'transparent',
      textColor: '#3f4e63',
      gridColor: 'rgba(30, 58, 108, 0.08)',
      crossColor: 'rgba(37, 99, 235, 0.48)',
      crossLabelBg: '#1e3a5f',
      upColor: '#0c9e72',
      downColor: '#d6334c'
    }
  ];

  const THEME_KEY = 'ths-radar-theme-v2';

  function miniCandlesSvg(t) {
    const up = t.upColor;
    const dn = t.downColor;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 88 34');
    svg.setAttribute('class', 'u2-theme-svg');
    const bars = [
      [8, 22, 7, dn], [16, 20, 6, dn], [24, 18, 7, up], [32, 16, 8, up],
      [40, 19, 6, dn], [48, 14, 9, up], [56, 11, 8, up], [64, 13, 6, dn],
      [72, 9, 9, up], [80, 12, 7, dn]
    ];
    bars.forEach(([x, y, h, col]) => {
      const w = document.createElementNS(ns, 'line');
      w.setAttribute('x1', x + 2); w.setAttribute('x2', x + 2);
      w.setAttribute('y1', Math.max(2, y - 3)); w.setAttribute('y2', Math.min(32, y + h + 3));
      w.setAttribute('stroke', col); w.setAttribute('stroke-width', '1');
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', x); r.setAttribute('y', y);
      r.setAttribute('width', '4'); r.setAttribute('height', h);
      r.setAttribute('rx', '0.8'); r.setAttribute('fill', col);
      svg.append(w, r);
    });
    return svg;
  }

  function initUI2() {
    const main = document.querySelector('main');
    const terminal = document.getElementById('terminal');
    const aside = document.querySelector('#terminal aside');
    const plot = document.querySelector('#terminal .plot');
    const chart = document.getElementById('chart');
    if (!main || !terminal || !aside || !plot || !chart) return;
    if (document.body.classList.contains('ths-ui2')) return;
    document.body.classList.add('ths-ui2');

    let currentThemeId = 'gold';
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved && THEMES.some((t) => t.id === saved)) currentThemeId = saved;
    } catch {}

    /* ============================================================
       1. SINGLE-LINE EDGE-TO-EDGE PRO TOP HEADER
       ============================================================ */
    const brandLink = el('a', { href: '../', class: 'u2-brand', title: 'На главную The Harmony Systems' }, [
      el('img', { src: '../logo_hs.png', alt: 'THS' }),
      el('span', {}, ['RADAR ', el('em', { text: 'LITE' })])
    ]);

    const coinSel = document.getElementById('coin');
    const starBtn = document.querySelector('.ths-star-btn');
    const watchTrigger = el('button', {
      type: 'button',
      class: 'u2-watch-trigger',
      'aria-expanded': 'false',
      title: 'Избранное и поиск монет',
      text: '🔍'
    });
    const coinBox = el('div', { class: 'u2-coin-box' }, [coinSel, starBtn, watchTrigger]);

    const priceEl = document.getElementById('price');
    const changeEl = document.getElementById('change');
    const timerEl = document.getElementById('timer');
    const priceRowLegacy = priceEl ? priceEl.closest('.row') : null;
    const priceWrap = el('div', { class: 'u2-price-wrap' }, [priceEl, changeEl]);
    if (priceRowLegacy) priceRowLegacy.classList.add('u2-legacy-hidden');

    const tabsEl = document.getElementById('tabs');
    const scanTabBtn = document.getElementById('scanTab');
    if (scanTabBtn) {
      scanTabBtn.title = 'ARGUS Lite · Сканер Топ-100';
      scanTabBtn.textContent = 'ARGUS';
    }

    const liveWrap = document.querySelector('.ths-live-wrap');
    const timerPill = el('div', { class: 'u2-timer-pill', title: 'До закрытия текущей свечи' }, [
      el('span', { text: '⏱' }),
      timerEl
    ]);

    const themeTrigger = el('button', {
      type: 'button',
      class: 'u2-theme-btn',
      'aria-expanded': 'false',
      title: 'Тема и фон графика (Shift + X — по кругу)',
      text: '🎨 Тема'
    });

    const moreBtn = el('button', {
      type: 'button',
      class: 'u2-more-btn',
      'aria-expanded': 'false',
      'aria-haspopup': 'menu',
      title: 'Инструменты и ссылки',
      text: '⋮'
    });

    const morePop = el('div', { class: 'u2-more-pop', hidden: '', role: 'menu' });
    document.body.append(morePop);

    const botLink = document.getElementById('thsBotLink');
    const barActions = document.querySelector('.ths-bar-actions');
    const moveToMore = (node) => {
      if (!node || morePop.contains(node)) return;
      node.classList.add('u2-more-item');
      morePop.append(node);
    };

    const syncMoreMenu = () => {
      if (barActions) {
        Array.from(barActions.children).forEach((child) => {
          const txt = (child.textContent || '').trim();
          if (child.tagName === 'BUTTON' && txt.includes('Снимок PNG')) {
            child.title = 'Генератор брендированной PNG-карточки';
            child.textContent = '📸 Карточка';
          }
          if (child.tagName === 'BUTTON' && txt.includes('Риск')) {
            child.classList.add('u2-risk-btn');
            return;
          }
          moveToMore(child);
        });
      }
      if (botLink && botLink.parentElement !== morePop) {
        moveToMore(botLink);
      }
    };

    syncMoreMenu();
    if (barActions) {
      new MutationObserver(syncMoreMenu).observe(barActions, { childList: true });
    }
    setTimeout(syncMoreMenu, 350);

    const toggleMorePop = (open) => {
      const next = typeof open === 'boolean' ? open : morePop.hasAttribute('hidden');
      if (next) {
        toggleThemePop(false);
        morePop.removeAttribute('hidden');
        moreBtn.setAttribute('aria-expanded', 'true');
      } else {
        morePop.setAttribute('hidden', '');
        moreBtn.setAttribute('aria-expanded', 'false');
      }
    };
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMorePop();
    });
    document.addEventListener('click', (e) => {
      if (!morePop.hasAttribute('hidden') && !morePop.contains(e.target) && e.target !== moreBtn) {
        toggleMorePop(false);
      }
    });
    morePop.addEventListener('click', (e) => {
      if (e.target.closest('button, a')) setTimeout(() => toggleMorePop(false), 60);
    });

    const topBar = el('div', { class: 'u2-top', id: 'thsUi2Top' }, [
      el('div', { class: 'u2-top-left' }, [brandLink, coinBox, priceWrap]),
      el('div', { class: 'u2-top-center' }, [tabsEl, timerPill, liveWrap]),
      el('div', { class: 'u2-top-right' }, [barActions, themeTrigger, moreBtn])
    ]);
    main.prepend(topBar);

    /* Theme & Background Picker Popover */
    let themeFilter = 'all';
    const themeGrid = el('div', { class: 'u2-theme-grid' });
    const fAll = el('button', { type: 'button', class: 'u2-tf-pill is-active', text: 'Все (8)' });
    const fDark = el('button', { type: 'button', class: 'u2-tf-pill', text: '🌙 Тёмные' });
    const fLight = el('button', { type: 'button', class: 'u2-tf-pill', text: '☀ Светлые' });
    const themeClose = el('button', { type: 'button', class: 'u2-theme-close', text: '✕', title: 'Закрыть' });

    const themePop = el('div', { class: 'u2-theme-pop', hidden: '' }, [
      el('div', { class: 'u2-theme-head' }, [
        el('strong', { text: 'Тема и фон' }),
        themeClose
      ]),
      el('div', { class: 'u2-theme-filters' }, [fAll, fDark, fLight]),
      el('div', { class: 'u2-theme-sub' }, [
        el('span', { text: 'ГОТОВЫЕ ФОНЫ · нажмите — сразу на график' }),
        el('span', { class: 'u2-theme-kbd', text: 'Shift + X' })
      ]),
      themeGrid
    ]);
    document.body.append(themePop);

    function renderThemeCards() {
      themeGrid.replaceChildren();
      THEMES.filter((t) => themeFilter === 'all' || t.mode === themeFilter).forEach((t) => {
        const active = t.id === currentThemeId;
        const preview = el('div', { class: 'u2-theme-preview' }, [miniCandlesSvg(t)]);
        preview.style.background = t.previewBg;
        const card = el('button', {
          type: 'button',
          class: `u2-theme-card${active ? ' is-active' : ''}`,
          'data-tid': t.id
        }, [
          preview,
          el('span', { class: 'u2-theme-check', text: '✓' }),
          el('div', { class: 'u2-theme-name', text: t.name })
        ]);
        card.addEventListener('click', () => {
          applyTheme(t.id, true);
        });
        themeGrid.append(card);
      });
    }

    const setFilter = (m, btn) => {
      themeFilter = m;
      [fAll, fDark, fLight].forEach((b) => b.classList.toggle('is-active', b === btn));
      renderThemeCards();
    };
    fAll.addEventListener('click', () => setFilter('all', fAll));
    fDark.addEventListener('click', () => setFilter('dark', fDark));
    fLight.addEventListener('click', () => setFilter('light', fLight));

    function toggleThemePop(open) {
      const next = typeof open === 'boolean' ? open : themePop.hasAttribute('hidden');
      if (next) {
        if (typeof toggleMorePop === 'function') toggleMorePop(false);
        renderThemeCards();
        themePop.removeAttribute('hidden');
        themeTrigger.setAttribute('aria-expanded', 'true');
      } else {
        themePop.setAttribute('hidden', '');
        themeTrigger.setAttribute('aria-expanded', 'false');
      }
    }
    themeTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleThemePop();
    });
    themeClose.addEventListener('click', () => toggleThemePop(false));
    document.addEventListener('click', (e) => {
      if (!themePop.hasAttribute('hidden') && !themePop.contains(e.target) && e.target !== themeTrigger) {
        toggleThemePop(false);
      }
    });

    /* Watchlist & Search Popover */
    const watchBar = document.querySelector('.ths-watch-bar');
    const watchPop = el('div', { class: 'u2-watch-pop', hidden: '' });
    if (watchBar) {
      watchPop.append(watchBar);
      document.body.append(watchPop);
      const toggleWatch = (open) => {
        const next = typeof open === 'boolean' ? open : watchPop.hasAttribute('hidden');
        if (next) {
          watchPop.removeAttribute('hidden');
          watchTrigger.setAttribute('aria-expanded', 'true');
          const inp = watchPop.querySelector('input');
          if (inp) setTimeout(() => inp.focus(), 30);
        } else {
          watchPop.setAttribute('hidden', '');
          watchTrigger.setAttribute('aria-expanded', 'false');
        }
      };
      watchTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleWatch();
      });
      document.addEventListener('click', (e) => {
        if (!watchPop.hasAttribute('hidden') && !watchPop.contains(e.target) && e.target !== watchTrigger) {
          toggleWatch(false);
        }
      });
      watchPop.addEventListener('click', (e) => {
        if (e.target.closest('.ths-watch-chip')) setTimeout(() => toggleWatch(false), 60);
      });
    } else {
      watchTrigger.style.display = 'none';
    }

    /* ============================================================
       2. SINGLE-LINE 34px CHART CONTROL STRIP
       ============================================================ */
    const layersBtn = document.getElementById('layersCount');
    const fsBtn = document.getElementById('fullscreen');
    const resetBtn = document.getElementById('reset');
    const logBtn = document.querySelector('.ths-log-btn');
    const legacyBottomRow = layersBtn ? layersBtn.closest('.row') : null;
    if (legacyBottomRow) legacyBottomRow.classList.add('u2-legacy-hidden');

    const periodsEl = document.getElementById('periods');
    const refreshBtn = document.getElementById('refresh');
    if (refreshBtn) {
      refreshBtn.textContent = '↻';
      refreshBtn.title = 'Обновить свечи и метрики';
    }
    if (fsBtn) {
      fsBtn.textContent = '⛶';
      fsBtn.title = 'На весь экран';
    }

    const p4Bar = document.querySelector('.ths-p4-bar');
    const p4Groups = p4Bar ? Array.from(p4Bar.querySelectorAll(':scope > .ths-p4-group')) : [];
    const focusGroup = p4Groups[0] || null;
    const smartGroup = p4Groups[1] || null;
    const shotGroup = p4Groups[2] || null;
    const asideGroup = p4Groups[3] || null;

    if (shotGroup) {
      Array.from(shotGroup.querySelectorAll('button')).forEach((b) => {
        if (b.textContent.includes('График PNG')) {
          b.title = 'Скачать график со всеми видимыми слоями';
          b.textContent = '📷 PNG';
        } else if (b.textContent.includes('Карточка')) {
          b.style.display = 'none';
        }
      });
    }
    if (asideGroup) {
      const ab = asideGroup.querySelector('button');
      if (ab) {
        const updateAsideIcon = () => {
          ab.textContent = terminal.classList.contains('ths-aside-hidden') ? '◫ Панель' : '◫';
          ab.title = 'Скрыть или показать правую панель';
        };
        updateAsideIcon();
        ab.addEventListener('click', () => setTimeout(updateAsideIcon, 10));
      }
    }
    if (p4Bar) p4Bar.classList.add('u2-drained');

    const cbLeft = el('div', { class: 'u2-cb-left' }, [layersBtn, focusGroup, smartGroup]);
    const cbMid = el('div', { class: 'u2-cb-mid' }, [periodsEl, refreshBtn]);
    const cbRight = el('div', { class: 'u2-cb-right' }, [logBtn, resetBtn, shotGroup, fsBtn, asideGroup]);

    const chartBar = el('div', { class: 'u2-chart-bar' }, [cbLeft, cbMid, cbRight]);
    plot.prepend(chartBar);

    /* ============================================================
       3. RIGHT SIDEBAR: TABS (СИСТЕМЫ | СЛОИ | ») + 2x2 SYSTEM CARDS
       ============================================================ */
    const optionsBox = document.getElementById('options');

    const sysCountBadge = el('span', { class: 'u2-tab-badge', text: '0/4' });
    const layersBadge = el('span', { class: 'u2-tab-badge', text: '0' });

    const tabSys = el('button', { type: 'button', class: 'u2-aside-tab', 'aria-selected': 'true' }, [
      el('span', { text: 'Системы' }),
      sysCountBadge
    ]);
    const tabLayers = el('button', { type: 'button', class: 'u2-aside-tab', 'aria-selected': 'false' }, [
      el('span', { text: 'Слои' }),
      layersBadge
    ]);
    const collapseAsideBtn = el('button', {
      type: 'button',
      class: 'u2-collapse-btn',
      title: 'Свернуть правую панель (график на всю ширину)',
      text: '»'
    });
    const expandEdgeBtn = el('button', {
      type: 'button',
      class: 'u2-expand-edge',
      title: 'Открыть правую панель Системы / Слои',
      text: '«'
    });
    document.body.append(expandEdgeBtn);

    function syncAsideCollapsedClass() {
      const hidden = terminal.classList.contains('ths-aside-hidden');
      document.body.classList.toggle('u2-aside-collapsed', hidden);
    }
    function toggleAsideNow() {
      const ab = asideGroup ? asideGroup.querySelector('button') : null;
      if (ab) ab.click();
      else terminal.classList.toggle('ths-aside-hidden');
      setTimeout(() => {
        syncAsideCollapsedClass();
        window.dispatchEvent(new Event('resize'));
      }, 30);
    }
    collapseAsideBtn.addEventListener('click', toggleAsideNow);
    expandEdgeBtn.addEventListener('click', toggleAsideNow);
    if (asideGroup && asideGroup.querySelector('button')) {
      asideGroup.querySelector('button').addEventListener('click', () => setTimeout(syncAsideCollapsedClass, 25));
    }
    syncAsideCollapsedClass();

    const asideTabs = el('div', { class: 'u2-aside-tabs', role: 'tablist' }, [tabSys, tabLayers, collapseAsideBtn]);

    const sysDefs = [
      { id: 'fb', name: 'Ложный пробой', ico: '⚡', ids: ['sweep', 'events'] },
      { id: 'sltp', name: 'Расчётные SL/TP', ico: '🎯', ids: ['thsP4Sltp'] },
      { id: 'ladder', name: 'Лесенка хода', ico: '🪜', ids: ['thsP4Ladder'] },
      { id: 'smc', name: 'Структура SMC', ico: '📐', ids: ['bos', 'liq'] }
    ];

    const sysSub = el('div', { class: 'u2-sys-sub', text: 'работают 0 из 4' });
    const masterBtn = el('button', { type: 'button', class: 'u2-master-btn', title: 'Включить или выключить все 4 системы' }, [
      el('span', { text: 'все' }),
      el('span', { class: 'u2-switch' })
    ]);
    const sysHead = el('div', { class: 'u2-sys-head' }, [
      el('div', {}, [el('div', { class: 'u2-sys-title', text: 'Системы THS' }), sysSub]),
      masterBtn
    ]);

    const sysGrid = el('div', { class: 'u2-sys-grid' });
    const tileRefs = [];
    let ladderSubEl = null;

    function getCbs(ids) {
      return ids.map((i) => document.getElementById(i)).filter(Boolean);
    }

    function setCbState(cb, val) {
      if (!cb || cb.checked === val) return;
      cb.checked = val;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }

    sysDefs.forEach((def) => {
      const stateTxt = el('div', { class: 'u2-sys-state', text: 'Выкл' });
      const extraSub = def.id === 'ladder' ? el('div', { class: 'u2-sys-extra', text: '' }) : null;
      if (extraSub) ladderSubEl = extraSub;
      const tile = el('button', { type: 'button', class: 'u2-sys-tile', 'data-sys': def.id }, [
        el('div', { class: 'u2-sys-tile-top' }, [
          el('span', { class: 'u2-sys-ico', text: def.ico }),
          el('span', { class: 'u2-switch' })
        ]),
        el('div', { class: 'u2-sys-name', text: def.name }),
        stateTxt,
        extraSub
      ]);
      tile.addEventListener('click', () => {
        const cbs = getCbs(def.ids);
        const anyOn = cbs.some((c) => c.checked);
        cbs.forEach((c) => setCbState(c, !anyOn));
        syncSystemsUI();
      });
      sysGrid.append(tile);
      tileRefs.push({ def, tile, stateTxt });
    });

    function syncLadderTileMeta(detail) {
      if (!ladderSubEl) return;
      if (detail && detail.active && detail.balPx) {
        const arrow = detail.dir > 0 ? '▲' : '▼';
        ladderSubEl.textContent = `${arrow} баланс ${detail.balPx}`;
      } else {
        ladderSubEl.textContent = '';
      }
    }
    window.addEventListener('ths:ladder', (e) => syncLadderTileMeta(e.detail));
    if (window.__THS_LADDER_SUMMARY__) syncLadderTileMeta(window.__THS_LADDER_SUMMARY__);

    masterBtn.addEventListener('click', () => {
      const allOn = tileRefs.every(({ def }) => getCbs(def.ids).some((c) => c.checked));
      tileRefs.forEach(({ def }) => {
        getCbs(def.ids).forEach((c) => setCbState(c, !allOn));
      });
      syncSystemsUI();
    });

    function syncSystemsUI() {
      let activeCount = 0;
      tileRefs.forEach(({ def, tile, stateTxt }) => {
        const on = getCbs(def.ids).some((c) => c.checked);
        if (on) activeCount++;
        tile.classList.toggle('is-on', on);
        stateTxt.textContent = on ? '● Работает' : 'Выкл';
      });
      sysCountBadge.textContent = `${activeCount}/4`;
      sysSub.textContent = `работают ${activeCount} из 4`;
      masterBtn.classList.toggle('is-on', activeCount === 4);

      if (optionsBox) {
        const allCbs = optionsBox.querySelectorAll('input[type="checkbox"]');
        const checked = Array.from(allCbs).filter((c) => c.checked).length;
        layersBadge.textContent = `${checked}/${allCbs.length}`;
        syncLayerTileStates();
      }
    }

    const sysPane = el('div', { class: 'u2-sys-pane' }, [sysHead, sysGrid]);
    const layersPane = el('div', { class: 'u2-layers-pane u2-pane-hidden' });
    const LAYER_META = {
      sr: { g: 'struct', ico: '⋯', title: 'Уровни 20', short: 'Уровни', desc: 'Поддержка и сопротивление' },
      day: { g: 'struct', ico: '◷', title: 'Вчера UTC', short: 'Вчера', desc: 'Хай, лоу и закрытие дня' },
      thsP4DailyOpen: { g: 'struct', ico: '◎', title: 'Точки открытия', short: 'Открытия', desc: 'Незакрытые открытия дней' },
      thsProUnfilled: { g: 'struct', ico: '◌', title: 'Незакрытые D-Open', short: 'D-Open', desc: 'Непротестированные открытия дней' },
      thsProPivots: { g: 'struct', ico: '⌖', title: 'Пивоты (D)', short: 'Пивоты', desc: 'Дневные уровни разворота' },
      bos: { g: 'struct', ico: '📐', title: 'BOS / CHoCH', short: 'BOS', desc: 'Слом и смена структуры' },
      liq: { g: 'struct', ico: '▓', title: 'Зоны BSL / SSL', short: 'BSL/SSL', desc: 'Полки стопов и ликвидности' },
      sweep: { g: 'struct', ico: '⚡', title: 'Sweep', short: 'Сносы', desc: 'Снятие ликвидности тенью' },
      events: { g: 'struct', ico: '↺', title: 'Пробои и возвраты', short: 'Возврат', desc: 'Ложные пробои уровней' },
      thsP5Flat: { g: 'struct', ico: '▭', title: 'Флэт · боковик', short: 'Флэт', desc: 'Коридор, возраст и ширина' },
      thsP5SRZones: { g: 'struct', ico: '≡', title: 'Зоны S/R (THS)', short: 'Зоны S/R', desc: 'Мягкие зоны поддержки и сопр.' },
      thsP5HtfImpulse: { g: 'struct', ico: '⊞', title: 'Импульсы старшего ТФ', short: 'Импульс', desc: 'Боксы и живые зоны старшего ТФ' },
      thsP6LiqHeatmap: { g: 'flow', ico: '🗺', title: 'Тепловая карта (MAGNET)', short: 'Карта', desc: '2D-карта ликвидаций по времени' },
      thsP6LiqZones: { g: 'struct', ico: '🧲', title: 'Зоны ликвидаций', short: 'Зоны', desc: 'Кластеры MAGNET шортов и лонгов' },
      thsP6LiqProfile: { g: 'flow', ico: '▥', title: 'Профиль ликвидаций', short: 'Профиль', desc: 'Профиль справа + контур 24ч' },
      thsP4Ladder: { g: 'sys', ico: '🪜', title: 'Лесенка хода', short: 'Ход', desc: 'Ц1–Ц4, баланс и отбой' },
      thsP7Vector: { g: 'sys', ico: '✦', title: 'Вектор THS · Прогноз хода', short: 'Вектор', desc: 'Кривая сценария и ориентир 1ч/4ч/1д' },
      thsP4Sltp: { g: 'sys', ico: '🎯', title: 'Расчётные SL / TP', short: 'SL / TP', desc: 'Ориентиры стопа и тейка' },
      thsP4Surge: { g: 'sys', ico: '◉', title: 'Размах', short: 'Размах', desc: 'Сверхволатильные свечи L/S' },
      thsProCone: { g: 'sys', ico: '⟁', title: 'Конус 1σ / 2σ', short: 'Конус σ', desc: 'Ожидаемый диапазон волатильности' },
      thsP4CursorDelta: { g: 'sys', ico: '↕', title: 'Зона до курсора', short: 'Курсор', desc: '% и $ от цены (Shift+Q)' },
      mtf: { g: 'sys', ico: '◫', title: 'Harmony MTF Lite', short: 'MTF', desc: 'Полоса ADX/DI по 4 ТФ' },
      thsP4BottomDeck: { g: 'sys', ico: '▤', title: 'Нижняя панель', short: 'Панель', desc: 'OI, толпа и ход на 1–3 дня' },
      vol: { g: 'flow', ico: '▮', title: 'Объём', short: 'Объём', desc: 'Гистограмма объёма свечей' },
      flow: { g: 'flow', ico: '≋', title: 'CVD + Δ · Binance', short: 'CVD + Δ', desc: 'Дельта покупок и продаж' },
      vwap: { g: 'flow', ico: '∿', title: 'VWAP 20', short: 'VWAP', desc: 'Средневзвешенная цена' },
      ema20: { g: 'flow', ico: '〰', title: 'EMA 20', short: 'EMA 20', desc: 'Быстрая скользящая' },
      ema50: { g: 'flow', ico: '〰', title: 'EMA 50', short: 'EMA 50', desc: 'Средняя скользящая' },
      ema200: { g: 'flow', ico: '〰', title: 'EMA 200', short: 'EMA 200', desc: 'Глобальный тренд' },
      bb: { g: 'flow', ico: '≍', title: 'Боллинджер 20, 2σ', short: 'BB 20', desc: 'Канал волатильности' }
    };
    const LAYER_GROUPS = [
      { id: 'struct', title: 'УРОВНИ И СТРУКТУРА' },
      { id: 'sys', title: 'СИСТЕМЫ И ХОД' },
      { id: 'flow', title: 'ПОТОК И ИНДИКАТОРЫ' }
    ];
    const layerGroupRefs = [];
    let layersStatusDot = null;
    let layersStatusCnt = null;

    function upgradeLayersToTiles() {
      if (!optionsBox || optionsBox.dataset.u2Tiled === '1') return;
      optionsBox.dataset.u2Tiled = '1';

      layersStatusDot = el('span', { class: 'u2-ls-dot', 'aria-hidden': 'true' });
      layersStatusCnt = el('b', { class: 'u2-ls-cnt', text: '0 из 0' });
      const showAllBtn = el('button', {
        type: 'button',
        class: 'u2-layers-showall',
        title: 'Включить все слои',
        text: 'Показать все'
      });
      showAllBtn.addEventListener('click', () => {
        const allCbs = optionsBox.querySelectorAll('input[type="checkbox"]');
        allCbs.forEach((cb) => setCbState(cb, true));
        syncLayerTileStates();
        syncSystemsUI();
      });
      const topBarLayers = el('div', { class: 'u2-layers-topbar' }, [
        el('div', { class: 'u2-layers-status' }, [
          layersStatusDot,
          el('span', {}, ['На графике ', layersStatusCnt])
        ]),
        showAllBtn
      ]);

      const searchInp = el('input', {
        type: 'search',
        class: 'u2-layer-search',
        placeholder: '🔍 Найти слой...'
      });
      const groupsWrap = el('div', { class: 'u2-layer-groups' });
      const labels = Array.from(optionsBox.querySelectorAll('label'));
      const buckets = { struct: [], sys: [], flow: [] };

      labels.forEach((lbl) => {
        const cb = lbl.querySelector('input[type="checkbox"]');
        if (!cb) return;
        const meta = LAYER_META[cb.id] || { g: 'flow', ico: '•', title: lbl.textContent.trim(), short: lbl.textContent.trim().slice(0, 8), desc: '' };
        lbl.classList.add('u2-layer-tile');
        lbl.title = meta.desc ? `${meta.title} — ${meta.desc}` : meta.title;
        lbl.dataset.search = `${meta.title} ${meta.short || ''} ${meta.desc}`.toLowerCase();
        lbl.replaceChildren(
          cb,
          el('span', { class: 'u2-lt-dot', 'aria-hidden': 'true' }),
          el('span', { class: 'u2-lt-ico', text: meta.ico }),
          el('span', { class: 'u2-lt-title', text: meta.short || meta.title })
        );
        (buckets[meta.g] || buckets.flow).push({ lbl, cb });
      });

      LAYER_GROUPS.forEach((grp) => {
        const items = buckets[grp.id];
        if (!items.length) return;
        const cntEl = el('span', { class: 'u2-lg-cnt', text: `0 из ${items.length}` });
        const grid = el('div', { class: 'u2-lg-grid' }, items.map((x) => x.lbl));
        const sec = el('div', { class: 'u2-lg-sec' }, [
          el('div', { class: 'u2-lg-head' }, [el('span', { text: grp.title }), cntEl]),
          grid
        ]);
        groupsWrap.append(sec);
        layerGroupRefs.push({ sec, cntEl, items });
      });

      searchInp.addEventListener('input', () => {
        const q = searchInp.value.trim().toLowerCase();
        layerGroupRefs.forEach(({ sec, items }) => {
          let visible = 0;
          items.forEach(({ lbl }) => {
            const match = !q || (lbl.dataset.search || '').includes(q);
            lbl.style.display = match ? '' : 'none';
            if (match) visible++;
          });
          sec.style.display = visible ? '' : 'none';
        });
      });

      optionsBox.append(topBarLayers, searchInp, groupsWrap);
      syncLayerTileStates();
    }

    function syncLayerTileStates() {
      let totalOn = 0;
      let totalAll = 0;
      layerGroupRefs.forEach(({ cntEl, items }) => {
        let on = 0;
        items.forEach(({ lbl, cb }) => {
          totalAll++;
          if (cb.checked) { on++; totalOn++; }
          lbl.classList.toggle('is-on', cb.checked);
        });
        cntEl.textContent = `${on} из ${items.length}`;
      });
      if (layersStatusCnt) layersStatusCnt.textContent = `${totalOn} из ${totalAll}`;
      if (layersStatusDot) layersStatusDot.classList.toggle('is-active', totalOn > 0);
    }

    if (optionsBox) {
      optionsBox.removeAttribute('hidden');
      layersPane.append(optionsBox);
      upgradeLayersToTiles();
      optionsBox.addEventListener('change', () => {
        syncLayerTileStates();
        syncSystemsUI();
      });
    }

    aside.prepend(asideTabs, sysPane, layersPane);

    function switchAsideTab(mode) {
      const isSys = mode === 'sys';
      tabSys.setAttribute('aria-selected', String(isSys));
      tabLayers.setAttribute('aria-selected', String(!isSys));
      sysPane.classList.toggle('u2-pane-hidden', !isSys);
      aside.querySelectorAll(':scope > section').forEach((c) => c.classList.toggle('u2-pane-hidden', !isSys));
      layersPane.classList.toggle('u2-pane-hidden', isSys);
    }

    tabSys.addEventListener('click', () => switchAsideTab('sys'));
    tabLayers.addEventListener('click', () => switchAsideTab('layers'));

    if (layersBtn) {
      layersBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (terminal.classList.contains('ths-aside-hidden')) {
          const toggleAsideBtn = asideGroup ? asideGroup.querySelector('button') : null;
          if (toggleAsideBtn) toggleAsideBtn.click();
        }
        const currentlyLayers = tabLayers.getAttribute('aria-selected') === 'true';
        switchAsideTab(currentlyLayers ? 'sys' : 'layers');
      }, true);
    }

    /* ============================================================
       4. LIVE CHART THEME ENGINE + PRICE GLOW
       ============================================================ */
    function applyTheme(themeId, persist = false) {
      const t = THEMES.find((x) => x.id === themeId) || THEMES[0];
      currentThemeId = t.id;
      document.body.setAttribute('data-ths-theme', t.id);
      document.body.setAttribute('data-ths-mode', t.mode);
      if (persist) {
        try { localStorage.setItem(THEME_KEY, t.id); } catch {}
      }
      renderThemeCards();
      applyChartCanvasTheme(t);
    }

    function applyChartCanvasTheme(t) {
      const theme = t || THEMES.find((x) => x.id === currentThemeId) || THEMES[0];
      const api = window.__THS_RADAR__;
      if (!api) return;
      try {
        if (api.chart && typeof api.chart.applyOptions === 'function') {
          api.chart.applyOptions({
            layout: {
              background: { type: 'solid', color: theme.chartBg },
              textColor: theme.textColor,
              fontSize: 11
            },
            grid: {
              vertLines: { color: theme.gridColor },
              horzLines: { color: theme.gridColor }
            },
            crosshair: {
              vertLine: { color: theme.crossColor, labelBackgroundColor: theme.crossLabelBg },
              horzLine: { color: theme.crossColor, labelBackgroundColor: theme.crossLabelBg }
            }
          });
        }
        if (api.series && typeof api.series.applyOptions === 'function') {
          api.series.applyOptions({
            upColor: theme.upColor,
            wickUpColor: theme.upColor,
            downColor: theme.downColor,
            wickDownColor: theme.downColor,
            borderVisible: false
          });
        }
        const st = typeof api.getState === 'function' ? api.getState() : null;
      } catch {}
    }

    function syncPriceColor() {
      if (!changeEl || !priceWrap) return;
      const txt = (changeEl.textContent || '').trim();
      const isUp = txt.startsWith('+') || changeEl.classList.contains('up');
      const isDown = txt.startsWith('-') || txt.startsWith('−') || changeEl.classList.contains('down');
      priceWrap.classList.toggle('is-up', isUp);
      priceWrap.classList.toggle('is-down', isDown && !isUp);
    }

    /* Shift + X cycles themes smoothly */
    document.addEventListener('keydown', (e) => {
      if (!e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code !== 'KeyX') return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      e.preventDefault();
      const idx = THEMES.findIndex((t) => t.id === currentThemeId);
      const next = THEMES[(idx + 1) % THEMES.length];
      applyTheme(next.id, true);
    });

    const syncFullscreenUI = () => {
      const isWide = terminal.classList.contains('wide') || document.fullscreenElement === terminal;
      document.body.classList.toggle('u2-fullscreen', isWide);
      if (fsBtn) {
        fsBtn.textContent = isWide ? '⤢ Выйти' : '⛶';
        fsBtn.title = isWide ? 'Выйти из полноэкранного режима (Esc)' : 'На весь экран';
      }
      if (optionsBox && layersPane.contains(optionsBox)) {
        optionsBox.removeAttribute('hidden');
      }
      if (isWide) {
        toggleMorePop(false);
        toggleThemePop(false);
        if (watchPop && !watchPop.hasAttribute('hidden')) {
          watchPop.setAttribute('hidden', '');
          watchTrigger.setAttribute('aria-expanded', 'false');
        }
        document.querySelectorAll('.ths-p7-pop').forEach((p) => { p.hidden = true; });
      }
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    };

    new MutationObserver(syncFullscreenUI).observe(terminal, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('fullscreenchange', syncFullscreenUI);
    syncFullscreenUI();

    applyTheme(currentThemeId, false);
    syncPriceColor();
    syncSystemsUI();

    window.addEventListener('ths:painted', () => {
      applyChartCanvasTheme();
      syncPriceColor();
    });
    if (changeEl) {
      new MutationObserver(syncPriceColor).observe(changeEl, { childList: true, characterData: true, attributes: true, subtree: true });
    }

    setTimeout(() => {
      applyChartCanvasTheme();
      syncSystemsUI();
      window.dispatchEvent(new Event('resize'));
    }, 260);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(initUI2, 90));
  } else {
    setTimeout(initUI2, 90);
  }
})();
