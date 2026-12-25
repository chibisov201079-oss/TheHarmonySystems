'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const api = window.__THS_RADAR__;
  const optionsBox = byId('options');
  const chartBox = byId('chart');
  if (!api || !chartBox) return;

  const { chart, series, getState, fmt } = api;
  const ZONES_KEY = 'ths_p6_liq_zones_on';
  const PROF_KEY = 'ths_p6_liq_profile_on';
  const LEV_KEY = 'ths_p6_liq_lev_preset';
  const TF_SEC = { '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };

  const LEV_PRESETS = {
    low: {
      label: '3–25x',
      tiers: [
        { lev: 5, w: 0.22 },
        { lev: 10, w: 0.34 },
        { lev: 15, w: 0.26 },
        { lev: 25, w: 0.18 }
      ]
    },
    mid: {
      label: '5–100x',
      tiers: [
        { lev: 10, w: 0.24 },
        { lev: 20, w: 0.22 },
        { lev: 25, w: 0.20 },
        { lev: 50, w: 0.18 },
        { lev: 75, w: 0.10 },
        { lev: 100, w: 0.06 }
      ]
    },
    high: {
      label: '25–125x',
      tiers: [
        { lev: 25, w: 0.24 },
        { lev: 50, w: 0.30 },
        { lev: 75, w: 0.22 },
        { lev: 100, w: 0.15 },
        { lev: 125, w: 0.09 }
      ]
    }
  };

  let levPreset = 'mid';
  try {
    const savedLev = localStorage.getItem(LEV_KEY);
    if (savedLev && LEV_PRESETS[savedLev]) levPreset = savedLev;
  } catch {}

  let focusedZoneKey = null; // e.g. "short:0" or "long:1"
  let cachedModel = null;
  let cachedSig = '';

  // 1. Register checkboxes in #options BEFORE ui2.js upgrades them into tiles
  function registerLayerCheckbox(id, key, labelText, defaultOn) {
    let cb = byId(id);
    if (optionsBox && !cb) {
      const lbl = document.createElement('label');
      cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.id = id;
      let checked = defaultOn;
      try {
        const stored = localStorage.getItem(key);
        if (stored === '1' || stored === '0') checked = stored === '1';
      } catch {}
      cb.checked = checked;
      lbl.append(cb, document.createTextNode(' ' + labelText));
      optionsBox.append(lbl);
    }
    return cb;
  }

  const zonesCb = registerLayerCheckbox('thsP6LiqZones', ZONES_KEY, 'Зоны ликвидаций', false);
  const profCb = registerLayerCheckbox('thsP6LiqProfile', PROF_KEY, 'Профиль ликвидаций', false);

  if (getComputedStyle(chartBox).position === 'static') {
    chartBox.style.position = 'relative';
  }

  // SVG overlay inside #chart
  const svgNS = 'http://www.w3.org/2000/svg';
  const overlaySvg = document.createElementNS(svgNS, 'svg');
  overlaySvg.setAttribute('class', 'ths-p6-svg');
  chartBox.append(overlaySvg);

  // Helpers
  function fmtPx(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1000) return fmt ? fmt(Math.round(v * 10) / 10) : v.toFixed(1);
    if (a >= 10) return v.toFixed(2);
    if (a >= 0.1) return v.toFixed(4);
    return v.toPrecision(4);
  }

  function fmtUsd(v) {
    const a = Math.abs(Number(v) || 0);
    if (a >= 1e9) return `$${(a / 1e9).toFixed(2)} млрд`;
    if (a >= 1e6) return `$${(a / 1e6).toFixed(a >= 100e6 ? 0 : 1)} млн`;
    if (a >= 1e3) return `$${Math.round(a / 1e3)} тыс`;
    return `$${Math.round(a)}`;
  }

  function fmtUsdCompact(v) {
    const a = Math.abs(Number(v) || 0);
    if (a >= 1e9) return `$${(a / 1e9).toFixed(1)}B`;
    if (a >= 1e6) return `$${(a / 1e6).toFixed(a >= 100e6 ? 0 : 1)}M`;
    if (a >= 1e3) return `$${Math.round(a / 1e3)}K`;
    return `$${Math.round(a)}`;
  }

  function readOiUsd(bars) {
    const statsEl = byId('stats');
    if (statsEl) {
      const rows = statsEl.querySelectorAll('div');
      for (const r of rows) {
        const dt = r.querySelector('dt');
        const dd = r.querySelector('dd');
        if (dt && dd && /OI/i.test(dt.textContent || '')) {
          const clean = (dd.textContent || '').replace(/\s+/g, '').replace(',', '.');
          const m = clean.match(/([0-9]+(?:\.[0-9]+)?)/);
          if (m) {
            const val = parseFloat(m[1]);
            if (Number.isFinite(val) && val > 0) return val * 1e6;
          }
        }
      }
    }
    // Fallback estimate from recent dollar volume
    if (!bars || !bars.length) return 10_000_000;
    const recent = bars.slice(-24);
    const sumVolUsd = recent.reduce((acc, b) => acc + (b.volume || 0) * (b.close || 0), 0);
    return Math.max(1_000_000, sumVolUsd * 0.45);
  }

  function computeAtr14(bars) {
    const n = bars.length;
    if (n < 5) return 0;
    let sum = 0;
    let cnt = 0;
    for (let i = Math.max(1, n - 14); i < n; i++) {
      const tr = Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - bars[i - 1].close),
        Math.abs(bars[i].low - bars[i - 1].close)
      );
      sum += tr;
      cnt++;
    }
    return cnt ? sum / cnt : 0;
  }

  function estimateTouchProb(dist, atr, px, tf) {
    const tfSec = TF_SEC[tf] || 3600;
    const barsPerDay = Math.max(1, Math.round(86400 / tfSec));
    const sigma1d = Math.max(atr * Math.sqrt(barsPerDay) * 0.85, px * 0.006);
    const z = Math.abs(dist) / Math.max(1e-12, sigma1d);
    const raw = Math.round(92 * Math.exp(-0.72 * z * z));
    return Math.max(0, Math.min(92, raw));
  }

  // Core Liquidation Model: computes active liquidation bins within ±10% of current price
  function buildBinsSnapshot(bars, refPrice, oiUsd, fundingRate, presetKey) {
    const n = bars.length;
    const NUM_BINS = 60; // 30 below, 30 above (±10%)
    const RANGE_PCT = 0.10;
    const minPx = refPrice * (1 - RANGE_PCT);
    const maxPx = refPrice * (1 + RANGE_PCT);
    const step = (maxPx - minPx) / NUM_BINS;

    const shortBins = new Float64Array(NUM_BINS);
    const longBins = new Float64Array(NUM_BINS);
    if (n < 6 || !Number.isFinite(refPrice) || refPrice <= 0) {
      return { minPx, maxPx, step, shortBins, longBins, totalShorts: 0, totalLongs: 0 };
    }

    const startIdx = Math.max(0, n - 240);
    const len = n - startIdx;
    // Precompute future high/low after each bar to wipe out already-liquidated positions
    const maxHighAfter = new Float64Array(len);
    const minLowAfter = new Float64Array(len);
    let runHi = -Infinity;
    let runLo = Infinity;
    for (let k = len - 1; k >= 0; k--) {
      maxHighAfter[k] = runHi;
      minLowAfter[k] = runLo;
      const b = bars[startIdx + k];
      if (b.high > runHi) runHi = b.high;
      if (b.low < runLo) runLo = b.low;
    }

    const tiers = (LEV_PRESETS[presetKey] || LEV_PRESETS.mid).tiers;
    const mm = 0.004; // maintenance margin buffer
    const halfLife = Math.max(24, len * 0.45);
    const fundBias = Math.max(-0.08, Math.min(0.08, (Number(fundingRate) || 0) * 600));

    let rawTotal = 0;

    for (let k = 0; k < len; k++) {
      const b = bars[startIdx + k];
      const tp = (b.high + b.low + b.close) / 3;
      const volUsd = (b.volume || 0) * tp;
      if (!Number.isFinite(volUsd) || volUsd <= 0) continue;

      const age = len - 1 - k;
      const decay = Math.exp(-age / halfLife);
      const isUp = b.close >= b.open;
      const longShare = Math.max(0.25, Math.min(0.75, (isUp ? 0.56 : 0.44) + fundBias));
      const shortShare = 1 - longShare;

      const baseWeight = volUsd * decay;
      const hiAfter = maxHighAfter[k];
      const loAfter = minLowAfter[k];

      for (let t = 0; t < tiers.length; t++) {
        const { lev, w } = tiers[t];
        const move = Math.max(0.005, (1 / lev) - mm);

        // Short liquidation sits above entry
        const liqS = tp * (1 + move);
        if (liqS > refPrice && liqS < maxPx && hiAfter < liqS) {
          const bin = Math.floor((liqS - minPx) / step);
          if (bin >= 0 && bin < NUM_BINS) {
            const add = baseWeight * shortShare * w;
            shortBins[bin] += add;
            rawTotal += add;
          }
        }

        // Long liquidation sits below entry
        const liqL = tp * (1 - move);
        if (liqL < refPrice && liqL > minPx && loAfter > liqL) {
          const bin = Math.floor((liqL - minPx) / step);
          if (bin >= 0 && bin < NUM_BINS) {
            const add = baseWeight * longShare * w;
            longBins[bin] += add;
            rawTotal += add;
          }
        }
      }
    }

    // Scale raw modeled weights to realistic USD magnitude based on Hyperliquid OI (±10% band ~ 65% of OI)
    const targetPoolUsd = Math.max(500_000, oiUsd * 0.65);
    const scale = rawTotal > 0 ? targetPoolUsd / rawTotal : 0;
    let totalShorts = 0;
    let totalLongs = 0;
    for (let i = 0; i < NUM_BINS; i++) {
      shortBins[i] *= scale;
      longBins[i] *= scale;
      totalShorts += shortBins[i];
      totalLongs += longBins[i];
    }

    return { minPx, maxPx, step, shortBins, longBins, totalShorts, totalLongs };
  }

  function extractTopZones(binsArr, prevBinsArr, minPx, step, refPrice, side, atr, tf) {
    const n = binsArr.length;
    // Cluster neighboring bins around local peaks
    const clusters = [];
    const used = new Uint8Array(n);

    for (let k = 0; k < 6; k++) {
      let bestIdx = -1;
      let bestVal = 0;
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        const val = binsArr[i];
        if (val > bestVal) {
          bestVal = val;
          bestIdx = i;
        }
      }
      if (bestIdx === -1 || bestVal <= 0) break;

      // Merge immediate neighbor bins (within ±1 bin)
      let lo = bestIdx;
      let hi = bestIdx;
      if (bestIdx > 0 && !used[bestIdx - 1] && binsArr[bestIdx - 1] >= bestVal * 0.35) lo = bestIdx - 1;
      if (bestIdx < n - 1 && !used[bestIdx + 1] && binsArr[bestIdx + 1] >= bestVal * 0.35) hi = bestIdx + 1;

      let sumNow = 0;
      let sumPrev = 0;
      let weightedPx = 0;
      for (let j = lo; j <= hi; j++) {
        used[j] = 1;
        const binMid = minPx + (j + 0.5) * step;
        sumNow += binsArr[j];
        sumPrev += prevBinsArr ? prevBinsArr[j] : 0;
        weightedPx += binMid * binsArr[j];
      }
      // Also guard 1 bin buffer so zones don't overlap visually
      if (lo > 0) used[lo - 1] = 1;
      if (hi < n - 1) used[hi + 1] = 1;

      const centerPx = sumNow > 0 ? weightedPx / sumNow : minPx + (bestIdx + 0.5) * step;
      const distPct = ((centerPx - refPrice) / refPrice) * 100;
      const deltaUsd = sumNow - sumPrev;
      let status = '';
      if (sumPrev < sumNow * 0.18 && sumNow > 0) status = 'new';
      else if (deltaUsd > sumNow * 0.12) status = 'grow';
      else if (deltaUsd < -sumNow * 0.12) status = 'melt';

      clusters.push({
        side,
        price: centerPx,
        pxLo: minPx + lo * step,
        pxHi: minPx + (hi + 1) * step,
        usd: sumNow,
        deltaUsd,
        status,
        distPct,
        touchProb: estimateTouchProb(centerPx - refPrice, atr, refPrice, tf)
      });
    }

    // Take top 3 by USD volume, mark biggest (star) and nearest
    clusters.sort((a, b) => b.usd - a.usd);
    const top = clusters.slice(0, 3);
    if (top.length) {
      top[0].isStar = true;
      let nearestIdx = 0;
      for (let i = 1; i < top.length; i++) {
        if (Math.abs(top[i].distPct) < Math.abs(top[nearestIdx].distPct)) nearestIdx = i;
      }
      top[nearestIdx].isNearest = true;
    }
    // Display sorted from farthest to nearest for shorts (top-down), and nearest to farthest for longs
    if (side === 'short') top.sort((a, b) => b.price - a.price);
    else top.sort((a, b) => b.price - a.price);
    return top;
  }

  function computeModel(st) {
    const bars = st && st.bars;
    if (!bars || bars.length < 10) return null;
    const lastBar = bars[bars.length - 1];
    const refPrice = lastBar.close;
    const oiUsd = readOiUsd(bars);
    const funding = st.deriv ? st.deriv.f : 0;
    const tf = st.tf || '1h';

    const sig = `${st.coin}|${tf}|${bars.length}|${lastBar.time}|${refPrice.toPrecision(6)}|${Math.round(oiUsd / 1e5)}|${levPreset}`;
    if (cachedModel && cachedSig === sig) return cachedModel;

    const nowSnap = buildBinsSnapshot(bars, refPrice, oiUsd, funding, levPreset);

    // Build 24h-ago snapshot projected onto the same price grid for delta & dashed contour
    const tfSec = TF_SEC[tf] || 3600;
    const barsPerDay = Math.max(1, Math.round(86400 / tfSec));
    const prevBars = bars.length > barsPerDay + 12 ? bars.slice(0, bars.length - barsPerDay) : bars.slice(0, Math.max(8, Math.floor(bars.length * 0.7)));
    const prevSnap = buildBinsSnapshot(prevBars, refPrice, oiUsd * 0.96, funding, levPreset);

    const atr = computeAtr14(bars.slice(0, -1));
    const shorts = extractTopZones(nowSnap.shortBins, prevSnap.shortBins, nowSnap.minPx, nowSnap.step, refPrice, 'short', atr, tf);
    const longs = extractTopZones(nowSnap.longBins, prevSnap.longBins, nowSnap.minPx, nowSnap.step, refPrice, 'long', atr, tf);

    const model = {
      coin: st.coin || 'BTC',
      tf,
      refPrice,
      oiUsd,
      nowSnap,
      prevSnap,
      shorts,
      longs,
      totalShorts: nowSnap.totalShorts,
      totalLongs: nowSnap.totalLongs
    };
    cachedModel = model;
    cachedSig = sig;
    return model;
  }

  // 2. Render SVG Overlays inside #chart (Zones + Right Profile)
  function renderSvg(model) {
    while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
    if (!model) return;

    const showZones = zonesCb && zonesCb.checked;
    const showProf = profCb && profCb.checked;
    if (!showZones && !showProf) return;

    const w = chartBox.clientWidth || 0;
    const h = chartBox.clientHeight || 0;
    if (w < 120 || h < 80) return;

    const priceAxisW = 68;
    const plotRight = Math.max(100, w - priceAxisW);

    // A. Horizontal MAGNET Zones
    if (showZones) {
      const allZones = [
        ...model.shorts.map((z, idx) => ({ z, key: `short:${idx}` })),
        ...model.longs.map((z, idx) => ({ z, key: `long:${idx}` }))
      ];
      const zoneStartX = Math.max(40, plotRight * 0.36);

      for (const { z, key } of allZones) {
        if (focusedZoneKey && focusedZoneKey !== key) continue;
        const yHi = series.priceToCoordinate(z.pxHi);
        const yLo = series.priceToCoordinate(z.pxLo);
        const yMid = series.priceToCoordinate(z.price);
        if (yMid == null || !Number.isFinite(yMid) || yMid < 6 || yMid > h - 24) continue;

        const top = (yHi != null && yLo != null) ? Math.min(yHi, yLo) : yMid - 7;
        const bandH = (yHi != null && yLo != null) ? Math.max(10, Math.min(28, Math.abs(yLo - yHi))) : 14;
        const isShort = z.side === 'short';
        const isFocused = focusedZoneKey === key;

        const rect = document.createElementNS(svgNS, 'rect');
        rect.setAttribute('x', zoneStartX.toFixed(1));
        rect.setAttribute('y', top.toFixed(1));
        rect.setAttribute('width', Math.max(40, plotRight - zoneStartX).toFixed(1));
        rect.setAttribute('height', bandH.toFixed(1));
        rect.setAttribute('fill', isShort
          ? (isFocused ? 'rgba(34, 211, 156, 0.24)' : 'rgba(34, 211, 156, 0.13)')
          : (isFocused ? 'rgba(242, 87, 103, 0.24)' : 'rgba(242, 87, 103, 0.13)'));
        rect.setAttribute('stroke', isShort ? 'rgba(34, 211, 156, 0.42)' : 'rgba(242, 87, 103, 0.42)');
        rect.setAttribute('stroke-width', isFocused ? '1.3' : '0.8');
        overlaySvg.append(rect);

        // Badge pill
        const arrow = isShort ? '▲' : '▼';
        const sign = z.distPct >= 0 ? '+' : '';
        const star = z.isStar ? ' ★' : '';
        const label = `${arrow} ${fmtUsdCompact(z.usd)} ${sign}${z.distPct.toFixed(1)}%${star}`;
        const pillW = Math.max(92, label.length * 6.7 + 16);
        const pillH = 19;
        const pillX = Math.max(zoneStartX + 6, plotRight - pillW - (showProf ? 96 : 12));
        const pillY = Math.max(4, Math.min(h - pillH - 22, top + bandH / 2 - pillH / 2));

        const pill = document.createElementNS(svgNS, 'rect');
        pill.setAttribute('x', pillX.toFixed(1));
        pill.setAttribute('y', pillY.toFixed(1));
        pill.setAttribute('width', pillW.toFixed(1));
        pill.setAttribute('height', pillH.toFixed(1));
        pill.setAttribute('rx', '9.5');
        pill.setAttribute('fill', isShort ? 'rgba(13, 62, 50, 0.94)' : 'rgba(72, 22, 32, 0.94)');
        pill.setAttribute('stroke', isShort ? 'rgba(52, 211, 153, 0.82)' : 'rgba(251, 113, 133, 0.82)');
        pill.setAttribute('stroke-width', isFocused ? '1.5' : '1');
        overlaySvg.append(pill);

        const txt = document.createElementNS(svgNS, 'text');
        txt.setAttribute('x', (pillX + 8).toFixed(1));
        txt.setAttribute('y', (pillY + 13).toFixed(1));
        txt.setAttribute('fill', isShort ? '#d1fae5' : '#ffe4e6');
        txt.setAttribute('font-size', '11');
        txt.setAttribute('font-weight', '700');
        txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
        txt.textContent = label;
        overlaySvg.append(txt);
      }
    }

    // B. Right-side Liquidation Profile + 24h-ago dashed contour
    if (showProf) {
      const { minPx, step, shortBins, longBins } = model.nowSnap;
      const prevShort = model.prevSnap.shortBins;
      const prevLong = model.prevSnap.longBins;
      let maxBin = 0;
      for (let i = 0; i < shortBins.length; i++) {
        if (shortBins[i] > maxBin) maxBin = shortBins[i];
        if (longBins[i] > maxBin) maxBin = longBins[i];
        if (prevShort[i] > maxBin) maxBin = prevShort[i];
        if (prevLong[i] > maxBin) maxBin = prevLong[i];
      }
      if (maxBin > 0) {
        const maxBarW = Math.min(92, w * 0.14);
        const prevShortPts = [];
        const prevLongPts = [];

        for (let i = 0; i < shortBins.length; i++) {
          const pLo = minPx + i * step;
          const pHi = minPx + (i + 1) * step;
          const y1 = series.priceToCoordinate(pHi);
          const y2 = series.priceToCoordinate(pLo);
          if (y1 == null || y2 == null || !Number.isFinite(y1) || !Number.isFinite(y2)) continue;
          const yTop = Math.min(y1, y2);
          const barH = Math.max(1.5, Math.abs(y2 - y1) - 0.6);
          if (yTop + barH < 4 || yTop > h - 22) continue;

          const sVal = shortBins[i];
          if (sVal > 0) {
            const bw = Math.max(2, (sVal / maxBin) * maxBarW);
            const r = document.createElementNS(svgNS, 'rect');
            r.setAttribute('x', (plotRight - bw).toFixed(1));
            r.setAttribute('y', yTop.toFixed(1));
            r.setAttribute('width', bw.toFixed(1));
            r.setAttribute('height', barH.toFixed(1));
            r.setAttribute('rx', '1');
            r.setAttribute('fill', 'rgba(34, 211, 156, 0.42)');
            overlaySvg.append(r);
          }

          const lVal = longBins[i];
          if (lVal > 0) {
            const bw = Math.max(2, (lVal / maxBin) * maxBarW);
            const r = document.createElementNS(svgNS, 'rect');
            r.setAttribute('x', (plotRight - bw).toFixed(1));
            r.setAttribute('y', yTop.toFixed(1));
            r.setAttribute('width', bw.toFixed(1));
            r.setAttribute('height', barH.toFixed(1));
            r.setAttribute('rx', '1');
            r.setAttribute('fill', 'rgba(242, 87, 103, 0.42)');
            overlaySvg.append(r);
          }

          const yMid = (y1 + y2) / 2;
          if (prevShort[i] > 0) {
            const pxW = (prevShort[i] / maxBin) * maxBarW;
            prevShortPts.push(`${(plotRight - pxW).toFixed(1)},${yMid.toFixed(1)}`);
          }
          if (prevLong[i] > 0) {
            const pxW = (prevLong[i] / maxBin) * maxBarW;
            prevLongPts.push(`${(plotRight - pxW).toFixed(1)},${yMid.toFixed(1)}`);
          }
        }

        // Dashed 24h-ago contour
        for (const [pts, col] of [
          [prevShortPts, 'rgba(167, 243, 208, 0.65)'],
          [prevLongPts, 'rgba(253, 164, 175, 0.65)']
        ]) {
          if (pts.length >= 2) {
            const pl = document.createElementNS(svgNS, 'polyline');
            pl.setAttribute('points', pts.join(' '));
            pl.setAttribute('fill', 'none');
            pl.setAttribute('stroke', col);
            pl.setAttribute('stroke-width', '1.1');
            pl.setAttribute('stroke-dasharray', '3 3');
            overlaySvg.append(pl);
          }
        }
      }
    }
  }

  // 3. Sidebar Panel: "Ликвидации · MAGNET" (Balance ±10% + Top-3 Short/Long Cards)
  let panelEl = null;

  function setCheckbox(cb, val) {
    if (!cb || cb.checked === val) return;
    cb.checked = val;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function renderPanel(model) {
    if (!panelEl) return;
    const zOn = !!(zonesCb && zonesCb.checked);
    const pOn = !!(profCb && profCb.checked);

    const btnZ = panelEl.querySelector('[data-mode="zones"]');
    const btnP = panelEl.querySelector('[data-mode="profile"]');
    if (btnZ) btnZ.classList.toggle('is-on', zOn);
    if (btnP) btnP.classList.toggle('is-on', pOn);

    panelEl.querySelectorAll('[data-lev]').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.lev === levPreset);
    });

    const bodyEl = panelEl.querySelector('.ths-p6-body');
    if (!bodyEl) return;

    if (!model) {
      bodyEl.innerHTML = '<div class="ths-p6-empty">Ожидание свечей Hyperliquid…</div>';
      return;
    }

    const total = model.totalLongs + model.totalShorts;
    const longPct = total > 0 ? Math.round((model.totalLongs / total) * 100) : 50;
    const shortPct = 100 - longPct;

    let summaryText = 'Ликвидации выше и ниже цены распределены примерно ровно.';
    if (model.totalShorts > model.totalLongs * 1.15 && model.totalLongs > 0) {
      const ratio = (model.totalShorts / model.totalLongs).toFixed(1);
      summaryText = `Выше цены ликвидаций в <b>${ratio}×</b> больше — при выходе вверх сквиз шортов может ускорить импульс.`;
    } else if (model.totalLongs > model.totalShorts * 1.15 && model.totalShorts > 0) {
      const ratio = (model.totalLongs / model.totalShorts).toFixed(1);
      summaryText = `Ниже цены ликвидаций в <b>${ratio}×</b> больше — при пробое вниз сквиз лонгов может ускорить падение.`;
    }

    const renderCards = (list, side) => {
      if (!list.length) return '<div class="ths-p6-empty-sub">Нет выраженных кластеров в ±10%</div>';
      return list.map((z, idx) => {
        const key = `${side}:${idx}`;
        const activeCls = focusedZoneKey === key ? ' is-focus' : '';
        const sign = z.distPct >= 0 ? '+' : '';
        const dSign = z.deltaUsd >= 0 ? '+' : '−';
        let badge = '';
        if (z.status === 'new') badge = '<span class="ths-p6-tag is-new">новая</span>';
        else if (z.status === 'grow') badge = '<span class="ths-p6-tag is-grow">растёт</span>';
        else if (z.status === 'melt') badge = '<span class="ths-p6-tag is-melt">тает</span>';
        const nearBadge = z.isNearest ? '<span class="ths-p6-tag is-near">ближайшая</span>' : '';
        const star = z.isStar ? '<span class="ths-p6-star" title="Крупнейший магнит">★</span>' : '';
        const probTxt = z.touchProb < 1 ? '<1%' : `${z.touchProb}%`;

        return `
          <button type="button" class="ths-p6-card is-${side}${activeCls}" data-zkey="${key}" title="Клик — оставить на графике только эту зону">
            <div class="ths-p6-card-row">
              <span class="ths-p6-px">${fmtPx(z.price)} <small>${sign}${z.distPct.toFixed(1)}%</small></span>
              <span class="ths-p6-usd">${star}${fmtUsd(z.usd)}</span>
            </div>
            <div class="ths-p6-card-row is-sub">
              <span class="ths-p6-delta">${dSign}${fmtUsd(z.deltaUsd)} ${badge}${nearBadge}</span>
              <span class="ths-p6-prob" title="Оценка шанса касания за 24ч по ATR">шанс ${probTxt}</span>
            </div>
          </button>`;
      }).join('');
    };

    const focusNotice = focusedZoneKey
      ? `<button type="button" class="ths-p6-clear-focus">✕ Показать все зоны</button>`
      : '';

    bodyEl.innerHTML = `
      <div class="ths-p6-balance">
        <div class="ths-p6-bal-head">
          <span>БАЛАНС ЛИКВИДАЦИЙ</span>
          <small>±10% от цены</small>
        </div>
        <div class="ths-p6-bar">
          <div class="ths-p6-bar-long" style="width:${longPct}%"></div>
          <div class="ths-p6-bar-short" style="width:${shortPct}%"></div>
        </div>
        <div class="ths-p6-bal-nums">
          <span class="is-long">▼ лонги ${fmtUsd(model.totalLongs)}</span>
          <span class="is-short">шорты ${fmtUsd(model.totalShorts)} ▲</span>
        </div>
        <p class="ths-p6-summary">${summaryText}</p>
      </div>
      ${focusNotice}
      <div class="ths-p6-sec-title is-short">▲ ШОРТЫ ВЫШЕ ЦЕНЫ <span>${fmtUsd(model.totalShorts)}</span></div>
      <div class="ths-p6-cards">${renderCards(model.shorts, 'short')}</div>
      <div class="ths-p6-mid-px"><span>${fmtPx(model.refPrice)}</span></div>
      <div class="ths-p6-cards">${renderCards(model.longs, 'long')}</div>
      <div class="ths-p6-sec-title is-long">▼ ЛОНГИ НИЖЕ ЦЕНЫ <span>${fmtUsd(model.totalLongs)}</span></div>
      <div class="ths-p6-note">Расчётная модель по OI, объёму и сетке плеч Hyperliquid. Клик по зоне — фокус на графике.</div>
    `;

    const clearBtn = bodyEl.querySelector('.ths-p6-clear-focus');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        focusedZoneKey = null;
        scheduleAll();
      });
    }

    bodyEl.querySelectorAll('.ths-p6-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.zkey;
        focusedZoneKey = focusedZoneKey === k ? null : k;
        if (focusedZoneKey && zonesCb && !zonesCb.checked) {
          setCheckbox(zonesCb, true);
        }
        scheduleAll();
      });
    });
  }

  function mountPanel() {
    if (panelEl && document.body.contains(panelEl)) return;
    const target = document.querySelector('#terminal aside .u2-sys-pane') || document.querySelector('#terminal aside');
    if (!target) return;

    panelEl = document.createElement('section');
    panelEl.className = 'ths-p6-panel';
    panelEl.innerHTML = `
      <div class="ths-p6-head">
        <div class="ths-p6-title">🧲 Ликвидации <em>MAGNET</em></div>
        <div class="ths-p6-levs" role="group" aria-label="Плечи толпы">
          <button type="button" data-lev="low">3–25x</button>
          <button type="button" data-lev="mid">5–100x</button>
          <button type="button" data-lev="high">25–125x</button>
        </div>
      </div>
      <div class="ths-p6-modes">
        <button type="button" class="ths-p6-mode-btn" data-mode="zones">◉ Зоны</button>
        <button type="button" class="ths-p6-mode-btn" data-mode="profile">▥ Профиль</button>
      </div>
      <div class="ths-p6-body"></div>
    `;

    panelEl.querySelector('[data-mode="zones"]').addEventListener('click', () => {
      if (zonesCb) setCheckbox(zonesCb, !zonesCb.checked);
    });
    panelEl.querySelector('[data-mode="profile"]').addEventListener('click', () => {
      if (profCb) setCheckbox(profCb, !profCb.checked);
    });
    panelEl.querySelectorAll('[data-lev]').forEach((b) => {
      b.addEventListener('click', () => {
        levPreset = b.dataset.lev;
        try { localStorage.setItem(LEV_KEY, levPreset); } catch {}
        cachedSig = '';
        focusedZoneKey = null;
        scheduleAll();
      });
    });

    target.append(panelEl);
    scheduleAll();
  }

  let rafId = 0;
  let lastPanelSig = '';

  function renderAll() {
    rafId = 0;
    const st = getState ? getState() : null;
    const model = computeModel(st);
    renderSvg(model);

    const pSig = `${cachedSig}|${focusedZoneKey || ''}|${zonesCb && zonesCb.checked ? 1 : 0}|${profCb && profCb.checked ? 1 : 0}`;
    if (panelEl && pSig !== lastPanelSig) {
      lastPanelSig = pSig;
      renderPanel(model);
    }
  }

  function scheduleAll() {
    if (!rafId) rafId = requestAnimationFrame(renderAll);
  }

  if (zonesCb) {
    zonesCb.addEventListener('change', () => {
      try { localStorage.setItem(ZONES_KEY, zonesCb.checked ? '1' : '0'); } catch {}
      if (!zonesCb.checked) focusedZoneKey = null;
      scheduleAll();
    });
  }
  if (profCb) {
    profCb.addEventListener('change', () => {
      try { localStorage.setItem(PROF_KEY, profCb.checked ? '1' : '0'); } catch {}
      scheduleAll();
    });
  }

  window.addEventListener('ths:painted', () => {
    cachedSig = '';
    focusedZoneKey = null;
    scheduleAll();
  });
  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleAll); } catch {}
  try { chart.timeScale().subscribeVisibleTimeRangeChange(scheduleAll); } catch {}
  chartBox.addEventListener('wheel', scheduleAll, { passive: true });
  chartBox.addEventListener('pointermove', (e) => { if (e.buttons) scheduleAll(); }, { passive: true });
  window.addEventListener('resize', scheduleAll);
  setInterval(scheduleAll, 2500);

  setTimeout(mountPanel, 120);
  setTimeout(mountPanel, 700);
})();
