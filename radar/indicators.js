/* THS RADAR LITE — indicators.js (v3.1.3 — ALL 5 FREE THS INDICATORS LIVE + ?ind= AUTO-ENABLE)
   3rd Sidebar Tab "Индик." with working toggles + live chart overlays + HUDs:
   1. Turtle X Terminal v7.2.2 [THS]
   2. Apex Core v3.7.4 [THS]
   3. Apex Execution Framework v1.2.5 [THS]
   4. Smart Flow [THS] v1.7.4
   5. Harmony Trinity HMS v2.4.19
   Default: ALL OFF (zero overhead until toggled on).
*/
(() => {
  'use strict';
  const api = window.__THS_RADAR__;
  if (!api || !api.chart) return;

  const { chart, getState } = api;
  const LWC = window.LightweightCharts;
  if (!LWC) return;

  const STORE_KEY = 'ths_ind_v3_state';
  let state = { turtle: false, apexCore: false, apexExec: false, smartFlow: false, trinity: false };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    Object.keys(state).forEach((k) => {
      if (typeof saved[k] === 'boolean') state[k] = saved[k];
    });
  } catch {}
  // v3.1.3: Auto-enable exact THS indicators from ?ind=trinity,smartFlow (ARGUS PRO deep-link)
  try {
    const indParam = new URLSearchParams(window.location.search).get('ind');
    if (indParam) {
      const requested = indParam.split(',').map((s) => s.trim()).filter((k) => Object.prototype.hasOwnProperty.call(state, k));
      if (requested.length) {
        Object.keys(state).forEach((k) => { state[k] = false; });
        requested.forEach((k) => { state[k] = true; });
        try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {}
      }
    }
  } catch {}
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {}
  }

  function el(tag, attrs = {}, children = []) {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else n.setAttribute(k, v === true ? '' : String(v));
    });
    (Array.isArray(children) ? children : [children]).forEach((c) => {
      if (c != null && c !== false) n.append(c);
    });
    return n;
  }

  function fmtPx(x) {
    if (!Number.isFinite(x)) return '—';
    const ax = Math.abs(x);
    if (ax >= 1000) return x.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
    if (ax >= 10) return x.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    if (ax >= 1) return x.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
    return x.toLocaleString('ru-RU', { maximumFractionDigits: 5 });
  }

  // =========================================================
  // MATH HELPERS (PINE SCRIPT v6 EQUIVALENTS)
  // =========================================================
  function calcEMA(vals, len) {
    const out = new Array(vals.length).fill(NaN);
    if (vals.length < len) return out;
    const k = 2 / (len + 1);
    let sum = 0;
    for (let i = 0; i < len; i++) sum += vals[i];
    out[len - 1] = sum / len;
    for (let i = len; i < vals.length; i++) out[i] = vals[i] * k + out[i - 1] * (1 - k);
    return out;
  }

  function calcSMA(vals, len) {
    const out = new Array(vals.length).fill(NaN);
    let sum = 0, cnt = 0;
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      if (Number.isFinite(v)) { sum += v; cnt++; }
      if (i >= len) {
        const old = vals[i - len];
        if (Number.isFinite(old)) { sum -= old; cnt--; }
      }
      if (i >= len - 1 && cnt === len) out[i] = sum / len;
    }
    return out;
  }

  function calcRMA(vals, len) {
    const out = new Array(vals.length).fill(NaN);
    let seed = 0, cnt = 0, started = false;
    for (let i = 0; i < vals.length; i++) {
      const v = Number.isFinite(vals[i]) ? vals[i] : 0;
      if (!started) {
        seed += v; cnt++;
        if (cnt === len) { out[i] = seed / len; started = true; }
      } else {
        out[i] = (out[i - 1] * (len - 1) + v) / len;
      }
    }
    return out;
  }

  function calcTR(bars) {
    const out = new Array(bars.length).fill(0);
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      if (i === 0) out[i] = b.high - b.low;
      else {
        const pc = bars[i - 1].close;
        out[i] = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
      }
    }
    return out;
  }

  function calcDMI(bars, len = 14) {
    const n = bars.length;
    const tr = calcTR(bars);
    const pdm = new Array(n).fill(0);
    const mdm = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
      const up = bars[i].high - bars[i - 1].high;
      const dn = bars[i - 1].low - bars[i].low;
      pdm[i] = up > dn && up > 0 ? up : 0;
      mdm[i] = dn > up && dn > 0 ? dn : 0;
    }
    const trS = calcRMA(tr, len);
    const pS = calcRMA(pdm, len);
    const mS = calcRMA(mdm, len);
    const dx = new Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(trS[i]) || trS[i] <= 0) continue;
      const pdi = (pS[i] / trS[i]) * 100;
      const mdi = (mS[i] / trS[i]) * 100;
      const denom = pdi + mdi;
      dx[i] = denom > 0 ? (Math.abs(pdi - mdi) / denom) * 100 : 0;
    }
    return { adxSma: calcSMA(dx, len), adxRma: calcRMA(dx, len), tr };
  }

  function calcRSI(closes, len = 14) {
    const n = closes.length;
    const gains = new Array(n).fill(0);
    const losses = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
      const d = closes[i] - closes[i - 1];
      if (d > 0) gains[i] = d; else losses[i] = -d;
    }
    const gR = calcRMA(gains, len);
    const lR = calcRMA(losses, len);
    return closes.map((_, i) => {
      if (!Number.isFinite(gR[i]) || !Number.isFinite(lR[i])) return NaN;
      if (lR[i] === 0) return 100;
      return 100 - 100 / (1 + gR[i] / lR[i]);
    });
  }

  function highestPrev(bars, len, field = 'high') {
    const out = new Array(bars.length).fill(NaN);
    for (let i = len; i < bars.length; i++) {
      let mx = -Infinity;
      for (let j = i - len; j < i; j++) if (bars[j][field] > mx) mx = bars[j][field];
      out[i] = mx;
    }
    return out;
  }

  function lowestPrev(bars, len, field = 'low') {
    const out = new Array(bars.length).fill(NaN);
    for (let i = len; i < bars.length; i++) {
      let mn = Infinity;
      for (let j = i - len; j < i; j++) if (bars[j][field] < mn) mn = bars[j][field];
      out[i] = mn;
    }
    return out;
  }

  // Smooth Gaussian-like triple EMA ribbon approximation (Harmony Trinity TS4)
  function calcGaussApprox(vals, len = 64) {
    const e1 = calcEMA(vals, Math.max(5, Math.round(len / 3)));
    const e2 = calcEMA(e1.map((v) => (Number.isFinite(v) ? v : vals[0])), Math.max(5, Math.round(len / 3)));
    return calcEMA(e2.map((v) => (Number.isFinite(v) ? v : vals[0])), Math.max(5, Math.round(len / 3)));
  }

  // =========================================================
  // SAFE SERIES & MARKERS REGISTRY
  // =========================================================
  const registry = {
    turtle: { series: [], plugin: null },
    apexCore: { series: [], plugin: null },
    apexExec: { series: [], plugin: null },
    smartFlow: { series: [], plugin: null },
    trinity: { series: [], plugin: null }
  };

  function addLineSeries(opts) {
    if (typeof chart.addLineSeries === 'function') return chart.addLineSeries(opts);
    return chart.addSeries(LWC.LineSeries, opts);
  }

  function clearKey(key) {
    const r = registry[key];
    while (r.series.length) {
      try { chart.removeSeries(r.series.pop()); } catch {}
    }
    if (r.plugin) {
      try { r.plugin.setMarkers([]); } catch {}
      r.plugin = null;
    }
    if (collectedMarkers[key]) collectedMarkers[key] = [];
  }

  // v3.1.2: Attach all 5 indicator markers directly to the main candlestick series (api.series)
  // via a dedicated markers plugin so arrows sit tightly on candle wicks without wiping app.js markers.
  let mainMarkersPlugin = null;
  const collectedMarkers = { turtle: [], apexCore: [], apexExec: [], smartFlow: [], trinity: [] };

  function flushCandleMarkers() {
    const all = [
      ...collectedMarkers.turtle,
      ...collectedMarkers.apexCore,
      ...collectedMarkers.apexExec,
      ...collectedMarkers.smartFlow,
      ...collectedMarkers.trinity
    ].sort((a, b) => a.time - b.time);
    const candleSeries = api.series;
    if (!candleSeries) return;
    if (typeof LWC.createSeriesMarkers === 'function') {
      try {
        if (!mainMarkersPlugin) mainMarkersPlugin = LWC.createSeriesMarkers(candleSeries, all);
        else mainMarkersPlugin.setMarkers(all);
      } catch {}
    }
  }

  function setMarkersOn(key, _targetSeries, markers) {
    collectedMarkers[key] = Array.isArray(markers) ? markers : [];
  }

  function setHud(hudEl, rows) {
    if (!hudEl) return;
    hudEl.replaceChildren(
      el('div', { class: 'u2-ind-hud-grid' }, rows.map(([k, v, cls]) =>
        el('div', { class: 'u2-ind-kv' }, [
          el('span', { text: k }),
          el('strong', { class: cls || '', text: v })
        ])
      ))
    );
  }

  function setHudNote(hudEl, txt) {
    if (hudEl) hudEl.replaceChildren(el('div', { class: 'u2-ind-note', text: txt }));
  }

  const huds = {};

  // =========================================================
  // 1. TURTLE X TERMINAL v7.2.2
  // =========================================================
  function renderTurtleX(bars) {
    clearKey('turtle');
    if (!state.turtle) return setHudNote(huds.turtle, 'Выключен — график не нагружается.');
    if (!bars || bars.length < 45) return setHudNote(huds.turtle, 'Недостаточно свечей.');

    const n = bars.length;
    const closes = bars.map((b) => b.close);
    const vols = bars.map((b) => Number(b.volume) || 0);
    const { adxSma, tr } = calcDMI(bars, 14);
    const atr = calcRMA(tr, 14);
    const atr20 = calcSMA(atr, 20);
    const v20 = calcSMA(vols, 20);
    const ema50 = calcEMA(closes, 50);
    const chHi = highestPrev(bars, 30, 'high');
    const chLo = lowestPrev(bars, 30, 'low');
    const boHi = highestPrev(bars, 8, 'high');
    const boLo = lowestPrev(bars, 8, 'low');

    const hiD = [], loD = [], midD = [], markers = [];
    let pos = 0, stop = NaN, lastBar = -99;

    for (let i = 32; i < n; i++) {
      const b = bars[i];
      if (Number.isFinite(chHi[i])) hiD.push({ time: b.time, value: chHi[i] });
      if (Number.isFinite(chLo[i])) loD.push({ time: b.time, value: chLo[i] });
      if (Number.isFinite(chHi[i]) && Number.isFinite(chLo[i])) midD.push({ time: b.time, value: (chHi[i] + chLo[i]) / 2 });
      if (!Number.isFinite(atr[i]) || !Number.isFinite(boHi[i])) continue;

      const buf = Math.max(atr[i] * 0.02, b.close * 0.0001);
      const boUp = b.close > boHi[i] + buf && b.high > boHi[i] + buf && bars[i - 1].close <= boHi[i];
      const boDn = b.close < boLo[i] - buf && b.low < boLo[i] - buf && bars[i - 1].close >= boLo[i];
      const bd = Math.abs(b.close - b.open);
      const rng = Math.max(b.high - b.low, 1e-12);
      const uw = b.high - Math.max(b.open, b.close);
      const lw = Math.min(b.open, b.close) - b.low;
      const ql = bd > atr[i] * 0.2 && b.close > b.open && b.close > b.high - rng * 0.3;
      const qs = bd > atr[i] * 0.2 && b.close < b.open && b.close < b.low + rng * 0.3;
      const vOk = !Number.isFinite(v20[i]) || v20[i] <= 0 || vols[i] > v20[i] * 1.1;
      const aOk = !Number.isFinite(atr20[i]) || atr20[i] <= 0 || atr[i] > atr20[i] * 0.7;
      const adx = adxSma[i] || 0;
      const htfL = !Number.isFinite(ema50[i]) || b.close >= ema50[i];
      const htfS = !Number.isFinite(ema50[i]) || b.close <= ema50[i];
      const score = Math.round(Math.min(100, (adx >= 22 ? 32 : 16) + (vOk ? 24 : 8) + (aOk ? 20 : 8) + ((boUp && htfL) || (boDn && htfS) ? 24 : 10)));

      if (pos === 1) {
        const tl = Math.min(bars[i - 2].low, bars[i - 1].low, b.low);
        if (tl > stop) stop = tl;
        if (b.close < stop) { pos = 0; markers.push({ time: b.time, position: 'aboveBar', color: '#F5B041', shape: 'circle', text: '✕' }); }
      } else if (pos === -1) {
        const th = Math.max(bars[i - 2].high, bars[i - 1].high, b.high);
        if (th < stop) stop = th;
        if (b.close > stop) { pos = 0; markers.push({ time: b.time, position: 'belowBar', color: '#F5B041', shape: 'circle', text: '✕' }); }
      }

      if (pos === 0 && i - lastBar >= 4) {
        if (boUp && ql && vOk && aOk && htfL) { pos = 1; stop = b.close - atr[i] * 1.8; lastBar = i; markers.push({ time: b.time, position: 'belowBar', color: '#00E5B0', shape: 'arrowUp', text: `L ${score}` }); }
        else if (boDn && qs && vOk && aOk && htfS) { pos = -1; stop = b.close + atr[i] * 1.8; lastBar = i; markers.push({ time: b.time, position: 'aboveBar', color: '#FF3366', shape: 'arrowDown', text: `S ${score}` }); }
      }
      if (i > n - 60 && b.high > boHi[i] && uw > bd * 1.2 && b.close < b.high - rng * 0.35) {
        markers.push({ time: b.time, position: 'aboveBar', color: 'rgba(255,82,99,0.75)', shape: 'square', text: 'SW' });
      } else if (i > n - 60 && b.low < boLo[i] && lw > bd * 1.2 && b.close > b.low + rng * 0.35) {
        markers.push({ time: b.time, position: 'belowBar', color: 'rgba(0,229,176,0.75)', shape: 'square', text: 'SW' });
      }
    }

    const sHi = addLineSeries({ color: 'rgba(0,229,176,0.52)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    const sLo = addLineSeries({ color: 'rgba(255,51,102,0.52)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    const sMid = addLineSeries({ color: 'rgba(148,163,184,0.35)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
    sHi.setData(hiD); sLo.setData(loD); sMid.setData(midD);
    registry.turtle.series.push(sHi, sLo, sMid);
    setMarkersOn('turtle', sMid, markers.slice(-34));

    const last = bars[n - 1], lAdx = adxSma[n - 1] || 0;
    const bias = last.close >= (ema50[n - 1] || last.close) ? 'BULL' : 'BEAR';
    setHud(huds.turtle, [
      ['РЕЖИМ', `${lAdx >= 22 ? 'TREND' : lAdx < 16 ? 'CHANNEL' : 'WAIT'} (${lAdx.toFixed(1)})`],
      ['EMA50 BIAS', bias, bias === 'BULL' ? 'up' : 'down'],
      ['ПОЗИЦИЯ', pos === 1 ? 'LONG · 1×' : pos === -1 ? 'SHORT · 1×' : 'FLAT', pos === 1 ? 'up' : pos === -1 ? 'down' : ''],
      ['АКТ. СТОП', pos !== 0 && Number.isFinite(stop) ? fmtPx(stop) : '—']
    ]);
  }

  // =========================================================
  // 2. APEX CORE v3.7.4
  // =========================================================
  function renderApexCore(bars) {
    clearKey('apexCore');
    if (!state.apexCore) return setHudNote(huds.apexCore, 'Выключен — график не нагружается.');
    if (!bars || bars.length < 55) return setHudNote(huds.apexCore, 'Недостаточно свечей.');

    const n = bars.length;
    const closes = bars.map((b) => b.close);
    const vols = bars.map((b) => Number(b.volume) || 0);
    const { adxRma, tr } = calcDMI(bars, 14);
    const atr = calcRMA(tr, 14);
    const atrSma = calcSMA(atr, 50);
    const ema20 = calcEMA(closes, 20);
    const ema50 = calcEMA(closes, 50);
    const volSma = calcSMA(vols, 20);
    const rsi = calcRSI(closes, 14);
    const hi20 = highestPrev(bars, 20, 'high');
    const lo20 = lowestPrev(bars, 20, 'low');

    const e20D = [], e50D = [], markers = [];
    let lastBar = -99, lastReg = 'CHOP', lastConf = 40;

    for (let i = 20; i < n; i++) {
      const b = bars[i];
      if (Number.isFinite(ema20[i])) e20D.push({ time: b.time, value: ema20[i] });
      if (Number.isFinite(ema50[i])) e50D.push({ time: b.time, value: ema50[i] });
      if (i < 52 || !Number.isFinite(atr[i]) || !Number.isFinite(ema50[i])) continue;

      const adx = adxRma[i] || 0, adxP = adxRma[i - 1] || adx;
      const ratio = atrSma[i] > 0 ? atr[i] / atrSma[i] : 1;
      let isTrend = false;
      if (adx > 23 && adx >= adxP) { lastReg = 'TREND'; lastConf = Math.round(Math.min(100, adx * 1.5)); isTrend = true; }
      else if (adx < 18 && ratio > 0.8) { lastReg = 'CHANNEL'; lastConf = 60; }
      else if (ratio > 1.3) { lastReg = 'EXPANSION'; lastConf = 75; }
      else { lastReg = 'CHOP'; lastConf = 40; }

      const rng = Math.max(b.high - b.low, 1e-12);
      const vOk = !Number.isFinite(volSma[i]) || volSma[i] <= 0 || vols[i] > volSma[i] * 1.2;
      if (i - lastBar >= 4 && isTrend && rng > atr[i] * 1.2 && vOk) {
        if (ema20[i] > ema50[i] && b.close > hi20[i] && b.close > b.open && b.close > b.high - rng * 0.3) {
          lastBar = i; markers.push({ time: b.time, position: 'belowBar', color: '#00E5B0', shape: 'arrowUp', text: `AC ${lastConf}%` });
        } else if (ema20[i] < ema50[i] && b.close < lo20[i] && b.close < b.open && b.close < b.low + rng * 0.3) {
          lastBar = i; markers.push({ time: b.time, position: 'aboveBar', color: '#FF3366', shape: 'arrowDown', text: `AC ${lastConf}%` });
        }
      }
    }

    const s50 = addLineSeries({ color: 'rgba(212,175,106,0.78)', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    const s20 = addLineSeries({ color: 'rgba(56,189,248,0.58)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
    s50.setData(e50D); s20.setData(e20D);
    registry.apexCore.series.push(s50, s20);
    setMarkersOn('apexCore', s50, markers.slice(-30));

    const last = bars[n - 1], lBias = ema20[n - 1] >= ema50[n - 1] ? 'BULL' : 'BEAR';
    const sl = lBias === 'BULL' ? last.close - (atr[n - 1] || 0) * 1.5 : last.close + (atr[n - 1] || 0) * 1.5;
    setHud(huds.apexCore, [
      ['РЕЖИМ', `${lastReg} · ${lastConf}%`],
      ['EMA BIAS', lBias, lBias === 'BULL' ? 'up' : 'down'],
      ['ADX / RSI', `${(adxRma[n - 1] || 0).toFixed(1)} / ${(rsi[n - 1] || 50).toFixed(0)}`],
      ['ОРИЕНТИР SL', fmtPx(sl)]
    ]);
  }

  // =========================================================
  // 3. APEX EXECUTION FRAMEWORK v1.2.5
  // =========================================================
  function renderApexExec(bars) {
    clearKey('apexExec');
    if (!state.apexExec) return setHudNote(huds.apexExec, 'Выключен — график не нагружается.');
    if (!bars || bars.length < 55) return setHudNote(huds.apexExec, 'Недостаточно свечей.');

    const n = bars.length;
    const closes = bars.map((b) => b.close);
    const vols = bars.map((b) => Number(b.volume) || 0);
    const { adxRma, tr } = calcDMI(bars, 14);
    const atr = calcRMA(tr, 14);
    const atr50 = calcSMA(atr, 50);
    const ema50 = calcEMA(closes, 50);
    const vol20 = calcSMA(vols, 20);
    const hi20 = highestPrev(bars, 20, 'high');
    const lo20 = lowestPrev(bars, 20, 'low');

    const hiD = [], loD = [], trailD = [], markers = [];
    let pos = 0, trailSl = NaN, lastBar = -99, lastReg = 'WAIT';

    for (let i = 52; i < n; i++) {
      const b = bars[i];
      if (Number.isFinite(hi20[i])) hiD.push({ time: b.time, value: hi20[i] });
      if (Number.isFinite(lo20[i])) loD.push({ time: b.time, value: lo20[i] });
      const ratio = atr50[i] > 0 ? atr[i] / atr50[i] : 1;
      const adx = adxRma[i] || 0;
      const comp = ratio < 0.6;
      lastReg = comp ? 'COMPRESS' : adx >= 23 ? 'TREND' : adx <= 18 ? 'CHANNEL' : 'WAIT';

      const bd = Math.abs(b.close - b.open);
      const uw = b.high - Math.max(b.open, b.close);
      const lw = Math.min(b.open, b.close) - b.low;
      const vImb = vol20[i] > 0 && vols[i] > vol20[i] * 1.2;
      const wickL = lw > bd * 1.5;
      const wickS = uw > bd * 1.5;

      if (pos === 1) {
        const cand = b.close - atr[i] * 1.8;
        if (cand > trailSl) trailSl = cand;
        trailD.push({ time: b.time, value: trailSl });
        if (b.close < trailSl) { pos = 0; trailSl = NaN; markers.push({ time: b.time, position: 'aboveBar', color: '#F5B942', shape: 'circle', text: 'EX' }); }
      } else if (pos === -1) {
        const cand = b.close + atr[i] * 1.8;
        if (cand < trailSl) trailSl = cand;
        trailD.push({ time: b.time, value: trailSl });
        if (b.close > trailSl) { pos = 0; trailSl = NaN; markers.push({ time: b.time, position: 'belowBar', color: '#F5B942', shape: 'circle', text: 'EX' }); }
      }

      if (pos === 0 && i - lastBar >= 5) {
        if (b.close > hi20[i] && b.close > ema50[i] && (vImb || wickL)) {
          pos = 1; trailSl = b.close - atr[i] * 1.8; lastBar = i;
          markers.push({ time: b.time, position: 'belowBar', color: '#38BDF8', shape: 'arrowUp', text: 'AE L' });
        } else if (b.close < lo20[i] && b.close < ema50[i] && (vImb || wickS)) {
          pos = -1; trailSl = b.close + atr[i] * 1.8; lastBar = i;
          markers.push({ time: b.time, position: 'aboveBar', color: '#FF1482', shape: 'arrowDown', text: 'AE S' });
        }
      }
    }

    const sHi = addLineSeries({ color: 'rgba(56,189,248,0.42)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
    const sLo = addLineSeries({ color: 'rgba(255,20,130,0.42)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
    const sTr = addLineSeries({ color: 'rgba(245,185,66,0.8)', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    sHi.setData(hiD); sLo.setData(loD);
    if (trailD.length) sTr.setData(trailD.slice(-60));
    registry.apexExec.series.push(sHi, sLo, sTr);
    setMarkersOn('apexExec', sHi, markers.slice(-28));

    const last = bars[n - 1];
    const ratio = atr50[n - 1] > 0 ? atr[n - 1] / atr50[n - 1] : 1;
    const bias = last.close >= (ema50[n - 1] || last.close) ? 'LONG BIAS' : 'SHORT BIAS';
    setHud(huds.apexExec, [
      ['РЕЖИМ', lastReg],
      ['EXEC BIAS', bias, last.close >= ema50[n - 1] ? 'up' : 'down'],
      ['ВОЛАТИЛЬН.', `${ratio.toFixed(2)}× ATR50`],
      ['TRAIL SL', pos !== 0 && Number.isFinite(trailSl) ? fmtPx(trailSl) : '—']
    ]);
  }

  // =========================================================
  // 4. SMART FLOW [THS] v1.7.4
  // =========================================================
  function renderSmartFlow(bars) {
    clearKey('smartFlow');
    if (!state.smartFlow) return setHudNote(huds.smartFlow, 'Выключен — график не нагружается.');
    if (!bars || bars.length < 40) return setHudNote(huds.smartFlow, 'Недостаточно свечей.');

    const n = bars.length;
    const vols = bars.map((b) => Number(b.volume) || 0);
    const atr = calcRMA(calcTR(bars), 14);
    const vEma = calcEMA(vols, 20);
    const hi20 = highestPrev(bars, 20, 'high');
    const lo20 = lowestPrev(bars, 20, 'low');

    // PD Array range over last 80 bars
    const win = bars.slice(-80);
    const rHi = Math.max(...win.map((b) => b.high));
    const rLo = Math.min(...win.map((b) => b.low));
    const pdEq = (rHi + rLo) / 2;
    const pdDisc = rLo + (rHi - rLo) * 0.382;
    const pdPrem = rHi - (rHi - rLo) * 0.382;

    const eqD = [], discD = [], premD = [], markers = [];
    let lastTrap = -99, traps = 0, anomalies = 0;

    for (let i = Math.max(22, n - 120); i < n; i++) {
      const b = bars[i];
      eqD.push({ time: b.time, value: pdEq });
      discD.push({ time: b.time, value: pdDisc });
      premD.push({ time: b.time, value: pdPrem });
      if (!Number.isFinite(atr[i]) || !Number.isFinite(hi20[i])) continue;

      const anom = vEma[i] > 0 && vols[i] >= vEma[i] * 1.5;
      if (anom) anomalies++;

      const bullTrap = b.high > hi20[i] + atr[i] * 0.2 && b.close < hi20[i];
      const bearTrap = b.low < lo20[i] - atr[i] * 0.2 && b.close > lo20[i];
      if (i - lastTrap >= 8) {
        if (bullTrap) {
          lastTrap = i; traps++;
          markers.push({ time: b.time, position: 'aboveBar', color: '#FF5263', shape: 'arrowDown', text: anom ? 'TRAP⚡' : 'TRAP' });
        } else if (bearTrap) {
          lastTrap = i; traps++;
          markers.push({ time: b.time, position: 'belowBar', color: '#00D99A', shape: 'arrowUp', text: anom ? 'TRAP⚡' : 'TRAP' });
        }
      }
    }

    const sEq = addLineSeries({ color: 'rgba(212,175,106,0.65)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
    const sPr = addLineSeries({ color: 'rgba(255,82,99,0.45)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    const sDi = addLineSeries({ color: 'rgba(0,217,154,0.45)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    sEq.setData(eqD); sPr.setData(premD); sDi.setData(discD);
    registry.smartFlow.series.push(sEq, sPr, sDi);
    setMarkersOn('smartFlow', sEq, markers.slice(-26));

    const last = bars[n - 1];
    const zone = last.close > pdPrem ? 'PREMIUM' : last.close < pdDisc ? 'DISCOUNT' : 'EQUILIBRIUM';
    setHud(huds.smartFlow, [
      ['PD ЗОНА', zone, zone === 'DISCOUNT' ? 'up' : zone === 'PREMIUM' ? 'down' : ''],
      ['EQUILIBRIUM', fmtPx(pdEq)],
      ['АНОМ. ОБЪЁМ', `${anomalies} баров`],
      ['ЛОВУШКИ', `${traps} (окно 120)`]
    ]);
  }

  // =========================================================
  // 5. HARMONY TRINITY HMS v2.4.19
  // =========================================================
  function renderTrinity(bars) {
    clearKey('trinity');
    if (!state.trinity) return setHudNote(huds.trinity, 'Выключен — график не нагружается.');
    if (!bars || bars.length < 60) return setHudNote(huds.trinity, 'Недостаточно свечей.');

    const n = bars.length;
    const closes = bars.map((b) => b.close);
    const vols = bars.map((b) => Number(b.volume) || 0);
    const atr = calcRMA(calcTR(bars), 14);
    const vSma = calcSMA(vols, 20);
    const ema200 = calcEMA(closes, Math.min(200, Math.max(50, n - 5)));
    const gauss = calcGaussApprox(closes, 60);
    const hi20 = highestPrev(bars, 20, 'high');
    const lo20 = lowestPrev(bars, 20, 'low');

    const gD = [], e200D = [], markers = [];
    let lastTs = -99, sigCount = 0;

    for (let i = 25; i < n; i++) {
      const b = bars[i];
      if (Number.isFinite(gauss[i])) gD.push({ time: b.time, value: gauss[i] });
      if (Number.isFinite(ema200[i])) e200D.push({ time: b.time, value: ema200[i] });
      if (!Number.isFinite(atr[i]) || !Number.isFinite(vSma[i])) continue;

      const rng = Math.max(b.high - b.low, 1e-12);
      const bd = Math.abs(b.close - b.open);
      const uw = b.high - Math.max(b.open, b.close);
      const lw = Math.min(b.open, b.close) - b.low;

      // TS2: 20-bar sweep + 2.0x volume spike + displacement
      const vSpike = vSma[i] > 0 && vols[i] >= vSma[i] * 2.0;
      const disp = bd >= atr[i] * 0.5;
      const ts2L = vSpike && disp && b.low < lo20[i] - atr[i] * 0.3 && b.close > lo20[i];
      const ts2S = vSpike && disp && b.high > hi20[i] + atr[i] * 0.3 && b.close < hi20[i];

      // TS1: rejection wick + 1.5x volume
      const v15 = vSma[i] > 0 && vols[i] >= vSma[i] * 1.5;
      const ts1L = v15 && lw >= atr[i] * 0.25 && b.close > b.open && b.close > b.high - rng * 0.4;
      const ts1S = v15 && uw >= atr[i] * 0.25 && b.close < b.open && b.close < b.low + rng * 0.4;

      if (i - lastTs >= 5) {
        if (ts2L) { lastTs = i; sigCount++; markers.push({ time: b.time, position: 'belowBar', color: '#00E676', shape: 'arrowUp', text: 'TS2' }); }
        else if (ts2S) { lastTs = i; sigCount++; markers.push({ time: b.time, position: 'aboveBar', color: '#FF1482', shape: 'arrowDown', text: 'TS2' }); }
        else if (ts1L) { lastTs = i; sigCount++; markers.push({ time: b.time, position: 'belowBar', color: '#00E5B0', shape: 'arrowUp', text: 'TS1' }); }
        else if (ts1S) { lastTs = i; sigCount++; markers.push({ time: b.time, position: 'aboveBar', color: '#FF3366', shape: 'arrowDown', text: 'TS1' }); }
      }
    }

    const sG = addLineSeries({ color: 'rgba(168,85,247,0.82)', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    const sE = addLineSeries({ color: 'rgba(245,176,65,0.58)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
    sG.setData(gD); sE.setData(e200D);
    registry.trinity.series.push(sG, sE);
    setMarkersOn('trinity', sG, markers.slice(-30));

    const last = bars[n - 1];
    const gUp = gauss[n - 1] >= (gauss[n - 5] || gauss[n - 1]);
    const eBias = last.close >= (ema200[n - 1] || last.close) ? 'BULL' : 'BEAR';
    setHud(huds.trinity, [
      ['GAUSS ЛЕНТА', gUp ? 'UP ▲' : 'DOWN ▼', gUp ? 'up' : 'down'],
      ['EMA200 BIAS', eBias, eBias === 'BULL' ? 'up' : 'down'],
      ['СИГНАЛЫ TS1/2', `${sigCount} на граф.`],
      ['R:R МОДЕЛЬ', '1 : 2.0']
    ]);
  }

  function refreshAll() {
    const bars = getState()?.bars || [];
    renderTurtleX(bars);
    renderApexCore(bars);
    renderApexExec(bars);
    renderSmartFlow(bars);
    renderTrinity(bars);
    flushCandleMarkers();
    updateBadge();
  }

  // =========================================================
  // MOUNT 3RD TAB "Индик." WITH ALL 5 LIVE CARDS
  // =========================================================
  function mountWhenReady() {
    if (document.getElementById('u2TabInd')) return true;
    const tabBar = document.querySelector('.u2-aside-tabs');
    const aside = document.querySelector('#terminal aside');
    if (!tabBar || !aside) return false;

    const badgeEl = el('span', { class: 'u2-tab-badge', text: '0/5' });
    const tabInd = el('button', { type: 'button', class: 'u2-aside-tab', role: 'tab', 'aria-selected': 'false', id: 'u2TabInd' }, [
      el('span', { text: 'Индик.' }),
      badgeEl
    ]);
    const collapseBtn = tabBar.querySelector('button:last-child');
    if (collapseBtn && collapseBtn !== tabBar.firstElementChild) tabBar.insertBefore(tabInd, collapseBtn);
    else tabBar.append(tabInd);

    window.__THS_IND_UPDATE_BADGE__ = () => {
      const active = Object.values(state).filter(Boolean).length;
      badgeEl.textContent = `${active}/5`;
    };

    const defs = [
      { key: 'turtle', title: 'Turtle X Terminal', ver: 'v7.2.2', desc: 'Канал 30, пробой 8, ADX-режим, EMA50 bias, метки L/S и sweep.' },
      { key: 'apexCore', title: 'Apex Core', ver: 'v3.7.4', desc: 'EMA20/50, режимы TREND/CHANNEL/EXPANSION/CHOP, сигналы пробоя и SL.' },
      { key: 'apexExec', title: 'Apex Execution Framework', ver: 'v1.2.5', desc: 'Пробой 20, сжатие ATR50, фитиль-отбой, трейлинг-стоп 1.8×ATR.' },
      { key: 'smartFlow', title: 'Smart Flow [THS]', ver: 'v1.7.4', desc: 'Octopus Volume Engine, PD-зоны 0.618 и метки ловушек TRAP.' },
      { key: 'trinity', title: 'Harmony Trinity HMS', ver: 'v2.4.19', desc: 'Gauss-лента, EMA200 фильтр и сигналы TS1/TS2 на объёмных спайках.' }
    ];

    const cards = defs.map((d) => {
      const hudEl = el('div', { class: 'u2-ind-hud' });
      huds[d.key] = hudEl;
      const active = state[d.key];
      const btn = el('button', { type: 'button', class: `u2-ind-toggle${active ? ' is-on' : ''}` }, [
        el('span', { text: active ? 'Вкл' : 'Выкл' }),
        el('span', { class: 'u2-switch' })
      ]);
      const card = el('div', { class: `u2-ind-card${active ? ' is-on' : ''}`, 'data-ind': d.key }, [
        el('div', { class: 'u2-ind-head' }, [
          el('div', {}, [
            el('div', { class: 'u2-ind-title', text: d.title }),
            el('div', { class: 'u2-ind-ver', text: `${d.ver} · LIVE` })
          ]),
          btn
        ]),
        el('div', { class: 'u2-ind-desc', text: d.desc }),
        hudEl
      ]);
      btn.addEventListener('click', () => {
        state[d.key] = !state[d.key];
        const on = state[d.key];
        btn.classList.toggle('is-on', on);
        btn.querySelector('span').textContent = on ? 'Вкл' : 'Выкл';
        card.classList.toggle('is-on', on);
        saveState();
        refreshAll();
      });
      return card;
    });

    const indPane = el('div', { class: 'u2-ind-pane u2-pane-hidden', id: 'u2IndPane' }, [
      el('div', { class: 'u2-ind-intro', text: 'Все 5 бесплатных индикаторов THS готовы к включению (по умолчанию выключены).' }),
      ...cards
    ]);

    const sysPane = aside.querySelector('.u2-sys-pane');
    const layersPane = aside.querySelector('.u2-layers-pane');
    if (sysPane) sysPane.after(indPane);
    else aside.prepend(indPane);

    const otherTabs = Array.from(tabBar.querySelectorAll('.u2-aside-tab')).filter((t) => t !== tabInd);
    tabInd.addEventListener('click', () => {
      otherTabs.forEach((t) => { t.classList.remove('is-active'); t.setAttribute('aria-selected', 'false'); });
      tabInd.classList.add('is-active');
      tabInd.setAttribute('aria-selected', 'true');
      if (sysPane) sysPane.classList.add('u2-pane-hidden');
      if (layersPane) layersPane.classList.add('u2-pane-hidden');
      indPane.classList.remove('u2-pane-hidden');
      refreshAll();
    });
    otherTabs.forEach((t) => {
      t.addEventListener('click', () => {
        tabInd.classList.remove('is-active');
        tabInd.setAttribute('aria-selected', 'false');
        indPane.classList.add('u2-pane-hidden');
      });
    });

    window.__THS_IND_UPDATE_BADGE__();
    refreshAll();
    return true;
  }

  function updateBadge() {
    if (typeof window.__THS_IND_UPDATE_BADGE__ === 'function') window.__THS_IND_UPDATE_BADGE__();
  }

  let tries = 0;
  if (!mountWhenReady()) {
    const t = setInterval(() => {
      tries++;
      if (mountWhenReady() || tries > 80) clearInterval(t);
    }, 120);
  }

  let lastSig = '';
  setInterval(() => {
    if (!document.getElementById('u2TabInd')) mountWhenReady();
    const st = getState();
    const bars = st?.bars || [];
    const last = bars[bars.length - 1];
    const sig = `${st?.coin}|${st?.tf}|${bars.length}|${last?.time}|${last?.close}|${Object.values(state).join(',')}`;
    if (sig !== lastSig) {
      lastSig = sig;
      refreshAll();
    }
  }, 1500);

  setTimeout(refreshAll, 900);
})();
