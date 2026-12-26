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
    '1h': { label: '1ч', spanTxt: '~8 ч', hours: 8, days: 8 / 24, tf: '1h' },
    '4h': { label: '4ч', spanTxt: '~1.5 дн.', hours: 36, days: 1.5, tf: '4h' },
    '1d': { label: '1д', spanTxt: '~4.5 дн.', hours: 108, days: 4.5, tf: '1d' }
  };
  const mtfBarsByCoin = new Map(); // coin -> { ts, '1h', '4h', '1d', loading }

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
  // PART B: "ВЕКТОР THS · ПРОГНОЗ ХОДА" (MTF 1h/4h/1d + MAGNET + CONE + INVALIDATION)
  // =========================================================================
  const M = () => window.__THS_MATH__;

  function ensureVectorMtf(coin) {
    if (!coin || !api || typeof api.getCandles !== 'function') return;
    const entry = mtfBarsByCoin.get(coin);
    if (entry && (entry.loading || Date.now() - entry.ts < 90_000)) return;
    const next = {
      ts: Date.now(),
      '1h': entry ? entry['1h'] : null,
      '4h': entry ? entry['4h'] : null,
      '1d': entry ? entry['1d'] : null,
      loading: true
    };
    mtfBarsByCoin.set(coin, next);
    Promise.all(['1h', '4h', '1d'].map((hk) =>
      api.getCandles(coin, hk, 120).then((arr) => ({ hk, arr })).catch(() => ({ hk, arr: null }))
    )).then((results) => {
      const cur = mtfBarsByCoin.get(coin);
      if (!cur) return;
      const updated = { ...cur, ts: Date.now(), loading: false };
      for (const { hk, arr } of results) {
        if (Array.isArray(arr) && arr.length >= 25) updated[hk] = arr;
      }
      mtfBarsByCoin.set(coin, updated);
      lastVecPanelSig = '';
      scheduleAll();
    });
  }

  function lastFinite(arr, fallback) {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (Number.isFinite(arr[i])) return arr[i];
    }
    return fallback;
  }

  function scoreFromBars(hClosed, px, funding, math) {
    const closes = hClosed.map((b) => b.close);
    const ema20Arr = math.ema(closes, 20);
    const ema50Arr = math.ema(closes, 50);
    const e20 = lastFinite(ema20Arr, px);
    const e50 = lastFinite(ema50Arr, px);
    const e50PrevIdx = Math.max(0, ema50Arr.length - 6);
    const e50Prev = Number.isFinite(ema50Arr[e50PrevIdx]) ? ema50Arr[e50PrevIdx] : e50;
    const rsi = math.rsi(closes, 14);
    const dmi = math.adx(hClosed, 14);
    const atr = dmi.atr || 0;
    const adx = dmi.adx || 0;
    const plusDI = dmi.plusDI || 0;
    const minusDI = dmi.minusDI || 0;

    let rawScore = 0;
    if (px > e50) rawScore += 14; else rawScore -= 14;
    if (e20 > e50) rawScore += 10; else rawScore -= 10;
    if (e50 > e50Prev) rawScore += 8; else if (e50 < e50Prev) rawScore -= 8;

    if (adx >= 18) {
      rawScore += Math.max(-18, Math.min(18, (plusDI - minusDI) * 0.8));
    }

    const seg1 = hClosed.slice(-12, -6);
    const seg2 = hClosed.slice(-6);
    if (seg1.length && seg2.length) {
      const hi1 = Math.max(...seg1.map((b) => b.high));
      const lo1 = Math.min(...seg1.map((b) => b.low));
      const hi2 = Math.max(...seg2.map((b) => b.high));
      const lo2 = Math.min(...seg2.map((b) => b.low));
      if (hi2 > hi1 && lo2 > lo1) rawScore += 14;
      else if (hi2 < hi1 && lo2 < lo1) rawScore -= 14;
    }

    if (rsi >= 52 && rsi <= 68) rawScore += 8;
    else if (rsi > 76) rawScore -= 7;
    else if (rsi <= 48 && rsi >= 32) rawScore -= 8;
    else if (rsi < 24) rawScore += 7;

    if (funding <= -0.00005) rawScore += 6;
    else if (funding >= 0.00015) rawScore -= 6;

    return { rawScore, e20, e50, rsi, adx, atr };
  }

  function computeVectorForecast(st) {
    const math = M();
    const bars = st && st.bars;
    if (!math || !bars || bars.length < 30) return null;
    const coin = st.coin || 'BTC';
    ensureVectorMtf(coin);

    const chartClosed = bars.slice(0, -1);
    const lastLive = bars[bars.length - 1];
    const px = lastLive.close;
    if (!px || !Number.isFinite(px)) return null;

    const funding = st.deriv ? Number(st.deriv.funding ?? st.deriv.f) || 0 : 0;
    const mtfEntry = mtfBarsByCoin.get(coin) || null;
    const magModel = window.__THS_P6_MAGNET__ && typeof window.__THS_P6_MAGNET__.computeForState === 'function'
      ? window.__THS_P6_MAGNET__.computeForState(st)
      : null;

    const out = {};
    let mtfReadyCount = 0;

    for (const [hk, cfg] of Object.entries(HORIZONS)) {
      const mtfRaw = mtfEntry && mtfEntry[hk];
      const isRealMtf = Array.isArray(mtfRaw) && mtfRaw.length >= 30;
      if (isRealMtf) mtfReadyCount++;
      const hClosed = isRealMtf ? mtfRaw.slice(0, -1) : chartClosed;
      const volTf = isRealMtf ? hk : (st.tf || '1h');

      const scBase = scoreFromBars(hClosed, px, funding, math);
      const sigmaRel = math.sigmaForHorizon(hClosed, volTf, cfg.days, 30);
      const sigmaPx = Math.max(px * 0.004, px * sigmaRel);

      // Nearest MAGNET attraction score in [-10, +10]
      let magnetScore = 0;
      let sNear = null;
      let lNear = null;
      if (magModel) {
        const sCand = (magModel.shorts || []).filter((z) => z.price > px && z.price - px <= 2.2 * sigmaPx)
          .sort((a, b) => (a.price - px) - (b.price - px))[0];
        const lCand = (magModel.longs || []).filter((z) => z.price < px && px - z.price <= 2.2 * sigmaPx)
          .sort((a, b) => (px - a.price) - (px - b.price))[0];
        sNear = sCand || null;
        lNear = lCand || null;
        const sPull = sNear ? sNear.usd * Math.exp(-(sNear.price - px) / sigmaPx) : 0;
        const lPull = lNear ? lNear.usd * Math.exp(-(px - lNear.price) / sigmaPx) : 0;
        if (sPull + lPull > 0) {
          magnetScore = Math.max(-10, Math.min(10, 10 * ((sPull - lPull) / (sPull + lPull))));
        }
      }

      let hScore = scBase.rawScore + magnetScore;
      if (hk === '1h') hScore += (px > scBase.e20 ? 5 : -5);

      const dir = hScore >= 0 ? 'BULL' : 'BEAR';
      const mag = Math.min(1, Math.abs(hScore) / 70);
      const prob = Math.round(52 + mag * 29);

      const moveDist = Math.max(px * 0.004, sigmaPx * (0.45 + mag * 0.55));
      let targetPx = dir === 'BULL' ? px + moveDist : Math.max(px * 0.1, px - moveDist);

      // Gently pull target 30% toward nearest aligned MAGNET cluster
      let magnetPx = null;
      const aligned = dir === 'BULL' ? sNear : lNear;
      if (aligned) {
        const dMag = Math.abs(aligned.price - px);
        if (dMag >= 0.45 * moveDist && dMag <= 1.45 * moveDist) {
          targetPx = targetPx * 0.7 + aligned.price * 0.3;
          magnetPx = aligned.price;
        }
      }
      const movePct = ((targetPx - px) / px) * 100;

      // Invalidation level anchored to recent 10-bar swing structure clamped to [0.5σ, 1.1σ]
      const recent10 = hClosed.slice(-10);
      const atrEff = scBase.atr || px * 0.006;
      let invalidationPx;
      if (dir === 'BULL') {
        const swLo = Math.min(...recent10.map((b) => b.low)) - 0.25 * atrEff;
        const distInv = Math.max(0.5 * sigmaPx, Math.min(1.1 * sigmaPx, px - swLo));
        invalidationPx = Math.max(px * 0.1, px - distInv);
      } else {
        const swHi = Math.max(...recent10.map((b) => b.high)) + 0.25 * atrEff;
        const distInv = Math.max(0.5 * sigmaPx, Math.min(1.1 * sigmaPx, swHi - px));
        invalidationPx = px + distInv;
      }

      out[hk] = {
        horizon: hk,
        label: cfg.label,
        spanTxt: cfg.spanTxt,
        hours: cfg.hours,
        days: cfg.days,
        isRealMtf,
        dir,
        prob,
        targetPx,
        movePct,
        sigmaPx,
        invalidationPx,
        magnetPx
      };
    }

    return {
      coin,
      tf: st.tf || '1h',
      refPx: px,
      lastTime: lastLive.time,
      lastLogical: bars.length - 1,
      mtfReady: mtfReadyCount === 3,
      horizons: out
    };
  }

  function renderVectorSvg(forecast) {
    while (vecSvg.firstChild) vecSvg.removeChild(vecSvg.firstChild);
    const lanes = window.__THS_LANES__;
    if (lanes) lanes.clear('p7');
    lanes.levels.vector = [];
    if (!vecCb || !vecCb.checked || !forecast) return;

    const sc = forecast.horizons[activeHorizon] || forecast.horizons['4h'];
    const math = M();
    if (!sc || !math) return;
    lanes.levels.vector = [sc.targetPx, sc.invalidationPx];

    const w = chartBox.clientWidth || 0;
    const h = chartBox.clientHeight || 0;
    if (w < 140 || h < 90) return;
    vecSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);

    const isCompact = w < 520;
    const ts = chart.timeScale();
    const chartTfSec = math.TF_SEC[forecast.tf] || 3600;
    const rawBarsAhead = Math.round((sc.hours * 3600) / chartTfSec);
    const barsAhead = Math.max(5, Math.min(22, rawBarsAhead));

    let x0 = ts.logicalToCoordinate(forecast.lastLogical);
    if (x0 == null || !Number.isFinite(x0)) x0 = ts.timeToCoordinate(forecast.lastTime);
    const y0 = series.priceToCoordinate(forecast.refPx);
    const y1Raw = series.priceToCoordinate(sc.targetPx);
    if (x0 == null || y0 == null || y1Raw == null || ![x0, y0, y1Raw].every(Number.isFinite)) return;

    const plotRight = ts.width() - lanes.profileSpace();
    let x1Raw = ts.logicalToCoordinate(forecast.lastLogical + barsAhead);
    if (x1Raw == null || !Number.isFinite(x1Raw)) {
      const xPrev = ts.logicalToCoordinate(Math.max(0, forecast.lastLogical - 1));
      const barStep = (xPrev != null && Number.isFinite(xPrev) && x0 > xPrev) ? (x0 - xPrev) : 8;
      x1Raw = x0 + barStep * barsAhead;
    }
    const x1 = Math.max(x0 + 28, Math.min(plotRight - 12, x1Raw));
    if (x1 > plotRight - 6 || x1 - x0 < 24) return;

    const y1 = Math.max(24, Math.min(h - 36, y1Raw));
    const isBull = sc.dir === 'BULL';
    const isLight = document.body.getAttribute('data-ths-mode') === 'light';
    const col = isBull ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#fb7185');
    const glowCol = isBull ? 'rgba(52, 211, 153, 0.35)' : 'rgba(251, 113, 133, 0.35)';
    const coneFill = isBull ? (isLight ? 'rgba(16, 185, 129, 0.14)' : 'rgba(52, 211, 153, 0.13)') : (isLight ? 'rgba(244, 63, 94, 0.14)' : 'rgba(251, 113, 133, 0.13)');
    const coneStroke = isBull ? (isLight ? 'rgba(5, 150, 105, 0.38)' : 'rgba(52, 211, 153, 0.38)') : (isLight ? 'rgba(220, 38, 38, 0.38)' : 'rgba(251, 113, 133, 0.38)');

    const cx = x0 + (x1 - x0) * 0.52;
    const cy = y0 + (y1 - y0) * 0.18;

    // Translucent ±0.5σ spread cone
    const yUpRaw = series.priceToCoordinate(sc.targetPx + 0.5 * sc.sigmaPx);
    const yDnRaw = series.priceToCoordinate(Math.max(forecast.refPx * 0.05, sc.targetPx - 0.5 * sc.sigmaPx));
    if (yUpRaw != null && yDnRaw != null && Number.isFinite(yUpRaw) && Number.isFinite(yDnRaw)) {
      const yUp = Math.max(10, Math.min(h - 26, Math.min(yUpRaw, yDnRaw)));
      const yDn = Math.max(10, Math.min(h - 26, Math.max(yUpRaw, yDnRaw)));
      const cyUp = y0 + (yUp - y0) * 0.25;
      const cyDn = y0 + (yDn - y0) * 0.25;
      const coneD = `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${cx.toFixed(1)} ${cyUp.toFixed(1)} ${x1.toFixed(1)} ${yUp.toFixed(1)} L ${x1.toFixed(1)} ${yDn.toFixed(1)} Q ${cx.toFixed(1)} ${cyDn.toFixed(1)} ${x0.toFixed(1)} ${y0.toFixed(1)} Z`;
      const cone = document.createElementNS(svgNS, 'path');
      cone.setAttribute('d', coneD);
      cone.setAttribute('fill', coneFill);
      cone.setAttribute('stroke', coneStroke);
      cone.setAttribute('stroke-width', '0.9');
      cone.setAttribute('stroke-dasharray', '3 3');
      vecSvg.append(cone);
    }

    // Invalidation level line & short tag
    const yInv = series.priceToCoordinate(sc.invalidationPx);
    if (yInv != null && Number.isFinite(yInv) && yInv >= 16 && yInv <= h - 30) {
      const ix0 = Math.max(8, x0 - 6);
      const ix1 = Math.min(plotRight - 8, x0 + Math.min(76, (x1 - x0) * 0.55));
      const invCol = isLight ? '#b45309' : 'rgba(251, 191, 36, 0.85)';
      const invLn = document.createElementNS(svgNS, 'line');
      invLn.setAttribute('x1', ix0.toFixed(1));
      invLn.setAttribute('x2', ix1.toFixed(1));
      invLn.setAttribute('y1', yInv.toFixed(1));
      invLn.setAttribute('y2', yInv.toFixed(1));
      invLn.setAttribute('stroke', invCol);
      invLn.setAttribute('stroke-width', '1.2');
      invLn.setAttribute('stroke-dasharray', '3 3');
      vecSvg.append(invLn);

      const invLabel = isCompact ? `✕ ${fmtPx(sc.invalidationPx)}` : `✕ отмена ${fmtPx(sc.invalidationPx)}`;
      const invW = invLabel.length * (isCompact ? 5.6 : 6.0) + 12;
      const invH = 15;
      const invX = Math.max(8, Math.min(plotRight - invW - 4, isCompact ? Math.min(ix0, 84 - invW * 0.1) : ix0));
      const rawInvY = isBull ? Math.min(h - invH - 26, yInv + 3) : Math.max(10, yInv - invH - 3);
      const invY = lanes
        ? lanes.claimRect('p7', invX, rawInvY, invW, invH, 10, h - 26, 4)
        : rawInvY;

      const invBg = document.createElementNS(svgNS, 'rect');
      invBg.setAttribute('x', invX.toFixed(1));
      invBg.setAttribute('y', invY.toFixed(1));
      invBg.setAttribute('width', invW.toFixed(1));
      invBg.setAttribute('height', invH.toFixed(1));
      invBg.setAttribute('rx', '7.5');
      invBg.setAttribute('fill', isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(13, 21, 34, 0.92)');
      invBg.setAttribute('stroke', invCol);
      invBg.setAttribute('stroke-width', '0.8');
      vecSvg.append(invBg);

      const invTxt = document.createElementNS(svgNS, 'text');
      invTxt.setAttribute('x', (invX + 6).toFixed(1));
      invTxt.setAttribute('y', (invY + 10.8).toFixed(1));
      invTxt.setAttribute('fill', invCol);
      invTxt.setAttribute('font-size', isCompact ? '9.0' : '9.6');
      invTxt.setAttribute('font-weight', '700');
      invTxt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
      invTxt.textContent = invLabel;
      vecSvg.append(invTxt);
    }

    // Main curved trajectory arc
    const pathD = `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    const glow = document.createElementNS(svgNS, 'path');
    glow.setAttribute('d', pathD);
    glow.setAttribute('fill', 'none');
    glow.setAttribute('stroke', glowCol);
    glow.setAttribute('stroke-width', '5');
    glow.setAttribute('stroke-linecap', 'round');
    vecSvg.append(glow);

    const arc = document.createElementNS(svgNS, 'path');
    arc.setAttribute('d', pathD);
    arc.setAttribute('fill', 'none');
    arc.setAttribute('stroke', col);
    arc.setAttribute('stroke-width', '2.2');
    arc.setAttribute('stroke-dasharray', '5 4');
    arc.setAttribute('stroke-linecap', 'round');
    vecSvg.append(arc);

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

    const dot1 = document.createElementNS(svgNS, 'circle');
    dot1.setAttribute('cx', x1.toFixed(1));
    dot1.setAttribute('cy', y1.toFixed(1));
    dot1.setAttribute('r', '4');
    dot1.setAttribute('fill', col);
    dot1.setAttribute('stroke', isLight ? '#ffffff' : '#0b1220');
    dot1.setAttribute('stroke-width', '1.4');
    vecSvg.append(dot1);

    const sign = sc.movePct >= 0 ? '+' : '';
    const arrow = isBull ? '▲' : '▼';
    const line1 = isCompact
      ? `✦ ${sc.label} ${fmtPx(sc.targetPx)}`
      : `✦ Вектор THS · ${sc.label}  ${fmtPx(sc.targetPx)}${sc.magnetPx ? ' 🧲' : ''}`;
    const line2 = isCompact
      ? `${arrow} ${sc.prob}% · ${sign}${sc.movePct.toFixed(1)}%`
      : `${arrow} ${sc.dir} ${sc.prob}% · ${sign}${sc.movePct.toFixed(1)}% · ${sc.spanTxt} · ±0.5σ`;
    const charW = isCompact ? 5.8 : 6.5;
    const boxW = Math.max(line1.length, line2.length) * charW + (isCompact ? 14 : 18);
    const boxH = isCompact ? 31 : 36;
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
    t1.setAttribute('x', (boxX + (isCompact ? 7 : 9)).toFixed(1));
    t1.setAttribute('y', (boxY + (isCompact ? 12.5 : 14)).toFixed(1));
    t1.setAttribute('fill', isLight ? '#0f172a' : '#e6f0ff');
    t1.setAttribute('font-size', isCompact ? '9.5' : '11');
    t1.setAttribute('font-weight', '700');
    t1.setAttribute('font-family', 'Inter, system-ui, sans-serif');
    t1.textContent = line1;
    vecSvg.append(t1);

    const t2 = document.createElementNS(svgNS, 'text');
    t2.setAttribute('x', (boxX + (isCompact ? 7 : 9)).toFixed(1));
    t2.setAttribute('y', (boxY + (isCompact ? 24.5 : 28)).toFixed(1));
    t2.setAttribute('fill', col);
    t2.setAttribute('font-size', isCompact ? '9.2' : '10.5');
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
      <div class="ths-p7-vstat ths-p7-vinv">
        <span>✕ Отмена сценария: <b>${fmtPx(cur.invalidationPx)}</b></span>
        <span>±0.5σ: ${fmtPx(cur.sigmaPx * 0.5)}</span>
      </div>
      <div class="ths-p7-hgrid">${horBtns}</div>
      <div class="ths-p7-vnote">MTF 1ч/4ч/1д (EMA, ADX/DI, Wilder RSI, Garman-Klass, MAGNET, фандинг). Не фин. совет.</div>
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
    const sig = `${st ? st.coin : ''}|${st ? st.tf : ''}|${lastBar ? lastBar.close : 0}|${activeHorizon}|${vecCb && vecCb.checked ? 1 : 0}|${forecast && forecast.mtfReady ? 1 : 0}`;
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
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => scheduleAll()).observe(chartBox);
  }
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
