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
    for (const c of children) if (c != null) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
    return node;
  };

  const api = window.__THS_RADAR__;
  const aside = document.querySelector('#terminal aside');
  const optionsBox = byId('options');
  const tabs = byId('tabs');
  if (!api || !aside || !tabs) return;

  const { chart, series, L, getState, fmt } = api;

  // =========================================================
  // 1. LOG SCALE TOGGLE + KEYBOARD SHORTCUTS (1-4 TF, L = LOG)
  // =========================================================
  const logKey = 'ths-radar-log-v1';
  let isLog = localStorage.getItem(logKey) === '1';
  const resetBtn = byId('reset');
  const logBtn = el('button', { type: 'button', 'aria-pressed': String(isLog), title: 'Логарифмическая шкала (L)', text: 'Log' });
  if (resetBtn) resetBtn.before(logBtn);

  function applyLogScale() {
    series.priceScale().applyOptions({ mode: isLog ? 1 : 0 });
    logBtn.setAttribute('aria-pressed', String(isLog));
    try { localStorage.setItem(logKey, isLog ? '1' : '0'); } catch {}
  }
  logBtn.addEventListener('click', () => { isLog = !isLog; applyLogScale(); });
  applyLogScale();

  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tfMap = { '1': '15m', '2': '1h', '3': '4h', '4': '1d' };
    if (tfMap[e.key]) {
      const btn = document.querySelector(`#periods button[data-t="${tfMap[e.key]}"]`);
      if (btn) btn.click();
    } else if (e.key === 'l' || e.key === 'L' || e.key === 'д' || e.key === 'Д') {
      isLog = !isLog;
      applyLogScale();
    }
  });

  // =========================================================
  // 2. PRO CHART LAYERS: UNFILLED D-OPENS, PIVOTS (D), VOLATILITY CONE (1σ/2σ)
  // =========================================================
  const proKey = 'ths-radar-pro-layers-v1';
  let proPrefs = { unfilled: false, pivots: false, cone: false };
  try {
    const sv = JSON.parse(localStorage.getItem(proKey));
    if (sv && typeof sv === 'object') proPrefs = { ...proPrefs, ...sv };
  } catch {}
  const savePro = () => { try { localStorage.setItem(proKey, JSON.stringify(proPrefs)); } catch {} };

  const mkProCb = (id, key, label) => {
    const cb = el('input', { type: 'checkbox', id });
    cb.checked = !!proPrefs[key];
    cb.addEventListener('change', () => {
      proPrefs[key] = cb.checked;
      savePro();
      drawProLayers();
    });
    return { cb, wrap: el('label', {}, [cb, label]) };
  };

  const pUnfilled = mkProCb('thsProUnfilled', 'unfilled', 'Незакрытые D-Open');
  const pPivots = mkProCb('thsProPivots', 'pivots', 'Пивоты (D)');
  const pCone = mkProCb('thsProCone', 'cone', 'Конус 1σ / 2σ');

  if (optionsBox) {
    optionsBox.append(
      el('div', { class: 'ths-pro-sep', text: 'Слои Pro (локальный расчёт)' }),
      pUnfilled.wrap,
      pPivots.wrap,
      pCone.wrap
    );
  }

  let proLines = [];
  const coneSeries = {
    u1: chart.addSeries(L.LineSeries, { color: '#efd094', lineWidth: 1, lineStyle: 2, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }),
    d1: chart.addSeries(L.LineSeries, { color: '#efd094', lineWidth: 1, lineStyle: 2, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }),
    u2: chart.addSeries(L.LineSeries, { color: '#ff919188', lineWidth: 1, lineStyle: 3, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }),
    d2: chart.addSeries(L.LineSeries, { color: '#57d6ae88', lineWidth: 1, lineStyle: 3, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false })
  };

  function clearProLines() {
    proLines.forEach((l) => series.removePriceLine(l));
    proLines = [];
  }

  function addProLine(price, title, color, style = 2) {
    if (!Number.isFinite(price) || price <= 0) return;
    proLines.push(series.createPriceLine({ price, title, color, lineWidth: 1, lineStyle: style, axisLabelVisible: true }));
  }

  function drawProLayers() {
    clearProLines();
    Object.values(coneSeries).forEach((s) => s.setData([]));
    const { bars, tf, periods } = getState();
    if (!bars || bars.length < 25) return;
    const closed = bars.slice(0, -1);
    const last = closed.at(-1);
    const step = periods[tf] || 3600;

    // 2a. Unfilled Daily Opens (UTC midnight opens not yet touched by later bars)
    if (proPrefs.unfilled) {
      const opens = [];
      for (let i = 0; i < closed.length - 1; i++) {
        const b = closed[i];
        if (b.time % 86400 !== 0) continue;
        let touched = false;
        for (let j = i + 1; j < bars.length; j++) {
          if (bars[j].low <= b.open && bars[j].high >= b.open) { touched = true; break; }
        }
        if (!touched) opens.push({ price: b.open, dist: Math.abs(b.open - last.close) });
      }
      opens.sort((a, b) => a.dist - b.dist).slice(0, 5).forEach((o) => {
        addProLine(o.price, 'D-Open', '#73baff', 3);
      });
    }

    // 2b. Classic Floor Pivots from yesterday UTC
    if (proPrefs.pivots) {
      const todayUtc = Math.floor(Date.now() / 86400000) * 86400;
      const yBars = closed.filter((b) => b.time >= todayUtc - 86400 && b.time < todayUtc);
      if (yBars.length >= Math.max(1, Math.floor(86400 / step) - 1)) {
        const H = Math.max(...yBars.map((b) => b.high));
        const Lw = Math.min(...yBars.map((b) => b.low));
        const C = yBars.at(-1).close;
        const P = (H + Lw + C) / 3;
        const R1 = 2 * P - Lw, S1 = 2 * P - H;
        const R2 = P + (H - Lw), S2 = P - (H - Lw);
        addProLine(P, 'P', '#efd094', 2);
        addProLine(R1, 'R1', '#ff9191aa', 3);
        addProLine(R2, 'R2', '#ff919166', 3);
        addProLine(S1, 'S1', '#57d6aeaa', 3);
        addProLine(S2, 'S2', '#57d6ae66', 3);
      }
    }

    // 2c. Volatility Cone (1σ / 2σ forward 12 bars from last closed candle)
    if (proPrefs.cone) {
      const win = closed.slice(-31);
      const rets = [];
      for (let i = 1; i < win.length; i++) {
        if (win[i].close > 0 && win[i - 1].close > 0) rets.push(Math.log(win[i].close / win[i - 1].close));
      }
      if (rets.length >= 10) {
        const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
        const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length;
        const sigma = Math.sqrt(variance);
        const u1 = [], d1 = [], u2 = [], d2 = [];
        for (let k = 0; k <= 12; k++) {
          const t = last.time + k * step;
          const s = sigma * Math.sqrt(k);
          u1.push({ time: t, value: last.close * Math.exp(s) });
          d1.push({ time: t, value: last.close * Math.exp(-s) });
          u2.push({ time: t, value: last.close * Math.exp(2 * s) });
          d2.push({ time: t, value: last.close * Math.exp(-2 * s) });
        }
        coneSeries.u1.setData(u1);
        coneSeries.d1.setData(d1);
        coneSeries.u2.setData(u2);
        coneSeries.d2.setData(d2);
      }
    }
  }

  // =========================================================
  // 3. TRADE LINES (ENTRY / SL / BE / TP1 / TP2) ON CHART
  // =========================================================
  let tradeLines = [];
  let tradeLinesShown = false;

  function clearTradeLines() {
    tradeLines.forEach((l) => series.removePriceLine(l));
    tradeLines = [];
    tradeLinesShown = false;
  }

  function drawTradeLinesFromRisk() {
    clearTradeLines();
    let rs = null;
    try { rs = JSON.parse(localStorage.getItem('ths-radar-risk-v1')); } catch {}
    if (!rs) return false;
    const en = Number(rs.entry), st = Number(rs.stop), fee = Math.max(0, Number(rs.feePct) || 0) / 100;
    const isL = rs.side !== 'short';
    if (!(en > 0 && st > 0 && en !== st)) return false;
    const dist = Math.abs(en - st);
    const be = isL ? en * (1 + 2 * fee) : en * (1 - 2 * fee);
    const tp1 = Number(rs.tp1) > 0 ? Number(rs.tp1) : (isL ? en + dist * 1.5 : en - dist * 1.5);
    const tp2 = Number(rs.tp2) > 0 ? Number(rs.tp2) : (isL ? en + dist * 3 : en - dist * 3);

    const add = (price, title, color, style) => {
      tradeLines.push(series.createPriceLine({ price, title, color, lineWidth: 2, lineStyle: style, axisLabelVisible: true }));
    };
    add(en, 'ENTRY', '#efd094', 0);
    add(st, 'SL', '#ff9191', 0);
    add(be, 'BE', '#73baff', 2);
    add(tp1, 'TP1', '#57d6ae', 2);
    add(tp2, 'TP2', '#57d6ae', 0);
    tradeLinesShown = true;
    return true;
  }

  // Inject "Show on chart" & "Hide lines" buttons into the Risk Calculator panel
  const riskWarnEl = document.querySelector('.ths-risk-warn');
  if (riskWarnEl && riskWarnEl.parentElement) {
    const showLinesBtn = el('button', { type: 'button', class: 'ths-btn ths-btn-gold', text: '📍 Показать сделку на графике' });
    const hideLinesBtn = el('button', { type: 'button', class: 'ths-btn', text: '✕ Убрать линии' });
    showLinesBtn.addEventListener('click', () => {
      if (!drawTradeLinesFromRisk()) {
        riskWarnEl.hidden = false;
        riskWarnEl.textContent = 'Сначала укажи цену входа и стоп-лосс (или нажми «Взять цену и ATR с графика»).';
      }
    });
    hideLinesBtn.addEventListener('click', clearTradeLines);
    riskWarnEl.after(el('div', { class: 'ths-calc-chart-row' }, [showLinesBtn, hideLinesBtn]));
  }

  // =========================================================
  // 4. ADR (ХОД ДНЯ), ВОЗРАСТ ФЛЭТА, АНОМАЛЬНЫЕ СВЕЧИ, HH/HL/LH/LL
  // =========================================================
  const adrFill = el('div', { class: 'ths-adr-fill', style: 'width:0%' });
  const adrDl = el('dl');
  const swingTags = el('div', { class: 'ths-swing-tags' });
  const adrCard = el('section', { class: 'ths-p3-card' }, [
    el('h2', { text: 'Ход дня · Флэт · Структура' }),
    el('div', { class: 'ths-adr-bar' }, [adrFill]),
    adrDl,
    swingTags
  ]);
  aside.append(adrCard);

  function updateAdrAndStructure() {
    const { bars, data, tf, periods } = getState();
    if (!bars || bars.length < 25 || !data) return;
    const closed = bars.slice(0, -1);
    const step = periods[tf] || 3600;

    // Group bars by UTC day for real ADR(14)
    const dayMap = new Map();
    for (const b of bars) {
      const dKey = Math.floor(b.time / 86400);
      const cur = dayMap.get(dKey) || { hi: -Infinity, lo: Infinity };
      if (b.high > cur.hi) cur.hi = b.high;
      if (b.low < cur.lo) cur.lo = b.low;
      dayMap.set(dKey, cur);
    }
    const days = [...dayMap.entries()].sort((a, b) => a[0] - b[0]);
    const todayRange = days.length ? (days.at(-1)[1].hi - days.at(-1)[1].lo) : 0;
    const prevDays = days.slice(0, -1).slice(-14);
    let adr = prevDays.length >= 3
      ? prevDays.reduce((s, [, v]) => s + (v.hi - v.lo), 0) / prevDays.length
      : data.atr * Math.sqrt(86400 / step);
    const adrPctUsed = adr > 0 ? Math.min(200, (todayRange / adr) * 100) : 0;
    adrFill.style.width = Math.min(100, adrPctUsed).toFixed(1) + '%';
    adrFill.dataset.hot = String(adrPctUsed >= 85);

    // Flat age: consecutive closed bars inside 20-bar range
    let flatAge = 0;
    for (let i = closed.length - 1; i >= 0; i--) {
      if (closed[i].close >= data.low && closed[i].close <= data.high) flatAge++;
      else break;
    }
    const rangeWidthPct = data.low > 0 ? ((data.high - data.low) / data.low) * 100 : 0;

    // Abnormal candles (> 2x ATR) in last 20 closed bars
    const anomalies = closed.slice(-20).filter((b) => (b.high - b.low) >= data.atr * 2).length;

    const rows = [
      ['Ход дня (ADR)', `${adrPctUsed.toFixed(0)}%${adrPctUsed >= 85 ? ' · риск отката' : ''}`],
      ['Возраст диапазона', `${flatAge} св. (ширина ${rangeWidthPct.toFixed(2)}%)`],
      ['Аномальные св. (>2×ATR)', `${anomalies} из 20`]
    ];
    adrDl.replaceChildren(...rows.map(([k, v]) => el('div', {}, [el('dt', { text: k }), el('dd', { class: 'ths-mono', text: v })])));

    // Causal 5-bar pivots -> HH / HL / LH / LL sequence
    const highs = [], lows = [], seq = [];
    for (let i = 4; i < closed.length; i++) {
      const w = closed.slice(i - 4, i + 1), c = w[2];
      if (w.every((b, j) => j === 2 || c.high > b.high)) {
        const prev = highs.at(-1);
        if (prev != null) seq.push({ label: c.high > prev ? 'HH' : 'LH', up: c.high > prev });
        highs.push(c.high);
      }
      if (w.every((b, j) => j === 2 || c.low < b.low)) {
        const prev = lows.at(-1);
        if (prev != null) seq.push({ label: c.low > prev ? 'HL' : 'LL', up: c.low > prev });
        lows.push(c.low);
      }
    }
    const recent = seq.slice(-5);
    swingTags.replaceChildren(...(recent.length
      ? recent.map((s) => el('span', { class: `ths-swing-tag ${s.up ? 'up' : 'down'}`, text: s.label }))
      : [el('span', { class: 'ths-p2-note', text: 'Недостаточно свингов для HH/HL' })]));
  }

  // =========================================================
  // 5. LOCAL IDEA JOURNAL WITH LIVE AUTO-CHECK (HYPERLIQUID MIDS)
  // =========================================================
  const ideasKey = 'ths-radar-ideas-v1';
  let ideas = [];
  try {
    const sv = JSON.parse(localStorage.getItem(ideasKey));
    if (Array.isArray(sv)) ideas = sv;
  } catch {}
  const saveIdeas = () => { try { localStorage.setItem(ideasKey, JSON.stringify(ideas)); } catch {} };

  const barActions = document.querySelector('.ths-bar-actions');
  const ideasBtn = el('button', { type: 'button', class: 'ths-btn', 'aria-pressed': 'false', text: '📓 Идеи' });
  if (barActions) barActions.append(ideasBtn);

  const ideaNoteInp = el('input', { type: 'text', placeholder: 'Комментарий к идее (например: Sweep SSL + BOS 1H)' });
  const addIdeaBtn = el('button', { type: 'button', class: 'ths-btn ths-btn-gold', text: '+ Из калькулятора' });
  const checkIdeasBtn = el('button', { type: 'button', class: 'ths-btn', text: '↻ Сверить цены' });
  const ideasSummary = el('div', { class: 'ths-ideas-summary' });
  const ideasList = el('div', { class: 'ths-ideas-list' });

  const ideasPanel = el('section', { class: 'ths-panel', hidden: '' }, [
    el('div', { class: 'ths-ideas-head' }, [
      el('h2', { text: '📓 Локальный журнал идей THS' }),
      checkIdeasBtn
    ]),
    ideasSummary,
    el('div', { class: 'ths-ideas-form' }, [ideaNoteInp, addIdeaBtn]),
    ideasList
  ]);
  tabs.before(ideasPanel);

  const stLabels = { open: 'В работе', tp1: 'TP1 ✓', tp2: 'TP2 ✓', sl: 'Стоп ✕' };

  function renderIdeas() {
    const wins = ideas.filter((x) => x.status === 'tp1' || x.status === 'tp2').length;
    const losses = ideas.filter((x) => x.status === 'sl').length;
    const closedCnt = wins + losses;
    const wr = closedCnt ? ((wins / closedCnt) * 100).toFixed(0) + '%' : '—';
    ideasSummary.textContent = `Всего: ${ideas.length} · В работе: ${ideas.filter((x) => x.status === 'open').length} · Профит: ${wins} · Стоп: ${losses} · Winrate: ${wr}`;

    if (!ideas.length) {
      ideasList.replaceChildren(el('p', { class: 'ths-p2-note', text: 'Идей пока нет. Заполни вход и стоп в калькуляторе риска и нажми «+ Из калькулятора».' }));
      return;
    }

    ideasList.replaceChildren(...ideas.map((item) => {
      const delBtn = el('button', { type: 'button', text: 'Удалить' });
      delBtn.addEventListener('click', () => {
        ideas = ideas.filter((x) => x.id !== item.id);
        saveIdeas();
        renderIdeas();
      });
      return el('div', { class: 'ths-idea-item' }, [
        el('div', {}, [
          el('strong', { text: `${item.coin} · ${item.side.toUpperCase()} · Вход $${fmt(item.entry)}` }),
          el('div', { class: 'ths-idea-meta', text: `SL $${fmt(item.stop)} · TP1 $${fmt(item.tp1)} · TP2 $${fmt(item.tp2)} · ${item.created}` }),
          item.note ? el('div', { class: 'ths-p2-note', text: item.note }) : null
        ]),
        el('span', { class: 'ths-idea-badge', 'data-st': item.status, text: stLabels[item.status] || item.status }),
        el('div', { class: 'ths-idea-actions' }, [delBtn])
      ]);
    }));
  }

  async function checkOpenIdeas() {
    const open = ideas.filter((x) => x.status === 'open' || x.status === 'tp1');
    if (!open.length) return;
    try {
      const res = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'allMids' }),
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!res.ok) return;
      const mids = await res.json();
      let changed = false;
      for (const item of open) {
        const px = Number(mids[item.coin]);
        if (!Number.isFinite(px) || px <= 0) continue;
        const isL = item.side === 'long';
        if (isL ? px >= item.tp2 : px <= item.tp2) { item.status = 'tp2'; changed = true; }
        else if (item.status === 'open' && (isL ? px >= item.tp1 : px <= item.tp1)) { item.status = 'tp1'; changed = true; }
        else if (item.status === 'open' && (isL ? px <= item.stop : px >= item.stop)) { item.status = 'sl'; changed = true; }
      }
      if (changed) { saveIdeas(); renderIdeas(); }
    } catch {}
  }

  addIdeaBtn.addEventListener('click', () => {
    let rs = null;
    try { rs = JSON.parse(localStorage.getItem('ths-radar-risk-v1')); } catch {}
    const en = Number(rs?.entry), st = Number(rs?.stop);
    if (!(en > 0 && st > 0 && en !== st)) {
      ideasSummary.textContent = 'Сначала заполни вход и стоп в «🧮 Риск»!';
      return;
    }
    const isL = rs.side !== 'short';
    const dist = Math.abs(en - st);
    const tp1 = Number(rs.tp1) > 0 ? Number(rs.tp1) : (isL ? en + dist * 1.5 : en - dist * 1.5);
    const tp2 = Number(rs.tp2) > 0 ? Number(rs.tp2) : (isL ? en + dist * 3 : en - dist * 3);
    ideas.unshift({
      id: Date.now(),
      coin: getState().coin || byId('coin')?.value || 'BTC',
      side: isL ? 'long' : 'short',
      entry: en,
      stop: st,
      tp1: Number(tp1.toPrecision(6)),
      tp2: Number(tp2.toPrecision(6)),
      note: ideaNoteInp.value.trim(),
      created: new Date().toISOString().slice(5, 16).replace('T', ' ') + ' UTC',
      status: 'open'
    });
    ideas = ideas.slice(0, 50);
    ideaNoteInp.value = '';
    saveIdeas();
    renderIdeas();
    checkOpenIdeas();
  });

  checkIdeasBtn.addEventListener('click', checkOpenIdeas);
  ideasBtn.addEventListener('click', () => {
    const open = ideasPanel.hidden;
    ideasPanel.hidden = !open;
    ideasBtn.setAttribute('aria-pressed', String(open));
    if (open) { renderIdeas(); checkOpenIdeas(); }
  });

  // Re-run pro layers & ADR/structure whenever app.js paints candles
  window.addEventListener('ths:painted', () => {
    drawProLayers();
    updateAdrAndStructure();
    if (tradeLinesShown) drawTradeLinesFromRisk();
  });

  // Initial pass if candles already loaded
  drawProLayers();
  updateAdrAndStructure();
  renderIdeas();
})();
