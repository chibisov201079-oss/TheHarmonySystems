'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const api = window.__THS_RADAR__;
  const optionsBox = byId('options');
  const chartBox = byId('chart');
  if (!api || !chartBox) return;

  const { chart, series, getState, fmt } = api;
  const FLAT_KEY = 'ths_p5_flat_on';
  const SNAP_KEY = 'ths_p5_clean_snapshot_v1';

  const fmtPx = (n) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return '-';
    const a = Math.abs(v);
    if (a >= 1000) return fmt ? fmt(Math.round(v * 10) / 10) : v.toFixed(1);
    if (a >= 10) return v.toFixed(2);
    if (a >= 0.1) return v.toFixed(4);
    return v.toPrecision(4);
  };

  // Ensure #chart is positioning container
  if (getComputedStyle(chartBox).position === 'static') {
    chartBox.style.position = 'relative';
  }

  // 0. TradingView-style free crosshair with crisp price & time axis labels
  function enableCrosshairLabels() {
    try {
      chart.applyOptions({
        crosshair: {
          mode: 0,
          vertLine: { visible: true, labelVisible: true, labelBackgroundColor: '#253549' },
          horzLine: { visible: true, labelVisible: true, labelBackgroundColor: '#253549' }
        }
      });
    } catch {}
  }
  enableCrosshairLabels();
  setTimeout(enableCrosshairLabels, 800);

  // 1. Register "Флэт · боковик" checkbox in #options BEFORE ui2.js runs
  let flatCb = byId('thsP5Flat');
  if (optionsBox && !flatCb) {
    const lbl = document.createElement('label');
    flatCb = document.createElement('input');
    flatCb.type = 'checkbox';
    flatCb.id = 'thsP5Flat';
    try { flatCb.checked = localStorage.getItem(FLAT_KEY) === '1'; } catch {}
    lbl.append(flatCb, document.createTextNode(' Флэт · боковик'));
    optionsBox.append(lbl);
  }

  // 2. Price-axis candle close countdown badge + subtle THS watermark inside #chart
  const cdBadge = document.createElement('div');
  cdBadge.className = 'ths-p5-countdown';
  cdBadge.hidden = true;
  chartBox.append(cdBadge);

  const wmEl = document.createElement('div');
  wmEl.className = 'ths-p5-watermark';
  chartBox.append(wmEl);

  // 3. Interactive breakout pills (upper resistance + lower support)
  let activeBreakDir = null;
  let lastBreakMeta = { up: null, dn: null };

  const pillUp = document.createElement('div');
  pillUp.className = 'ths-p5-break-pill is-up';
  pillUp.hidden = true;
  pillUp.addEventListener('mouseenter', () => { activeBreakDir = 'up'; scheduleAll(); });
  pillUp.addEventListener('mouseleave', () => { if (!pillUp.classList.contains('is-open')) { activeBreakDir = null; scheduleAll(); } });
  pillUp.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = pillUp.classList.toggle('is-open');
    pillDn.classList.remove('is-open');
    activeBreakDir = open ? 'up' : null;
    scheduleAll();
  });

  const pillDn = document.createElement('div');
  pillDn.className = 'ths-p5-break-pill is-dn';
  pillDn.hidden = true;
  pillDn.addEventListener('mouseenter', () => { activeBreakDir = 'dn'; scheduleAll(); });
  pillDn.addEventListener('mouseleave', () => { if (!pillDn.classList.contains('is-open')) { activeBreakDir = null; scheduleAll(); } });
  pillDn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = pillDn.classList.toggle('is-open');
    pillUp.classList.remove('is-open');
    activeBreakDir = open ? 'dn' : null;
    scheduleAll();
  });

  document.addEventListener('click', () => {
    if (pillUp.classList.contains('is-open') || pillDn.classList.contains('is-open')) {
      pillUp.classList.remove('is-open');
      pillDn.classList.remove('is-open');
      activeBreakDir = null;
      scheduleAll();
    }
  });

  chartBox.append(pillUp, pillDn);

  const TF_SEC = { '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
  function formatCountdown(tf) {
    const sec = TF_SEC[tf] || 3600;
    const nowSec = Math.floor(Date.now() / 1000);
    const rem = sec - (nowSec % sec);
    const h = Math.floor(rem / 3600);
    const m = Math.floor((rem % 3600) / 60);
    const s = rem % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function updateCountdownAndWatermark() {
    const st = getState ? getState() : null;
    if (!st) return;
    const coin = (st.coin || 'BTC').toUpperCase();
    const tf = st.tf || '1h';
    wmEl.textContent = `THS · ${coin} / ${tf.toUpperCase()}`;

    const bars = st.bars || [];
    if (!bars.length) {
      cdBadge.hidden = true;
      return;
    }
    const last = bars[bars.length - 1];
    const y = series.priceToCoordinate(last.close);
    if (y == null || !Number.isFinite(y) || y < 8 || y > chartBox.clientHeight - 52) {
      cdBadge.hidden = true;
      return;
    }
    cdBadge.textContent = formatCountdown(tf);
    cdBadge.style.top = `${Math.round(y)}px`;
    cdBadge.hidden = false;
  }

  setInterval(updateCountdownAndWatermark, 1000);

  // 4. SVG overlay inside #chart for Flat detector + Historical closed targets (Ц1 ✓ / Ц2 ✓ / Ц2 ✕)
  const svgNS = 'http://www.w3.org/2000/svg';
  const overlaySvg = document.createElementNS(svgNS, 'svg');
  overlaySvg.setAttribute('class', 'ths-p5-flat-svg');
  chartBox.append(overlaySvg);

  function computeAtr(closed, period = 14) {
    const n = closed.length;
    let sum = 0, cnt = 0;
    for (let i = Math.max(1, n - period); i < n; i++) {
      const tr = Math.max(
        closed[i].high - closed[i].low,
        Math.abs(closed[i].high - closed[i - 1].close),
        Math.abs(closed[i].low - closed[i - 1].close)
      );
      sum += tr;
      cnt++;
    }
    return cnt ? sum / cnt : 0;
  }

  function detectFlatBox(bars) {
    if (!bars || bars.length < 16) return null;
    const closed = bars.slice(0, -1);
    const n = closed.length;
    const atr = computeAtr(closed, 20);
    const maxShift = Math.min(35, Math.max(0, n - 14));
    for (let shift = 0; shift <= maxShift; shift++) {
      const endIdx = n - 1 - shift;
      let bestAtEnd = null;
      const maxLen = Math.min(48, endIdx);
      for (let len = 10; len <= maxLen; len++) {
        const startIdx = endIdx - len + 1;
        let hi = -Infinity, lo = Infinity;
        for (let k = startIdx; k <= endIdx; k++) {
          if (closed[k].high > hi) hi = closed[k].high;
          if (closed[k].low < lo) lo = closed[k].low;
        }
        const mid = (hi + lo) / 2;
        if (mid <= 0) continue;
        const span = hi - lo;
        const pct = (span / mid) * 100;
        const maxSpan = Math.max(mid * 0.032, atr * 4.2);
        if (span <= maxSpan && pct <= 7.5) {
          bestAtEnd = {
            startTime: closed[startIdx].time,
            endTime: closed[endIdx].time,
            hi, lo, len, pct,
            active: shift === 0
          };
        }
      }
      if (bestAtEnd && bestAtEnd.len >= 12) return bestAtEnd;
    }
    return null;
  }

  // Empirical breakout chance (1d / 4d) based on realized volatility of this coin
  function estimateBreakoutStats(bars, tf, levelPrice, isUpper) {
    const closed = bars.slice(0, -1);
    const lastClose = bars[bars.length - 1].close;
    const atr = computeAtr(closed, 20);
    const dist = Math.abs(levelPrice - lastClose);
    const distPct = lastClose > 0 ? (dist / lastClose) * 100 : 0;
    const tfSec = TF_SEC[tf] || 3600;
    const barsPerDay = Math.max(1, Math.round(86400 / tfSec));
    const sigma1d = Math.max(atr * Math.sqrt(barsPerDay) * 0.85, lastClose * 0.005);
    const sigma4d = sigma1d * 2.0;

    // Simple barrier reach probability approximation (capped 1%..89%)
    const prob = (sig) => {
      const z = dist / Math.max(1e-9, sig);
      const raw = Math.round(92 * Math.exp(-0.78 * z * z));
      return Math.max(1, Math.min(89, raw));
    };

    // Count touches within 0.35 ATR over last 60 closed bars
    const tol = Math.max(atr * 0.35, levelPrice * 0.0018);
    let touches = 0;
    let inTouch = false;
    const start = Math.max(0, closed.length - 60);
    for (let i = start; i < closed.length; i++) {
      const hit = isUpper
        ? (closed[i].high >= levelPrice - tol && closed[i].high <= levelPrice + tol)
        : (closed[i].low <= levelPrice + tol && closed[i].low >= levelPrice - tol);
      if (hit && !inTouch) {
        touches++;
        inTouch = true;
      } else if (!hit) {
        inTouch = false;
      }
    }

    return {
      price: levelPrice,
      distPct,
      p1d: prob(sigma1d),
      p4d: prob(sigma4d),
      touches: Math.max(1, touches)
    };
  }

  function renderBreakoutPills(st) {
    const srCb = byId('sr');
    const ladderCb = byId('thsP4Ladder');
    const showPills = (srCb && srCb.checked) || (ladderCb && ladderCb.checked);
    const bars = st && st.bars ? st.bars : [];
    if (!showPills || bars.length < 25) {
      pillUp.hidden = true;
      pillDn.hidden = true;
      return;
    }

    // Key 24-bar resistance & support (same reference window as levels)
    const closed = bars.slice(0, -1);
    const win = closed.slice(-28);
    let hi = -Infinity, lo = Infinity;
    for (const b of win) {
      if (b.high > hi) hi = b.high;
      if (b.low < lo) lo = b.low;
    }
    const lastClose = bars[bars.length - 1].close;
    const tf = st.tf || '1h';

    const placePill = (el, price, isUpper) => {
      const y = series.priceToCoordinate(price);
      if (y == null || !Number.isFinite(y) || y < 22 || y > chartBox.clientHeight - 54) {
        el.hidden = true;
        return;
      }
      // Avoid sitting directly on top of current price badge
      const yLast = series.priceToCoordinate(lastClose);
      const stats = estimateBreakoutStats(bars, tf, price, isUpper);
      const arrow = isUpper ? '▲' : '▼';
      const shortTxt = `${arrow} пробой (ATR) ${stats.p4d}%`;
      const fullTxt = `${arrow} ${fmtPx(stats.price)} · по ATR: 1д ${stats.p1d}% · 4д ${stats.p4d}% · ударов ${stats.touches}`;
      el.innerHTML = `<span class="ths-p5-b-short">${shortTxt}</span><span class="ths-p5-b-full">${fullTxt}</span>`;
      const offsetY = (yLast != null && Math.abs(y - yLast) < 22) ? (isUpper ? y - 22 : y + 22) : y;
      el.style.top = `${Math.round(offsetY)}px`;
      el.hidden = false;
    };

    lastBreakMeta = { up: hi, dn: lo };
    placePill(pillUp, hi, true);
    placePill(pillDn, lo, false);
  }

  // Soft "обычно ход кончается здесь" exhaustion band (when Ladder is ON)
  function renderExhaustionBand(bars) {
    const ladderCb = byId('thsP4Ladder');
    if (!ladderCb || !ladderCb.checked || !bars || bars.length < 25) return;
    const closed = bars.slice(0, -1);
    const win = closed.slice(-28);
    let hi = -Infinity, lo = Infinity;
    for (const b of win) {
      if (b.high > hi) hi = b.high;
      if (b.low < lo) lo = b.low;
    }
    const span = hi - lo;
    if (span <= 0) return;
    // Typical exhaustion zone: 50%..78% of the recent move range
    const lastClose = bars[bars.length - 1].close;
    const zTop = lo + span * 0.78;
    const zBot = lo + span * 0.50;
    const y1 = series.priceToCoordinate(zTop);
    const y2 = series.priceToCoordinate(zBot);
    if (y1 == null || y2 == null || !Number.isFinite(y1) || !Number.isFinite(y2)) return;

    const top = Math.min(y1, y2);
    const height = Math.max(10, Math.abs(y2 - y1));
    const xStart = Math.max(40, Math.round(chartBox.clientWidth * 0.42));
    const width = Math.max(80, chartBox.clientWidth - xStart - 72);

    const rect = document.createElementNS(svgNS, 'rect');
    rect.setAttribute('x', xStart);
    rect.setAttribute('y', top.toFixed(1));
    rect.setAttribute('width', width);
    rect.setAttribute('height', height.toFixed(1));
    rect.setAttribute('fill', 'rgba(212, 175, 106, 0.065)');
    rect.setAttribute('stroke', 'rgba(212, 175, 106, 0.28)');
    rect.setAttribute('stroke-width', '1');
    overlaySvg.append(rect);

    const inZone = lastClose >= zBot && lastClose <= zTop;
    const txt = document.createElementNS(svgNS, 'text');
    txt.setAttribute('x', xStart + 10);
    txt.setAttribute('y', (top + 15).toFixed(1));
    txt.setAttribute('fill', inZone ? 'rgba(245, 215, 140, 0.9)' : 'rgba(212, 175, 106, 0.68)');
    txt.setAttribute('font-size', '11');
    txt.setAttribute('font-weight', '600');
    txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
    txt.textContent = inZone
      ? '✓ цена в зоне · обычно ход кончается здесь'
      : 'зона завершения хода · обычно импульс затухает здесь';
    overlaySvg.append(txt);
  }

  // Real empirical backtest on loaded closed candles of this coin (no hardcoded stats)
  function computeRealBreakoutMFE(closed, isUp, mults, lookback = 20, horizon = 12) {
    const n = closed.length;
    const hits = mults.map(() => 0);
    let total = 0;
    let lastSigIdx = -999;
    if (n < lookback + horizon + 5) return { total: 0, hits };

    for (let i = lookback + 1; i < n - horizon; i++) {
      if (i - lastSigIdx < 6) continue;
      let refLvl = isUp ? -Infinity : Infinity;
      for (let k = i - lookback; k < i; k++) {
        if (isUp && closed[k].high > refLvl) refLvl = closed[k].high;
        if (!isUp && closed[k].low < refLvl) refLvl = closed[k].low;
      }
      const broke = isUp ? (closed[i].close > refLvl) : (closed[i].close < refLvl);
      if (!broke) continue;

      let trSum = 0;
      for (let k = Math.max(1, i - 13); k <= i; k++) {
        trSum += Math.max(
          closed[k].high - closed[k].low,
          Math.abs(closed[k].high - closed[k - 1].close),
          Math.abs(closed[k].low - closed[k - 1].close)
        );
      }
      const localAtr = trSum / Math.min(14, i);
      if (localAtr <= 0) continue;

      let mfe = 0;
      for (let k = i + 1; k <= i + horizon; k++) {
        const move = isUp ? (closed[k].high - refLvl) : (refLvl - closed[k].low);
        if (move > mfe) mfe = move;
      }
      total++;
      lastSigIdx = i;
      mults.forEach((m, idx) => {
        if (mfe >= m * localAtr) hits[idx]++;
      });
    }
    return { total, hits };
  }

  // Post-breakout 3 target levels shown dynamically on hover / tap of breakout pill
  function renderPostBreakoutTargets(st) {
    if (!activeBreakDir || !st || !st.bars || st.bars.length < 20) return;
    const isUp = activeBreakDir === 'up';
    const level = isUp ? lastBreakMeta.up : lastBreakMeta.dn;
    if (!level || !Number.isFinite(level)) return;

    const closed = st.bars.slice(0, -1);
    const atr = Math.max(computeAtr(closed, 20), level * 0.008);
    const mults = [1.5, 3.0, 4.5];
    const emp = computeRealBreakoutMFE(closed, isUp, mults, 20, 12);

    const color = isUp ? '#34d399' : '#fb7185';
    const strokeCol = isUp ? 'rgba(52, 211, 153, 0.7)' : 'rgba(251, 113, 133, 0.7)';
    const xRight = chartBox.clientWidth - 76;
    const xLeft = Math.max(80, Math.round(chartBox.clientWidth * 0.48));

    mults.forEach((mult, idx) => {
      const targetPx = isUp ? (level + atr * mult) : (level - atr * mult);
      const y = series.priceToCoordinate(targetPx);
      if (y == null || !Number.isFinite(y) || y < 14 || y > chartBox.clientHeight - 36) return;
      const pct = ((targetPx - level) / level) * 100;
      const sign = pct >= 0 ? '+' : '';

      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', xLeft);
      line.setAttribute('x2', xRight);
      line.setAttribute('y1', y.toFixed(1));
      line.setAttribute('y2', y.toFixed(1));
      line.setAttribute('stroke', strokeCol);
      line.setAttribute('stroke-width', '1.2');
      line.setAttribute('stroke-dasharray', '4 4');
      overlaySvg.append(line);

      const statSuffix = emp.total >= 5 ? ` (${emp.hits[idx]} из ${emp.total})` : '';
      const label = `${sign}${pct.toFixed(1)}% -> ${fmtPx(targetPx)} · ${mult.toFixed(1)}×ATR${statSuffix}`;
      const txt = document.createElementNS(svgNS, 'text');
      txt.setAttribute('x', xRight - 8);
      txt.setAttribute('y', (y - 5).toFixed(1));
      txt.setAttribute('text-anchor', 'end');
      txt.setAttribute('fill', color);
      txt.setAttribute('font-size', '11.5');
      txt.setAttribute('font-weight', '700');
      txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
      txt.textContent = label;
      overlaySvg.append(txt);
    });
  }

  // Historical closed targets (Ц1 ✓, Ц2 ✓, Ц2 ✕) on past swings when Ladder is enabled
  function renderHistoricalTargets(bars) {
    const ladderCb = byId('thsP4Ladder');
    if (!ladderCb || !ladderCb.checked || !bars || bars.length < 40) return;

    const closed = bars.slice(0, -1);
    const n = closed.length;
    const look = 4;
    const pivots = [];
    for (let i = look; i < n - look; i++) {
      let isHi = true, isLo = true;
      for (let j = i - look; j <= i + look; j++) {
        if (j === i) continue;
        if (closed[j].high >= closed[i].high) isHi = false;
        if (closed[j].low <= closed[i].low) isLo = false;
      }
      if (isHi) pivots.push({ idx: i, type: 'H', price: closed[i].high, time: closed[i].time });
      else if (isLo) pivots.push({ idx: i, type: 'L', price: closed[i].low, time: closed[i].time });
    }

    // Keep alternating pivots and evaluate the last 4 completed swings (excluding the very latest live swing)
    const clean = [];
    for (const p of pivots) {
      if (!clean.length || clean[clean.length - 1].type !== p.type) {
        clean.push(p);
      } else {
        const prev = clean[clean.length - 1];
        if ((p.type === 'H' && p.price > prev.price) || (p.type === 'L' && p.price < prev.price)) {
          clean[clean.length - 1] = p;
        }
      }
    }
    if (clean.length < 4) return;

    const swings = [];
    for (let i = Math.max(0, clean.length - 6); i < clean.length - 2; i++) {
      const a = clean[i];
      const b = clean[i + 1];
      const endIdx = Math.min(n - 1, (clean[i + 2] ? clean[i + 2].idx : n - 1));
      const range = Math.abs(b.price - a.price);
      if (range / Math.max(1e-9, b.price) < 0.008) continue;

      const isUpImpulse = b.type === 'H';
      // Pullback targets from swing extreme b back toward a: Ц1 (23.6%), Ц2 (38.2%)
      const c1 = isUpImpulse ? (b.price - range * 0.236) : (b.price + range * 0.236);
      const c2 = isUpImpulse ? (b.price - range * 0.382) : (b.price + range * 0.382);

      let hit1 = false, hit2 = false;
      for (let k = b.idx + 1; k <= endIdx; k++) {
        if (isUpImpulse) {
          if (closed[k].low <= c1) hit1 = true;
          if (closed[k].low <= c2) hit2 = true;
        } else {
          if (closed[k].high >= c1) hit1 = true;
          if (closed[k].high >= c2) hit2 = true;
        }
      }
      swings.push({ time: b.time, c1, c2, hit1, hit2 });
    }

    const drawTargetTag = (time, price, label, hit) => {
      const x = chart.timeScale().timeToCoordinate(time);
      const y = series.priceToCoordinate(price);
      if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < 24 || x > chartBox.clientWidth - 110 || y < 16 || y > chartBox.clientHeight - 40) return;

      const w = 44, h = 18;
      const rx = x - w / 2, ry = y - h / 2;
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', rx.toFixed(1));
      rect.setAttribute('y', ry.toFixed(1));
      rect.setAttribute('width', w);
      rect.setAttribute('height', h);
      rect.setAttribute('rx', '9');
      rect.setAttribute('fill', hit ? 'rgba(14, 38, 32, 0.68)' : 'rgba(24, 30, 42, 0.64)');
      rect.setAttribute('stroke', hit ? 'rgba(34, 211, 156, 0.7)' : 'rgba(148, 163, 184, 0.45)');
      rect.setAttribute('stroke-width', '1');
      overlaySvg.append(rect);

      const txt = document.createElementNS(svgNS, 'text');
      txt.setAttribute('x', x.toFixed(1));
      txt.setAttribute('y', (y + 4).toFixed(1));
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('fill', hit ? '#6ee7b7' : '#94a3b8');
      txt.setAttribute('font-size', '10.5');
      txt.setAttribute('font-weight', '700');
      txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
      txt.textContent = label;
      overlaySvg.append(txt);
    };

    const placed = [];
    const canPlace = (x, y) => !placed.some((p) => Math.abs(p.x - x) < 48 && Math.abs(p.y - y) < 21);
    swings.forEach((s) => {
      const x = chart.timeScale().timeToCoordinate(s.time);
      const y1 = series.priceToCoordinate(s.c1);
      const y2 = series.priceToCoordinate(s.c2);
      if (x != null && y1 != null && canPlace(x, y1)) {
        placed.push({ x, y: y1 });
        drawTargetTag(s.time, s.c1, s.hit1 ? 'Ц1 ✓' : 'Ц1 ✕', s.hit1);
      }
      if (x != null && y2 != null && canPlace(x, y2)) {
        placed.push({ x, y: y2 });
        drawTargetTag(s.time, s.c2, s.hit2 ? 'Ц2 ✓' : 'Ц2 ✕', s.hit2);
      }
    });
  }

  let rafId = 0;
  function renderOverlays() {
    rafId = 0;
    while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
    const st = getState ? getState() : null;
    if (!st || !st.bars || st.bars.length < 16) return;

    // A0. Soft move exhaustion band (when Ladder is ON)
    renderExhaustionBand(st.bars);

    // A. Historical closed targets (when Ladder is ON)
    renderHistoricalTargets(st.bars);

    // B. Interactive breakout probability pills + hover/tap post-breakout targets
    renderBreakoutPills(st);
    renderPostBreakoutTargets(st);

    // C. Flat box overlay (when #thsP5Flat is ON)
    if (flatCb && flatCb.checked) {
      const box = detectFlatBox(st.bars);
      if (box) {
        const x1 = chart.timeScale().timeToCoordinate(box.startTime);
        const x2 = chart.timeScale().timeToCoordinate(box.endTime);
        const yTop = series.priceToCoordinate(box.hi);
        const yBot = series.priceToCoordinate(box.lo);
        if (![x1, x2, yTop, yBot].some((v) => v == null || !Number.isFinite(v))) {
          const left = Math.min(x1, x2);
          const width = Math.max(24, Math.abs(x2 - x1) + 12);
          const top = Math.min(yTop, yBot);
          const height = Math.max(12, Math.abs(yBot - yTop));

          const rect = document.createElementNS(svgNS, 'rect');
          rect.setAttribute('x', left.toFixed(1));
          rect.setAttribute('y', top.toFixed(1));
          rect.setAttribute('width', width.toFixed(1));
          rect.setAttribute('height', height.toFixed(1));
          rect.setAttribute('rx', '6');
          rect.setAttribute('fill', 'rgba(96, 165, 250, 0.09)');
          rect.setAttribute('stroke', 'rgba(125, 211, 252, 0.78)');
          rect.setAttribute('stroke-width', '1.5');
          rect.setAttribute('stroke-dasharray', '6 4');
          overlaySvg.append(rect);

          const tag = box.active ? 'Флэт' : 'Недавний флэт';
          const label = `${tag} · ${box.len} св. · ${box.pct.toFixed(1)}%`;
          const pillW = label.length * 7.2 + 20;
          const pillY = Math.max(8, top - 24);
          const pill = document.createElementNS(svgNS, 'rect');
          pill.setAttribute('x', left.toFixed(1));
          pill.setAttribute('y', pillY.toFixed(1));
          pill.setAttribute('width', pillW.toFixed(1));
          pill.setAttribute('height', '20');
          pill.setAttribute('rx', '5');
          pill.setAttribute('fill', 'rgba(15, 29, 48, 0.94)');
          pill.setAttribute('stroke', 'rgba(125, 211, 252, 0.72)');
          pill.setAttribute('stroke-width', '1');
          overlaySvg.append(pill);

          const txt = document.createElementNS(svgNS, 'text');
          txt.setAttribute('x', (left + 10).toFixed(1));
          txt.setAttribute('y', (pillY + 14).toFixed(1));
          txt.setAttribute('fill', '#e0f2fe');
          txt.setAttribute('font-size', '11.5');
          txt.setAttribute('font-weight', '700');
          txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
          txt.textContent = label;
          overlaySvg.append(txt);
        }
      }
    }
  }

  function scheduleAll() {
    if (!rafId) rafId = requestAnimationFrame(() => {
      renderOverlays();
      updateCountdownAndWatermark();
    });
  }

  if (flatCb) {
    flatCb.addEventListener('change', () => {
      try { localStorage.setItem(FLAT_KEY, flatCb.checked ? '1' : '0'); } catch {}
      scheduleAll();
    });
  }
  if (optionsBox) {
    optionsBox.addEventListener('change', scheduleAll);
  }

  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleAll); } catch {}
  window.addEventListener('resize', scheduleAll);
  setInterval(scheduleAll, 2000);

  // 5. Add "Чистый график" & "Вернуть" buttons into ui2 layers panel after ui2 initializes
  function mountCleanChartButtons() {
    if (!optionsBox || optionsBox.querySelector('.ths-p5-clean-bar')) return;
    const searchInp = optionsBox.querySelector('.u2-layer-search');
    if (!searchInp) return;

    const bar = document.createElement('div');
    bar.className = 'ths-p5-clean-bar';
    const btnClean = document.createElement('button');
    btnClean.type = 'button';
    btnClean.className = 'ths-p5-clean-btn';
    btnClean.textContent = '✨ Чистый график';
    btnClean.title = 'Выключить все слои в один клик';

    const btnRestore = document.createElement('button');
    btnRestore.type = 'button';
    btnRestore.className = 'ths-p5-clean-btn is-restore';
    btnRestore.textContent = '↺ Вернуть';
    btnRestore.title = 'Вернуть предыдущий набор слоёв';

    function setChecked(cb, val) {
      if (cb.checked === val) return;
      cb.checked = val;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }

    btnClean.addEventListener('click', () => {
      const cbs = Array.from(optionsBox.querySelectorAll('input[type="checkbox"]'));
      const activeIds = cbs.filter((c) => c.checked).map((c) => c.id).filter(Boolean);
      if (activeIds.length) {
        try { localStorage.setItem(SNAP_KEY, JSON.stringify(activeIds)); } catch {}
      }
      cbs.forEach((c) => setChecked(c, false));
      scheduleAll();
    });

    btnRestore.addEventListener('click', () => {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(SNAP_KEY) || 'null'); } catch {}
      if (!Array.isArray(saved) || !saved.length) return;
      const set = new Set(saved);
      const cbs = Array.from(optionsBox.querySelectorAll('input[type="checkbox"]'));
      cbs.forEach((c) => setChecked(c, set.has(c.id)));
      scheduleAll();
    });

    bar.append(btnClean, btnRestore);
    searchInp.before(bar);
  }

  setTimeout(() => {
    mountCleanChartButtons();
    enableCrosshairLabels();
    scheduleAll();
  }, 150);
  setTimeout(() => {
    mountCleanChartButtons();
    enableCrosshairLabels();
    scheduleAll();
  }, 800);
})();