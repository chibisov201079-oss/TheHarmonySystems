'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const api = window.__THS_RADAR__;
  const optionsBox = byId('options');
  const chartBox = byId('chart');
  if (!api || !chartBox) return;

  const { chart, series, getState, fmt } = api;
  const VEC_KEY = 'ths_p7_vector_on';
  const HOR_KEY = 'ths_p7_horizon';
  const TAPE_HIDE_KEY = 'ths_p7_tape_hidden';
  const HL_URL = 'https://api.hyperliquid.xyz/info';

  const HORIZONS = {
    '1h': { label: '1ч', spanTxt: '~6–12 ч', atrMult: 1.5, days: 0.4, dx: 95 },
    '4h': { label: '4ч', spanTxt: '~1–2 дн.', atrMult: 2.8, days: 1.8, dx: 135 },
    '1d': { label: '1д', spanTxt: '~4–5 дн.', atrMult: 4.8, days: 4.5, dx: 175 }
  };

  let activeHorizon = '4h';
  let tapeHidden = false;
  try {
    const sh = localStorage.getItem(HOR_KEY);
    if (sh && HORIZONS[sh]) activeHorizon = sh;
    tapeHidden = localStorage.getItem(TAPE_HIDE_KEY) === '1';
  } catch {}

  // 1. Register "Вектор THS · Прогноз хода" checkbox in #options BEFORE ui2.js runs
  let vecCb = byId('thsP7Vector');
  if (optionsBox && !vecCb) {
    const lbl = document.createElement('label');
    vecCb = document.createElement('input');
    vecCb.type = 'checkbox';
    vecCb.id = 'thsP7Vector';
    try { vecCb.checked = localStorage.getItem(VEC_KEY) === '1'; } catch {}
    lbl.append(vecCb, document.createTextNode(' Вектор THS · Прогноз хода'));
    optionsBox.append(lbl);
  }

  if (getComputedStyle(chartBox).position === 'static') {
    chartBox.style.position = 'relative';
  }

  // SVG overlay inside #chart for the curved trajectory arc
  const svgNS = 'http://www.w3.org/2000/svg';
  const vecSvg = document.createElementNS(svgNS, 'svg');
  vecSvg.setAttribute('class', 'ths-p7-svg');
  chartBox.append(vecSvg);

  function fmtPx(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1000) return fmt ? fmt(Math.round(v * 10) / 10) : v.toFixed(1);
    if (a >= 10) return v.toFixed(2);
    if (a >= 0.1) return v.toFixed(4);
    return v.toPrecision(4);
  }

  function fmtUsdCompact(v) {
    const a = Math.abs(Number(v) || 0);
    if (a >= 1e9) return `$${(a / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `$${(a / 1e6).toFixed(a >= 100e6 ? 0 : 1)}M`;
    if (a >= 1e3) return `$${Math.round(a / 1e3)}K`;
    return `$${Math.round(a)}`;
  }

  // =========================================================================
  // PART A: HYPERLIQUID TICKER TAPE + MARKET BREADTH + HOVER SPARKLINE
  // =========================================================================
  let tapeWrap = null;
  let popoverEl = null;
  let universeRows = [];
  let hoverTimer = 0;
  const sparkCache = new Map(); // symbol -> { ts, closes[] }

  async function hlPost(payload) {
    const res = await fetch(HL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('HL HTTP ' + res.status);
    return res.json();
  }

  async function fetchTickerUniverse() {
    try {
      const data = await hlPost({ type: 'metaAndAssetCtxs' });
      if (!Array.isArray(data) || data.length < 2) return;
      const [meta, ctxs] = data;
      const list = [];
      for (let i = 0; i < meta.universe.length; i++) {
        const u = meta.universe[i];
        const c = ctxs[i];
        if (!u || !c || u.isDelisted) continue;
        const mark = Number(c.markPx || c.midPx) || 0;
        const prev = Number(c.prevDayPx) || mark;
        const vol = Number(c.dayNtlVlm) || 0;
        const oi = (Number(c.openInterest) || 0) * mark;
        const fund = (Number(c.funding) || 0) * 100;
        if (mark <= 0 || vol <= 0) continue;
        const chg = prev > 0 ? ((mark - prev) / prev) * 100 : 0;
        list.push({ sym: u.name, mark, chg, vol, oi, fund });
      }
      list.sort((a, b) => b.vol - a.vol);
      universeRows = list.slice(0, 20);
      renderTickerTape();
    } catch {}
  }

  async function fetchSparkline(sym) {
    const cached = sparkCache.get(sym);
    if (cached && Date.now() - cached.ts < 180_000) return cached.closes;
    const endTime = Date.now();
    const startTime = endTime - 24 * 3600 * 1000;
    const raw = await hlPost({
      type: 'candleSnapshot',
      req: { coin: sym, interval: '1h', startTime, endTime }
    });
    if (!Array.isArray(raw) || raw.length < 2) return [];
    const closes = raw.map((c) => Number(c.c)).filter(Number.isFinite);
    sparkCache.set(sym, { ts: Date.now(), closes });
    return closes;
  }

  function buildSparkSvg(closes, isUp) {
    if (!closes || closes.length < 2) return '<div class="ths-p7-sp-load">Нет данных 24ч</div>';
    const W = 200;
    const H = 52;
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const span = Math.max(1e-12, max - min);
    const col = isUp ? '#22d39c' : '#fb7185';
    const fillCol = isUp ? 'rgba(34,211,156,0.16)' : 'rgba(251,113,133,0.16)';
    const pts = closes.map((v, i) => {
      const x = (i / (closes.length - 1)) * W;
      const y = H - 5 - ((v - min) / span) * (H - 10);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const areaPts = `0,${H} ${pts.join(' ')} ${W},${H}`;
    return `
      <svg class="ths-p7-sp-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <polygon points="${areaPts}" fill="${fillCol}"/>
        <polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }

  function selectCoin(sym) {
    const sel = byId('coin');
    if (!sel) return;
    let found = false;
    for (const opt of sel.options) {
      if (opt.value === sym) { found = true; break; }
    }
    if (!found) sel.add(new Option(sym + ' / USD', sym));
    if (sel.value !== sym) {
      sel.value = sym;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function hidePopover() {
    clearTimeout(hoverTimer);
    if (popoverEl) popoverEl.hidden = true;
  }

  function showPopoverFor(row, anchorEl) {
    if (!popoverEl) {
      popoverEl = document.createElement('div');
      popoverEl.className = 'ths-p7-pop';
      popoverEl.hidden = true;
      document.body.append(popoverEl);
    }
    const rect = anchorEl.getBoundingClientRect();
    const popW = 228;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left + rect.width / 2 - popW / 2));
    const top = Math.min(window.innerHeight - 150, rect.bottom + 6);

    const isUp = row.chg >= 0;
    const sign = isUp ? '+' : '';
    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(top)}px`;
    popoverEl.innerHTML = `
      <div class="ths-p7-pop-head">
        <span class="ths-p7-pop-sym">${row.sym} <small>/ USD</small></span>
        <span class="ths-p7-pop-chg ${isUp ? 'is-up' : 'is-dn'}">${sign}${row.chg.toFixed(2)}%</span>
      </div>
      <div class="ths-p7-pop-px">${fmtPx(row.mark)}</div>
      <div class="ths-p7-pop-sp"><div class="ths-p7-sp-load">Загрузка 24ч…</div></div>
      <div class="ths-p7-pop-meta">
        <span>Оборот: <b>${fmtUsdCompact(row.vol)}</b></span>
        <span>OI: <b>${fmtUsdCompact(row.oi)}</b></span>
      </div>
    `;
    popoverEl.hidden = false;

    const reqSym = row.sym;
    fetchSparkline(reqSym).then((closes) => {
      if (!popoverEl || popoverEl.hidden) return;
      const spBox = popoverEl.querySelector('.ths-p7-pop-sp');
      if (spBox) spBox.innerHTML = buildSparkSvg(closes, isUp);
    }).catch(() => {});
  }

  function syncActiveTickerChip(sym) {
    if (!tapeWrap) return;
    const cur = (sym || (getState && getState()?.coin) || '').toUpperCase();
    tapeWrap.querySelectorAll('.ths-p7-chip').forEach((chip) => {
      chip.classList.toggle('is-active', !!cur && (chip.dataset.sym || '').toUpperCase() === cur);
    });
  }

  function renderTickerTape() {
    if (!tapeWrap || !universeRows.length) return;
    const upCnt = universeRows.filter((r) => r.chg >= 0).length;
    const dnCnt = universeRows.length - upCnt;
    const upPct = Math.round((upCnt / universeRows.length) * 100);
    const vecLbl = upPct >= 65 ? 'BULL' : upPct <= 35 ? 'BEAR' : 'ФЛЭТ';

    const breadthEl = tapeWrap.querySelector('.ths-p7-breadth');
    if (breadthEl) {
      breadthEl.title = `Широта рынка (Топ-${universeRows.length} Hyperliquid за 24ч): ${upCnt} растут, ${dnCnt} падают · Вектор: ${vecLbl}`;
      breadthEl.innerHTML = `
        <span class="is-up">▲ ${upCnt}</span>
        <span class="ths-p7-bbar"><i style="width:${upPct}%"></i></span>
        <span class="is-dn">${dnCnt} ▼</span>
      `;
    }

    const track = tapeWrap.querySelector('.ths-p7-track');
    if (!track) return;

    const makeItems = () => universeRows.map((r) => {
      const isUp = r.chg >= 0;
      const sign = isUp ? '+' : '';
      return `<button type="button" class="ths-p7-chip" data-sym="${r.sym}">
        <span class="ths-p7-chip-sym">${r.sym}</span>
        <span class="ths-p7-chip-chg ${isUp ? 'is-up' : 'is-dn'}">${sign}${r.chg.toFixed(2)}%</span>
      </button>`;
    }).join('');

    // Duplicate items for seamless infinite CSS loop
    track.innerHTML = `<div class="ths-p7-group">${makeItems()}</div><div class="ths-p7-group" aria-hidden="true">${makeItems()}</div>`;
    syncActiveTickerChip();

    const rowMap = new Map(universeRows.map((r) => [r.sym, r]));
    track.querySelectorAll('.ths-p7-chip').forEach((chip) => {
      chip.addEventListener('mouseenter', () => {
        clearTimeout(hoverTimer);
        const row = rowMap.get(chip.dataset.sym);
        if (!row) return;
        hoverTimer = setTimeout(() => showPopoverFor(row, chip), 180);
      });
      chip.addEventListener('mouseleave', hidePopover);
      chip.addEventListener('click', () => {
        hidePopover();
        selectCoin(chip.dataset.sym);
      });
    });
  }

  function mountTickerTape() {
    if (tapeWrap && document.body.contains(tapeWrap)) return;
    const terminal = byId('terminal');
    if (!terminal) return;

    tapeWrap = document.createElement('div');
    tapeWrap.className = 'ths-p7-tape' + (tapeHidden ? ' is-collapsed' : '');
    tapeWrap.innerHTML = `
      <div class="ths-p7-breadth" title="Широта рынка Hyperliquid Топ-20">
        <span class="is-up">▲ —</span>
        <span class="ths-p7-bbar"><i style="width:50%"></i></span>
        <span class="is-dn">— ▼</span>
      </div>
      <div class="ths-p7-marquee">
        <div class="ths-p7-track">
          <span class="ths-p7-loading">Загрузка ленты Hyperliquid…</span>
        </div>
      </div>
      <button type="button" class="ths-p7-tape-toggle" title="Свернуть или развернуть ленту тикеров">${tapeHidden ? '▾' : '▴'}</button>
    `;

    tapeWrap.querySelector('.ths-p7-tape-toggle').addEventListener('click', () => {
      tapeHidden = !tapeHidden;
      tapeWrap.classList.toggle('is-collapsed', tapeHidden);
      tapeWrap.querySelector('.ths-p7-tape-toggle').textContent = tapeHidden ? '▾' : '▴';
      try { localStorage.setItem(TAPE_HIDE_KEY, tapeHidden ? '1' : '0'); } catch {}
      hidePopover();
    });

    const grid = terminal.querySelector('.grid');
    if (grid) terminal.insertBefore(tapeWrap, grid);
    else terminal.prepend(tapeWrap);

    if (universeRows.length) renderTickerTape();
  }

  // =========================================================================
  // PART B: "ВЕКТОР THS · ПРОГНОЗ ХОДА" (TRAJECTORY ARC + HORIZON SELECTOR)
  // =========================================================================
  function calcEma(vals, period) {
    if (!vals.length) return [];
    const k = 2 / (period + 1);
    let e = vals[0];
    return vals.map((v) => { e = v * k + e * (1 - k); return e; });
  }

  function calcRsi14(closes) {
    if (closes.length < 16) return 50;
    let g = 0, l = 0;
    for (let i = closes.length - 14; i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      if (d > 0) g += d; else l -= d;
    }
    if (l === 0) return 100;
    const rs = (g / 14) / (l / 14);
    return 100 - 100 / (1 + rs);
  }

  function calcAtr14(bars) {
    const n = bars.length;
    if (n < 5) return 0;
    let s = 0, c = 0;
    for (let i = Math.max(1, n - 14); i < n; i++) {
      s += Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - bars[i - 1].close),
        Math.abs(bars[i].low - bars[i - 1].close)
      );
      c++;
    }
    return c ? s / c : 0;
  }

  function computeVectorForecast(st) {
    const bars = st && st.bars;
    if (!bars || bars.length < 30) return null;
    const closed = bars.slice(0, -1);
    const lastLive = bars[bars.length - 1];
    const px = lastLive.close;
    const closes = closed.map((b) => b.close);
    const ema20 = calcEma(closes, 20);
    const ema50 = calcEma(closes, 50);
    const e20 = ema20[ema20.length - 1];
    const e50 = ema50[ema50.length - 1];
    const e50Prev = ema50[Math.max(0, ema50.length - 6)];
    const rsi = calcRsi14(closes);
    const atr = calcAtr14(closed);
    if (!atr || !px) return null;

    const adx = st.data ? Number(st.data.adx) || 0 : 0;
    const plusDI = st.data ? Number(st.data.p) || 0 : 0;
    const minusDI = st.data ? Number(st.data.m) || 0 : 0;
    const funding = st.deriv ? Number(st.deriv.f) || 0 : 0;

    // Transparent multi-factor THS score (-100 .. +100)
    let rawScore = 0;
    // 1. EMA alignment & slope
    if (px > e50) rawScore += 14; else rawScore -= 14;
    if (e20 > e50) rawScore += 10; else rawScore -= 10;
    if (e50 > e50Prev) rawScore += 8; else if (e50 < e50Prev) rawScore -= 8;

    // 2. ADX / DI momentum
    if (adx >= 18) {
      const diDiff = plusDI - minusDI;
      rawScore += Math.max(-18, Math.min(18, diDiff * 0.8));
    }

    // 3. Recent 12-bar structure (HH/HL vs LH/LL)
    const seg1 = closed.slice(-12, -6);
    const seg2 = closed.slice(-6);
    const hi1 = Math.max(...seg1.map((b) => b.high));
    const lo1 = Math.min(...seg1.map((b) => b.low));
    const hi2 = Math.max(...seg2.map((b) => b.high));
    const lo2 = Math.min(...seg2.map((b) => b.low));
    if (hi2 > hi1 && lo2 > lo1) rawScore += 14;
    else if (hi2 < hi1 && lo2 < lo1) rawScore -= 14;

    // 4. RSI regime (momentum vs overextension)
    if (rsi >= 52 && rsi <= 68) rawScore += 8;
    else if (rsi > 76) rawScore -= 7;
    else if (rsi <= 48 && rsi >= 32) rawScore -= 8;
    else if (rsi < 24) rawScore += 7;

    // 5. Funding squeeze pressure
    if (funding <= -0.00005) rawScore += 6;
    else if (funding >= 0.00015) rawScore -= 6;

    // Compute per-horizon scenarios (1h, 4h, 1d)
    const tfScale = st.tf === '15m' ? 0.55 : st.tf === '1h' ? 1.0 : st.tf === '4h' ? 1.7 : 2.6;
    const baseDailyAtr = atr * (st.tf === '15m' ? 4.5 : st.tf === '1h' ? 3.2 : st.tf === '4h' ? 1.8 : 1.0);

    const out = {};
    for (const [hk, cfg] of Object.entries(HORIZONS)) {
      // Slight horizon sensitivity: shorter horizon leans more on EMA20 & RSI
      let hScore = rawScore;
      if (hk === '1h') {
        hScore += (px > e20 ? 7 : -7);
      } else if (hk === '1d') {
        hScore *= 0.92;
      }
      const dir = hScore >= 0 ? 'BULL' : 'BEAR';
      const mag = Math.min(1, Math.abs(hScore) / 68);
      const prob = Math.round(52 + mag * 29); // honest cap 52%..81%

      const moveDist = Math.max(px * 0.004, baseDailyAtr * Math.sqrt(cfg.days) * (0.42 + mag * 0.48));
      const targetPx = dir === 'BULL' ? px + moveDist : Math.max(px * 0.1, px - moveDist);
      const movePct = ((targetPx - px) / px) * 100;

      out[hk] = {
        horizon: hk,
        label: cfg.label,
        spanTxt: cfg.spanTxt,
        dir,
        prob,
        targetPx,
        movePct,
        dx: cfg.dx,
        tfScale
      };
    }

    return { coin: st.coin || 'BTC', refPx: px, lastTime: lastLive.time, horizons: out };
  }

  function renderVectorSvg(forecast) {
    while (vecSvg.firstChild) vecSvg.removeChild(vecSvg.firstChild);
    const lanes = window.__THS_LANES__;
    if (lanes) lanes.clear('p7');
    if (!vecCb || !vecCb.checked || !forecast) return;

    const sc = forecast.horizons[activeHorizon] || forecast.horizons['4h'];
    if (!sc) return;

    const w = chartBox.clientWidth || 0;
    const h = chartBox.clientHeight || 0;
    if (w < 140 || h < 90) return;

    const x0 = chart.timeScale().timeToCoordinate(forecast.lastTime);
    const y0 = series.priceToCoordinate(forecast.refPx);
    const y1Raw = series.priceToCoordinate(sc.targetPx);
    if (x0 == null || y0 == null || y1Raw == null || ![x0, y0, y1Raw].every(Number.isFinite)) return;

    const plotRight = w - 72;
    const x1 = Math.min(plotRight - 14, x0 + sc.dx);
    if (x1 - x0 < 24) return; // need room to the right of the last candle

    const y1 = Math.max(28, Math.min(h - 38, y1Raw));
    const isBull = sc.dir === 'BULL';
    const col = isBull ? '#34d399' : '#fb7185';
    const glowCol = isBull ? 'rgba(52, 211, 153, 0.35)' : 'rgba(251, 113, 133, 0.35)';

    // Smooth quadratic Bezier curve curving gently toward target
    const cx = x0 + (x1 - x0) * 0.52;
    const cy = y0 + (y1 - y0) * 0.18;
    const pathD = `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;

    // Soft glow path
    const glow = document.createElementNS(svgNS, 'path');
    glow.setAttribute('d', pathD);
    glow.setAttribute('fill', 'none');
    glow.setAttribute('stroke', glowCol);
    glow.setAttribute('stroke-width', '5');
    glow.setAttribute('stroke-linecap', 'round');
    vecSvg.append(glow);

    // Crisp dashed trajectory curve
    const arc = document.createElementNS(svgNS, 'path');
    arc.setAttribute('d', pathD);
    arc.setAttribute('fill', 'none');
    arc.setAttribute('stroke', col);
    arc.setAttribute('stroke-width', '2.2');
    arc.setAttribute('stroke-dasharray', '5 4');
    arc.setAttribute('stroke-linecap', 'round');
    vecSvg.append(arc);

    // Start anchor dot + target glowing dot
    const dot0 = document.createElementNS(svgNS, 'circle');
    dot0.setAttribute('cx', x0.toFixed(1));
    dot0.setAttribute('cy', y0.toFixed(1));
    dot0.setAttribute('r', '3');
    dot0.setAttribute('fill', col);
    vecSvg.append(dot0);

    const halo = document.createElementNS(svgNS, 'circle');
    halo.setAttribute('cx', x1.toFixed(1));
    halo.setAttribute('cy', y1.toFixed(1));
    halo.setAttribute('r', '7.5');
    halo.setAttribute('fill', glowCol);
    vecSvg.append(halo);

    const isLight = document.body.getAttribute('data-ths-mode') === 'light';
    const dot1 = document.createElementNS(svgNS, 'circle');
    dot1.setAttribute('cx', x1.toFixed(1));
    dot1.setAttribute('cy', y1.toFixed(1));
    dot1.setAttribute('r', '4');
    dot1.setAttribute('fill', col);
    dot1.setAttribute('stroke', isLight ? '#ffffff' : '#0b1220');
    dot1.setAttribute('stroke-width', '1.4');
    vecSvg.append(dot1);

    // Target badge above/below the end dot
    const sign = sc.movePct >= 0 ? '+' : '';
    const arrow = isBull ? '▲' : '▼';
    const line1 = `✦ Вектор THS · ${sc.label}  ${fmtPx(sc.targetPx)}`;
    const line2 = `${arrow} ${sc.dir} ${sc.prob}% · ${sign}${sc.movePct.toFixed(1)}% · ${sc.spanTxt}`;
    const boxW = Math.max(line1.length, line2.length) * 6.5 + 18;
    const boxH = 36;
    const boxX = Math.max(8, Math.min(plotRight - boxW - 4, x1 - boxW * 0.72));
    const desiredBoxY = isBull ? Math.max(8, y1 - boxH - 12) : Math.min(h - boxH - 28, y1 + 12);
    const boxY = lanes
      ? lanes.claimRect('p7', boxX, desiredBoxY, boxW, boxH, 8, h - 28, 6)
      : desiredBoxY;

    const rect = document.createElementNS(svgNS, 'rect');
    rect.setAttribute('x', boxX.toFixed(1));
    rect.setAttribute('y', boxY.toFixed(1));
    rect.setAttribute('width', boxW.toFixed(1));
    rect.setAttribute('height', boxH.toFixed(1));
    rect.setAttribute('rx', '7');
    rect.setAttribute('fill', isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(13, 21, 34, 0.94)');
    rect.setAttribute('stroke', isBull ? (isLight ? '#10b981' : 'rgba(52, 211, 153, 0.72)') : (isLight ? '#f43f5e' : 'rgba(251, 113, 133, 0.72)'));
    rect.setAttribute('stroke-width', '1.1');
    vecSvg.append(rect);

    const t1 = document.createElementNS(svgNS, 'text');
    t1.setAttribute('x', (boxX + 9).toFixed(1));
    t1.setAttribute('y', (boxY + 14).toFixed(1));
    t1.setAttribute('fill', isLight ? '#0f172a' : '#e6f0ff');
    t1.setAttribute('font-size', '11');
    t1.setAttribute('font-weight', '700');
    t1.setAttribute('font-family', 'Inter, system-ui, sans-serif');
    t1.textContent = line1;
    vecSvg.append(t1);

    const t2 = document.createElementNS(svgNS, 'text');
    t2.setAttribute('x', (boxX + 9).toFixed(1));
    t2.setAttribute('y', (boxY + 28).toFixed(1));
    t2.setAttribute('fill', isLight ? (isBull ? '#059669' : '#dc2626') : col);
    t2.setAttribute('font-size', '10.5');
    t2.setAttribute('font-weight', '700');
    t2.setAttribute('font-family', 'Inter, system-ui, sans-serif');
    t2.textContent = line2;
    vecSvg.append(t2);
  }

  // Sidebar Widget: "✦ Вектор THS · Прогноз хода"
  let vecPanel = null;

  function renderVectorPanel(forecast) {
    if (!vecPanel) return;
    const isOn = !!(vecCb && vecCb.checked);
    vecPanel.classList.toggle('is-on', isOn);

    const swBtn = vecPanel.querySelector('.ths-p7-vtoggle');
    if (swBtn) swBtn.classList.toggle('is-on', isOn);

    const body = vecPanel.querySelector('.ths-p7-vbody');
    if (!body) return;

    if (!forecast) {
      body.innerHTML = '<div class="ths-p7-vempty">Ожидание свечей Hyperliquid…</div>';
      return;
    }

    const cur = forecast.horizons[activeHorizon] || forecast.horizons['4h'];
    const isBull = cur.dir === 'BULL';
    const arrow = isBull ? '▲' : '▼';

    const horBtns = ['1h', '4h', '1d'].map((hk) => {
      const h = forecast.horizons[hk];
      const bull = h.dir === 'BULL';
      const sign = h.movePct >= 0 ? '+' : '';
      return `
        <button type="button" class="ths-p7-hbtn ${hk === activeHorizon ? 'is-active' : ''} ${bull ? 'is-bull' : 'is-bear'}" data-h="${hk}">
          <span class="ths-p7-h-tf">${h.label}</span>
          <span class="ths-p7-h-prob">${bull ? '▲' : '▼'} ${h.prob}%</span>
          <span class="ths-p7-h-pct">${sign}${h.movePct.toFixed(1)}%</span>
        </button>`;
    }).join('');

    body.innerHTML = `
      <div class="ths-p7-vstat ${isBull ? 'is-bull' : 'is-bear'}">
        <span>${isOn ? '● На графике' : '○ Скрыт'}</span>
        <b>${arrow} ${cur.dir} ${cur.prob}% · ориентир ${fmtPx(cur.targetPx)}</b>
      </div>
      <div class="ths-p7-hgrid">${horBtns}</div>
      <div class="ths-p7-vnote">Расчётный сценарий THS (EMA, ADX/DI, структура, RSI, ATR, фандинг). Не фин. совет.</div>
    `;

    body.querySelectorAll('.ths-p7-hbtn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeHorizon = btn.dataset.h;
        try { localStorage.setItem(HOR_KEY, activeHorizon); } catch {}
        if (vecCb && !vecCb.checked) {
          vecCb.checked = true;
          vecCb.dispatchEvent(new Event('change', { bubbles: true }));
        }
        lastVecPanelSig = '';
        scheduleAll();
      });
    });
  }

  function mountVectorPanel() {
    if (vecPanel && document.body.contains(vecPanel)) return;
    const target = document.querySelector('#terminal aside .u2-sys-pane') || document.querySelector('#terminal aside');
    if (!target) return;

    vecPanel = document.createElement('section');
    vecPanel.className = 'ths-p7-vpanel';
    vecPanel.innerHTML = `
      <div class="ths-p7-vhead">
        <div class="ths-p7-vtitle">✦ Вектор THS <em>прогноз хода</em></div>
        <button type="button" class="ths-p7-vtoggle" title="Показать или скрыть кривую прогноза на графике">
          <span class="u2-switch"></span>
        </button>
      </div>
      <div class="ths-p7-vbody"></div>
    `;

    vecPanel.querySelector('.ths-p7-vtoggle').addEventListener('click', () => {
      if (!vecCb) return;
      vecCb.checked = !vecCb.checked;
      vecCb.dispatchEvent(new Event('change', { bubbles: true }));
      if (vecCb.checked) {
        try { chart.timeScale().applyOptions({ rightOffset: 18 }); } catch {}
      }
      scheduleAll();
    });

    // Place right after 2x2 system grid, before Pack 6 panel if present
    const p6 = target.querySelector('.ths-p6-panel');
    if (p6) target.insertBefore(vecPanel, p6);
    else target.append(vecPanel);
    scheduleAll();
  }

  let rafId = 0;
  let lastVecPanelSig = '';

  function renderAll() {
    rafId = 0;
    const st = getState ? getState() : null;
    const forecast = computeVectorForecast(st);
    renderVectorSvg(forecast);

    const lastBar = st && st.bars && st.bars.length ? st.bars[st.bars.length - 1] : null;
    const sig = `${st ? st.coin : ''}|${st ? st.tf : ''}|${lastBar ? lastBar.close : 0}|${activeHorizon}|${vecCb && vecCb.checked ? 1 : 0}`;
    if (vecPanel && sig !== lastVecPanelSig) {
      lastVecPanelSig = sig;
      renderVectorPanel(forecast);
    }
  }

  function scheduleAll() {
    if (!rafId) rafId = requestAnimationFrame(renderAll);
  }

  if (vecCb) {
    vecCb.addEventListener('change', () => {
      try { localStorage.setItem(VEC_KEY, vecCb.checked ? '1' : '0'); } catch {}
      if (vecCb.checked) {
        try { chart.timeScale().applyOptions({ rightOffset: 18 }); } catch {}
      }
      lastVecPanelSig = '';
      scheduleAll();
    });
  }

  window.addEventListener('ths:lanes-sync', scheduleAll);
  window.addEventListener('ths:pair-changing', (e) => {
    lastVecPanelSig = '';
    while (vecSvg.firstChild) vecSvg.removeChild(vecSvg.firstChild);
    window.__THS_LANES__?.clear('p7');
    const sym = (e && e.detail && e.detail.coin) || '';
    syncActiveTickerChip(sym);
    const body = vecPanel && vecPanel.querySelector('.ths-p7-vbody');
    if (body) {
      body.innerHTML = `<div class="ths-p7-vempty">Загрузка ${sym}…</div>`;
    }
  });
  window.addEventListener('ths:painted', () => {
    lastVecPanelSig = '';
    syncActiveTickerChip();
    scheduleAll();
  });
  new MutationObserver(() => {
    lastVecPanelSig = '';
    scheduleAll();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-ths-mode', 'data-ths-theme'] });
  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleAll); } catch {}
  try { chart.timeScale().subscribeVisibleTimeRangeChange(scheduleAll); } catch {}
  chartBox.addEventListener('wheel', scheduleAll, { passive: true });
  chartBox.addEventListener('pointermove', (e) => { if (e.buttons) scheduleAll(); }, { passive: true });
  window.addEventListener('resize', () => { hidePopover(); scheduleAll(); });
  setInterval(scheduleAll, 2500);

  // Mount & start ticker refresh
  setTimeout(() => {
    mountTickerTape();
    mountVectorPanel();
    fetchTickerUniverse();
    scheduleAll();
  }, 160);
  setTimeout(() => {
    mountTickerTape();
    mountVectorPanel();
    scheduleAll();
  }, 850);
  setInterval(() => {
    if (!document.hidden) fetchTickerUniverse();
  }, 60_000);
})();
