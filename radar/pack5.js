'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const api = window.__THS_RADAR__;
  const optionsBox = byId('options');
  const chartBox = byId('chart');
  if (!api || !chartBox) return;

  const { chart, series, getState, fmt } = api;
  const FLAT_KEY = 'ths_p5_flat_on';
  const SRZ_KEY = 'ths_p5_srz_on';
  const HTF_IMP_KEY = 'ths_p5_htf_imp_on';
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
  // 1b. Register "Зоны S/R (THS)" checkbox in #options BEFORE ui2.js runs
  let srzCb = byId('thsP5SRZones');
  if (optionsBox && !srzCb) {
    const lbl = document.createElement('label');
    srzCb = document.createElement('input');
    srzCb.type = 'checkbox';
    srzCb.id = 'thsP5SRZones';
    try { srzCb.checked = localStorage.getItem(SRZ_KEY) === '1'; } catch {}
    lbl.append(srzCb, document.createTextNode(' Зоны S/R (THS)'));
    optionsBox.append(lbl);
  }
  // 1c. Register "Импульсы старшего ТФ" checkbox in #options BEFORE ui2.js runs
  let htfImpCb = byId('thsP5HtfImpulse');
  if (optionsBox && !htfImpCb) {
    const lbl = document.createElement('label');
    htfImpCb = document.createElement('input');
    htfImpCb.type = 'checkbox';
    htfImpCb.id = 'thsP5HtfImpulse';
    try { htfImpCb.checked = localStorage.getItem(HTF_IMP_KEY) === '1'; } catch {}
    lbl.append(htfImpCb, document.createTextNode(' Импульсы старшего ТФ'));
    optionsBox.append(lbl);
  }

  // 2. Price-axis candle close countdown badge + subtle THS watermark inside #chart
  const cdBadge = document.createElement('div');
  cdBadge.className = 'ths-p5-countdown';
  cdBadge.hidden = true;
  chartBox.append(cdBadge);

  const htfLegend = document.createElement('div');
  htfLegend.className = 'ths-p5-htf-legend';
  htfLegend.hidden = true;
  chartBox.append(htfLegend);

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

    // Key 28-bar resistance & support WITH anchor bar timestamps (moves with candles!)
    const closed = bars.slice(0, -1);
    const win = closed.slice(-28);
    let hi = -Infinity, lo = Infinity;
    let hiTime = win[0].time, loTime = win[0].time;
    for (const b of win) {
      if (b.high > hi) { hi = b.high; hiTime = b.time; }
      if (b.low < lo) { lo = b.low; loTime = b.time; }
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

    lastBreakMeta = { up: hi, dn: lo, hiTime, loTime, anchorTime: win[0].time };
    placePill(pillUp, hi, true);
    placePill(pillDn, lo, false);
  }

  // Candle-anchored gradient zones: yellow exhaustion zone + green upper breakout zone + red lower breakout zone
  function renderExhaustionBand(bars) {
    const ladderCb = byId('thsP4Ladder');
    const srCb = byId('sr');
    const showZones = (ladderCb && ladderCb.checked) || (srCb && srCb.checked);
    if (!showZones || !bars || bars.length < 25) return;

    const closed = bars.slice(0, -1);
    const win = closed.slice(-28);
    let hi = -Infinity, lo = Infinity;
    let hiTime = win[0].time, loTime = win[0].time;
    for (const b of win) {
      if (b.high > hi) { hi = b.high; hiTime = b.time; }
      if (b.low < lo) { lo = b.low; loTime = b.time; }
    }
    const span = hi - lo;
    if (span <= 0) return;

    const xRight = Math.max(120, chartBox.clientWidth - 70);
    const atr = Math.max(computeAtr(closed, 20), (hi + lo) * 0.004);
    const lastClose = bars[bars.length - 1].close;

    // SVG linear gradients (vertical fade, no boxy side borders)
    const defs = document.createElementNS(svgNS, 'defs');
    const mkGrad = (id, cTop, oTop, cBot, oBot) => {
      const g = document.createElementNS(svgNS, 'linearGradient');
      g.setAttribute('id', id);
      g.setAttribute('x1', '0'); g.setAttribute('y1', '0');
      g.setAttribute('x2', '0'); g.setAttribute('y2', '1');
      const s1 = document.createElementNS(svgNS, 'stop');
      s1.setAttribute('offset', '0%'); s1.setAttribute('stop-color', cTop); s1.setAttribute('stop-opacity', oTop);
      const s2 = document.createElementNS(svgNS, 'stop');
      s2.setAttribute('offset', '100%'); s2.setAttribute('stop-color', cBot); s2.setAttribute('stop-opacity', oBot);
      g.append(s1, s2);
      return g;
    };
    defs.append(
      mkGrad('thsGoldZone', '#d4af6a', '0.11', '#d4af6a', '0.025'),
      mkGrad('thsUpZone', '#18d49c', activeBreakDir === 'up' ? '0.16' : '0.075', '#18d49c', '0.01'),
      mkGrad('thsDnZone', '#f24e63', '0.01', '#f24e63', activeBreakDir === 'dn' ? '0.16' : '0.075')
    );
    overlaySvg.append(defs);

    const clampX = (t) => {
      const c = chart.timeScale().timeToCoordinate(t);
      if (c == null || !Number.isFinite(c)) return null;
      return Math.max(0, Math.min(xRight - 10, c));
    };

    // 1. Yellow exhaustion zone anchored to the real impulse start candle
    if (ladderCb && ladderCb.checked) {
      const xStart = clampX(win[0].time);
      const zTop = lo + span * 0.80;
      const zBot = lo + span * 0.50;
      const y1 = series.priceToCoordinate(zTop);
      const y2 = series.priceToCoordinate(zBot);
      if (xStart != null && xStart < xRight - 20 && y1 != null && y2 != null && Number.isFinite(y1) && Number.isFinite(y2)) {
        const top = Math.min(y1, y2);
        const h = Math.max(10, Math.abs(y2 - y1));
        const w = xRight - xStart;

        const rect = document.createElementNS(svgNS, 'rect');
        rect.setAttribute('x', xStart.toFixed(1));
        rect.setAttribute('y', top.toFixed(1));
        rect.setAttribute('width', w.toFixed(1));
        rect.setAttribute('height', h.toFixed(1));
        rect.setAttribute('fill', 'url(#thsGoldZone)');
        overlaySvg.append(rect);

        // Clean top & bottom hairlines only (not a square box)
        [top, top + h].forEach((yy) => {
          const ln = document.createElementNS(svgNS, 'line');
          ln.setAttribute('x1', xStart.toFixed(1));
          ln.setAttribute('x2', xRight.toFixed(1));
          ln.setAttribute('y1', yy.toFixed(1));
          ln.setAttribute('y2', yy.toFixed(1));
          ln.setAttribute('stroke', 'rgba(212, 175, 106, 0.34)');
          ln.setAttribute('stroke-width', '1');
          overlaySvg.append(ln);
        });

        // Origin diamond marker at anchor candle
        const midY = top + h / 2;
        const dm = document.createElementNS(svgNS, 'polygon');
        dm.setAttribute('points', `${xStart},${midY - 4} ${xStart + 4},${midY} ${xStart},${midY + 4} ${xStart - 4},${midY}`);
        dm.setAttribute('fill', '#e6c47a');
        overlaySvg.append(dm);

        const inZone = lastClose >= zBot && lastClose <= zTop;
        const txt = document.createElementNS(svgNS, 'text');
        txt.setAttribute('x', (xStart + 10).toFixed(1));
        txt.setAttribute('y', (top + 15).toFixed(1));
        txt.setAttribute('fill', inZone ? 'rgba(245, 215, 140, 0.92)' : 'rgba(212, 175, 106, 0.72)');
        txt.setAttribute('font-size', '11');
        txt.setAttribute('font-weight', '600');
        txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
        txt.textContent = inZone
          ? '✓ цена в зоне · обычно ход кончается здесь'
          : 'зона завершения хода · обычно импульс затухает здесь';
        overlaySvg.append(txt);
      }
    }

    // 2. Green breakout zone ABOVE resistance hi (anchored to hiTime candle)
    const xHi = clampX(hiTime);
    const yHi = series.priceToCoordinate(hi);
    const yHiTop = series.priceToCoordinate(hi + atr * 2.6);
    if (xHi != null && xHi < xRight - 20 && yHi != null && Number.isFinite(yHi)) {
      const zTopY = (yHiTop != null && Number.isFinite(yHiTop)) ? Math.max(4, Math.min(yHi - 12, yHiTop)) : Math.max(4, yHi - 48);
      const zH = Math.max(10, yHi - zTopY);

      const gRect = document.createElementNS(svgNS, 'rect');
      gRect.setAttribute('x', xHi.toFixed(1));
      gRect.setAttribute('y', zTopY.toFixed(1));
      gRect.setAttribute('width', (xRight - xHi).toFixed(1));
      gRect.setAttribute('height', zH.toFixed(1));
      gRect.setAttribute('fill', 'url(#thsUpZone)');
      overlaySvg.append(gRect);

      // Anchor line from hi candle to right scale + circle marker on candle
      const hiLn = document.createElementNS(svgNS, 'line');
      hiLn.setAttribute('x1', xHi.toFixed(1));
      hiLn.setAttribute('x2', xRight.toFixed(1));
      hiLn.setAttribute('y1', yHi.toFixed(1));
      hiLn.setAttribute('y2', yHi.toFixed(1));
      hiLn.setAttribute('stroke', 'rgba(245, 185, 66, 0.85)');
      hiLn.setAttribute('stroke-width', '1.4');
      overlaySvg.append(hiLn);

      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('cx', xHi.toFixed(1));
      dot.setAttribute('cy', yHi.toFixed(1));
      dot.setAttribute('r', '3.5');
      dot.setAttribute('fill', '#f5b942');
      overlaySvg.append(dot);

      const lblX = Math.max(xHi + 10, xRight - ((ladderCb && ladderCb.checked) ? 395 : 215));
      if (lblX > xHi + 6 && lblX < xRight - 80) {
        const upTxt = document.createElementNS(svgNS, 'text');
        upTxt.setAttribute('x', lblX.toFixed(1));
        upTxt.setAttribute('y', (yHi - 8).toFixed(1));
        upTxt.setAttribute('text-anchor', 'end');
        upTxt.setAttribute('fill', 'rgba(52, 211, 153, 0.88)');
        upTxt.setAttribute('font-size', '11');
        upTxt.setAttribute('font-weight', '600');
        upTxt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
        upTxt.textContent = 'если пробьёт ↑';
        overlaySvg.append(upTxt);
      }
    }

    // 3. Red breakout zone BELOW support lo (anchored to loTime candle)
    const xLo = clampX(loTime);
    const yLo = series.priceToCoordinate(lo);
    const yLoBot = series.priceToCoordinate(lo - atr * 2.6);
    if (xLo != null && xLo < xRight - 20 && yLo != null && Number.isFinite(yLo)) {
      const maxY = chartBox.clientHeight - 32;
      const zBotY = (yLoBot != null && Number.isFinite(yLoBot)) ? Math.min(maxY, Math.max(yLo + 12, yLoBot)) : Math.min(maxY, yLo + 48);
      const zH = Math.max(10, zBotY - yLo);

      const rRect = document.createElementNS(svgNS, 'rect');
      rRect.setAttribute('x', xLo.toFixed(1));
      rRect.setAttribute('y', yLo.toFixed(1));
      rRect.setAttribute('width', (xRight - xLo).toFixed(1));
      rRect.setAttribute('height', zH.toFixed(1));
      rRect.setAttribute('fill', 'url(#thsDnZone)');
      overlaySvg.append(rRect);

      const loLn = document.createElementNS(svgNS, 'line');
      loLn.setAttribute('x1', xLo.toFixed(1));
      loLn.setAttribute('x2', xRight.toFixed(1));
      loLn.setAttribute('y1', yLo.toFixed(1));
      loLn.setAttribute('y2', yLo.toFixed(1));
      loLn.setAttribute('stroke', 'rgba(245, 185, 66, 0.85)');
      loLn.setAttribute('stroke-width', '1.4');
      overlaySvg.append(loLn);

      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('cx', xLo.toFixed(1));
      dot.setAttribute('cy', yLo.toFixed(1));
      dot.setAttribute('r', '3.5');
      dot.setAttribute('fill', '#f5b942');
      overlaySvg.append(dot);

      const lblX = Math.max(xLo + 10, xRight - ((ladderCb && ladderCb.checked) ? 395 : 215));
      if (lblX > xLo + 6 && lblX < xRight - 80) {
        const dnTxt = document.createElementNS(svgNS, 'text');
        dnTxt.setAttribute('x', lblX.toFixed(1));
        dnTxt.setAttribute('y', (yLo + 16).toFixed(1));
        dnTxt.setAttribute('text-anchor', 'end');
        dnTxt.setAttribute('fill', 'rgba(251, 113, 133, 0.88)');
        dnTxt.setAttribute('font-size', '11');
        dnTxt.setAttribute('font-weight', '600');
        dnTxt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
        dnTxt.textContent = 'если пробьёт ↓';
        overlaySvg.append(dnTxt);
      }
    }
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
    const xRight = chartBox.clientWidth - 70;
    const anchorT = isUp ? lastBreakMeta.hiTime : lastBreakMeta.loTime;
    const anchorCoord = anchorT != null ? chart.timeScale().timeToCoordinate(anchorT) : null;
    const xLeft = (anchorCoord != null && Number.isFinite(anchorCoord)) ? Math.max(0, Math.min(xRight - 60, anchorCoord)) : Math.max(80, Math.round(chartBox.clientWidth * 0.45));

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

  // Soft LuxAlgo / BigBeluga style S/R Demand & Supply Zones (#thsP5SRZones)
  function renderSoftSRZones(bars) {
    if (!srzCb || !srzCb.checked || !bars || bars.length < 30) return;
    const closed = bars.slice(0, -1);
    const n = closed.length;
    const lastClose = bars[bars.length - 1].close;
    const atr = Math.max(computeAtr(closed, 20), lastClose * 0.004);
    const bandTol = atr * 0.85;
    const look = 4;

    const pivots = [];
    for (let i = look; i < n - look; i++) {
      let isHi = true, isLo = true;
      for (let j = i - look; j <= i + look; j++) {
        if (j === i) continue;
        if (closed[j].high >= closed[i].high) isHi = false;
        if (closed[j].low <= closed[i].low) isLo = false;
      }
      if (isHi) pivots.push({ price: closed[i].high, body: Math.max(closed[i].open, closed[i].close), idx: i, time: closed[i].time });
      if (isLo) pivots.push({ price: closed[i].low, body: Math.min(closed[i].open, closed[i].close), idx: i, time: closed[i].time });
    }

    // Cluster nearby pivots into clean zones
    const zones = [];
    for (const p of pivots) {
      let match = zones.find((z) => Math.abs(z.mid - p.price) <= bandTol);
      if (match) {
        match.hi = Math.max(match.hi, p.price, p.body);
        match.lo = Math.min(match.lo, p.price, p.body);
        match.mid = (match.hi + match.lo) / 2;
        match.touches += 1;
        match.lastIdx = Math.max(match.lastIdx, p.idx);
        if (p.idx < match.firstIdx) { match.firstIdx = p.idx; match.firstTime = p.time; }
      } else {
        const hi = Math.max(p.price, p.body);
        const lo = Math.min(p.price, p.body);
        zones.push({
          hi: hi === lo ? hi + atr * 0.22 : hi,
          lo: hi === lo ? lo - atr * 0.22 : lo,
          mid: p.price,
          touches: 1,
          firstIdx: p.idx,
          lastIdx: p.idx,
          firstTime: p.time
        });
      }
    }

    // Cap overly tall zones to 1.35 * ATR so they stay sleek like LuxAlgo / BigBeluga
    zones.forEach((z) => {
      if (z.hi - z.lo > atr * 1.35) {
        const half = atr * 0.65;
        z.hi = z.mid + half;
        z.lo = z.mid - half;
      }
      z.score = z.touches * 3 + (z.lastIdx / n) * 2;
    });

    const supports = zones.filter((z) => z.mid < lastClose).sort((a, b) => b.score - a.score);
    const resists  = zones.filter((z) => z.mid >= lastClose).sort((a, b) => b.score - a.score);

    const pickNonOverlapping = (list, limit) => {
      const out = [];
      for (const z of list) {
        if (out.length >= limit) break;
        if (out.some((o) => !(z.hi < o.lo - atr * 0.3 || z.lo > o.hi + atr * 0.3))) continue;
        out.push(z);
      }
      return out;
    };

    const chosen = [
      ...pickNonOverlapping(supports, 3).map((z) => ({ ...z, kind: 'sup' })),
      ...pickNonOverlapping(resists, 3).map((z) => ({ ...z, kind: 'res' }))
    ];
    if (!chosen.length) return;

    const xRight = Math.max(120, chartBox.clientWidth - 70);
    // Horizontal soft gradients (LuxAlgo / BigBeluga style)
    const defs = document.createElementNS(svgNS, 'defs');
    const mkHGrad = (id, col, o1, o2) => {
      const g = document.createElementNS(svgNS, 'linearGradient');
      g.setAttribute('id', id);
      g.setAttribute('x1', '0'); g.setAttribute('y1', '0');
      g.setAttribute('x2', '1'); g.setAttribute('y2', '0');
      const s1 = document.createElementNS(svgNS, 'stop');
      s1.setAttribute('offset', '0%'); s1.setAttribute('stop-color', col); s1.setAttribute('stop-opacity', o1);
      const s2 = document.createElementNS(svgNS, 'stop');
      s2.setAttribute('offset', '100%'); s2.setAttribute('stop-color', col); s2.setAttribute('stop-opacity', o2);
      g.append(s1, s2);
      return g;
    };
    defs.append(
      mkHGrad('thsSupZone', '#10b981', '0.18', '0.07'),
      mkHGrad('thsResZone', '#f43f5e', '0.18', '0.07')
    );
    overlaySvg.append(defs);

    chosen.forEach((z) => {
      const yTop = series.priceToCoordinate(z.hi);
      const yBot = series.priceToCoordinate(z.lo);
      if (yTop == null || yBot == null || !Number.isFinite(yTop) || !Number.isFinite(yBot)) return;
      const top = Math.min(yTop, yBot);
      const h = Math.max(10, Math.abs(yBot - yTop));
      if (top + h < 0 || top > chartBox.clientHeight - 28) return;

      const rawX = chart.timeScale().timeToCoordinate(z.firstTime);
      const left = (rawX != null && Number.isFinite(rawX)) ? Math.max(0, Math.min(xRight - 40, rawX)) : 0;
      const w = Math.max(30, xRight - left);
      const isSup = z.kind === 'sup';

      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', left.toFixed(1));
      rect.setAttribute('y', top.toFixed(1));
      rect.setAttribute('width', w.toFixed(1));
      rect.setAttribute('height', h.toFixed(1));
      rect.setAttribute('rx', '3');
      rect.setAttribute('fill', isSup ? 'url(#thsSupZone)' : 'url(#thsResZone)');
      overlaySvg.append(rect);

      // Soft top & bottom borders (no harsh vertical box)
      const edgeCol = isSup ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)';
      [top, top + h].forEach((yy) => {
        const ln = document.createElementNS(svgNS, 'line');
        ln.setAttribute('x1', left.toFixed(1));
        ln.setAttribute('x2', xRight.toFixed(1));
        ln.setAttribute('y1', yy.toFixed(1));
        ln.setAttribute('y2', yy.toFixed(1));
        ln.setAttribute('stroke', edgeCol);
        ln.setAttribute('stroke-width', '1');
        overlaySvg.append(ln);
      });

      const lbl = `${isSup ? 'Поддержка' : 'Сопротивление'} · ${fmtPx(z.lo)} - ${fmtPx(z.hi)}${z.touches > 1 ? ` · ${z.touches}x` : ''}`;
      const txt = document.createElementNS(svgNS, 'text');
      txt.setAttribute('x', (left + 8).toFixed(1));
      txt.setAttribute('y', (top + Math.min(h - 3, Math.max(12, h / 2 + 4))).toFixed(1));
      txt.setAttribute('fill', isSup ? 'rgba(110, 231, 183, 0.85)' : 'rgba(253, 164, 175, 0.85)');
      txt.setAttribute('font-size', '10.5');
      txt.setAttribute('font-weight', '600');
      txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
      txt.textContent = lbl;
      overlaySvg.append(txt);
    });
  }
  // 4e. Higher-Timeframe (HTF) Impulse Candles & Live Zones (deep 180-bar Hyperliquid history)
  const HTF_CFG = {
    '15m': { label: '4H', interval: '4h', sec: 14400, count: 180, minBars: 8, week: false },
    '1h':  { label: '1D', interval: '1d', sec: 86400, count: 180, minBars: 12, week: false },
    '4h':  { label: '1D', interval: '1d', sec: 86400, count: 180, minBars: 4, week: false },
    '1d':  { label: '1W', interval: '1w', sec: 604800, count: 104, minBars: 4, week: true }
  };

  const htfCache = new Map(); // key: `${coin}_${interval}` -> { ts, bars, loading, failed }
  const HTF_TTL_MS = 5 * 60 * 1000;

  function ensureHtfBars(coin, cfg) {
    if (!coin || !cfg) return null;
    const key = `${coin}_${cfg.interval}`;
    const entry = htfCache.get(key);
    const now = Date.now();
    if (entry && entry.bars && now - entry.ts < HTF_TTL_MS) return entry.bars;
    if (entry && entry.loading) return entry.bars || null;
    if (entry && entry.failed && now - entry.ts < 30000) return entry.bars || null;

    const next = { ts: now, bars: entry ? entry.bars : null, loading: true, failed: false };
    htfCache.set(key, next);
    const endTime = now;
    const startTime = endTime - cfg.count * cfg.sec * 1000;

    fetch('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'candleSnapshot',
        req: { coin, interval: cfg.interval, startTime, endTime }
      })
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((raw) => {
        if (!Array.isArray(raw) || raw.length < 5) throw new Error('empty');
        const parsed = raw.map((c) => ({
          time: Math.floor(Number(c.t) / 1000),
          open: Number(c.o),
          high: Number(c.h),
          low: Number(c.l),
          close: Number(c.c),
          volume: Number(c.v || 0)
        })).filter((b) => Number.isFinite(b.time) && Number.isFinite(b.close));
        htfCache.set(key, { ts: Date.now(), bars: parsed, loading: false, failed: false });
        scheduleAll();
      })
      .catch(() => {
        htfCache.set(key, { ts: Date.now(), bars: next.bars, loading: false, failed: true });
      });

    return next.bars;
  }

  function medianNum(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function htfBucketStart(secTs, cfg) {
    if (cfg.week) {
      return Math.floor((secTs - 345600) / 604800) * 604800 + 345600;
    }
    return Math.floor(secTs / cfg.sec) * cfg.sec;
  }

  function analyzeHtfBoxes(boxes, cfg, depthLabel) {
    const closedFull = boxes.filter((b) => !b.isCurrent && (b.count == null || b.count >= cfg.minBars));
    if (closedFull.length < 3) {
      return { cfg, boxes: [], liveCount: 0, absorbedCount: 0, depthLabel };
    }

    const bodies = closedFull.map((b) => Math.abs(b.close - b.open));
    const vols = closedFull.map((b) => b.volume).filter((v) => v > 0);
    const medBody = Math.max(medianNum(bodies), 1e-12);
    const medVol = vols.length >= 3 ? medianNum(vols) : 0;

    let liveCount = 0;
    let absorbedCount = 0;
    const lastBoxIdx = boxes.length - 1;

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      b.body = Math.abs(b.close - b.open);
      b.range = Math.max(b.high - b.low, 1e-12);
      b.bodyRatio = b.body / b.range;
      b.dir = b.close >= b.open ? 1 : -1;
      b.strength = b.body / medBody;
      b.volRatio = medVol > 0 ? b.volume / medVol : 1;
      b.isImpulse = false;
      b.absorbed = false;

      if (b.isCurrent || (b.count != null && b.count < cfg.minBars)) continue;

      const strongBody = b.strength >= 1.25 && b.bodyRatio >= 0.48;
      const volOk = medVol <= 0 || b.volRatio >= 1.1 || b.strength >= 1.65;
      if (strongBody && volOk) {
        b.isImpulse = true;
        // Honest absorption check on subsequent closed HTF candles
        for (let k = i + 1; k < lastBoxIdx; k++) {
          const c = boxes[k].close;
          if ((b.dir > 0 && c < b.open) || (b.dir < 0 && c > b.open)) {
            b.absorbed = true;
            break;
          }
        }
        if (b.absorbed) absorbedCount++;
        else liveCount++;
      }
    }

    return { cfg, boxes, liveCount, absorbedCount, depthLabel };
  }

  function computeHtfImpulses(bars, tf, coin) {
    const cfg = HTF_CFG[tf] || HTF_CFG['1h'];
    const htfBars = ensureHtfBars(coin, cfg);

    if (htfBars && htfBars.length >= 6) {
      const lastIdx = htfBars.length - 1;
      const tfSec = TF_SEC[tf] || 3600;
      const boxes = htfBars.map((hb, idx) => ({
        key: hb.time,
        startTime: hb.time,
        endTime: hb.time + Math.max(tfSec, cfg.sec - tfSec),
        open: hb.open,
        high: hb.high,
        low: hb.low,
        close: hb.close,
        volume: hb.volume,
        count: null,
        isCurrent: idx === lastIdx
      }));
      return analyzeHtfBoxes(boxes, cfg, `${htfBars.length - 1} св.`);
    }

    // Fallback: aggregate from locally loaded chart bars while HTF history loads
    if (!bars || bars.length < 20) return { cfg, boxes: [], liveCount: 0, absorbedCount: 0, depthLabel: '' };
    const map = new Map();
    const lastIdx = bars.length - 1;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const t = Number(b.time);
      if (!Number.isFinite(t)) continue;
      const key = htfBucketStart(t, cfg);
      let box = map.get(key);
      if (!box) {
        box = {
          key,
          startTime: t,
          endTime: t,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: Number(b.volume || 0),
          count: 1,
          isCurrent: i === lastIdx
        };
        map.set(key, box);
      } else {
        box.endTime = t;
        if (b.high > box.high) box.high = b.high;
        if (b.low < box.low) box.low = b.low;
        box.close = b.close;
        box.volume += Number(b.volume || 0);
        box.count += 1;
        if (i === lastIdx) box.isCurrent = true;
      }
    }
    const boxes = Array.from(map.values()).sort((a, b) => a.key - b.key);
    return analyzeHtfBoxes(boxes, cfg, 'локально');
  }

  function renderHtfImpulses(st) {
    if (!htfImpCb || !htfImpCb.checked) {
      htfLegend.hidden = true;
      return;
    }
    const { cfg, boxes, liveCount, absorbedCount, depthLabel } = computeHtfImpulses(st.bars, st.tf, st.coin);
    if (!boxes.length) {
      htfLegend.hidden = true;
      return;
    }

    const isLight = document.body.getAttribute('data-ths-mode') === 'light';
    const chartW = chartBox.clientWidth || 800;
    const chartH = chartBox.clientHeight || 480;
    const xRight = Math.max(120, chartW - 68);
    const curPx = st.bars.at(-1).close;
    const firstChartTime = Number(st.bars[0].time);
    const tfSec = TF_SEC[st.tf] || 3600;
    const barsPerBox = Math.max(1, Math.round(cfg.sec / tfSec));
    const barStepPx = (() => {
      if (st.bars.length < 2) return 6;
      const xa = chart.timeScale().timeToCoordinate(st.bars[st.bars.length - 2].time);
      const xb = chart.timeScale().timeToCoordinate(st.bars[st.bars.length - 1].time);
      return (xa != null && xb != null && xb > xa) ? Math.max(2, Math.min(24, xb - xa)) : 6;
    })();
    const boxWidthPx = Math.max(10, barsPerBox * barStepPx);

    const liveAll = boxes.filter((b) => b.isImpulse && !b.absorbed);
    const liveBull = liveAll.filter((b) => b.dir > 0).length;
    const liveBear = liveAll.filter((b) => b.dir < 0).length;
    const totalImp = liveCount + absorbedCount;
    const absPct = totalImp > 0 ? Math.round((absorbedCount / totalImp) * 100) : 0;
    htfLegend.textContent = `⊞ Импульсы ${cfg.label} (${depthLabel}) · живых: ${liveCount} (${liveBull}↑ / ${liveBear}↓) · поглощ.: ${absorbedCount}/${totalImp} (${absPct}%)`;
    htfLegend.hidden = false;

    // 1. Draw visible HTF boxes (ordinary gray, absorbed dimmed, live bright)
    boxes.forEach((b) => {
      if (b.endTime < firstChartTime) return;
      const x1Raw = chart.timeScale().timeToCoordinate(b.startTime);
      const x2Raw = chart.timeScale().timeToCoordinate(b.endTime);
      if (x1Raw == null && x2Raw == null) return;
      const leftRaw = x1Raw != null ? x1Raw - barStepPx * 0.42 : (x2Raw - boxWidthPx);
      const rightRaw = x2Raw != null ? x2Raw + barStepPx * 0.42 : (x1Raw + boxWidthPx);
      if (rightRaw < 0 || leftRaw > xRight) return;

      const left = Math.max(0, leftRaw);
      const right = Math.min(xRight, rightRaw);
      const width = Math.max(4, right - left);

      const yOpen = series.priceToCoordinate(b.open);
      const yClose = series.priceToCoordinate(b.close);
      const yHigh = series.priceToCoordinate(b.high);
      const yLow = series.priceToCoordinate(b.low);
      if ([yOpen, yClose, yHigh, yLow].some((v) => v == null || !Number.isFinite(v))) return;

      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(2, Math.abs(yClose - yOpen));
      const midX = (left + right) / 2;

      let fillCol, strokeCol, wickCol, strokeW = '1', dash = '';
      if (!b.isImpulse) {
        fillCol = isLight ? 'rgba(100, 116, 139, 0.05)' : 'rgba(148, 163, 184, 0.045)';
        strokeCol = isLight ? 'rgba(100, 116, 139, 0.24)' : 'rgba(148, 163, 184, 0.22)';
        wickCol = isLight ? 'rgba(100, 116, 139, 0.28)' : 'rgba(148, 163, 184, 0.26)';
      } else if (b.absorbed) {
        fillCol = b.dir > 0 ? 'rgba(52, 211, 153, 0.05)' : 'rgba(248, 113, 113, 0.05)';
        strokeCol = b.dir > 0 ? 'rgba(52, 211, 153, 0.34)' : 'rgba(248, 113, 113, 0.34)';
        wickCol = strokeCol;
        dash = '4 3';
      } else {
        fillCol = b.dir > 0
          ? (isLight ? 'rgba(16, 185, 129, 0.16)' : 'rgba(52, 211, 153, 0.16)')
          : (isLight ? 'rgba(239, 68, 68, 0.16)' : 'rgba(248, 113, 113, 0.16)');
        strokeCol = b.dir > 0 ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171');
        wickCol = strokeCol;
        strokeW = '1.6';
      }

      if (yHigh < bodyTop - 1) {
        const wUp = document.createElementNS(svgNS, 'line');
        wUp.setAttribute('x1', midX.toFixed(1));
        wUp.setAttribute('x2', midX.toFixed(1));
        wUp.setAttribute('y1', yHigh.toFixed(1));
        wUp.setAttribute('y2', bodyTop.toFixed(1));
        wUp.setAttribute('stroke', wickCol);
        wUp.setAttribute('stroke-width', b.isImpulse && !b.absorbed ? '1.4' : '1');
        overlaySvg.append(wUp);
      }
      if (yLow > bodyTop + bodyH + 1) {
        const wDn = document.createElementNS(svgNS, 'line');
        wDn.setAttribute('x1', midX.toFixed(1));
        wDn.setAttribute('x2', midX.toFixed(1));
        wDn.setAttribute('y1', (bodyTop + bodyH).toFixed(1));
        wDn.setAttribute('y2', yLow.toFixed(1));
        wDn.setAttribute('stroke', wickCol);
        wDn.setAttribute('stroke-width', b.isImpulse && !b.absorbed ? '1.4' : '1');
        overlaySvg.append(wDn);
      }

      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', left.toFixed(1));
      rect.setAttribute('y', bodyTop.toFixed(1));
      rect.setAttribute('width', width.toFixed(1));
      rect.setAttribute('height', bodyH.toFixed(1));
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', fillCol);
      rect.setAttribute('stroke', strokeCol);
      rect.setAttribute('stroke-width', strokeW);
      if (dash) rect.setAttribute('stroke-dasharray', dash);
      overlaySvg.append(rect);

      if (b.isImpulse) {
        if (!b.absorbed) {
          const baseLn = document.createElementNS(svgNS, 'line');
          baseLn.setAttribute('x1', left.toFixed(1));
          baseLn.setAttribute('x2', right.toFixed(1));
          baseLn.setAttribute('y1', yOpen.toFixed(1));
          baseLn.setAttribute('y2', yOpen.toFixed(1));
          baseLn.setAttribute('stroke', strokeCol);
          baseLn.setAttribute('stroke-width', '2.6');
          overlaySvg.append(baseLn);

          const dot = document.createElementNS(svgNS, 'circle');
          dot.setAttribute('cx', right.toFixed(1));
          dot.setAttribute('cy', yOpen.toFixed(1));
          dot.setAttribute('r', '3.4');
          dot.setAttribute('fill', strokeCol);
          overlaySvg.append(dot);
        } else {
          const ring = document.createElementNS(svgNS, 'circle');
          ring.setAttribute('cx', right.toFixed(1));
          ring.setAttribute('cy', yOpen.toFixed(1));
          ring.setAttribute('r', '3');
          ring.setAttribute('fill', 'none');
          ring.setAttribute('stroke', strokeCol);
          ring.setAttribute('stroke-width', '1.3');
          overlaySvg.append(ring);
        }
      }
    });

    // 2. Live Impulse Zones Map (including older live zones from 180-bar history whose box is off-screen left)
    const liveAbove = liveAll
      .filter((b) => b.open >= curPx)
      .sort((a, b) => Math.abs(a.open - curPx) - Math.abs(b.open - curPx))
      .slice(0, 3);
    const liveBelow = liveAll
      .filter((b) => b.open < curPx)
      .sort((a, b) => Math.abs(a.open - curPx) - Math.abs(b.open - curPx))
      .slice(0, 3);
    const liveZones = [...liveAbove, ...liveBelow];
    const usedPillY = [];

    liveZones.forEach((b) => {
      const yBase = series.priceToCoordinate(b.open);
      const zoneInnerPx = b.open + b.dir * (b.body * 0.22);
      const yInner = series.priceToCoordinate(zoneInnerPx);
      if (yBase == null || yInner == null || !Number.isFinite(yBase) || !Number.isFinite(yInner)) return;
      if (yBase < 12 || yBase > chartH - 26) return;

      let xStart = 0;
      if (b.endTime >= firstChartTime) {
        const x2Raw = chart.timeScale().timeToCoordinate(b.endTime);
        if (x2Raw != null && Number.isFinite(x2Raw)) {
          xStart = Math.max(0, Math.min(xRight - 30, x2Raw + barStepPx * 0.42));
        }
      }

      const zTop = Math.min(yBase, yInner);
      const zH = Math.max(4, Math.abs(yInner - yBase));
      const isBull = b.dir > 0;
      const bandFill = isBull ? 'rgba(52, 211, 153, 0.11)' : 'rgba(248, 113, 113, 0.11)';
      const lineCol = isBull ? (isLight ? '#059669' : '#34d399') : (isLight ? '#dc2626' : '#f87171');

      const ray = document.createElementNS(svgNS, 'rect');
      ray.setAttribute('x', xStart.toFixed(1));
      ray.setAttribute('y', zTop.toFixed(1));
      ray.setAttribute('width', Math.max(10, xRight - xStart).toFixed(1));
      ray.setAttribute('height', zH.toFixed(1));
      ray.setAttribute('fill', bandFill);
      overlaySvg.append(ray);

      const baseRay = document.createElementNS(svgNS, 'line');
      baseRay.setAttribute('x1', xStart.toFixed(1));
      baseRay.setAttribute('x2', xRight.toFixed(1));
      baseRay.setAttribute('y1', yBase.toFixed(1));
      baseRay.setAttribute('y2', yBase.toFixed(1));
      baseRay.setAttribute('stroke', lineCol);
      baseRay.setAttribute('stroke-width', '1.1');
      baseRay.setAttribute('stroke-opacity', '0.72');
      overlaySvg.append(baseRay);

      let pillY = yBase;
      while (usedPillY.some((yy) => Math.abs(yy - pillY) < 20)) {
        pillY += isBull ? 20 : -20;
      }
      usedPillY.push(pillY);

      const distPct = ((b.open - curPx) / curPx) * 100;
      const sign = distPct >= 0 ? '+' : '';
      const label = `${sign}${distPct.toFixed(1)}% · ${fmtPx(b.open)}`;
      const pillW = label.length * 6.5 + 14;
      const pillX = Math.max(8, xRight - pillW - 6);

      const pill = document.createElementNS(svgNS, 'rect');
      pill.setAttribute('x', pillX.toFixed(1));
      pill.setAttribute('y', (pillY - 9.5).toFixed(1));
      pill.setAttribute('width', pillW.toFixed(1));
      pill.setAttribute('height', '19');
      pill.setAttribute('rx', '9.5');
      pill.setAttribute('fill', isBull ? 'rgba(6, 78, 59, 0.92)' : 'rgba(127, 29, 29, 0.92)');
      pill.setAttribute('stroke', lineCol);
      pill.setAttribute('stroke-width', '1');
      overlaySvg.append(pill);

      const txt = document.createElementNS(svgNS, 'text');
      txt.setAttribute('x', (pillX + pillW / 2).toFixed(1));
      txt.setAttribute('y', (pillY + 3.8).toFixed(1));
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('fill', isBull ? '#d1fae5' : '#fee2e2');
      txt.setAttribute('font-size', '10.5');
      txt.setAttribute('font-weight', '700');
      txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
      txt.textContent = label;
      overlaySvg.append(txt);
    });
  }

  let rafId = 0;
  function renderOverlays() {
    rafId = 0;
    while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
    const st = getState ? getState() : null;
    if (!st || !st.bars || st.bars.length < 16) {
      htfLegend.hidden = true;
      return;
    }

    // A-1. Soft S/R Demand & Supply zones (when #thsP5SRZones is ON)
    renderSoftSRZones(st.bars);

    // A-0.5. Higher-Timeframe Impulse Candles & Live Zones (when #thsP5HtfImpulse is ON)
    renderHtfImpulses(st);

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
  if (srzCb) {
    srzCb.addEventListener('change', () => {
      try { localStorage.setItem(SRZ_KEY, srzCb.checked ? '1' : '0'); } catch {}
      scheduleAll();
    });
  }
  if (htfImpCb) {
    htfImpCb.addEventListener('change', () => {
      try { localStorage.setItem(HTF_IMP_KEY, htfImpCb.checked ? '1' : '0'); } catch {}
      scheduleAll();
    });
  }
  if (optionsBox) {
    optionsBox.addEventListener('change', scheduleAll);
  }

  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleAll); } catch {}
  try { chart.timeScale().subscribeVisibleTimeRangeChange(scheduleAll); } catch {}
  chartBox.addEventListener('wheel', scheduleAll, { passive: true });
  chartBox.addEventListener('pointermove', (e) => { if (e.buttons) scheduleAll(); }, { passive: true });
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