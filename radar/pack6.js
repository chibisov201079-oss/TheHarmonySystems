'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const api = window.__THS_RADAR__;
  const optionsBox = byId('options');
  const chartBox = byId('chart');
  if (!api || !chartBox) return;

  const { chart, series, getState, fmt } = api;
  const HM_KEY = 'ths_p6_liq_heatmap_on';
  const ZONES_KEY = 'ths_p6_liq_zones_on';
  const PROF_KEY = 'ths_p6_liq_profile_on';
  const LEV_KEY = 'ths_p6_liq_lev_preset';
  const PAL_KEY = 'ths_p6_hm_palette';
  const BRIGHT_KEY = 'ths_p6_hm_bright';
  const RANGE_KEY = 'ths_p6_lev_range';
  const TF_SEC = { '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };

  // Tiers mapped to 4 leverage buckets: 0=<=10x, 1=15-25x, 2=50-75x, 3=100x+
  const LEV_PRESETS = {
    low: {
      label: '3–25x',
      tiers: [
        { lev: 5, w: 0.22, grp: 0 },
        { lev: 10, w: 0.34, grp: 0 },
        { lev: 15, w: 0.26, grp: 1 },
        { lev: 25, w: 0.18, grp: 1 }
      ]
    },
    mid: {
      label: '5–100x',
      tiers: [
        { lev: 10, w: 0.24, grp: 0 },
        { lev: 20, w: 0.22, grp: 1 },
        { lev: 25, w: 0.20, grp: 1 },
        { lev: 50, w: 0.18, grp: 2 },
        { lev: 75, w: 0.10, grp: 2 },
        { lev: 100, w: 0.06, grp: 3 }
      ]
    },
    high: {
      label: '25–125x',
      tiers: [
        { lev: 25, w: 0.24, grp: 1 },
        { lev: 50, w: 0.30, grp: 2 },
        { lev: 75, w: 0.22, grp: 2 },
        { lev: 100, w: 0.15, grp: 3 },
        { lev: 125, w: 0.09, grp: 3 }
      ]
    }
  };

  const HM_PALETTES = {
    ice: {
      label: 'Лёд',
      stops: [
        [0.0, [10, 24, 52]],
        [0.35, [22, 92, 178]],
        [0.7, [56, 189, 248]],
        [1.0, [224, 246, 255]]
      ]
    },
    ocean: {
      label: 'Океан',
      stops: [
        [0.0, [14, 34, 70]],
        [0.35, [22, 138, 128]],
        [0.72, [132, 214, 88]],
        [1.0, [252, 244, 114]]
      ]
    }
  };
  const HM_PALETTES_LIGHT = {
    ice: {
      stops: [
        [0.0, [186, 230, 253]],
        [0.35, [56, 189, 248]],
        [0.7, [2, 132, 199]],
        [1.0, [12, 74, 110]]
      ]
    },
    ocean: {
      stops: [
        [0.0, [167, 243, 208]],
        [0.38, [20, 184, 166]],
        [0.72, [13, 148, 136]],
        [1.0, [15, 118, 110]]
      ]
    }
  };

  let levPreset = 'mid';
  let hmPalette = 'ice';
  let hmBright = 0.72;
  let levRangePct = 10; // 3, 5, or 10

  try {
    const sl = localStorage.getItem(LEV_KEY);
    if (sl && LEV_PRESETS[sl]) levPreset = sl;
    const sp = localStorage.getItem(PAL_KEY);
    if (sp && HM_PALETTES[sp]) hmPalette = sp;
    const sb = parseFloat(localStorage.getItem(BRIGHT_KEY));
    if (Number.isFinite(sb) && sb >= 0.3 && sb <= 1.0) hmBright = sb;
    const sr = parseInt(localStorage.getItem(RANGE_KEY), 10);
    if (sr === 3 || sr === 5 || sr === 10) levRangePct = sr;
  } catch {}

  let focusedZoneKey = null;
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

  const hmCb = registerLayerCheckbox('thsP6LiqHeatmap', HM_KEY, 'Тепловая карта (MAGNET)', false);
  const zonesCb = registerLayerCheckbox('thsP6LiqZones', ZONES_KEY, 'Зоны ликвидаций', false);
  const profCb = registerLayerCheckbox('thsP6LiqProfile', PROF_KEY, 'Профиль ликвидаций', false);

  if (getComputedStyle(chartBox).position === 'static') {
    chartBox.style.position = 'relative';
  }

  // Offscreen canvas for smooth 2D Heatmap rendered BELOW candles via series.attachPrimitive
  const hmOff = document.createElement('canvas');
  let hmPrimitiveUpdate = null;
  let hmRenderData = null; // { hm, sig }
  let hmBuiltSig = '';

  function triggerHmRedraw() {
    if (typeof hmPrimitiveUpdate === 'function') {
      try { hmPrimitiveUpdate(); return; } catch {}
    }
    try { chart.applyOptions({}); } catch {}
  }

  try {
    series.attachPrimitive({
      attached(p) { hmPrimitiveUpdate = p && p.requestUpdate ? p.requestUpdate : null; },
      detached() { hmPrimitiveUpdate = null; },
      paneViews: () => [{
        zOrder: () => 'bottom',
        renderer: () => ({
          draw: (target) => target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
            if (!hmRenderData || !hmRenderData.hm || !hmOff.width || !hmOff.height) return;
            const hm = hmRenderData.hm;
            const ts = chart.timeScale();
            const cols = hm.cols;
            const rows = hm.rows;
            const plotW = mediaSize.width;
            const plotH = mediaSize.height;

            // Find first & last visible/valid time anchors for smooth horizontal projection
            let firstIdx = -1;
            let lastIdx = -1;
            let xFirst = null;
            let xLast = null;
            for (let c = 0; c < cols; c++) {
              const x = ts.timeToCoordinate(hm.times[c]);
              if (x != null && Number.isFinite(x)) {
                firstIdx = c;
                xFirst = x;
                break;
              }
            }
            for (let c = cols - 1; c >= 0; c--) {
              const x = ts.timeToCoordinate(hm.times[c]);
              if (x != null && Number.isFinite(x)) {
                lastIdx = c;
                xLast = x;
                break;
              }
            }
            if (firstIdx === -1 || lastIdx === -1) return;

            let colW = 6;
            if (lastIdx > firstIdx) {
              colW = Math.max(1.5, Math.abs(xLast - xFirst) / (lastIdx - firstIdx));
            }
            const xStart = xFirst - firstIdx * colW - colW * 0.5;
            const spanW = cols * colW;
            const lastRight = xStart + spanW;

            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, plotW, plotH);
            ctx.clip();
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';

            const yTopAll = series.priceToCoordinate(hm.maxPx);
            const yBotAll = series.priceToCoordinate(hm.minPx);
            if (yTopAll != null && yBotAll != null && Number.isFinite(yTopAll) && Number.isFinite(yBotAll)) {
              const destY = Math.min(yTopAll, yBotAll);
              const destH = Math.max(1, Math.abs(yBotAll - yTopAll));
              ctx.drawImage(hmOff, 0, 0, cols, rows, xStart, destY, spanW, destH);
              if (lastRight < plotW) {
                const tailW = plotW - lastRight;
                ctx.globalAlpha = 0.72;
                ctx.drawImage(hmOff, cols - 1, 0, 1, rows, lastRight, destY, tailW, destH);
                ctx.globalAlpha = 1;
              }
            } else {
              for (let r = 0; r < rows; r++) {
                const y1 = series.priceToCoordinate(hm.minPx + (r + 1) * hm.step);
                const y2 = series.priceToCoordinate(hm.minPx + r * hm.step);
                if (y1 == null || y2 == null || !Number.isFinite(y1) || !Number.isFinite(y2)) continue;
                const yt = Math.min(y1, y2);
                const rh = Math.max(1.2, Math.abs(y2 - y1) + 0.5);
                if (yt + rh < 0 || yt > plotH) continue;
                ctx.drawImage(hmOff, 0, rows - 1 - r, cols, 1, xStart, yt, spanW, rh);
                if (lastRight < plotW) {
                  ctx.globalAlpha = 0.72;
                  ctx.drawImage(hmOff, cols - 1, rows - 1 - r, 1, 1, lastRight, yt, plotW - lastRight, rh);
                  ctx.globalAlpha = 1;
                }
              }
            }
            ctx.restore();
          })
        })
      }]
    });
  } catch {}

  // Hidden anchor series to smoothly pull focused MAGNET zone into Y-axis view
  const LWC = api.L || window.LightweightCharts;
  let focusAnchor = null;
  try {
    const anchorOpts = {
      color: 'rgba(0,0,0,0)',
      lineWidth: 1,
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
      visible: true
    };
    focusAnchor = typeof chart.addLineSeries === 'function'
      ? chart.addLineSeries(anchorOpts)
      : (LWC && LWC.LineSeries ? chart.addSeries(LWC.LineSeries, anchorOpts) : null);
  } catch {}

  function clearFocusAnchor() {
    if (!focusAnchor) return;
    try { focusAnchor.setData([]); } catch {}
  }

  function applyFocusAnchor(model) {
    if (!focusAnchor) return;
    if (!focusedZoneKey || !model || !(zonesCb && zonesCb.checked)) {
      clearFocusAnchor();
      return;
    }
    const [side, idxStr] = focusedZoneKey.split(':');
    const idx = parseInt(idxStr, 10);
    const list = side === 'short' ? model.shorts : model.longs;
    const z = list && list[idx];
    const st = getState ? getState() : null;
    const bars = st && st.bars;
    if (!z || !bars || bars.length < 2) {
      clearFocusAnchor();
      return;
    }
    const t1 = bars[bars.length - 2].time;
    const t2 = bars[bars.length - 1].time;
    if (!(t1 < t2) || !Number.isFinite(z.pxLo) || !Number.isFinite(z.pxHi)) return;
    try {
      focusAnchor.setData([
        { time: t1, value: z.pxLo },
        { time: t2, value: z.pxHi }
      ]);
      series.priceScale().setAutoScale(true);
    } catch {}
  }

  const svgNS = 'http://www.w3.org/2000/svg';
  const overlaySvg = document.createElementNS(svgNS, 'svg');
  overlaySvg.setAttribute('class', 'ths-p6-svg');
  chartBox.append(overlaySvg);

  const hoverSvg = document.createElementNS(svgNS, 'svg');
  hoverSvg.setAttribute('class', 'ths-p6-hover-svg');
  chartBox.append(hoverSvg);

  let lastLevMapData = null; // { cols, W, H, padT, padB, plotH, maxBar, ref, loPx, hiPx }
  let hoveredLevIdx = -1;
  let hoveredLevBin = null;  // { lo, hi, mid, tot, isShort, distPct, tVals, xLeft, xCenter, bw, topY }
  let hoveredCardZone = null; // { lo, hi, mid, tot, isShort, distPct }

  const hmLegend = document.createElement('div');
  hmLegend.className = 'ths-p6-hm-legend';
  hmLegend.hidden = true;
  chartBox.append(hmLegend);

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

  function samplePalette(palKey, t, alpha) {
    const stops = (HM_PALETTES[palKey] || HM_PALETTES.ice).stops;
    const x = Math.max(0, Math.min(1, t));
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, c0] = stops[i];
      const [p1, c1] = stops[i + 1];
      if (x >= p0 && x <= p1) {
        const k = (x - p0) / Math.max(1e-6, p1 - p0);
        const r = Math.round(c0[0] + (c1[0] - c0[0]) * k);
        const g = Math.round(c0[1] + (c1[1] - c0[1]) * k);
        const b = Math.round(c0[2] + (c1[2] - c0[2]) * k);
        return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      }
    }
    const last = stops[stops.length - 1][1];
    return `rgba(${last[0]},${last[1]},${last[2]},${alpha.toFixed(3)})`;
  }

  const M = () => window.__THS_MATH__;
  const binOi24Cache = new Map(); // coin -> { ts, ratio, loading }

  function toBinanceSym(coin) {
    const c = String(coin || 'BTC');
    return (c.startsWith('k') ? '1000' + c.slice(1) : c).toUpperCase() + 'USDT';
  }

  function readOiUsd(st, bars) {
    const d = st && st.deriv;
    if (d && Number.isFinite(d.oiUsd) && d.oiUsd > 0) return d.oiUsd;
    if (d && Number.isFinite(d.oi) && d.oi > 0) return d.oi;
    if (d && Number.isFinite(d.dayNtlVlm) && d.dayNtlVlm > 0) return Math.max(500_000, d.dayNtlVlm * 0.45);
    if (!bars || !bars.length) return 10_000_000;
    const recent = bars.slice(-24);
    const sumVolUsd = recent.reduce((acc, b) => acc + (b.volume || 0) * (b.close || 0), 0);
    return Math.max(1_000_000, sumVolUsd * 0.45);
  }

  function getEffectiveTiers(presetKey, maxLev) {
    const base = (LEV_PRESETS[presetKey] || LEV_PRESETS.mid).tiers.map((t) => ({ ...t }));
    const levCap = Number(maxLev);
    let list = base;
    if (Number.isFinite(levCap) && levCap >= 2) {
      const kept = base.filter((t) => t.lev <= levCap);
      if (kept.length >= 2) {
        if (kept.length < base.length && levCap > kept[kept.length - 1].lev * 1.15) {
          const grp = levCap <= 10 ? 0 : levCap <= 25 ? 1 : levCap <= 75 ? 2 : 3;
          kept.push({ lev: Math.round(levCap), w: base[kept.length].w, grp });
        }
        list = kept;
      } else {
        const mults = [0.25, 0.5, 0.75, 1.0];
        const ws = [0.2, 0.3, 0.3, 0.2];
        const seen = new Set();
        const built = [];
        for (let i = 0; i < mults.length; i++) {
          const lv = Math.max(2, Math.round(levCap * mults[i]));
          if (seen.has(lv)) continue;
          seen.add(lv);
          const grp = lv <= 10 ? 0 : lv <= 25 ? 1 : lv <= 75 ? 2 : 3;
          built.push({ lev: lv, w: ws[i], grp });
        }
        list = built.length ? built : [{ lev: Math.max(2, Math.round(levCap)), w: 1, grp: levCap <= 10 ? 0 : levCap <= 25 ? 1 : levCap <= 75 ? 2 : 3 }];
      }
    }
    const wSum = list.reduce((a, t) => a + t.w, 0) || 1;
    return list.map((t) => ({ ...t, w: t.w / wSum }));
  }

  function fetchBinanceOi24Ratio(coin) {
    const cur = binOi24Cache.get(coin);
    if (cur && (cur.loading || Date.now() - cur.ts < 300_000)) return;
    binOi24Cache.set(coin, { ts: Date.now(), ratio: cur ? cur.ratio : null, loading: true });
    const sym = toBinanceSym(coin);
    fetch('https://fapi.binance.com/futures/data/openInterestHist?symbol=' + encodeURIComponent(sym) + '&period=1h&limit=26', {
      credentials: 'omit',
      cache: 'no-store'
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((arr) => {
        if (!Array.isArray(arr) || arr.length < 4) {
          binOi24Cache.set(coin, { ts: Date.now(), ratio: null, loading: false });
          return;
        }
        const first = Number(arr[0]?.sumOpenInterestValue);
        const last = Number(arr[arr.length - 1]?.sumOpenInterestValue);
        if (Number.isFinite(first) && Number.isFinite(last) && first > 0 && last > 0) {
          const ratio = Math.max(0.3, Math.min(3.0, first / last));
          binOi24Cache.set(coin, { ts: Date.now(), ratio, loading: false });
          cachedSig = '';
          scheduleAll();
        } else {
          binOi24Cache.set(coin, { ts: Date.now(), ratio: null, loading: false });
        }
      })
      .catch(() => {
        binOi24Cache.set(coin, { ts: Date.now(), ratio: null, loading: false });
      });
  }

  function resolvePrevOi24h(st, oiUsd, prevRefPrice, curRefPrice) {
    const coin = (st && st.coin) || 'BTC';
    const c24 = st && st.scan && st.scan.rows && st.scan.rows[coin] && st.scan.rows[coin].changes && st.scan.rows[coin].changes['24'];
    if (Array.isArray(c24) && Number.isFinite(c24[1])) {
      const oiFactor = 1 + c24[1] / 100;
      const pxFactor = (Number.isFinite(c24[0]) && 1 + c24[0] / 100 > 0.1)
        ? (1 + c24[0] / 100)
        : (curRefPrice > 0 && prevRefPrice > 0 ? curRefPrice / prevRefPrice : 1);
      if (oiFactor > 0.1 && pxFactor > 0.1) {
        return { prevOiUsd: oiUsd / (oiFactor * pxFactor), source: 'argus' };
      }
    }
    const cached = binOi24Cache.get(coin);
    if (cached && Number.isFinite(cached.ratio) && cached.ratio > 0) {
      return { prevOiUsd: oiUsd * cached.ratio, source: 'binance' };
    }
    fetchBinanceOi24Ratio(coin);
    const pxRatio = curRefPrice > 0 && prevRefPrice > 0 ? Math.max(0.3, Math.min(3.0, prevRefPrice / curRefPrice)) : 1;
    return { prevOiUsd: oiUsd * pxRatio, source: 'price' };
  }

  function estimateTouchProb(targetPx, refPx, closed, tf) {
    const math = M();
    if (!math || !(refPx > 0) || !(targetPx > 0)) return 0;
    const sigma1d = math.sigmaForHorizon(closed, tf, 1, 30);
    const logDist = Math.abs(Math.log(targetPx / refPx));
    return Math.max(0, Math.min(99, Math.round(math.barrierTouchProb(logDist, sigma1d) * 100)));
  }

  // Unified Evolutionary Matrix with mass-conserving KDE smoothing (±1.5 bins, sigma = 0.85)
  // Drives Profile, Top-3 MAGNET Zones, 2D Heatmap and 48h Flow strip from a SINGLE source of truth.
  function buildUnifiedMatrix(bars, oiUsd, prevOiUsd, fundingRate, tiers, tf) {
    const n = bars.length;
    if (n < 10) return null;
    const curRef = bars[n - 1].close;
    const cols = Math.min(240, n);
    const startIdx = n - cols;
    const rows = 96;

    let rawMin = curRef * 0.89;
    let rawMax = curRef * 1.11;
    for (let i = startIdx; i < n; i++) {
      if (bars[i].low < rawMin) rawMin = bars[i].low;
      if (bars[i].high > rawMax) rawMax = bars[i].high;
    }
    const pad = Math.max((rawMax - rawMin) * 0.04, curRef * 0.01);
    const minPx = Math.max(1e-9, rawMin - pad);
    const maxPx = rawMax + pad;
    const step = (maxPx - minPx) / rows;
    const invStep = 1 / step;

    const tfSec = TF_SEC[tf] || 3600;
    const barsPerDay = Math.max(1, Math.round(86400 / tfSec));
    const prevCol = Math.max(0, cols - 1 - Math.min(barsPerDay, Math.floor(cols * 0.6)));
    const decay = Math.exp(-1 / Math.max(28, cols * 0.45));
    const fundBias = Math.max(-0.08, Math.min(0.08, (Number(fundingRate) || 0) * 600));

    const activeShort = new Float64Array(rows);
    const activeLong = new Float64Array(rows);
    const tierShort = [new Float64Array(rows), new Float64Array(rows), new Float64Array(rows), new Float64Array(rows)];
    const tierLong = [new Float64Array(rows), new Float64Array(rows), new Float64Array(rows), new Float64Array(rows)];

    const gridRaw = new Float32Array(cols * rows);
    const times = new Array(cols);
    const colShortShare = new Array(cols);
    let prevShortRaw = new Float64Array(rows);
    let prevLongRaw = new Float64Array(rows);
    let prevRefPrice = curRef;

    const kdeSigma2 = 2 * 0.85 * 0.85;
    function depositKde(arr, tArr, px, amount) {
      if (!(amount > 0) || !Number.isFinite(px)) return;
      const rf = (px - minPx) * invStep - 0.5;
      const r0 = Math.max(0, Math.floor(rf - 1.5));
      const r1 = Math.min(rows - 1, Math.ceil(rf + 1.5));
      if (r0 > r1) return;
      let sumKw = 0;
      const kws = new Float64Array(r1 - r0 + 1);
      for (let r = r0; r <= r1; r++) {
        const d = r - rf;
        const kw = Math.exp(-(d * d) / kdeSigma2);
        kws[r - r0] = kw;
        sumKw += kw;
      }
      if (!(sumKw > 0)) return;
      const norm = amount / sumKw;
      for (let r = r0; r <= r1; r++) {
        const add = norm * kws[r - r0];
        arr[r] += add;
        tArr[r] += add;
      }
    }

    for (let c = 0; c < cols; c++) {
      const b = bars[startIdx + c];
      times[c] = b.time;

      for (let r = 0; r < rows; r++) {
        const mid = minPx + (r + 0.5) * step;
        const sMul = mid <= b.high ? 0.06 : decay;
        const lMul = mid >= b.low ? 0.06 : decay;
        activeShort[r] *= sMul;
        activeLong[r] *= lMul;
        for (let g = 0; g < 4; g++) {
          tierShort[g][r] *= sMul;
          tierLong[g][r] *= lMul;
        }
      }

      const tp = (b.high + b.low + b.close) / 3;
      const volUsd = (b.volume || 0) * tp;
      if (Number.isFinite(volUsd) && volUsd > 0) {
        const isUp = b.close >= b.open;
        const longShare = Math.max(0.25, Math.min(0.75, (isUp ? 0.56 : 0.44) + fundBias));
        const shortShare = 1 - longShare;
        for (let t = 0; t < tiers.length; t++) {
          const { lev, w, grp } = tiers[t];
          const mm = Math.min(0.004, 0.4 / lev);
          const move = Math.max(0.005, (1 / lev) - mm);
          const liqS = tp * (1 + move);
          if (liqS > b.close) depositKde(activeShort, tierShort[grp], liqS, volUsd * shortShare * w);
          const liqL = tp * (1 - move);
          if (liqL < b.close) depositKde(activeLong, tierLong[grp], liqL, volUsd * longShare * w);
        }
      }

      const off = c * rows;
      let sBand = 0;
      let lBand = 0;
      const bandLo = b.close * 0.90;
      const bandHi = b.close * 1.10;
      for (let r = 0; r < rows; r++) {
        gridRaw[off + r] = activeShort[r] + activeLong[r];
        const mid = minPx + (r + 0.5) * step;
        if (mid >= bandLo && mid <= bandHi) {
          sBand += activeShort[r];
          lBand += activeLong[r];
        }
      }
      const totBand = sBand + lBand;
      colShortShare[c] = totBand > 0 ? Math.round((sBand / totBand) * 100) : 50;

      if (c === prevCol) {
        prevShortRaw = activeShort.slice();
        prevLongRaw = activeLong.slice();
        prevRefPrice = b.close;
      }
    }

    const rangeLo = curRef * 0.90;
    const rangeHi = curRef * 1.10;
    let rawNowBand = 0;
    let rawPrevBand = 0;
    for (let r = 0; r < rows; r++) {
      const mid = minPx + (r + 0.5) * step;
      if (mid >= rangeLo && mid <= rangeHi) rawNowBand += activeShort[r] + activeLong[r];
      if (mid >= prevRefPrice * 0.90 && mid <= prevRefPrice * 1.10) rawPrevBand += prevShortRaw[r] + prevLongRaw[r];
    }

    const scaleNow = rawNowBand > 0 ? Math.max(500_000, oiUsd * 0.65) / rawNowBand : 0;
    const scalePrev = rawPrevBand > 0 ? Math.max(500_000, prevOiUsd * 0.65) / rawPrevBand : scaleNow;

    const shortBins = new Float64Array(rows);
    const longBins = new Float64Array(rows);
    const prevShortBins = new Float64Array(rows);
    const prevLongBins = new Float64Array(rows);
    const tierBins = [new Float64Array(rows), new Float64Array(rows), new Float64Array(rows), new Float64Array(rows)];
    const tierTotals = [0, 0, 0, 0];
    let totalShorts = 0;
    let totalLongs = 0;

    for (let r = 0; r < rows; r++) {
      const mid = minPx + (r + 0.5) * step;
      const inNow = mid >= rangeLo && mid <= rangeHi;
      shortBins[r] = activeShort[r] * scaleNow;
      longBins[r] = activeLong[r] * scaleNow;
      prevShortBins[r] = prevShortRaw[r] * scalePrev;
      prevLongBins[r] = prevLongRaw[r] * scalePrev;
      if (inNow) {
        totalShorts += shortBins[r];
        totalLongs += longBins[r];
      }
      for (let g = 0; g < 4; g++) {
        const tv = (tierShort[g][r] + tierLong[g][r]) * scaleNow;
        tierBins[g][r] = tv;
        if (inNow) tierTotals[g] += tv;
      }
    }

    const hmCols = Math.min(140, cols);
    const hmStart = cols - hmCols;
    const hmGrid = new Float32Array(hmCols * rows);
    const hmTimes = times.slice(hmStart);
    const sample = [];
    for (let c = 0; c < hmCols; c++) {
      const srcOff = (hmStart + c) * rows;
      const dstOff = c * rows;
      for (let r = 0; r < rows; r++) {
        const v = gridRaw[srcOff + r] * scaleNow;
        hmGrid[dstOff + r] = v;
        if (v > 0) sample.push(v);
      }
    }
    sample.sort((a, b) => a - b);
    const p97 = sample.length ? sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.97))] : 1;

    const bars48h = Math.max(8, Math.min(cols, Math.round((48 * 3600) / tfSec)));
    const flowSteps = Math.min(28, bars48h);
    const shares = [];
    for (let s = 0; s < flowSteps; s++) {
      const idx = Math.min(cols - 1, Math.max(0, Math.round(cols - bars48h + ((s + 1) * bars48h) / flowSteps) - 1));
      shares.push(colShortShare[idx]);
    }

    return {
      nowSnap: { minPx, maxPx, step, shortBins, longBins, tierBins, tierTotals, totalShorts, totalLongs },
      prevSnap: { minPx, maxPx, step, shortBins: prevShortBins, longBins: prevLongBins, refPrice: prevRefPrice },
      heatmap: { cols: hmCols, rows, minPx, maxPx, step, times: hmTimes, grid: hmGrid, peakUsd: Math.max(1, p97) },
      flow48h: { shares, firstShortPct: shares[0] || 50, lastShortPct: shares[shares.length - 1] || 50 }
    };
  }

  function extractTopZones(binsArr, prevBinsArr, minPx, step, refPrice, side, closed, tf) {
    const n = binsArr.length;
    const bandLo = refPrice * 0.90;
    const bandHi = refPrice * 1.10;
    const clusters = [];
    const used = new Uint8Array(n);

    for (let k = 0; k < 6; k++) {
      let bestIdx = -1;
      let bestVal = 0;
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        const mid = minPx + (i + 0.5) * step;
        if (mid < bandLo || mid > bandHi) continue;
        if (side === 'short' ? mid <= refPrice : mid >= refPrice) continue;
        if (binsArr[i] > bestVal) {
          bestVal = binsArr[i];
          bestIdx = i;
        }
      }
      if (bestIdx === -1 || bestVal <= 0) break;

      let lo = bestIdx;
      let hi = bestIdx;
      for (let stepIdx = 1; stepIdx <= 2; stepIdx++) {
        if (bestIdx - stepIdx >= 0 && !used[bestIdx - stepIdx] && binsArr[bestIdx - stepIdx] >= bestVal * 0.35 && lo === bestIdx - stepIdx + 1) lo = bestIdx - stepIdx;
        if (bestIdx + stepIdx < n && !used[bestIdx + stepIdx] && binsArr[bestIdx + stepIdx] >= bestVal * 0.35 && hi === bestIdx + stepIdx - 1) hi = bestIdx + stepIdx;
      }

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
      for (let pad = 1; pad <= 2; pad++) {
        if (lo - pad >= 0) used[lo - pad] = 1;
        if (hi + pad < n) used[hi + pad] = 1;
      }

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
        touchProb: estimateTouchProb(centerPx, refPrice, closed, tf)
      });
    }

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
    top.sort((a, b) => b.price - a.price);
    return top;
  }

  function computeModel(st) {
    const bars = st && st.bars;
    if (!bars || bars.length < 10) return null;
    const lastBar = bars[bars.length - 1];
    const refPrice = lastBar.close;
    const oiUsd = readOiUsd(st, bars);
    const funding = st.deriv ? st.deriv.f : 0;
    const maxLev = st.deriv && Number.isFinite(st.deriv.maxLeverage) ? st.deriv.maxLeverage : null;
    const tf = st.tf || '1h';

    const tfSec = TF_SEC[tf] || 3600;
    const barsPerDay = Math.max(1, Math.round(86400 / tfSec));
    const prevIdx = Math.max(0, bars.length - 1 - Math.min(barsPerDay, Math.floor(bars.length * 0.6)));
    const prevRefPrice = bars[prevIdx] ? bars[prevIdx].close : refPrice;
    const prevOiInfo = resolvePrevOi24h(st, oiUsd, prevRefPrice, refPrice);

    const sig = `${st.coin}|${tf}|${bars.length}|${lastBar.time}|${refPrice.toPrecision(6)}|${Math.round(oiUsd / 1e5)}|${levPreset}|${maxLev || 0}|${prevOiInfo.source}|${Math.round(prevOiInfo.prevOiUsd / 1e5)}`;
    if (cachedModel && cachedSig === sig) return cachedModel;

    const tiers = getEffectiveTiers(levPreset, maxLev);
    const unified = buildUnifiedMatrix(bars, oiUsd, prevOiInfo.prevOiUsd, funding, tiers, tf);
    if (!unified) return null;

    const closed = bars.slice(0, -1);
    const shorts = extractTopZones(unified.nowSnap.shortBins, unified.prevSnap.shortBins, unified.nowSnap.minPx, unified.nowSnap.step, refPrice, 'short', closed, tf);
    const longs = extractTopZones(unified.nowSnap.longBins, unified.prevSnap.longBins, unified.nowSnap.minPx, unified.nowSnap.step, refPrice, 'long', closed, tf);

    const model = {
      coin: st.coin || 'BTC',
      tf,
      refPrice,
      oiUsd,
      prevOiUsd: prevOiInfo.prevOiUsd,
      prevOiSource: prevOiInfo.source,
      maxLeverage: maxLev,
      nowSnap: unified.nowSnap,
      prevSnap: unified.prevSnap,
      shorts,
      longs,
      heatmap: unified.heatmap,
      flow48h: unified.flow48h,
      totalShorts: unified.nowSnap.totalShorts,
      totalLongs: unified.nowSnap.totalLongs
    };
    cachedModel = model;
    cachedSig = sig;
    return model;
  }

  function samplePaletteRgb(palKey, t, isLight) {
    const src = isLight ? HM_PALETTES_LIGHT : HM_PALETTES;
    const stops = (src[palKey] || src.ice).stops;
    const x = Math.max(0, Math.min(1, t));
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, c0] = stops[i];
      const [p1, c1] = stops[i + 1];
      if (x >= p0 && x <= p1) {
        const k = (x - p0) / Math.max(1e-6, p1 - p0);
        return [
          Math.round(c0[0] + (c1[0] - c0[0]) * k),
          Math.round(c0[1] + (c1[1] - c0[1]) * k),
          Math.round(c0[2] + (c1[2] - c0[2]) * k)
        ];
      }
    }
    return stops[stops.length - 1][1];
  }

  // 2A. Prepare smooth offscreen Heatmap bitmap (drawn BELOW candles by primitive)
  function renderHeatmap(model) {
    const showHm = !!(hmCb && hmCb.checked);
    if (!showHm || !model || !model.heatmap) {
      if (hmRenderData !== null) {
        hmRenderData = null;
        hmBuiltSig = '';
        triggerHmRedraw();
      }
      hmLegend.hidden = true;
      return;
    }

    const hm = model.heatmap;
    const isLight = document.body.getAttribute('data-ths-mode') === 'light';
    const sig = `${cachedSig}|${hmPalette}|${hmBright.toFixed(2)}|${isLight ? 'L' : 'D'}`;

    if (sig !== hmBuiltSig) {
      hmBuiltSig = sig;
      const cols = hm.cols;
      const rows = hm.rows;
      hmOff.width = cols;
      hmOff.height = rows;
      const offCtx = hmOff.getContext('2d');
      const img = offCtx.createImageData(cols, rows);
      const data = img.data;

      // Single 3x3 Gaussian-like smoothing pass for soft Bookmap/CoinGlass glow
      const smooth = new Float32Array(cols * rows);
      for (let c = 0; c < cols; c++) {
        const c0 = Math.max(0, c - 1);
        const c1 = Math.min(cols - 1, c + 1);
        for (let r = 0; r < rows; r++) {
          const r0 = Math.max(0, r - 1);
          const r1 = Math.min(rows - 1, r + 1);
          let acc = 0;
          let wt = 0;
          for (let cc = c0; cc <= c1; cc++) {
            const wc = cc === c ? 2 : 1;
            const off = cc * rows;
            for (let rr = r0; rr <= r1; rr++) {
              const wr = rr === r ? 2 : 1;
              const w = wc * wr;
              acc += hm.grid[off + rr] * w;
              wt += w;
            }
          }
          smooth[c * rows + r] = acc / wt;
        }
      }

      const peak = hm.peakUsd;
      for (let c = 0; c < cols; c++) {
        const ageFade = 0.56 + 0.44 * (c / Math.max(1, cols - 1));
        const off = c * rows;
        for (let r = 0; r < rows; r++) {
          const val = smooth[off + r];
          const pIdx = ((rows - 1 - r) * cols + c) * 4;
          if (val <= peak * 0.04) {
            data[pIdx + 3] = 0;
            continue;
          }
          const norm = Math.min(1, Math.pow(val / peak, 0.72));
          const maxAlpha = isLight ? 0.48 : 0.72;
          const alpha = Math.max(0, Math.min(1, norm * hmBright * maxAlpha * ageFade));
          const [rr, gg, bb] = samplePaletteRgb(hmPalette, norm, isLight);
          data[pIdx] = rr;
          data[pIdx + 1] = gg;
          data[pIdx + 2] = bb;
          data[pIdx + 3] = Math.round(alpha * 255);
        }
      }
      offCtx.putImageData(img, 0, 0);
      hmRenderData = { hm, sig };
      triggerHmRedraw();
    }

    const grad = isLight
      ? (hmPalette === 'ocean'
          ? 'linear-gradient(90deg, #a7f3d0, #14b8a6, #0d9488, #0f766e)'
          : 'linear-gradient(90deg, #bae6fd, #38bdf8, #0284c7, #0c4a6e)')
      : (hmPalette === 'ocean'
          ? 'linear-gradient(90deg, #0e2246, #168a80, #84d658, #fcf472)'
          : 'linear-gradient(90deg, #0a1834, #165cb2, #38bdf8, #e0f6ff)');
    hmLegend.innerHTML = `
      <div class="ths-p6-hm-leg-lbl">сколько закроют у цены</div>
      <div class="ths-p6-hm-leg-bar" style="background:${grad}"></div>
      <div class="ths-p6-hm-leg-vals"><span>0</span><span>${fmtUsdCompact(hm.peakUsd)}+</span></div>
    `;
    hmLegend.hidden = false;
  }

  // 2B. Render SVG Overlays inside #chart (Zones + Right Profile)
  function renderSvg(model) {
    while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
    const lanes = window.__THS_LANES__;
    if (lanes) lanes.clear('p6');
    if (!model) return;

    const showZones = zonesCb && zonesCb.checked;
    const showProf = profCb && profCb.checked;
    if (!showZones && !showProf) return;

    const w = chartBox.clientWidth || 0;
    const h = chartBox.clientHeight || 0;
    if (w < 120 || h < 80) return;

    const priceAxisW = 68;
    const plotRight = Math.max(100, w - priceAxisW);
    const isLight = document.body.getAttribute('data-ths-mode') === 'light';

    // A. Horizontal MAGNET Zones
    if (showZones) {
      const useLeft = !!(lanes && typeof lanes.useLeftLane === 'function' && lanes.useLeftLane(w));
      const shortList = (!focusedZoneKey && useLeft) ? model.shorts.slice(0, 2) : model.shorts;
      const longList = (!focusedZoneKey && useLeft) ? model.longs.slice(0, 2) : model.longs;
      const allZones = [
        ...shortList.map((z, idx) => ({ z, key: `short:${idx}` })),
        ...longList.map((z, idx) => ({ z, key: `long:${idx}` }))
      ];
      const zoneStartX = Math.max(40, plotRight * 0.36);
      const rightPad = lanes ? lanes.getRightOffset('mid', { w }) : (showProf ? 162 : 72);

      for (const { z, key } of allZones) {
        if (focusedZoneKey && focusedZoneKey !== key) continue;
        const yHi = series.priceToCoordinate(z.pxHi);
        const yLo = series.priceToCoordinate(z.pxLo);
        const yMid = series.priceToCoordinate(z.price);
        const isShort = z.side === 'short';
        const isFocused = focusedZoneKey === key;

        if (yMid == null || !Number.isFinite(yMid) || yMid < 6 || yMid > h - 24) {
          if (isFocused && yMid != null && Number.isFinite(yMid)) {
            const isAbove = yMid < 6;
            const offLbl = `${isAbove ? '▲' : '▼'} Зона ${isAbove ? 'выше' : 'ниже'} кадра · ${fmtPx(z.price)}`;
            const ow = Math.max(142, offLbl.length * 6.5 + 16);
            const ox = Math.max(12, Math.min(plotRight - ow - 8, w - rightPad - ow));
            const oy = isAbove ? 8 : h - 46;
            const rOff = document.createElementNS(svgNS, 'rect');
            rOff.setAttribute('x', ox.toFixed(1));
            rOff.setAttribute('y', oy.toFixed(1));
            rOff.setAttribute('width', ow.toFixed(1));
            rOff.setAttribute('height', '20');
            rOff.setAttribute('rx', '10');
            rOff.setAttribute('fill', isLight ? 'rgba(255,255,255,0.95)' : 'rgba(13,21,34,0.95)');
            rOff.setAttribute('stroke', isShort ? '#10b981' : '#f43f5e');
            rOff.setAttribute('stroke-width', '1.2');
            overlaySvg.append(rOff);
            const tOff = document.createElementNS(svgNS, 'text');
            tOff.setAttribute('x', (ox + 9).toFixed(1));
            tOff.setAttribute('y', (oy + 13.5).toFixed(1));
            tOff.setAttribute('fill', isLight ? (isShort ? '#065f46' : '#9f1239') : (isShort ? '#6ee7b7' : '#fda4af'));
            tOff.setAttribute('font-size', '10.5');
            tOff.setAttribute('font-weight', '700');
            tOff.setAttribute('font-family', 'Inter, system-ui, sans-serif');
            tOff.textContent = offLbl;
            overlaySvg.append(tOff);
          }
          continue;
        }

        const top = (yHi != null && yLo != null) ? Math.min(yHi, yLo) : yMid - 7;
        const bandH = (yHi != null && yLo != null) ? Math.max(10, Math.min(28, Math.abs(yLo - yHi))) : 14;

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

        const arrow = isShort ? '▲' : '▼';
        const sign = z.distPct >= 0 ? '+' : '';
        const star = z.isStar ? ' ★' : '';
        const label = useLeft
          ? `${arrow} ${fmtUsdCompact(z.usd)}${star}`
          : `${arrow} ${fmtUsdCompact(z.usd)} ${sign}${z.distPct.toFixed(1)}%${star}`;
        const pillW = useLeft ? Math.max(66, label.length * 6.1 + 14) : Math.max(92, label.length * 6.7 + 16);
        const pillH = useLeft ? 17 : 19;
        const pillX = useLeft ? 8 : Math.max(12, Math.min(plotRight - pillW - 6, w - rightPad - pillW));
        const rawPillY = Math.max(6, Math.min(h - pillH - 24, top + bandH / 2 - pillH / 2));
        const pillY = lanes
          ? lanes.claimY('p6', useLeft ? 'left' : 'mid', rawPillY, pillH, 6, h - 24, useLeft ? 3 : 4, { x: pillX, w: pillW })
          : rawPillY;

        const pill = document.createElementNS(svgNS, 'rect');
        pill.setAttribute('x', pillX.toFixed(1));
        pill.setAttribute('y', pillY.toFixed(1));
        pill.setAttribute('width', pillW.toFixed(1));
        pill.setAttribute('height', pillH.toFixed(1));
        pill.setAttribute('rx', (pillH / 2).toFixed(1));
        pill.setAttribute('fill', isLight ? 'rgba(255, 255, 255, 0.94)' : (isShort ? 'rgba(13, 62, 50, 0.94)' : 'rgba(72, 22, 32, 0.94)'));
        pill.setAttribute('stroke', isShort ? (isLight ? '#10b981' : 'rgba(52, 211, 153, 0.82)') : (isLight ? '#f43f5e' : 'rgba(251, 113, 133, 0.82)'));
        pill.setAttribute('stroke-width', isFocused ? '1.5' : '1');
        overlaySvg.append(pill);

        const txt = document.createElementNS(svgNS, 'text');
        txt.setAttribute('x', (pillX + (useLeft ? 7 : 8)).toFixed(1));
        txt.setAttribute('y', (pillY + (useLeft ? 12 : 13)).toFixed(1));
        txt.setAttribute('fill', isLight ? (isShort ? '#065f46' : '#9f1239') : (isShort ? '#d1fae5' : '#ffe4e6'));
        txt.setAttribute('font-size', useLeft ? '9.5' : '11');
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
          const pMid = (pLo + pHi) * 0.5;
          if (pMid < model.refPrice * 0.88 || pMid > model.refPrice * 1.12) continue;
          const y1 = series.priceToCoordinate(pHi);
          const y2 = series.priceToCoordinate(pLo);
          if (y1 == null || y2 == null || !Number.isFinite(y1) || !Number.isFinite(y2)) continue;
          const yTop = Math.min(y1, y2);
          const barH = Math.max(1.5, Math.abs(y2 - y1) - 0.6);
          if (yTop + barH < 4 || yTop > h - 22) continue;

          if (shortBins[i] > 0) {
            const bw = Math.max(2, (shortBins[i] / maxBin) * maxBarW);
            const r = document.createElementNS(svgNS, 'rect');
            r.setAttribute('x', (plotRight - bw).toFixed(1));
            r.setAttribute('y', yTop.toFixed(1));
            r.setAttribute('width', bw.toFixed(1));
            r.setAttribute('height', barH.toFixed(1));
            r.setAttribute('rx', '1');
            r.setAttribute('fill', 'rgba(34, 211, 156, 0.42)');
            overlaySvg.append(r);
          }

          if (longBins[i] > 0) {
            const bw = Math.max(2, (longBins[i] / maxBin) * maxBarW);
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

        for (const [pts, col] of [
          [prevShortPts, 'rgba(167, 243, 208, 0.68)'],
          [prevLongPts, 'rgba(253, 164, 175, 0.68)']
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

  // 2C. Live hover preview zone on main chart (from Leverage Map or Top-3 cards)
  function renderHoverZone() {
    while (hoverSvg.firstChild) hoverSvg.removeChild(hoverSvg.firstChild);
    const z = hoveredLevBin || hoveredCardZone;
    if (!z) return;

    const w = chartBox.clientWidth || 0;
    const h = chartBox.clientHeight || 0;
    if (w < 120 || h < 80) return;

    const plotRight = Math.max(100, w - 68);
    const isLight = document.body.getAttribute('data-ths-mode') === 'light';
    const isShort = !!z.isShort;

    const fillCol = isShort
      ? (isLight ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.16)')
      : (isLight ? 'rgba(244, 63, 94, 0.14)' : 'rgba(244, 63, 94, 0.16)');
    const strokeCol = isShort
      ? (isLight ? '#059669' : '#34d399')
      : (isLight ? '#e11d48' : '#fb7185');
    const haloCol = isShort
      ? 'rgba(52, 211, 153, 0.34)'
      : 'rgba(251, 113, 133, 0.34)';
    const pillBg = isLight
      ? 'rgba(255, 255, 255, 0.95)'
      : (isShort ? 'rgba(6, 42, 34, 0.94)' : 'rgba(58, 16, 26, 0.94)');
    const pillTxt = isLight
      ? (isShort ? '#065f46' : '#9f1239')
      : (isShort ? '#a7f3d0' : '#fecdd3');

    const yHi = series.priceToCoordinate(z.hi);
    const yLo = series.priceToCoordinate(z.lo);
    const yMid = series.priceToCoordinate(z.mid);
    const sign = z.distPct >= 0 ? '+' : '';
    const arrow = isShort ? '▲' : '▼';

    if (yMid == null || !Number.isFinite(yMid) || yMid < 4 || yMid > h - 22) {
      const isAbove = yMid != null && Number.isFinite(yMid) ? yMid < 4 : isShort;
      const lbl = `${arrow} ${fmtPx(z.lo)}–${fmtPx(z.hi)} (${sign}${z.distPct.toFixed(1)}%) · ${fmtUsdCompact(z.tot)} · клик — в кадр`;
      const pillW = Math.min(plotRight - 16, Math.max(190, lbl.length * 6.0 + 18));
      const pillH = 21;
      const px = Math.max(8, plotRight - pillW - 8);
      const py = isAbove ? 8 : Math.max(8, h - 42);

      const pill = document.createElementNS(svgNS, 'rect');
      pill.setAttribute('x', px.toFixed(1));
      pill.setAttribute('y', py.toFixed(1));
      pill.setAttribute('width', pillW.toFixed(1));
      pill.setAttribute('height', pillH.toFixed(1));
      pill.setAttribute('rx', (pillH / 2).toFixed(1));
      pill.setAttribute('fill', pillBg);
      pill.setAttribute('stroke', strokeCol);
      pill.setAttribute('stroke-width', '1.2');
      hoverSvg.append(pill);

      const txt = document.createElementNS(svgNS, 'text');
      txt.setAttribute('x', (px + 9).toFixed(1));
      txt.setAttribute('y', (py + 14).toFixed(1));
      txt.setAttribute('fill', pillTxt);
      txt.setAttribute('font-size', '10.5');
      txt.setAttribute('font-weight', '700');
      txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
      txt.textContent = lbl;
      hoverSvg.append(txt);
      return;
    }

    const rawTop = (yHi != null && yLo != null && Number.isFinite(yHi) && Number.isFinite(yLo)) ? Math.min(yHi, yLo) : yMid - 3;
    const rawH = (yHi != null && yLo != null && Number.isFinite(yHi) && Number.isFinite(yLo)) ? Math.abs(yLo - yHi) : 6;
    const bandH = Math.max(6, rawH);
    const top = rawH < 6 ? (yMid - 3) : rawTop;
    const bot = top + bandH;

    const band = document.createElementNS(svgNS, 'rect');
    band.setAttribute('x', '0');
    band.setAttribute('y', top.toFixed(1));
    band.setAttribute('width', plotRight.toFixed(1));
    band.setAttribute('height', bandH.toFixed(1));
    band.setAttribute('fill', fillCol);
    hoverSvg.append(band);

    for (const ly of [top, bot]) {
      const halo = document.createElementNS(svgNS, 'line');
      halo.setAttribute('x1', '0');
      halo.setAttribute('x2', plotRight.toFixed(1));
      halo.setAttribute('y1', ly.toFixed(1));
      halo.setAttribute('y2', ly.toFixed(1));
      halo.setAttribute('stroke', haloCol);
      halo.setAttribute('stroke-width', '3.5');
      hoverSvg.append(halo);

      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', '0');
      line.setAttribute('x2', plotRight.toFixed(1));
      line.setAttribute('y1', ly.toFixed(1));
      line.setAttribute('y2', ly.toFixed(1));
      line.setAttribute('stroke', strokeCol);
      line.setAttribute('stroke-width', '1.2');
      hoverSvg.append(line);
    }

    const lbl = `${arrow} ${fmtUsdCompact(z.tot)} · ${sign}${z.distPct.toFixed(1)}%`;
    const pillW = Math.max(96, lbl.length * 6.4 + 16);
    const pillH = 19;
    const px = Math.max(8, plotRight - pillW - 8);
    const py = Math.max(6, Math.min(h - 26, top + bandH / 2 - pillH / 2));

    const pill = document.createElementNS(svgNS, 'rect');
    pill.setAttribute('x', px.toFixed(1));
    pill.setAttribute('y', py.toFixed(1));
    pill.setAttribute('width', pillW.toFixed(1));
    pill.setAttribute('height', pillH.toFixed(1));
    pill.setAttribute('rx', (pillH / 2).toFixed(1));
    pill.setAttribute('fill', pillBg);
    pill.setAttribute('stroke', strokeCol);
    pill.setAttribute('stroke-width', '1.15');
    hoverSvg.append(pill);

    const txt = document.createElementNS(svgNS, 'text');
    txt.setAttribute('x', (px + 8).toFixed(1));
    txt.setAttribute('y', (py + 13).toFixed(1));
    txt.setAttribute('fill', pillTxt);
    txt.setAttribute('font-size', '10.5');
    txt.setAttribute('font-weight', '700');
    txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
    txt.textContent = lbl;
    hoverSvg.append(txt);
  }

  // 3. Mini Leverage Map SVG (stacked bars + cumulative curves + avg line + peak badges)
  function buildLeverageChartHtml(model) {
    const { minPx, step, shortBins, longBins, tierBins } = model.nowSnap;
    const ref = model.refPrice;
    const loPx = ref * (1 - levRangePct / 100);
    const hiPx = ref * (1 + levRangePct / 100);

    const cols = [];
    let maxBar = 0;
    let sumAll = 0;
    let cntNonZero = 0;
    let longsInRange = 0;
    let shortsInRange = 0;
    const tierSum = [0, 0, 0, 0];

    for (let i = 0; i < shortBins.length; i++) {
      const mid = minPx + (i + 0.5) * step;
      if (mid < loPx || mid > hiPx) continue;
      const tot = shortBins[i] + longBins[i];
      const tVals = [tierBins[0][i], tierBins[1][i], tierBins[2][i], tierBins[3][i]];
      for (let g = 0; g < 4; g++) tierSum[g] += tVals[g];
      if (tot > maxBar) maxBar = tot;
      if (tot > 0) {
        sumAll += tot;
        cntNonZero++;
      }
      longsInRange += longBins[i];
      shortsInRange += shortBins[i];
      cols.push({
        lo: minPx + i * step,
        hi: minPx + (i + 1) * step,
        mid,
        tot,
        isShort: mid >= ref,
        tVals,
        distPct: ref > 0 ? ((mid - ref) / ref) * 100 : 0
      });
    }

    if (!cols.length || maxBar <= 0) {
      lastLevMapData = null;
      return '';
    }

    const W = 250;
    const H = 96;
    const padT = 14;
    const padB = 14;
    const plotH = H - padT - padB;
    const bw = W / cols.length;
    const avgVal = cntNonZero ? sumAll / cntNonZero : 0;
    const tierCols = ['#38bdf8', '#818cf8', '#fbbf24', '#fb923c'];

    for (let i = 0; i < cols.length; i++) {
      cols[i].xLeft = i * bw;
      cols[i].xCenter = (i + 0.5) * bw;
      cols[i].bw = bw;
      cols[i].topY = Math.max(padT, H - padB - (cols[i].tot / maxBar) * plotH);
    }
    lastLevMapData = { cols, W, H, padT, padB, plotH, maxBar, ref, loPx, hiPx };

    // Center price vertical dashed line
    const midX = ((ref - loPx) / Math.max(1e-9, hiPx - loPx)) * W;

    let barsSvg = '';
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      const x = i * bw;
      let yCur = H - padB;
      const isLoud = c.tot >= avgVal * 1.45;
      const op = isLoud ? 0.95 : 0.48;
      for (let g = 0; g < 4; g++) {
        const v = c.tVals[g];
        if (v <= 0) continue;
        const bh = (v / maxBar) * plotH;
        yCur -= bh;
        barsSvg += `<rect x="${(x + 0.4).toFixed(1)}" y="${yCur.toFixed(1)}" width="${Math.max(1.2, bw - 0.8).toFixed(1)}" height="${bh.toFixed(1)}" fill="${tierCols[g]}" fill-opacity="${op}"/>`;
      }
    }

    // Cumulative curves (left: longs outward from center; right: shorts outward from center)
    const leftIdx = cols.map((c, idx) => ({ c, idx })).filter((o) => !o.c.isShort);
    const rightIdx = cols.map((c, idx) => ({ c, idx })).filter((o) => o.c.isShort);
    const maxCum = Math.max(longsInRange, shortsInRange, 1);

    let cumL = 0;
    const lPts = [];
    for (let k = leftIdx.length - 1; k >= 0; k--) {
      const { c, idx } = leftIdx[k];
      cumL += c.tot;
      const x = (idx + 0.5) * bw;
      const y = H - padB - (cumL / maxCum) * plotH;
      lPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    let cumR = 0;
    const rPts = [];
    for (let k = 0; k < rightIdx.length; k++) {
      const { c, idx } = rightIdx[k];
      cumR += c.tot;
      const x = (idx + 0.5) * bw;
      const y = H - padB - (cumR / maxCum) * plotH;
      rPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    // Average line
    const avgY = H - padB - (avgVal / maxBar) * plotH;

    // Peak markers (top 2-3 per side)
    const pickPeaks = (arr, isShort) => {
      const sorted = [...arr].sort((a, b) => b.c.tot - a.c.tot);
      const picked = [];
      for (const item of sorted) {
        if (item.c.tot <= 0) break;
        if (picked.some((p) => Math.abs(p.idx - item.idx) < 3)) continue;
        picked.push(item);
        if (picked.length === 3) break;
      }
      return picked.map((p, rank) => {
        const cx = (p.idx + 0.5) * bw;
        const cy = Math.max(9, H - padB - (p.c.tot / maxBar) * plotH - 5);
        const col = isShort ? '#10b981' : '#f43f5e';
        return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="${col}"/><text x="${cx.toFixed(1)}" y="${(cy + 3).toFixed(1)}" text-anchor="middle" font-size="7.5" font-weight="800" fill="#06121a">${rank + 1}</text>`;
      }).join('');
    };

    const peaksSvg = pickPeaks(rightIdx, true) + pickPeaks(leftIdx, false);

    // Tier % legend
    const tAll = tierSum.reduce((a, b) => a + b, 0) || 1;
    const tLabels = ['до 10x', '15–25x', '50–75x', '100x+'];
    const legItems = tLabels.map((lbl, g) => {
      const pct = Math.round((tierSum[g] / tAll) * 100);
      return `<span class="ths-p6-lev-pill"><i style="background:${tierCols[g]}"></i>${lbl} <b>${pct}%</b></span>`;
    }).join('');

        const isLight = document.body.getAttribute('data-ths-mode') === 'light';
        const avgStroke = isLight ? 'rgba(15,23,42,0.28)' : 'rgba(148,178,214,0.42)';
        const midStroke = isLight ? 'rgba(15,23,42,0.45)' : 'rgba(226,232,240,0.65)';
        const axisFill = isLight ? '#475569' : '#7c92ad';
        const avgTxtFill = isLight ? '#334155' : '#9fb4ce';
        return `
      <div class="ths-p6-levmap">
        <div class="ths-p6-levmap-head">
          <span>КАРТА ПО ПЛЕЧАМ</span>
          <div class="ths-p6-ranges">
            <button type="button" data-rng="3" class="${levRangePct === 3 ? 'is-on' : ''}">3%</button>
            <button type="button" data-rng="5" class="${levRangePct === 5 ? 'is-on' : ''}">5%</button>
            <button type="button" data-rng="10" class="${levRangePct === 10 ? 'is-on' : ''}">10%</button>
          </div>
        </div>
        <div class="ths-p6-levmap-topnums">
          <span class="is-long">▼ ${fmtUsdCompact(longsInRange)}</span>
          <span class="is-mid">${fmtPx(ref)}</span>
          <span class="is-short">${fmtUsdCompact(shortsInRange)} ▲</span>
        </div>
        <svg class="ths-p6-levmap-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
          ${barsSvg}
          <line x1="0" y1="${avgY.toFixed(1)}" x2="${W}" y2="${avgY.toFixed(1)}" stroke="${avgStroke}" stroke-width="0.8" stroke-dasharray="3 3"/>
          <line x1="${midX.toFixed(1)}" y1="4" x2="${midX.toFixed(1)}" y2="${H - padB}" stroke="${midStroke}" stroke-width="1" stroke-dasharray="2 2"/>
          ${lPts.length >= 2 ? `<polyline points="${lPts.join(' ')}" fill="none" stroke="${isLight ? '#e11d48' : '#fb7185'}" stroke-width="1.6"/>` : ''}
          ${rPts.length >= 2 ? `<polyline points="${rPts.join(' ')}" fill="none" stroke="${isLight ? '#059669' : '#34d399'}" stroke-width="1.6"/>` : ''}
          ${peaksSvg}
          <text x="3" y="${H - 2}" font-size="8" fill="${axisFill}">${fmtPx(loPx)}</text>
          <text x="${W - 3}" y="${H - 2}" text-anchor="end" font-size="8" fill="${axisFill}">${fmtPx(hiPx)}</text>
          <text x="${W - 4}" y="${Math.max(10, avgY - 3).toFixed(1)}" text-anchor="end" font-size="7.5" font-weight="600" fill="${avgTxtFill}">ср. ${fmtUsdCompact(avgVal)}</text>
          <g class="ths-p6-lev-hover"></g>
        </svg>
        <div class="ths-p6-lev-foot">
          <div class="ths-p6-lev-leg">${legItems}</div>
          <div class="ths-p6-lev-tip" hidden></div>
        </div>
      </div>
    `;
  }

  // 4. 48-hour liquidity flow strip
  function buildFlow48hHtml(model) {
    const f = model.flow48h;
    if (!f || !f.shares.length) return '';
    const diff = f.lastShortPct - f.firstShortPct;
    let verdict = `За 2 сут баланс стабилен: доля шортов ${f.firstShortPct} → ${f.lastShortPct}%.`;
    if (diff >= 5) verdict = `За 2 сут ликвидность перетекла <b>наверх</b>: доля шортов ${f.firstShortPct} → ${f.lastShortPct}%.`;
    else if (diff <= -5) verdict = `За 2 сут ликвидность перетекла <b>вниз</b>: доля шортов ${f.firstShortPct} → ${f.lastShortPct}%.`;

    const barsHtml = f.shares.map((sPct) => {
      const lPct = 100 - sPct;
      return `<span class="ths-p6-fbar" title="Шорты ${sPct}% / Лонги ${lPct}%"><i class="is-s" style="height:${sPct}%"></i><i class="is-l" style="height:${lPct}%"></i></span>`;
    }).join('');

    return `
      <div class="ths-p6-flow48">
        <div class="ths-p6-flow-bars">${barsHtml}</div>
        <div class="ths-p6-flow-axis"><span>2 сут назад</span><span>сейчас</span></div>
        <p class="ths-p6-summary">${verdict}</p>
      </div>
    `;
  }

  // 5. Sidebar Panel: "Ликвидации · MAGNET"
  let panelEl = null;

  function setCheckbox(cb, val) {
    if (!cb || cb.checked === val) return;
    cb.checked = val;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function renderPanel(model) {
    if (!panelEl) return;
    const hOn = !!(hmCb && hmCb.checked);
    const zOn = !!(zonesCb && zonesCb.checked);
    const pOn = !!(profCb && profCb.checked);

    const btnH = panelEl.querySelector('[data-mode="heatmap"]');
    const btnZ = panelEl.querySelector('[data-mode="zones"]');
    const btnP = panelEl.querySelector('[data-mode="profile"]');
    if (btnH) btnH.classList.toggle('is-on', hOn);
    if (btnZ) btnZ.classList.toggle('is-on', zOn);
    if (btnP) btnP.classList.toggle('is-on', pOn);

    const hmCtrls = panelEl.querySelector('.ths-p6-hm-ctrls');
    if (hmCtrls) hmCtrls.hidden = !hOn;

    panelEl.querySelectorAll('[data-lev]').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.lev === levPreset);
    });
    panelEl.querySelectorAll('[data-pal]').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.pal === hmPalette);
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
              <span class="ths-p6-prob" title="Аналитическая оценка шанса касания за 24ч (erfc · Garman-Klass)">шанс ${probTxt}</span>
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
      ${buildLeverageChartHtml(model)}
      ${focusNotice}
      <div class="ths-p6-sec-title is-short">▲ ШОРТЫ ВЫШЕ ЦЕНЫ <span>${fmtUsd(model.totalShorts)}</span></div>
      <div class="ths-p6-cards">${renderCards(model.shorts, 'short')}</div>
      <div class="ths-p6-mid-px"><span>${fmtPx(model.refPrice)}</span></div>
      <div class="ths-p6-cards">${renderCards(model.longs, 'long')}</div>
      <div class="ths-p6-sec-title is-long">▼ ЛОНГИ НИЖЕ ЦЕНЫ <span>${fmtUsd(model.totalLongs)}</span></div>
      ${buildFlow48hHtml(model)}
      <div class="ths-p6-note">Единая KDE-матрица по OI, объёму и сетке плеч Hyperliquid${model.maxLeverage ? ` (макс. плечо ${model.maxLeverage}×)` : ''}. Δ24ч: ${model.prevOiSource === 'argus' ? 'ARGUS архив' : model.prevOiSource === 'binance' ? 'Binance OI' : 'по цене'}. Клик по зоне — фокус на графике.</div>
    `;

    const clearBtn = bodyEl.querySelector('.ths-p6-clear-focus');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        focusedZoneKey = null;
        clearFocusAnchor();
        try { series.priceScale().setAutoScale(true); } catch {}
        scheduleAll();
      });
    }

    bodyEl.querySelectorAll('[data-rng]').forEach((btn) => {
      btn.addEventListener('click', () => {
        levRangePct = parseInt(btn.dataset.rng, 10) || 10;
        hoveredLevIdx = -1;
        hoveredLevBin = null;
        renderHoverZone();
        try { localStorage.setItem(RANGE_KEY, String(levRangePct)); } catch {}
        lastPanelSig = '';
        scheduleAll();
      });
    });

    const levSvg = bodyEl.querySelector('.ths-p6-levmap-svg');
    const levHoverG = levSvg && levSvg.querySelector('.ths-p6-lev-hover');
    const levTip = bodyEl.querySelector('.ths-p6-lev-tip');
    const tierCols = ['#38bdf8', '#818cf8', '#fbbf24', '#fb923c'];
    const tierNames = ['до 10x', '15–25x', '50–75x', '100x+'];

    const clearLevHover = () => {
      hoveredLevIdx = -1;
      hoveredLevBin = null;
      if (levHoverG) levHoverG.innerHTML = '';
      if (levTip) levTip.hidden = true;
      renderHoverZone();
    };

    const applyLevHover = (idx) => {
      if (!lastLevMapData || !lastLevMapData.cols.length) return;
      const clamped = Math.max(0, Math.min(lastLevMapData.cols.length - 1, idx));
      const c = lastLevMapData.cols[clamped];
      hoveredLevIdx = clamped;
      hoveredLevBin = c;

      const isLight = document.body.getAttribute('data-ths-mode') === 'light';
      const stroke = c.isShort ? (isLight ? '#059669' : '#34d399') : (isLight ? '#e11d48' : '#fb7185');
      if (levHoverG) {
        const yBot = lastLevMapData.H - lastLevMapData.padB;
        const barTop = Math.min(yBot - 2, c.topY);
        levHoverG.innerHTML =
          `<rect x="${c.xLeft.toFixed(1)}" y="${lastLevMapData.padT}" width="${c.bw.toFixed(1)}" height="${(yBot - lastLevMapData.padT).toFixed(1)}" fill="${c.isShort ? 'rgba(52,211,153,0.16)' : 'rgba(251,113,133,0.16)'}"/>` +
          `<line x1="${c.xCenter.toFixed(1)}" y1="${lastLevMapData.padT}" x2="${c.xCenter.toFixed(1)}" y2="${yBot}" stroke="${stroke}" stroke-width="0.9" stroke-dasharray="2 2"/>` +
          `<circle cx="${c.xCenter.toFixed(1)}" cy="${barTop.toFixed(1)}" r="2.8" fill="${stroke}" stroke="#0b0f17" stroke-width="0.9"/>`;
      }

      if (levTip) {
        let domG = 0;
        let domV = -1;
        for (let g = 0; g < 4; g++) {
          if (c.tVals[g] > domV) { domV = c.tVals[g]; domG = g; }
        }
        const sign = c.distPct >= 0 ? '+' : '';
        levTip.innerHTML =
          `<div class="ths-p6-ltip-row"><span class="ths-p6-ltip-px">${fmtPx(c.lo)} – ${fmtPx(c.hi)}</span><span class="ths-p6-ltip-dist ${c.isShort ? 'is-short' : 'is-long'}">${sign}${c.distPct.toFixed(1)}%</span></div>` +
          `<div class="ths-p6-ltip-row"><span class="ths-p6-ltip-tier"><i style="background:${tierCols[domG]}"></i>${tierNames[domG]}</span><b class="ths-p6-ltip-usd">${fmtUsd(c.tot)}</b></div>`;
        levTip.hidden = false;
      }

      renderHoverZone();
    };

    if (levSvg && lastLevMapData && lastLevMapData.cols.length) {
      const idxFromEvent = (e) => {
        const rect = levSvg.getBoundingClientRect();
        const rel = (e.clientX - rect.left) / Math.max(1, rect.width);
        return Math.max(0, Math.min(lastLevMapData.cols.length - 1, Math.floor(rel * lastLevMapData.cols.length)));
      };
      levSvg.addEventListener('pointermove', (e) => applyLevHover(idxFromEvent(e)));
      levSvg.addEventListener('pointerleave', clearLevHover);
      levSvg.addEventListener('click', (e) => {
        const c = lastLevMapData.cols[idxFromEvent(e)];
        const stNow = getState ? getState() : null;
        const barsNow = stNow && stNow.bars;
        if (!c || !focusAnchor || !barsNow || barsNow.length < 2) return;
        const t1 = barsNow[barsNow.length - 2].time;
        const t2 = barsNow[barsNow.length - 1].time;
        if (t1 < t2 && Number.isFinite(c.lo) && Number.isFinite(c.hi)) {
          try {
            focusAnchor.setData([{ time: t1, value: c.lo }, { time: t2, value: c.hi }]);
            series.priceScale().setAutoScale(true);
            requestAnimationFrame(renderHoverZone);
          } catch {}
        }
      });
      if (hoveredLevIdx >= 0) {
        applyLevHover(Math.min(hoveredLevIdx, lastLevMapData.cols.length - 1));
      }
    }

    bodyEl.querySelectorAll('.ths-p6-card').forEach((btn) => {
      const k = btn.dataset.zkey;
      const [side, idxStr] = (k || '').split(':');
      const list = side === 'short' ? model.shorts : model.longs;
      const zObj = list && list[parseInt(idxStr, 10)];

      btn.addEventListener('pointerenter', () => {
        if (!zObj) return;
        hoveredCardZone = {
          lo: zObj.pxLo,
          hi: zObj.pxHi,
          mid: zObj.price,
          tot: zObj.usd,
          isShort: side === 'short',
          distPct: zObj.distPct
        };
        renderHoverZone();
      });
      btn.addEventListener('pointerleave', () => {
        hoveredCardZone = null;
        renderHoverZone();
      });
      btn.addEventListener('click', () => {
        focusedZoneKey = focusedZoneKey === k ? null : k;
        if (focusedZoneKey && zonesCb && !zonesCb.checked) {
          setCheckbox(zonesCb, true);
        }
        applyFocusAnchor(model);
        lastPanelSig = '';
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
      <div class="ths-p6-modes is-3">
        <button type="button" class="ths-p6-mode-btn" data-mode="heatmap">🗺 Карта</button>
        <button type="button" class="ths-p6-mode-btn" data-mode="zones">◉ Зоны</button>
        <button type="button" class="ths-p6-mode-btn" data-mode="profile">▥ Профиль</button>
      </div>
      <div class="ths-p6-hm-ctrls" hidden>
        <div class="ths-p6-pals">
          <button type="button" data-pal="ice">❄️ Лёд</button>
          <button type="button" data-pal="ocean">🌊 Океан</button>
        </div>
        <label class="ths-p6-bright">
          <span>Яркость</span>
          <input type="range" min="0.35" max="1" step="0.05" value="${hmBright}">
        </label>
      </div>
      <div class="ths-p6-body"></div>
    `;

    panelEl.querySelector('[data-mode="heatmap"]').addEventListener('click', () => {
      if (hmCb) setCheckbox(hmCb, !hmCb.checked);
    });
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
        hoveredLevIdx = -1;
        hoveredLevBin = null;
        hoveredCardZone = null;
        renderHoverZone();
        scheduleAll();
      });
    });
    panelEl.querySelectorAll('[data-pal]').forEach((b) => {
      b.addEventListener('click', () => {
        hmPalette = b.dataset.pal;
        try { localStorage.setItem(PAL_KEY, hmPalette); } catch {}
        lastPanelSig = '';
        scheduleAll();
      });
    });
    const brightInp = panelEl.querySelector('.ths-p6-bright input');
    if (brightInp) {
      brightInp.addEventListener('input', () => {
        hmBright = parseFloat(brightInp.value) || 0.72;
        try { localStorage.setItem(BRIGHT_KEY, String(hmBright)); } catch {}
        scheduleAll();
      });
    }

    target.append(panelEl);
    scheduleAll();
  }

  let rafId = 0;
  let lastPanelSig = '';

  function renderAll() {
    rafId = 0;
    const st = getState ? getState() : null;
    const model = computeModel(st);
    renderHeatmap(model);
    renderSvg(model);
    renderHoverZone();

    const pSig = `${cachedSig}|${focusedZoneKey || ''}|${hmCb && hmCb.checked ? 1 : 0}|${zonesCb && zonesCb.checked ? 1 : 0}|${profCb && profCb.checked ? 1 : 0}|${hmPalette}|${levRangePct}`;
    if (panelEl && pSig !== lastPanelSig) {
      lastPanelSig = pSig;
      renderPanel(model);
    }
  }

  function scheduleAll() {
    if (!rafId) rafId = requestAnimationFrame(renderAll);
  }

  if (hmCb) {
    hmCb.addEventListener('change', () => {
      try { localStorage.setItem(HM_KEY, hmCb.checked ? '1' : '0'); } catch {}
      scheduleAll();
    });
  }
  if (zonesCb) {
    zonesCb.addEventListener('change', () => {
      try { localStorage.setItem(ZONES_KEY, zonesCb.checked ? '1' : '0'); } catch {}
      if (!zonesCb.checked) { focusedZoneKey = null; clearFocusAnchor(); }
      scheduleAll();
    });
  }
  if (profCb) {
    profCb.addEventListener('change', () => {
      try { localStorage.setItem(PROF_KEY, profCb.checked ? '1' : '0'); } catch {}
      scheduleAll();
    });
  }

  window.addEventListener('ths:lanes-sync', scheduleAll);
  window.addEventListener('ths:archive-ready', () => { cachedSig = ''; scheduleAll(); });
  window.__THS_P6_MAGNET__ = {
    getModel: () => cachedModel,
    computeForState: (st) => computeModel(st)
  };
  window.addEventListener('ths:pair-changing', (e) => {
    cachedModel = null;
    cachedSig = '';
    focusedZoneKey = null;
    lastPanelSig = '';
    lastLevMapData = null;
    hoveredLevIdx = -1;
    hoveredLevBin = null;
    hoveredCardZone = null;
    hmRenderData = null;
    hmBuiltSig = '';
    clearFocusAnchor();
    triggerHmRedraw();
    hmLegend.hidden = true;
    while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
    renderHoverZone();
    window.__THS_LANES__?.clear('p6');
    const bodyEl = panelEl && panelEl.querySelector('.ths-p6-body');
    if (bodyEl) {
      const sym = (e && e.detail && e.detail.coin) || '';
      bodyEl.innerHTML = `<div class="ths-p6-empty">Загрузка ${sym}…</div>`;
    }
  });
  window.addEventListener('ths:painted', () => {
    cachedSig = '';
    focusedZoneKey = null;
    clearFocusAnchor();
    scheduleAll();
  });
  new MutationObserver(() => {
    lastPanelSig = '';
    hmBuiltSig = '';
    scheduleAll();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-ths-mode', 'data-ths-theme'] });
  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleAll); } catch {}
  try { chart.timeScale().subscribeVisibleTimeRangeChange(scheduleAll); } catch {}
  chartBox.addEventListener('wheel', scheduleAll, { passive: true });
  chartBox.addEventListener('pointermove', (e) => { if (e.buttons) scheduleAll(); }, { passive: true });
  window.addEventListener('resize', scheduleAll);
  setInterval(scheduleAll, 2500);

  const resetBtnEl = byId('reset');
  if (resetBtnEl) {
    resetBtnEl.addEventListener('click', () => {
      clearFocusAnchor();
      try { series.priceScale().setAutoScale(true); } catch {}
      requestAnimationFrame(scheduleAll);
    });
  }

  setTimeout(mountPanel, 120);
  setTimeout(mountPanel, 700);
})();
