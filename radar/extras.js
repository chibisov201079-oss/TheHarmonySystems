'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
    }
    for (const c of children) {
      if (c != null) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  };

  const main = document.querySelector('main');
  const tabs = byId('tabs');
  const footer = document.querySelector('footer');
  if (!main || !tabs) return;

  // =========================================================
  // 1. TOP BAR: LIVE FRESHNESS BADGE + ACTION BUTTONS
  // =========================================================
  const liveDot = el('span', { class: 'ths-dot', 'aria-hidden': 'true' });
  const liveLabel = el('span', { text: 'Проверка потока…' });
  const liveBtn = el('button', {
    type: 'button',
    class: 'ths-live-badge',
    'data-state': 'warn',
    'aria-expanded': 'false',
    'aria-controls': 'thsLivePop'
  }, [liveDot, liveLabel]);

  const popChart = el('div', { text: 'График: ожидание…' });
  const popArgus = el('div', { text: 'ARGUS: ожидание…' });
  const popDelta = el('div', { text: 'Окна Δ OI: ожидание…' });
  const livePop = el('div', { id: 'thsLivePop', class: 'ths-live-pop', hidden: '' }, [
    el('strong', { text: 'Статус потоков THS' }),
    popChart,
    popArgus,
    popDelta
  ]);

  const liveWrap = el('div', { class: 'ths-live-wrap' }, [liveBtn, livePop]);

  const shareBtn = el('button', { type: 'button', class: 'ths-btn ths-btn-gold', text: '📸 Снимок PNG' });
  const riskBtn = el('button', { type: 'button', class: 'ths-btn', 'aria-pressed': 'false', text: '🧮 Риск' });
  const discBtn = el('button', { type: 'button', class: 'ths-btn ths-btn-danger', 'aria-pressed': 'false', text: '🛡 Дисциплина' });

  const bar = el('div', { class: 'ths-bar', role: 'region', 'aria-label': 'Инструменты THS' }, [
    liveWrap,
    el('div', { class: 'ths-bar-actions' }, [shareBtn, riskBtn, discBtn])
  ]);
  tabs.before(bar);

  liveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = livePop.hidden;
    livePop.hidden = !open;
    liveBtn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (!livePop.hidden && !liveWrap.contains(e.target)) {
      livePop.hidden = true;
      liveBtn.setAttribute('aria-expanded', 'false');
    }
  });

  function parseUtcStamp(text) {
    if (!text) return null;
    const m = text.match(/(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s+UTC/);
    if (!m) return null;
    const now = new Date();
    const year = now.getUTCFullYear();
    const ts = Date.UTC(year, Number(m[1]) - 1, Number(m[2]), Number(m[3]), Number(m[4]));
    // Handle year boundary cleanly
    if (ts - now.getTime() > 86400000 * 30) {
      return Date.UTC(year - 1, Number(m[1]) - 1, Number(m[2]), Number(m[3]), Number(m[4]));
    }
    return ts;
  }

  function formatAge(min) {
    if (min < 1) return 'только что';
    if (min < 60) return `${min} мин назад`;
    const h = Math.floor(min / 60);
    const rem = min % 60;
    return rem ? `${h} ч ${rem} мин назад` : `${h} ч назад`;
  }

  function updateFreshness() {
    const statusEl = byId('status');
    const freshEl = byId('fresh');
    const histEl = byId('historyNote');
    const dsEl = byId('ds');

    const statusText = statusEl?.textContent?.trim() || '';
    const freshText = freshEl?.textContent?.trim() || '';
    const histText = histEl?.textContent?.trim() || '';
    const dsText = dsEl?.textContent?.trim() || '';

    popChart.textContent = 'График: ' + (statusText || 'нет данных');
    popArgus.textContent = 'ARGUS: ' + (freshText || 'нет данных');
    popDelta.textContent = 'Окна Δ OI: ' + (histText || 'ожидание снимков');

    const isArgusTab = !byId('argus')?.hidden;
    const primaryText = isArgusTab ? freshText : (statusText || dsText || freshText);
    const ts = parseUtcStamp(primaryText) ?? parseUtcStamp(dsText) ?? parseUtcStamp(freshText);

    const hasErr =
      (statusEl?.classList.contains('warn') && !isArgusTab) ||
      /Устаревший|недоступен|Нет свежих/i.test(primaryText);

    if (hasErr) {
      liveBtn.dataset.state = 'err';
      liveLabel.textContent = 'Нет свежих данных';
      return;
    }

    if (ts == null) {
      liveBtn.dataset.state = 'warn';
      liveLabel.textContent = /Получаем|Загрузка/i.test(primaryText) ? 'Обновление потока…' : 'Ожидание потока';
      return;
    }

    const ageMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (ageMin < 40) {
      liveBtn.dataset.state = 'ok';
      liveLabel.textContent = `Поток активен · ${formatAge(ageMin)}`;
    } else if (ageMin <= 90) {
      liveBtn.dataset.state = 'warn';
      liveLabel.textContent = `Задержка · ${formatAge(ageMin)}`;
    } else {
      liveBtn.dataset.state = 'err';
      liveLabel.textContent = `Данные устарели · ${formatAge(ageMin)}`;
    }
  }

  const obs = new MutationObserver(updateFreshness);
  for (const id of ['status', 'fresh', 'historyNote', 'ds', 'argus']) {
    const node = byId(id);
    if (node) obs.observe(node, { childList: true, characterData: true, subtree: true, attributes: true });
  }
  setInterval(updateFreshness, 15000);
  updateFreshness();

  // =========================================================
  // 2. DISCIPLINE MODE PANEL ("РЕЖИМ ДИСЦИПЛИНЫ")
  // =========================================================
  const checklistItems = [
    'Направление сделки совпадает со старшим ТФ (не ловлю ножи против тренда).',
    'Есть подтверждение структуры / уровня / дельты, а не вход на эмоциях.',
    'Стоп-лосс задан до входа, риск ≤ 1–2% (или ≤ 0,25% для контртренда).',
    'Дневной лимит убытка не превышен — не отыгрываюсь после стопа.',
    'Проверен фандинг и ближайшая ликвидность (нет явного риска сквиза против позиции).'
  ];

  const checkInputs = [];
  const checkListEl = el('div', { class: 'ths-check-list' });
  checklistItems.forEach((txt, idx) => {
    const cb = el('input', { type: 'checkbox', id: `thsCheck${idx}` });
    checkInputs.push(cb);
    checkListEl.append(el('label', { class: 'ths-check-item' }, [cb, el('span', { text: txt })]));
  });

  const verdictEl = el('div', { class: 'ths-verdict', 'data-ready': 'false', text: '0/5 · NO TRADE — проверь условия перед входом' });
  const resetChecksBtn = el('button', { type: 'button', class: 'ths-btn', text: 'Сбросить' });

  function updateVerdict() {
    const done = checkInputs.filter((c) => c.checked).length;
    const ready = done === checkInputs.length;
    verdictEl.dataset.ready = String(ready);
    verdictEl.textContent = ready
      ? `${done}/${checkInputs.length} · Условия проверены — действуй строго по плану`
      : `${done}/${checkInputs.length} · NO TRADE — проверь все пункты до входа`;
  }
  checkInputs.forEach((cb) => cb.addEventListener('change', updateVerdict));
  resetChecksBtn.addEventListener('click', () => {
    checkInputs.forEach((cb) => { cb.checked = false; });
    updateVerdict();
  });

  const playbooks = [
    [
      'Два стопа подряд',
      [
        'Останови торговлю минимум на 2–4 часа или до следующей сессии.',
        'Не увеличивай плечо и объём, чтобы «отбить» убыток.',
        'Перепроверь режим старшего ТФ: вероятно, рынок во флэте или пиле.'
      ]
    ],
    [
      'Контртрендовый сигнал против старшего ТФ',
      [
        'По умолчанию пропусти вход — приоритет всегда у сделок по тренду.',
        'Если входишь на sweep ликвидности — режь риск до 0,25% от депозита.',
        'Фиксируй 50–75% на ближайшем TP1 и сразу переводи стоп в БУ.'
      ]
    ],
    [
      'Резкий рост OI при стоящей цене (риск сквиза)',
      [
        'Проверь знак фандинга в ARGUS Lite: минус — риск для шортов, плюс — для лонгов.',
        'Не заходи по рынку в перегретую сторону без подтверждённого выноса.',
        'Дождись закрытия свечи и возврата за уровень.'
      ]
    ],
    [
      'Пропустил вход — цена уже улетела',
      [
        'Не догоняй свечу по рынку: там худший R:R и широкий стоп.',
        'Поставь алерт на ретест пробитого уровня или жди следующий сетап.',
        'Рынок даст новую точку входа — капитал важнее упущенного движения.'
      ]
    ]
  ];

  const playbooksEl = el('div', { class: 'ths-playbooks' }, playbooks.map(([title, steps]) =>
    el('details', {}, [
      el('summary', { text: title }),
      el('ol', {}, steps.map((s) => el('li', { text: s })))
    ])
  ));

  const discPanel = el('section', { class: 'ths-panel ths-discipline-panel', hidden: '' }, [
    el('div', { class: 'ths-panel-head' }, [
      el('h2', { text: '🛡 Режим дисциплины · Чек-лист THS' }),
      resetChecksBtn
    ]),
    el('p', { class: 'ths-panel-sub', text: 'Выдохни. Лишний шум скрыт. Алгоритм советует — решение и риск на тебе.' }),
    verdictEl,
    checkListEl,
    playbooksEl
  ]);
  tabs.before(discPanel);

  discBtn.addEventListener('click', () => {
    const active = !document.body.classList.contains('ths-discipline');
    document.body.classList.toggle('ths-discipline', active);
    discPanel.hidden = !active;
    discBtn.setAttribute('aria-pressed', String(active));
  });

  // =========================================================
  // 3. OFFLINE RISK & POSITION CALCULATOR
  // =========================================================
  const riskStoreKey = 'ths-radar-risk-v1';
  let riskState = {
    side: 'long',
    deposit: 1000,
    riskPct: 1,
    entry: '',
    stop: '',
    tp1: '',
    tp2: '',
    leverage: 10,
    feePct: 0.05,
    tp1Share: 50
  };
  try {
    const saved = JSON.parse(localStorage.getItem(riskStoreKey));
    if (saved && typeof saved === 'object') riskState = { ...riskState, ...saved };
  } catch {}

  const saveRisk = () => {
    try { localStorage.setItem(riskStoreKey, JSON.stringify(riskState)); } catch {}
  };

  const longBtn = el('button', { type: 'button', 'data-side': 'long', 'aria-pressed': String(riskState.side === 'long'), text: 'LONG ↑' });
  const shortBtn = el('button', { type: 'button', 'data-side': 'short', 'aria-pressed': String(riskState.side === 'short'), text: 'SHORT ↓' });
  const fillPriceBtn = el('button', { type: 'button', class: 'ths-btn ths-btn-gold', text: 'Взять цену и ATR с графика' });

  const makeInput = (label, key, step = 'any', placeholder = '') => {
    const inp = el('input', { type: 'number', step, value: riskState[key] ?? '', placeholder });
    inp.addEventListener('input', () => {
      riskState[key] = inp.value === '' ? '' : Number(inp.value);
      saveRisk();
      calcRisk();
    });
    return { wrap: el('label', { class: 'ths-field' }, [el('span', { text: label }), inp]), inp };
  };

  const fDeposit = makeInput('Депозит, USDT', 'deposit', '10', '1000');
  const fRiskPct = makeInput('Риск на сделку, %', 'riskPct', '0.05', '1');
  const fEntry = makeInput('Цена входа', 'entry', 'any', '0');
  const fStop = makeInput('Стоп-лосс', 'stop', 'any', '0');
  const fTp1 = makeInput('TP1 (авто 1.5R)', 'tp1', 'any', 'авто');
  const fTp2 = makeInput('TP2 (авто 3R)', 'tp2', 'any', 'авто');
  const fLev = makeInput('Плечо, x', 'leverage', '1', '10');
  const fFee = makeInput('Комиссия / сторону, %', 'feePct', '0.01', '0.05');
  const fShare = makeInput('Фиксация на TP1, %', 'tp1Share', '5', '50');

  const presetRow = el('div', { class: 'ths-presets' });
  [
    ['0.25% (CT)', 0.25],
    ['0.5%', 0.5],
    ['1%', 1],
    ['2%', 2]
  ].forEach(([lbl, val]) => {
    const b = el('button', { type: 'button', text: lbl });
    b.addEventListener('click', () => {
      riskState.riskPct = val;
      fRiskPct.inp.value = String(val);
      saveRisk();
      calcRisk();
    });
    presetRow.append(b);
  });

  const outPos = el('strong', { class: 'ths-mono', text: '—' });
  const outQty = el('strong', { class: 'ths-mono', text: '—' });
  const outMargin = el('strong', { class: 'ths-mono', text: '—' });
  const outRiskUsd = el('strong', { class: 'ths-mono', text: '—' });
  const outBe = el('strong', { class: 'ths-mono', text: '—' });
  const outPnl = el('strong', { class: 'ths-mono', text: '—' });
  const riskWarn = el('div', { class: 'ths-risk-warn', hidden: '' });

  const metricBox = (title, valEl) => el('div', { class: 'ths-metric-box' }, [el('small', { text: title }), valEl]);

  const riskPanel = el('section', { class: 'ths-panel', hidden: '' }, [
    el('div', { class: 'ths-panel-head' }, [
      el('h2', { text: '🧮 Офлайн-калькулятор риска THS' }),
      fillPriceBtn
    ]),
    el('div', { class: 'ths-seg', style: 'margin-bottom:10px' }, [longBtn, shortBtn]),
    presetRow,
    el('div', { class: 'ths-risk-grid' }, [
      fDeposit.wrap, fRiskPct.wrap, fEntry.wrap, fStop.wrap, fTp1.wrap, fTp2.wrap, fLev.wrap, fFee.wrap, fShare.wrap
    ]),
    el('div', { class: 'ths-risk-out' }, [
      metricBox('Объём позиции', outPos),
      metricBox('Количество монет', outQty),
      metricBox('Маржа (с плечом)', outMargin),
      metricBox('Риск (со стопом + ком.)', outRiskUsd),
      metricBox('Безубыток (BE)', outBe),
      metricBox('Чистый профит TP1+TP2 / R:R', outPnl)
    ]),
    riskWarn
  ]);
  tabs.before(riskPanel);

  function parseRuNum(str) {
    if (!str) return NaN;
    const cleaned = str.replace(/[^\d,.\-]/g, '').replace(/\s+/g, '').replace(',', '.');
    return Number(cleaned);
  }

  function readChartMetrics() {
    const map = {};
    const dl = byId('metrics');
    if (dl) {
      dl.querySelectorAll('div').forEach((row) => {
        const dt = row.querySelector('dt')?.textContent?.trim();
        const dd = row.querySelector('dd')?.textContent?.trim();
        if (dt && dd) map[dt] = dd;
      });
    }
    return map;
  }

  function readStatsMetrics() {
    const map = {};
    const dl = byId('stats');
    if (dl) {
      dl.querySelectorAll('div').forEach((row) => {
        const dt = row.querySelector('dt')?.textContent?.trim();
        const dd = row.querySelector('dd')?.textContent?.trim();
        if (dt && dd) map[dt] = dd;
      });
    }
    return map;
  }

  const fmtUsd = (n) => Number.isFinite(n) ? '$' + n.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) : '—';
  const fmtPx = (n) => {
    if (!Number.isFinite(n) || n <= 0) return '—';
    const d = Math.max(0, Math.min(6, 4 - Math.floor(Math.log10(n))));
    return n.toLocaleString('ru-RU', { maximumFractionDigits: d });
  };

  function calcRisk() {
    const dep = Number(riskState.deposit);
    const rPct = Number(riskState.riskPct);
    const entry = Number(riskState.entry);
    const stop = Number(riskState.stop);
    const lev = Math.max(1, Number(riskState.leverage) || 1);
    const fee = Math.max(0, Number(riskState.feePct) || 0) / 100;
    const share = Math.min(100, Math.max(0, Number(riskState.tp1Share) || 50)) / 100;
    const isLong = riskState.side === 'long';

    riskWarn.hidden = true;
    const clearOut = () => {
      [outPos, outQty, outMargin, outRiskUsd, outBe, outPnl].forEach((n) => { n.textContent = '—'; });
    };

    if (!(dep > 0 && rPct > 0 && entry > 0 && stop > 0 && entry !== stop)) {
      clearOut();
      return;
    }

    if ((isLong && stop >= entry) || (!isLong && stop <= entry)) {
      clearOut();
      riskWarn.hidden = false;
      riskWarn.textContent = isLong
        ? 'Для LONG стоп-лосс должен быть ниже цены входа.'
        : 'Для SHORT стоп-лосс должен быть выше цены входа.';
      return;
    }

    const riskBudget = dep * (rPct / 100);
    const stopDist = Math.abs(entry - stop);
    // Account for round-trip fees on stop exit: qty * (stopDist + entry*fee + stop*fee) = riskBudget
    const lossPerCoin = stopDist + (entry + stop) * fee;
    const qty = riskBudget / lossPerCoin;
    const notional = qty * entry;
    const margin = notional / lev;
    const stopPct = (stopDist / entry) * 100;
    const bePx = isLong ? entry * (1 + 2 * fee) : entry * (1 - 2 * fee);

    const tp1Px = Number(riskState.tp1) > 0
      ? Number(riskState.tp1)
      : (isLong ? entry + stopDist * 1.5 : entry - stopDist * 1.5);
    const tp2Px = Number(riskState.tp2) > 0
      ? Number(riskState.tp2)
      : (isLong ? entry + stopDist * 3 : entry - stopDist * 3);

    const pnl1 = qty * share * ((isLong ? tp1Px - entry : entry - tp1Px) - (entry + tp1Px) * fee);
    const pnl2 = qty * (1 - share) * ((isLong ? tp2Px - entry : entry - tp2Px) - (entry + tp2Px) * fee);
    const totalPnl = pnl1 + pnl2;
    const rr = totalPnl / riskBudget;

    const coinSym = byId('coin')?.value || '';
    outPos.textContent = fmtUsd(notional);
    outQty.textContent = `${qty.toLocaleString('ru-RU', { maximumFractionDigits: 4 })} ${coinSym}`;
    outMargin.textContent = `${fmtUsd(margin)} (${((margin / dep) * 100).toFixed(1)}%)`;
    outRiskUsd.textContent = `${fmtUsd(riskBudget)} (SL ${stopPct.toFixed(2)}%)`;
    outBe.textContent = '$' + fmtPx(bePx);
    outPnl.textContent = `${totalPnl >= 0 ? '+' : ''}${fmtUsd(totalPnl)} · ${rr.toFixed(2)}R`;

    const warns = [];
    if (margin > dep) warns.push(`Требуемая маржа (${fmtUsd(margin)}) превышает депозит — увеличь плечо или снизь риск.`);
    if (stopPct >= (90 / lev)) warns.push(`Стоп (${stopPct.toFixed(2)}%) слишком близок к ориентиру ликвидации при ${lev}x.`);
    if (warns.length) {
      riskWarn.hidden = false;
      riskWarn.textContent = warns.join(' ');
    }
  }

  [longBtn, shortBtn].forEach((b) => {
    b.addEventListener('click', () => {
      riskState.side = b.dataset.side;
      longBtn.setAttribute('aria-pressed', String(riskState.side === 'long'));
      shortBtn.setAttribute('aria-pressed', String(riskState.side === 'short'));
      saveRisk();
      calcRisk();
    });
  });

  fillPriceBtn.addEventListener('click', () => {
    const px = parseRuNum(byId('price')?.textContent);
    if (!Number.isFinite(px) || px <= 0) return;
    const m = readChartMetrics();
    const atr = parseRuNum(m['ATR (14)']);
    const dist = Number.isFinite(atr) && atr > 0 ? atr * 1.5 : px * 0.015;
    const stop = riskState.side === 'long' ? px - dist : px + dist;
    const prec = Math.max(0, Math.min(6, 5 - Math.floor(Math.log10(px))));
    riskState.entry = Number(px.toFixed(prec));
    riskState.stop = Number(Math.max(0, stop).toFixed(prec));
    fEntry.inp.value = String(riskState.entry);
    fStop.inp.value = String(riskState.stop);
    saveRisk();
    calcRisk();
  });

  riskBtn.addEventListener('click', () => {
    const open = riskPanel.hidden;
    riskPanel.hidden = !open;
    riskBtn.setAttribute('aria-pressed', String(open));
    if (open) calcRisk();
  });
  calcRisk();

  // =========================================================
  // 4. BRANDED PNG SNAPSHOT GENERATOR (9:16 & 1:1)
  // =========================================================
  let cardFormat = '1:1'; // '1:1' | '9:16'
  let cardMode = 'coin';  // 'coin' | 'argus'

  const fmt11Btn = el('button', { type: 'button', 'aria-pressed': 'true', text: 'Пост 1:1 (1080×1080)' });
  const fmt916Btn = el('button', { type: 'button', 'aria-pressed': 'false', text: 'Сторис 9:16 (1080×1920)' });
  const modeCoinBtn = el('button', { type: 'button', 'aria-pressed': 'true', text: 'Карточка монеты' });
  const modeArgusBtn = el('button', { type: 'button', 'aria-pressed': 'false', text: 'Топ ARGUS' });
  const closeModalBtn = el('button', { type: 'button', class: 'ths-btn', text: '✕ Закрыть' });
  const dlBtn = el('button', { type: 'button', class: 'ths-btn ths-btn-gold', text: '⬇ Скачать PNG' });
  const copyBtn = el('button', { type: 'button', class: 'ths-btn', text: '📋 Копировать' });
  const modalStatus = el('div', { class: 'ths-modal-status' });
  const canvas = el('canvas', { width: '1080', height: '1080' });

  const modal = el('div', { class: 'ths-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Экспорт снимка THS' }, [
    el('div', { class: 'ths-panel-head' }, [
      el('h2', { text: '📸 Экспорт снимка THS' }),
      closeModalBtn
    ]),
    el('div', { class: 'ths-modal-controls' }, [fmt11Btn, fmt916Btn]),
    el('div', { class: 'ths-modal-controls' }, [modeCoinBtn, modeArgusBtn]),
    el('div', { class: 'ths-canvas-wrap' }, [canvas]),
    el('div', { class: 'ths-modal-controls' }, [dlBtn, copyBtn]),
    modalStatus
  ]);

  const backdrop = el('div', { class: 'ths-modal-backdrop', hidden: '' }, [modal]);
  document.body.append(backdrop);

  const logoImg = new Image();
  logoImg.addEventListener('load', () => { if (!backdrop.hidden) renderCard(); });
  logoImg.src = '../logo_hs.png';

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function renderCard() {
    const isStory = cardFormat === '9:16';
    const W = 1080;
    const H = isStory ? 1920 : 1080;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Background matte graphite + subtle champagne glow
    const bg = ctx.createRadialGradient(W * 0.22, H * 0.08, 40, W * 0.5, H * 0.5, H * 0.95);
    bg.addColorStop(0, '#25211a');
    bg.addColorStop(0.45, '#111419');
    bg.addColorStop(1, '#090b0e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(239, 208, 148, 0.04)';
    ctx.lineWidth = 1;
    for (let x = 60; x < W; x += 90) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 60; y < H; y += 90) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    const pad = 64;
    let y = isStory ? 120 : 62;

    // Header: logo + THS RADAR LITE + UTC stamp
    if (logoImg.complete && logoImg.naturalWidth > 0) {
      ctx.drawImage(logoImg, pad, y - 6, 68, 68);
    }
    ctx.fillStyle = '#f4f2ed';
    ctx.font = '700 32px system-ui, sans-serif';
    ctx.fillText('THE HARMONY SYSTEMS', pad + 88, y + 24);
    ctx.fillStyle = '#efd094';
    ctx.font = '600 22px ui-monospace, monospace';
    ctx.fillText('RADAR LITE  •  HYPERLIQUID', pad + 88, y + 56);

    const nowUtc = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#afb6c1';
    ctx.font = '500 22px ui-monospace, monospace';
    ctx.fillText(nowUtc, W - pad, y + 36);
    ctx.textAlign = 'left';

    y += isStory ? 128 : 96;

    // Divider
    ctx.strokeStyle = 'rgba(239, 208, 148, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    y += isStory ? 56 : 40;

    if (cardMode === 'coin') {
      const coin = byId('coin')?.value || 'BTC';
      const activeTf = document.querySelector('#periods button[aria-pressed="true"]')?.textContent || '1ч';
      const price = byId('price')?.textContent || '—';
      const change = byId('change')?.textContent || '';
      const isUp = byId('change')?.classList.contains('up');
      const m = readChartMetrics();
      const s = readStatsMetrics();
      const hist = byId('historyNote')?.textContent?.trim() || '';

      // Main Hero Glass Card
      const heroH = isStory ? 310 : 210;
      roundRect(ctx, pad, y, W - pad * 2, heroH, 28);
      ctx.fillStyle = 'rgba(24, 28, 35, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(239, 208, 148, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#efd094';
      ctx.font = '700 40px system-ui, sans-serif';
      ctx.fillText(`${coin} / USD  •  ${activeTf}`, pad + 36, y + 66);

      const regime = m['Режим'] || '—';
      const badgeColor = regime === 'BULL' ? '#57d6ae' : regime === 'BEAR' ? '#ff9191' : '#efd094';
      ctx.textAlign = 'right';
      ctx.fillStyle = badgeColor;
      ctx.font = '700 32px ui-monospace, monospace';
      ctx.fillText(regime.toUpperCase(), W - pad - 36, y + 64);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#f4f2ed';
      ctx.font = `700 ${isStory ? 84 : 68}px ui-monospace, monospace`;
      ctx.fillText(price, pad + 36, y + (isStory ? 185 : 155));

      ctx.fillStyle = isUp ? '#57d6ae' : '#ff9191';
      ctx.font = '600 30px ui-monospace, monospace';
      ctx.fillText(change, pad + 36, y + (isStory ? 245 : 192));

      y += heroH + (isStory ? 40 : 28);

      // Metric Cards Grid (2 columns)
      const pairs = [
        ['ADX (14)', m['ADX (14)'] || '—'],
        ['ATR (14)', m['ATR (14)'] || '—'],
        [m['Пробито вверх'] ? 'Пробито вверх' : 'Сопротивление', m['Пробито вверх'] || m['Сопротивление'] || '—'],
        [m['Пробито вниз'] ? 'Пробито вниз' : 'Поддержка', m['Пробито вниз'] || m['Поддержка'] || '—'],
        ['OI, млн $', s['OI, млн $'] || '—'],
        ['Фандинг / час', s['Фандинг / час'] || '—']
      ];

      const colGap = 24;
      const colW = (W - pad * 2 - colGap) / 2;
      const boxH = isStory ? 156 : 114;

      pairs.forEach(([k, v], i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const bx = pad + col * (colW + colGap);
        const by = y + row * (boxH + 20);
        roundRect(ctx, bx, by, colW, boxH, 20);
        ctx.fillStyle = 'rgba(20, 23, 28, 0.92)';
        ctx.fill();
        ctx.strokeStyle = '#30353b';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#afb6c1';
        ctx.font = '500 24px system-ui, sans-serif';
        ctx.fillText(k, bx + 28, by + (isStory ? 54 : 42));

        ctx.fillStyle = '#f4f2ed';
        ctx.font = `700 ${isStory ? 38 : 32}px ui-monospace, monospace`;
        ctx.fillText(v, bx + 28, by + (isStory ? 114 : 88));
      });

      y += 3 * (boxH + 20) + (isStory ? 24 : 12);

      // Delta OI bar if available
      if (hist) {
        roundRect(ctx, pad, y, W - pad * 2, isStory ? 130 : 88, 20);
        ctx.fillStyle = 'rgba(38, 34, 26, 0.85)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(239, 208, 148, 0.35)';
        ctx.stroke();

        ctx.fillStyle = '#efd094';
        ctx.font = '600 24px ui-monospace, monospace';
        ctx.fillText(hist.slice(0, 66), pad + 28, y + (isStory ? 74 : 52));
      }
    } else {
      // ARGUS Top-5 Snapshot
      const sortLabel = byId('sortBy')?.selectedOptions?.[0]?.textContent || 'Топ ARGUS Lite';
      const activeWin = document.querySelector('#windows button[aria-pressed="true"]')?.textContent || '1ч';
      ctx.fillStyle = '#efd094';
      ctx.font = '700 34px system-ui, sans-serif';
      ctx.fillText(`ARGUS LITE  •  ${sortLabel.slice(0, 32)}`, pad, y + 18);
      ctx.fillStyle = '#afb6c1';
      ctx.font = '500 24px ui-monospace, monospace';
      ctx.fillText(`Окно сравнения: ${activeWin}`, pad, y + 54);
      y += isStory ? 96 : 78;

      const cards = [...document.querySelectorAll('#list > button')].slice(0, isStory ? 7 : 5);
      if (!cards.length) {
        roundRect(ctx, pad, y, W - pad * 2, 180, 24);
        ctx.fillStyle = 'rgba(24, 28, 35, 0.9)';
        ctx.fill();
        ctx.fillStyle = '#afb6c1';
        ctx.font = '500 28px system-ui, sans-serif';
        ctx.fillText('Открой вкладку «ARGUS Lite · Топ-100»,', pad + 36, y + 76);
        ctx.fillText('чтобы загрузить рейтинг для карточки.', pad + 36, y + 118);
      } else {
        const rowH = isStory ? 166 : 118;
        cards.forEach((btn, idx) => {
          const title = btn.querySelector('b')?.textContent?.replace(' ↗', '') || `#${idx + 1}`;
          const spans = [...btn.querySelectorAll('span')].map((sp) => {
            const sm = sp.querySelector('small')?.textContent || '';
            const val = sp.textContent.replace(sm, '').trim();
            return { sm, val, cls: sp.className };
          });
          const ry = y + idx * (rowH + 16);
          roundRect(ctx, pad, ry, W - pad * 2, rowH, 20);
          ctx.fillStyle = 'rgba(22, 26, 32, 0.94)';
          ctx.fill();
          ctx.strokeStyle = idx === 0 ? '#aa8959' : '#30353b';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = '#efd094';
          ctx.font = '700 32px ui-monospace, monospace';
          ctx.fillText(title, pad + 28, ry + (isStory ? 54 : 44));

          if (spans[0]) {
            ctx.textAlign = 'right';
            ctx.fillStyle = spans[0].cls === 'down' ? '#ff9191' : spans[0].cls === 'up' ? '#57d6ae' : '#f4f2ed';
            ctx.font = '700 30px ui-monospace, monospace';
            ctx.fillText(`Фандинг ${spans[0].val}`, W - pad - 28, ry + (isStory ? 54 : 44));
            ctx.textAlign = 'left';
          }

          const sub = spans.slice(1, 4).map((x) => `${x.sm}: ${x.val}`).join('   •   ');
          ctx.fillStyle = '#c8ced8';
          ctx.font = '500 22px ui-monospace, monospace';
          ctx.fillText(sub.slice(0, 74), pad + 28, ry + (isStory ? 114 : 90));
        });
      }
    }

    // Bottom Brand Watermark
    const footY = H - (isStory ? 110 : 54);
    ctx.strokeStyle = 'rgba(239, 208, 148, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pad, footY - 40); ctx.lineTo(W - pad, footY - 40); ctx.stroke();

    ctx.fillStyle = '#efd094';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText('@TheHarmony_Systems', pad, footY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#afb6c1';
    ctx.font = '500 23px system-ui, sans-serif';
    ctx.fillText('Алгоритм советует — человек решает', W - pad, footY);
    ctx.textAlign = 'left';
  }

  function openShareModal() {
    cardMode = byId('argus')?.hidden ? 'coin' : 'argus';
    modeCoinBtn.setAttribute('aria-pressed', String(cardMode === 'coin'));
    modeArgusBtn.setAttribute('aria-pressed', String(cardMode === 'argus'));
    modalStatus.textContent = '';
    backdrop.hidden = false;
    renderCard();
  }

  shareBtn.addEventListener('click', openShareModal);
  closeModalBtn.addEventListener('click', () => { backdrop.hidden = true; });
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !backdrop.hidden) backdrop.hidden = true; });

  fmt11Btn.addEventListener('click', () => {
    cardFormat = '1:1';
    fmt11Btn.setAttribute('aria-pressed', 'true');
    fmt916Btn.setAttribute('aria-pressed', 'false');
    renderCard();
  });
  fmt916Btn.addEventListener('click', () => {
    cardFormat = '9:16';
    fmt11Btn.setAttribute('aria-pressed', 'false');
    fmt916Btn.setAttribute('aria-pressed', 'true');
    renderCard();
  });
  modeCoinBtn.addEventListener('click', () => {
    cardMode = 'coin';
    modeCoinBtn.setAttribute('aria-pressed', 'true');
    modeArgusBtn.setAttribute('aria-pressed', 'false');
    renderCard();
  });
  modeArgusBtn.addEventListener('click', () => {
    cardMode = 'argus';
    modeCoinBtn.setAttribute('aria-pressed', 'false');
    modeArgusBtn.setAttribute('aria-pressed', 'true');
    renderCard();
  });

  function downloadPng() {
    const coin = cardMode === 'coin' ? (byId('coin')?.value || 'THS') : 'ARGUS';
    const tag = cardFormat === '9:16' ? 'story' : 'post';
    const a = document.createElement('a');
    a.download = `ths-radar-${coin.toLowerCase()}-${tag}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    modalStatus.textContent = 'PNG сохранён на устройство.';
  }

  dlBtn.addEventListener('click', downloadPng);
  copyBtn.addEventListener('click', () => {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      downloadPng();
      modalStatus.textContent = 'Буфер изображений недоступен в этом браузере — файл скачан.';
      return;
    }
    canvas.toBlob(async (blob) => {
      if (!blob) { downloadPng(); return; }
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        modalStatus.textContent = 'Карточка скопирована в буфер обмена.';
      } catch {
        downloadPng();
        modalStatus.textContent = 'Не удалось скопировать — файл скачан.';
      }
    }, 'image/png');
  });

  // =========================================================
  // 5. TRUST & ECOSYSTEM FOOTER
  // =========================================================
  const trustLinks = [
    ['Главная THS', '../'],
    ['Market Pulse', '../research/market-pulse.html'],
    ['Telegram-канал', 'https://t.me/TheHarmony_Systems'],
    ['TradingView', 'https://www.tradingview.com/u/TheHarmonySystems/'],
    ['Связь @SergeyTHS', 'https://t.me/SergeyTHS']
  ];

  const trustBox = el('section', { class: 'ths-trust', 'aria-label': 'Официальные ссылки The Harmony Systems' }, [
    el('div', { class: 'ths-trust-head' }, [
      el('strong', { text: 'THE HARMONY SYSTEMS · Официальные ресурсы' }),
      el('span', { class: 'ths-trust-tagline', text: 'Алгоритм советует — человек решает' })
    ]),
    el('div', { class: 'ths-trust-links' }, trustLinks.map(([label, href]) => {
      const external = href.startsWith('http');
      return el('a', external ? { href, target: '_blank', rel: 'noopener noreferrer', text: label } : { href, text: label });
    })),
    el('p', {
      class: 'ths-antiscam',
      text: 'Проверка подлинности: мы никогда не пишем первыми в личные сообщения, не берём средства в доверительное управление и не запрашиваем пароли, API-ключи или сид-фразы. Актуальные ссылки публикуются только здесь и в закрепе @TheHarmony_Systems.'
    })
  ]);

  if (footer) footer.before(trustBox);
  else main.append(trustBox);
})();
