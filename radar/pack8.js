'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const api = window.__THS_RADAR__;
  const chartBox = byId('chart');
  if (!api || !chartBox) return;

  const { chart, series, getState, fmt } = api;
  const FLAT_CB_ID = 'thsP5Flat';
  const flatCb = () => byId(FLAT_CB_ID);

  if (getComputedStyle(chartBox).position === 'static') {
    chartBox.style.position = 'relative';
  }

  const TF_SEC = { '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
  const RU_MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const GRID_STEPS = [0.2, 0.25, 0.5, 1, 1.5, 2, 3, 4];
  const CFG_KEY = 'ths_p8_flat_cfg_v1';
  const ALERT_KEY = 'ths_p8_flat_alert_v1';
  const SENS_PRESETS = {
    strict: { label: 'Строгий', seedLen: 12, minLen: 16, maxSeedAtr: 5.2, maxExpandAtr: 6.8, erMax: 0.46, netRatio: 0.66, minBounces: 3, minLenNoBounce: 22 },
    balanced: { label: 'Баланс', seedLen: 10, minLen: 12, maxSeedAtr: 6.5, maxExpandAtr: 8.2, erMax: 0.56, netRatio: 0.74, minBounces: 2, minLenNoBounce: 18 },
    sensitive: { label: 'Чувствит.', seedLen: 8, minLen: 10, maxSeedAtr: 7.8, maxExpandAtr: 9.6, erMax: 0.64, netRatio: 0.80, minBounces: 2, minLenNoBounce: 14 }
  };
  const DEFAULT_CFG = { sensitivity: 'balanced', filter: 'all', showGrid: true, showStops: true, showMagnet: true };
  let cfg = { ...DEFAULT_CFG };
  let armedAlert = null;
  let settingsOpen = false;
  try {
    const sc = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    if (sc && typeof sc === 'object') {
      if (SENS_PRESETS[sc.sensitivity]) cfg.sensitivity = sc.sensitivity;
      if (['all', 'mature', 'active'].includes(sc.filter)) cfg.filter = sc.filter;
      for (const k of ['showGrid', 'showStops', 'showMagnet']) if (typeof sc[k] === 'boolean') cfg[k] = sc[k];
    }
    const sa = JSON.parse(localStorage.getItem(ALERT_KEY) || 'null');
    if (sa && sa.coin && sa.tf && Number.isFinite(sa.hi) && Number.isFinite(sa.lo)) armedAlert = sa;
  } catch {}
  const saveCfg = () => { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch {} };
  const saveAlert = () => { try { if (armedAlert) localStorage.setItem(ALERT_KEY, JSON.stringify(armedAlert)); else localStorage.removeItem(ALERT_KEY); } catch {} };

  const svgNS = 'http://www.w3.org/2000/svg';
  const overlaySvg = document.createElementNS(svgNS, 'svg');
  overlaySvg.setAttribute('class', 'ths-p8-flat-svg');
  chartBox.append(overlaySvg);

  // Floating navigator bar inside #chart (bottom center)
  const navEl = document.createElement('div');
  navEl.className = 'ths-p8-nav';
  navEl.hidden = true;
  chartBox.append(navEl);

  // Breakout alert toast banner inside #chart (top center)
  const toastEl = document.createElement('div');
  toastEl.className = 'ths-p8-alert-toast';
  toastEl.hidden = true;
  chartBox.append(toastEl);

  // Hidden anchor series for exact Y-axis auto-framing on focusFlat()
  const LWC = api.L || window.LightweightCharts;
  let focusAnchor = null;
  try {
    const anchorOpts = {
      color: 'rgba(0,0,0,0)',
      lineWidth: 1,
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
      priceScaleId: 'right'
    };
    if (LWC && LWC.LineSeries && typeof chart.addSeries === 'function') {
      focusAnchor = chart.addSeries(LWC.LineSeries, anchorOpts);
    } else if (typeof chart.addLineSeries === 'function') {
      focusAnchor = chart.addLineSeries(anchorOpts);
    }
  } catch {}

  let cachedModel = null;
  let cachedSig = '';
  let selectedFlatId = null; // id in model.flats
  let hoveredLevelKey = null; // 'stopHi' | 'hi' | 'maxClose' | 'curPx' | 'mid' | 'minClose' | 'lo' | 'stopLo'
  let isFocused = false;
  let copiedKey = null;
  let copiedTimer = 0;

  let panelEl = null;
  let sysChipEl = null;
  let lastPanelSig = '';
  let lastChipSig = '';
  let lastNavSig = '';
  let rafId = 0;
  let appliedRightOffset = false;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const isLightMode = () => document.body.getAttribute('data-ths-mode') === 'light';

  function escHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => (
      c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;'
    ));
  }

  function fmtPx(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1000) return fmt ? fmt(Math.round(v * 10) / 10) : v.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
    if (a >= 10) return v.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    if (a >= 0.1) return v.toLocaleString('ru-RU', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    return v.toPrecision(4).replace('.', ',');
  }

  function fmtPxRaw(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '';
    const a = Math.abs(v);
    if (a >= 1000) return (Math.round(v * 10) / 10).toFixed(1);
    if (a >= 10) return v.toFixed(2);
    if (a >= 0.1) return v.toFixed(4);
    return v.toPrecision(5);
  }

  function fmtPctRu(v, digits = 1, showPlus = true) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    const sign = n > 0 && showPlus ? '+' : n < 0 ? '−' : '';
    return `${sign}${Math.abs(n).toFixed(digits).replace('.', ',')}%`;
  }

  function fmtUsdCompact(v) {
    const a = Math.abs(Number(v) || 0);
    if (a >= 1e9) return `$${(a / 1e9).toFixed(1).replace('.', ',')} млрд`;
    if (a >= 1e6) return `$${(a / 1e6).toFixed(a >= 100e6 ? 0 : 1).replace('.', ',')} млн`;
    if (a >= 1e3) return `$${Math.round(a / 1e3)} тыс`;
    return `$${Math.round(a)}`;
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(sec));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return h > 0 ? `${d} дн ${h} ч` : `${d} дн`;
    if (h > 0) return m > 0 && d === 0 && h < 6 ? `${h} ч ${m} м` : `${h} ч`;
    return `${Math.max(1, m)} м`;
  }

  function fmtStartDate(unixSec) {
    const dt = new Date(unixSec * 1000);
    if (!Number.isFinite(dt.getTime())) return '';
    const day = dt.getUTCDate();
    const mon = RU_MONTHS[dt.getUTCMonth()] || '';
    const hh = String(dt.getUTCHours()).padStart(2, '0');
    const mm = String(dt.getUTCMinutes()).padStart(2, '0');
    return `с ${day} ${mon}., ${hh}:${mm} UTC`;
  }

  function median(arr, fallback = 0) {
    const nums = arr.filter((x) => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
    if (!nums.length) return fallback;
    const mid = Math.floor(nums.length / 2);
    return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  }

  function countBounces(closed, startIdx, endIdx, hi, lo) {
    const span = hi - lo;
    if (!(span > 0)) return 0;
    const topZone = hi - span * 0.24;
    const botZone = lo + span * 0.24;
    let lastSide = 0;
    let touches = 0;
    for (let k = startIdx; k <= endIdx; k++) {
      const b = closed[k];
      const hitTop = b.high >= topZone;
      const hitBot = b.low <= botZone;
      if (hitTop && !hitBot) {
        if (lastSide !== 1) { touches++; lastSide = 1; }
      } else if (hitBot && !hitTop) {
        if (lastSide !== -1) { touches++; lastSide = -1; }
      } else if (hitTop && hitBot) {
        touches++;
        lastSide = b.close >= b.open ? 1 : -1;
      }
    }
    return Math.max(0, touches - 1);
  }

  function pickGrid(widthPct) {
    const w = Math.max(0.2, widthPct);
    let bestStep = 0.5;
    let bestScore = Infinity;
    for (const s of GRID_STEPS) {
      const cnt = w / s;
      if (cnt >= 6 && cnt <= 18) {
        const score = Math.abs(cnt - 12);
        if (score < bestScore) { bestScore = score; bestStep = s; }
      }
    }
    if (!Number.isFinite(bestScore)) {
      bestStep = Math.max(0.1, Number((w / 10).toFixed(2)));
    }
    const count = clamp(Math.round(w / bestStep), 4, 20);
    return { stepPct: bestStep, count };
  }

  function getHorizonDefs(tf) {
    if (tf === '5m') return [
      { label: '12 свечей', days: (12 * 300) / 86400 },
      { label: '2 часа', days: 2 / 24 },
      { label: '6 часов', days: 6 / 24 }
    ];
    if (tf === '15m') return [
      { label: '12 свечей', days: (12 * 900) / 86400 },
      { label: '6 часов', days: 6 / 24 },
      { label: 'сутки', days: 1 }
    ];
    if (tf === '4h') return [
      { label: '6 свечей', days: 1 },
      { label: '2 суток', days: 2 },
      { label: '4 суток', days: 4 }
    ];
    if (tf === '1d') return [
      { label: '5 свечей', days: 5 },
      { label: '10 суток', days: 10 },
      { label: '20 суток', days: 20 }
    ];
    return [
      { label: '12 свечей', days: 0.5 },
      { label: 'сутки', days: 1 },
      { label: '2 суток', days: 2 }
    ];
  }

  function getStageMeta(len) {
    if (len < 24) return { stage: 'young', label: 'молодой', badge: 'МОЛОДОЙ' };
    if (len < 72) return { stage: 'mature', label: 'зрелый', badge: 'ЗРЕЛЫЙ' };
    return { stage: 'long', label: 'долгий', badge: 'ДОЛГИЙ' };
  }

  function queryMagnetLiquidity(st, lo, hi) {
    const out = { shortsAboveUsd: 0, longsBelowUsd: 0 };
    try {
      const p6 = window.__THS_P6_MAGNET__;
      if (!p6) return out;
      const model = (typeof p6.getModel === 'function' && p6.getModel())
        || (typeof p6.computeForState === 'function' && p6.computeForState(st));
      if (!model || !model.nowSnap) return out;
      const { minPx, step, shortBins, longBins } = model.nowSnap;
      if (!(step > 0) || !shortBins || !longBins) return out;
      const n = shortBins.length;
      const upMax = hi * 1.05;
      const dnMin = lo * 0.95;
      for (let i = 0; i < n; i++) {
        const mid = minPx + (i + 0.5) * step;
        if (mid >= hi && mid <= upMax) out.shortsAboveUsd += shortBins[i] || 0;
        if (mid <= lo && mid >= dnMin) out.longsBelowUsd += longBins[i] || 0;
      }
    } catch {}
    return out;
  }

  // =========================================================================
  // 3.1. CORE FLAT SERIES SEGMENTER
  // =========================================================================
  function detectFlatModel(st) {
    const bars = st && st.bars;
    if (!bars || bars.length < 22) return null;
    const tf = st.tf || '1h';
    const tfSec = TF_SEC[tf] || 3600;
    const closed = bars.slice(0, -1);
    const liveBar = bars[bars.length - 1];
    const curPx = liveBar.close;
    const n = closed.length;
    const M = window.__THS_MATH__;
    if (!M) return null;

    const atrArr = M.atrSeries(closed, 14);
    const medAtr = Math.max(median(atrArr, curPx * 0.008), curPx * 0.0015);
    const flats = [];
    const allOvershoots = [];
    let noiseTotal = 0;
    let noiseReturned = 0;

    const pr = SENS_PRESETS[cfg.sensitivity] || SENS_PRESETS.balanced;
    const seedLen = pr.seedLen;
    let i = 0;
    while (i <= n - pr.minLen) {
      const seedEnd = i + seedLen - 1;
      let hi = -Infinity;
      let lo = Infinity;
      let pathSum = 0;
      for (let k = i; k <= seedEnd; k++) {
        const b = closed[k];
        if (b.high > hi) hi = b.high;
        if (b.low < lo) lo = b.low;
        if (k > i) pathSum += Math.abs(b.close - closed[k - 1].close);
      }
      const span = hi - lo;
      const mid = (hi + lo) / 2;
      const localAtr = Math.max(atrArr[seedEnd] || medAtr, mid * 0.0015);
      const maxSeedSpan = Math.max(localAtr * pr.maxSeedAtr, mid * 0.018);
      const netMove = Math.abs(closed[seedEnd].close - closed[i].open);
      const er = pathSum > 0 ? netMove / pathSum : 1;

      let aboveMid = false;
      let belowMid = false;
      for (let k = i; k <= seedEnd; k++) {
        if (closed[k].high >= mid) aboveMid = true;
        if (closed[k].low <= mid) belowMid = true;
      }

      const validSeed = (
        span > 0 &&
        mid > 0 &&
        span <= maxSeedSpan &&
        span / mid <= 0.16 &&
        er <= pr.erMax &&
        netMove <= span * pr.netRatio &&
        aboveMid && belowMid
      );

      if (!validSeed) {
        i++;
        continue;
      }

      // Expand box to the right
      const initSpan = span;
      let curHi = hi;
      let curLo = lo;
      let outStreak = 0;
      let outSide = 0;
      let endIdx = seedEnd;
      let boxOvershoots = [];
      let boxFalseFirst = false;
      let seenOutside = false;
      let maxOutsideStreak = 0;
      let hadThreeCloseFalse = false;
      let streakSide = 0;
      let curStreak = 0;

      for (let j = seedEnd + 1; j < n; j++) {
        const b = closed[j];
        const curSpan = curHi - curLo;
        const curMid = (curHi + curLo) / 2;
        const barAtr = Math.max(atrArr[j] || localAtr, curMid * 0.0015);
        const pad = Math.max(barAtr * 0.24, curSpan * 0.075);
        const impPad = Math.max(barAtr * 0.85, curSpan * 0.28);

        // Track wick overshoots that returned inside box
        if (b.high > curHi && b.close <= curHi + pad * 0.5) {
          boxOvershoots.push(b.high - curHi);
          noiseTotal++;
          if (b.close <= curHi) noiseReturned++;
          seenOutside = true;
        }
        if (b.low < curLo && b.close >= curLo - pad * 0.5) {
          boxOvershoots.push(curLo - b.low);
          noiseTotal++;
          if (b.close >= curLo) noiseReturned++;
          seenOutside = true;
        }

        const isImpulsiveOut = b.close > curHi + impPad || b.close < curLo - impPad;
        const sideNow = b.close > curHi ? 1 : b.close < curLo ? -1 : 0;

        if (isImpulsiveOut) {
          outStreak = Math.max(1, outStreak + (sideNow === outSide ? 1 : 0));
          outSide = sideNow || (b.close > curHi ? 1 : -1);
          endIdx = j - outStreak;
          break;
        }

        if (sideNow !== 0) {
          if (sideNow === outSide) outStreak++;
          else { outSide = sideNow; outStreak = 1; }
          if (sideNow === streakSide) curStreak++;
          else { streakSide = sideNow; curStreak = 1; }
          if (curStreak > maxOutsideStreak) maxOutsideStreak = curStreak;
          seenOutside = true;

          if (outStreak >= 2) {
            endIdx = j - outStreak;
            break;
          }
        } else {
          if (seenOutside && !boxFalseFirst) boxFalseFirst = true;
          if (curStreak >= 3) hadThreeCloseFalse = true;
          outStreak = 0;
          outSide = 0;
          curStreak = 0;
          streakSide = 0;
        }

        // Mild adaptive expansion while close stays within padded box
        if (b.close <= curHi + pad && b.close >= curLo - pad) {
          const candHi = b.close <= curHi + pad && b.high <= curHi + pad * 1.15 ? Math.max(curHi, b.high) : curHi;
          const candLo = b.close >= curLo - pad && b.low >= curLo - pad * 1.15 ? Math.min(curLo, b.low) : curLo;
          const newSpan = candHi - candLo;
          if (newSpan <= Math.max(barAtr * pr.maxExpandAtr, curMid * 0.16) && newSpan <= initSpan * 1.48) {
            curHi = candHi;
            curLo = candLo;
          }
          endIdx = j;
        }
      }

      if (endIdx < i + pr.minLen - 1) {
        i++;
        continue;
      }

      // Compute closes inside validated box
      let maxClose = -Infinity;
      let minClose = Infinity;
      let boxHi = curHi;
      let boxLo = curLo;
      for (let k = i; k <= endIdx; k++) {
        if (closed[k].close > maxClose) maxClose = closed[k].close;
        if (closed[k].close < minClose) minClose = closed[k].close;
        if (closed[k].high > boxHi && closed[k].high <= curHi + initSpan * 0.12) boxHi = closed[k].high;
        if (closed[k].low < boxLo && closed[k].low >= curLo - initSpan * 0.12) boxLo = closed[k].low;
      }
      // Keep tight body/wick envelope based on validated box
      const finalSpan = boxHi - boxLo;
      const finalMid = (boxHi + boxLo) / 2;
      const len = endIdx - i + 1;
      const bounces = countBounces(closed, i, endIdx, boxHi, boxLo);

      if (len < pr.minLen || !(finalSpan > 0) || (bounces < pr.minBounces && len < pr.minLenNoBounce)) {
        i++;
        continue;
      }

      const endAtr = Math.max(atrArr[endIdx] || medAtr, finalMid * 0.0015);
      const widthPct = (finalSpan / finalMid) * 100;
      const widthAtr = finalSpan / endAtr;
      const stageMeta = getStageMeta(len);
      const openPx = closed[i].open;
      const closePx = closed[endIdx].close;
      const deltaPct = openPx > 0 ? ((closePx - openPx) / openPx) * 100 : 0;
      const durSec = len * tfSec;

      // Post-exit analysis for completed flats
      let exitDir = 0;
      let reachedFullWidth = false;
      let falseFirstExit = boxFalseFirst;
      if (endIdx < n - 1) {
        const lookEnd = Math.min(n - 1, endIdx + Math.min(len, 48));
        const nextBar = closed[endIdx + 1];
        exitDir = nextBar.close > finalMid ? 1 : -1;
        const target = exitDir > 0 ? boxHi + finalSpan : boxLo - finalSpan;
        const opp = exitDir > 0 ? boxLo : boxHi;
        let firstOutIdx = -1;
        for (let k = endIdx + 1; k <= lookEnd; k++) {
          const bk = closed[k];
          if (firstOutIdx === -1 && (bk.close > boxHi || bk.close < boxLo)) {
            firstOutIdx = k;
          } else if (firstOutIdx !== -1 && k - firstOutIdx <= 3 && bk.close <= boxHi && bk.close >= boxLo) {
            falseFirstExit = true;
          }
          if (exitDir > 0) {
            if (bk.low <= opp) break;
            if (bk.high >= target) { reachedFullWidth = true; break; }
          } else {
            if (bk.high >= opp) break;
            if (bk.low <= target) { reachedFullWidth = true; break; }
          }
        }
        if (firstOutIdx !== -1 && lookEnd - firstOutIdx >= 3) {
          let streak3 = 0;
          let returned3 = false;
          for (let k = firstOutIdx; k <= Math.min(lookEnd, firstOutIdx + 8); k++) {
            const out = exitDir > 0 ? closed[k].close > boxHi : closed[k].close < boxLo;
            if (out) streak3++;
            else if (streak3 >= 3) { returned3 = true; break; }
          }
          if (returned3) hadThreeCloseFalse = true;
        }
      }

      allOvershoots.push(...boxOvershoots);
      flats.push({
        id: `flat-${i}-${endIdx}`,
        idx: flats.length,
        startIdx: i,
        endIdx,
        startTime: closed[i].time,
        endTime: closed[endIdx].time,
        hi: boxHi,
        lo: boxLo,
        mid: finalMid,
        span: finalSpan,
        maxClose,
        minClose,
        len,
        widthPct,
        widthAtr,
        bounces,
        atr: endAtr,
        durSec,
        durText: fmtDuration(durSec),
        startDateText: fmtStartDate(closed[i].time),
        exitDir,
        deltaPct,
        reachedFullWidth,
        falseFirstExit,
        hadThreeCloseFalse,
        isActive: false,
        ...stageMeta
      });

      i = endIdx + 1;
    }

    if (!flats.length) {
      return {
        coin: st.coin,
        tf,
        tfSec,
        curPx,
        flats: [],
        activeFlat: null,
        focusTarget: null,
        pastFlats: [],
        nestedYoung: null,
        analytics: null
      };
    }

    // Stop buffer from median wick overshoot
    const lastFlat = flats[flats.length - 1];
    const lastAtr = Math.max(lastFlat.atr || medAtr, lastFlat.mid * 0.0015);
    const medOver = median(allOvershoots, lastAtr * 0.42);
    const calcStopPad = (f) => clamp(
      medOver > 0 ? medOver : f.atr * 0.42,
      f.atr * 0.25,
      Math.max(f.atr * 0.75, f.span * 0.16)
    );

    const lastPad = calcStopPad(lastFlat);
    const isLastActive = (
      lastFlat.endIdx >= n - 2 &&
      curPx <= lastFlat.hi + lastPad &&
      curPx >= lastFlat.lo - lastPad
    );
    if (isLastActive) {
      lastFlat.isActive = true;
      lastFlat.endIdx = n - 1;
      lastFlat.endTime = closed[n - 1].time;
      lastFlat.len = lastFlat.endIdx - lastFlat.startIdx + 1;
      lastFlat.durSec = lastFlat.len * tfSec;
      lastFlat.durText = fmtDuration(lastFlat.durSec);
      const sm = getStageMeta(lastFlat.len);
      lastFlat.stage = sm.stage;
      lastFlat.label = sm.label;
      lastFlat.badge = sm.badge;
    }

    // Attach stopHi/stopLo to every flat
    for (const f of flats) {
      const p = calcStopPad(f);
      f.stopPad = p;
      f.stopHi = f.hi + p;
      f.stopLo = f.lo - p;
    }

    const activeFlat = isLastActive ? lastFlat : null;
    const focusTarget = activeFlat || lastFlat;
    const pastFlats = activeFlat ? flats.slice(0, -1) : flats.slice();

    // Detect nested "МОЛОДОЙ" mini-flat inside active flat
    let nestedYoung = null;
    if (activeFlat && activeFlat.len >= 28) {
      const maxSub = Math.min(24, Math.floor(activeFlat.len * 0.55));
      for (let subLen = maxSub; subLen >= 10; subLen--) {
        const sStart = n - subLen;
        if (sStart <= activeFlat.startIdx + 2) continue;
        let sHi = -Infinity;
        let sLo = Infinity;
        for (let k = sStart; k < n; k++) {
          if (closed[k].high > sHi) sHi = closed[k].high;
          if (closed[k].low < sLo) sLo = closed[k].low;
        }
        const sSpan = sHi - sLo;
        if (sSpan > 0 && sSpan <= activeFlat.span * 0.62) {
          const sBounces = countBounces(closed, sStart, n - 1, sHi, sLo);
          if (sBounces >= 2) {
            nestedYoung = { startIdx: sStart, endIdx: n - 1, hi: sHi, lo: sLo, len: subLen };
            break;
          }
        }
      }
    }

    // Honest analytics for focusTarget (active or most recent flat)
    const grid = pickGrid(focusTarget.widthPct);
    const posPct = clamp(((curPx - focusTarget.lo) / focusTarget.span) * 100, 0, 100);
    const posLabel = curPx > focusTarget.hi
      ? 'выше верхней границы'
      : curPx < focusTarget.lo
        ? 'ниже нижней границы'
        : posPct >= 60
          ? 'в верхней половине'
          : posPct <= 40
            ? 'в нижней половине'
            : 'в середине';

    const distUpPct = ((focusTarget.hi - curPx) / curPx) * 100;
    const distDnPct = ((focusTarget.lo - curPx) / curPx) * 100;
    const sigma1d = M.sigmaForHorizon(closed, tf, 1, 30);
    const touchUp1d = curPx > 0 && focusTarget.hi > 0
      ? Math.round(clamp(M.barrierTouchProb(Math.abs(Math.log(focusTarget.hi / curPx)), sigma1d), 0.01, 0.99) * 100)
      : 50;
    const touchDn1d = curPx > 0 && focusTarget.lo > 0
      ? Math.round(clamp(M.barrierTouchProb(Math.abs(Math.log(focusTarget.lo / curPx)), sigma1d), 0.01, 0.99) * 100)
      : 50;

    // "Продержится ещё" across 3 TF-adaptive horizons
    const pastLens = pastFlats.map((f) => f.len);
    const medPastLen = median(pastLens, 36);
    const ageRatio = medPastLen > 0 ? focusTarget.len / medPastLen : 1;
    const ageFactor = clamp(1.06 - Math.max(0, ageRatio - 0.8) * 0.16, 0.72, 1.06);
    const horizons = getHorizonDefs(tf).map((h) => {
      const sigT = M.sigmaForHorizon(closed, tf, h.days, 30);
      const pTu = curPx > 0 ? M.barrierTouchProb(Math.abs(Math.log(focusTarget.hi / curPx)), sigT) : 0.5;
      const pTd = curPx > 0 ? M.barrierTouchProb(Math.abs(Math.log(focusTarget.lo / curPx)), sigT) : 0.5;
      const rawStay = (1 - pTu) * (1 - pTd) * 1.45 * ageFactor;
      const pct = Math.round(clamp(rawStay, 0.06, 0.94) * 100);
      return { label: h.label, pct };
    });

    // "Если выйдет"
    const pUp = clamp(Math.round(posPct * 0.78 + 11), 15, 85);
    const pDn = 100 - pUp;
    const totalPast = pastFlats.length;
    const falseFirstCount = pastFlats.filter((f) => f.falseFirstExit).length;
    const fullWidthCount = pastFlats.filter((f) => f.reachedFullWidth).length;
    const false3Count = pastFlats.filter((f) => f.hadThreeCloseFalse).length;
    const fullWidthPct = totalPast > 0 ? Math.round((fullWidthCount / totalPast) * 100) : 0;

    // MAGNET liquidity beyond top and bottom edges
    const magnet = queryMagnetLiquidity(st, focusTarget.lo, focusTarget.hi);

    // Factor pills
    const factorPos = posPct >= 62 ? '▲ цена у верха' : posPct <= 38 ? '▼ цена у низа' : '● цена в середине';
    const factorAge = focusTarget.stage === 'long'
      ? '▲ флэт очень долгий'
      : focusTarget.stage === 'mature'
        ? '▲ флэт уже взрослый'
        : '● флэт только начался';

    return {
      coin: st.coin,
      tf,
      tfSec,
      curPx,
      barsCount: bars.length,
      closedCount: n,
      flats,
      activeFlat,
      focusTarget,
      pastFlats,
      nestedYoung,
      analytics: {
        grid,
        posPct,
        posLabel,
        distUpPct,
        distDnPct,
        touchUp1d,
        touchDn1d,
        horizons,
        pUp,
        pDn,
        totalPast,
        falseFirstCount,
        fullWidthPct,
        false3Count,
        noiseTotal,
        noiseReturned,
        shortsAboveUsd: magnet.shortsAboveUsd,
        longsBelowUsd: magnet.longsBelowUsd,
        factorPos,
        factorAge
      }
    };
  }

  function getModel(st) {
    if (!st || !st.bars || st.bars.length < 22) return null;
    const last = st.bars[st.bars.length - 1];
    const sig = `${st.coin}|${st.tf}|${cfg.sensitivity}|${st.bars.length}|${last.time}|${last.close}|${window.__THS_P6_MAGNET__?.getModel?.()?.nowSnap?.totalShorts || 0}`;
    if (cachedModel && cachedSig === sig) return cachedModel;
    cachedModel = detectFlatModel(st);
    cachedSig = sig;
    if (cachedModel && selectedFlatId && !cachedModel.flats.some((f) => f.id === selectedFlatId)) {
      selectedFlatId = null;
      isFocused = false;
    }
    return cachedModel;
  }

  function getVisibleFlats(model) {
    if (!model || !model.flats.length) return [];
    if (cfg.filter === 'active') return model.activeFlat ? [model.activeFlat] : [];
    if (cfg.filter === 'mature') return model.flats.filter((f) => f.isActive || f.stage !== 'young');
    return model.flats;
  }

  function playAlertTone() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      setTimeout(() => { try { ctx.close(); } catch {} }, 500);
    } catch {}
  }

  function showBreakoutToast(text) {
    toastEl.innerHTML = `<span>${escHtml(text)}</span><button type="button" class="ths-p8-toast-x" aria-label="Закрыть">✕</button>`;
    toastEl.hidden = false;
    toastEl.querySelector('.ths-p8-toast-x').addEventListener('click', () => { toastEl.hidden = true; });
  }

  function checkBreakoutAlert(model) {
    if (!armedAlert || !model || !Number.isFinite(model.curPx)) return;
    if (armedAlert.coin !== model.coin || armedAlert.tf !== model.tf) return;
    const up = model.curPx > armedAlert.hi;
    const dn = model.curPx < armedAlert.lo;
    if (!up && !dn) return;
    const msg = up
      ? `⚡ Выход из флэта ${model.coin}/${model.tf}: ▲ выше ВЕРХ ${fmtPx(armedAlert.hi)} (цена ${fmtPx(model.curPx)})`
      : `⚡ Выход из флэта ${model.coin}/${model.tf}: ▼ ниже НИЗ ${fmtPx(armedAlert.lo)} (цена ${fmtPx(model.curPx)})`;
    armedAlert = null;
    saveAlert();
    lastPanelSig = '';
    showBreakoutToast(msg);
    playAlertTone();
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('THS RADAR · Выход из флэта', { body: msg });
      }
    } catch {}
  }

  // =========================================================================
  // 3.2. SVG HELPERS & OVERLAY RENDERER
  // =========================================================================
  function mkSvg(tag, attrs = {}, text = null) {
    const el = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    if (text != null) el.textContent = text;
    return el;
  }

  function getPlotWidth() {
    let pw = 68;
    try { pw = Math.max(46, series.priceScale().width() || 68); } catch {}
    return Math.max(120, (chartBox.clientWidth || 0) - pw);
  }

  function drawPill(x, y, text, opts = {}) {
    const h = opts.h || 18;
    const padX = opts.padX || 7;
    const fontSize = opts.fontSize || 10.2;
    const charW = fontSize * 0.61;
    const w = Math.max(opts.minW || 28, text.length * charW + padX * 2);
    const rx = opts.rx != null ? opts.rx : 4.5;
    const g = mkSvg('g');
    g.append(mkSvg('rect', {
      x: x.toFixed(1),
      y: y.toFixed(1),
      width: w.toFixed(1),
      height: h,
      rx,
      fill: opts.bg || 'rgba(13, 20, 33, 0.92)',
      stroke: opts.border || 'rgba(125, 211, 252, 0.45)',
      'stroke-width': opts.strokeW || '1'
    }));
    g.append(mkSvg('text', {
      x: (x + w / 2).toFixed(1),
      y: (y + h / 2 + fontSize * 0.34).toFixed(1),
      'text-anchor': 'middle',
      fill: opts.color || '#e0f2fe',
      'font-size': fontSize,
      'font-weight': opts.weight || '700',
      'font-family': 'Inter, system-ui, -apple-system, sans-serif'
    }, text));
    overlaySvg.append(g);
    return { w, h };
  }

  function renderOverlay(model) {
    while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
    const cb = flatCb();
    if (!cb || !cb.checked || !model || !model.flats.length) return;

    const plotW = getPlotWidth();
    const plotH = Math.max(100, (chartBox.clientHeight || 0) - 24);
    const ts = chart.timeScale();
    const light = isLightMode();
    const isNarrow = plotW < 520;

    // Clip group to chart plot area (never draw over price scale)
    const defs = mkSvg('defs');
    const clip = mkSvg('clipPath', { id: 'thsP8PlotClip' });
    clip.append(mkSvg('rect', { x: 0, y: 0, width: plotW, height: plotH }));
    defs.append(clip);
    overlaySvg.append(defs);

    const gClip = mkSvg('g', { 'clip-path': 'url(#thsP8PlotClip)' });
    overlaySvg.append(gClip);

    const logX = (idx) => {
      try {
        const x = ts.logicalToCoordinate(idx);
        return x != null && Number.isFinite(x) ? x : null;
      } catch { return null; }
    };
    const pxY = (p) => {
      try {
        const y = series.priceToCoordinate(p);
        return y != null && Number.isFinite(y) ? y : null;
      } catch { return null; }
    };

    const placedPills = []; // track top pills to prevent horizontal overlap

    // 1. Draw past flats (filtered)
    const visPast = getVisibleFlats(model).filter((f) => !f.isActive);
    for (const f of visPast) {
      const x1Raw = logX(f.startIdx);
      const x2Raw = logX(f.endIdx);
      const yTop = pxY(f.hi);
      const yBot = pxY(f.lo);
      if (x1Raw == null || x2Raw == null || yTop == null || yBot == null) continue;
      if (x2Raw < 0 || x1Raw > plotW) continue;

      const x1 = Math.max(0, x1Raw);
      const x2 = Math.min(plotW, x2Raw);
      const w = x2 - x1;
      const top = Math.min(yTop, yBot);
      const h = Math.max(4, Math.abs(yBot - yTop));
      if (w < 4 || top > plotH || top + h < 0) continue;

      const isLong = f.stage === 'long';
      const isSelected = selectedFlatId === f.id;
      const fillCol = isLong
        ? (light ? 'rgba(99, 102, 241, 0.11)' : 'rgba(99, 102, 241, 0.13)')
        : (light ? 'rgba(13, 148, 136, 0.10)' : 'rgba(20, 184, 166, 0.11)');
      const strokeCol = isSelected
        ? '#38bdf8'
        : isLong
          ? (light ? 'rgba(79, 70, 229, 0.62)' : 'rgba(129, 140, 248, 0.56)')
          : (light ? 'rgba(15, 118, 110, 0.58)' : 'rgba(45, 212, 191, 0.52)');

      gClip.append(mkSvg('rect', {
        x: x1.toFixed(1),
        y: top.toFixed(1),
        width: w.toFixed(1),
        height: h.toFixed(1),
        rx: 3,
        fill: fillCol,
        stroke: strokeCol,
        'stroke-width': isSelected ? '2' : '1.1'
      }));

      // Top duration + delta pill when visible width >= 44px
      if (w >= 44 && top > 4 && top < plotH - 12) {
        const up = f.deltaPct >= 0;
        const arrow = up ? '▲' : '▼';
        const lbl = `${f.durText} ${arrow} ${fmtPctRu(f.deltaPct, 1, true)}`;
        const estW = lbl.length * 6.0 + 12;
        const px = clamp(x1, 4, Math.max(4, plotW - estW - 4));
        const py = Math.max(4, top - 20);
        const hit = placedPills.some((p) => px < p.x + p.w + 4 && px + estW + 4 > p.x && Math.abs(py - p.y) < 18);
        if (!hit) {
          placedPills.push({ x: px, y: py, w: estW });
          drawPill(px, py, lbl, {
            h: 17,
            fontSize: 9.8,
            padX: 6,
            bg: light ? 'rgba(255,255,255,0.94)' : 'rgba(13, 20, 33, 0.90)',
            border: isSelected ? '#38bdf8' : strokeCol,
            color: light ? '#0f172a' : (up ? '#6ee7b7' : '#fda4af')
          });
        }
      }
    }

    // 2. Draw active flat (with right-side extension, grid, stop buffers, axis tags & MAGNET pills)
    const af = model.activeFlat;
    const an = model.analytics;
    if (af && an) {
      const x1Raw = logX(af.startIdx);
      const xEndBarRaw = logX(model.barsCount - 1);
      const yTop = pxY(af.hi);
      const yBot = pxY(af.lo);
      const yMid = pxY(af.mid);
      const yStopHi = pxY(af.stopHi);
      const yStopLo = pxY(af.stopLo);

      if (x1Raw != null && xEndBarRaw != null && yTop != null && yBot != null) {
        const x1 = Math.max(0, x1Raw);
        const xEndBar = clamp(xEndBarRaw, x1, plotW);
        const top = Math.min(yTop, yBot);
        const bot = Math.max(yTop, yBot);
        const h = Math.max(6, bot - top);
        const isSel = selectedFlatId === af.id;

        // Main box up to live bar
        gClip.append(mkSvg('rect', {
          x: x1.toFixed(1),
          y: top.toFixed(1),
          width: Math.max(2, xEndBar - x1).toFixed(1),
          height: h.toFixed(1),
          rx: 3,
          fill: light ? 'rgba(2, 132, 199, 0.08)' : 'rgba(56, 189, 248, 0.08)',
          stroke: isSel ? '#38bdf8' : (light ? 'rgba(2, 132, 199, 0.5)' : 'rgba(125, 211, 252, 0.45)'),
          'stroke-width': isSel ? '1.8' : '1'
        }));

        // Right extension corridor from live bar to price scale edge
        const extW = plotW - xEndBar;
        if (extW > 8) {
          gClip.append(mkSvg('rect', {
            x: xEndBar.toFixed(1),
            y: top.toFixed(1),
            width: extW.toFixed(1),
            height: h.toFixed(1),
            fill: light ? 'rgba(2, 132, 199, 0.06)' : 'rgba(56, 189, 248, 0.065)'
          }));

          // Subtle horizontal grid inside extension
          if (cfg.showGrid) {
            const gridCnt = Math.min(an.grid.count, 16);
            for (let g = 1; g < gridCnt; g++) {
              const pLine = af.lo + (af.span * g) / gridCnt;
              const yg = pxY(pLine);
              if (yg == null || yg <= top + 2 || yg >= bot - 2) continue;
              gClip.append(mkSvg('line', {
                x1: xEndBar.toFixed(1),
                y1: yg.toFixed(1),
                x2: plotW.toFixed(1),
                y2: yg.toFixed(1),
                stroke: light ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 178, 214, 0.13)',
                'stroke-width': '1'
              }));
            }
          }
        }

        // Nested "МОЛОДОЙ" mini-flat inside active flat
        if (model.nestedYoung) {
          const ny = model.nestedYoung;
          const nx1 = logX(ny.startIdx);
          const nx2 = logX(ny.endIdx);
          const nyT = pxY(ny.hi);
          const nyB = pxY(ny.lo);
          if (nx1 != null && nx2 != null && nyT != null && nyB != null && nx2 - nx1 > 16) {
            const nTop = Math.min(nyT, nyB);
            const nH = Math.max(4, Math.abs(nyB - nyT));
            const nLeft = Math.max(x1 + 2, nx1);
            const nRight = Math.min(plotW - 2, nx2);
            if (nRight - nLeft > 14) {
              gClip.append(mkSvg('rect', {
                x: nLeft.toFixed(1),
                y: nTop.toFixed(1),
                width: (nRight - nLeft).toFixed(1),
                height: nH.toFixed(1),
                rx: 2,
                fill: 'rgba(45, 212, 191, 0.07)',
                stroke: 'rgba(45, 212, 191, 0.55)',
                'stroke-width': '1',
                'stroke-dasharray': '3 3'
              }));
              if (!isNarrow && nH > 18) {
                drawPill(nLeft + 4, Math.max(4, nTop - 16), 'МОЛОДОЙ', {
                  h: 14,
                  fontSize: 8.6,
                  padX: 5,
                  bg: light ? 'rgba(255,255,255,0.92)' : 'rgba(10, 26, 28, 0.9)',
                  border: 'rgba(45, 212, 191, 0.58)',
                  color: light ? '#0f766e' : '#5eead4'
                });
              }
            }
          }
        }

        // Mid dashed line
        if (yMid != null) {
          gClip.append(mkSvg('line', {
            x1: x1.toFixed(1),
            y1: yMid.toFixed(1),
            x2: plotW.toFixed(1),
            y2: yMid.toFixed(1),
            stroke: light ? 'rgba(71, 85, 105, 0.42)' : 'rgba(148, 178, 214, 0.36)',
            'stroke-width': '1',
            'stroke-dasharray': '4 4'
          }));
        }

        // Stop buffer bands + dashed red lines
        if (cfg.showStops && yStopHi != null) {
          const shH = Math.max(1, top - yStopHi);
          gClip.append(mkSvg('rect', {
            x: x1.toFixed(1),
            y: yStopHi.toFixed(1),
            width: Math.max(4, plotW - x1).toFixed(1),
            height: shH.toFixed(1),
            fill: 'rgba(244, 63, 94, 0.065)'
          }));
          gClip.append(mkSvg('line', {
            x1: x1.toFixed(1),
            y1: yStopHi.toFixed(1),
            x2: plotW.toFixed(1),
            y2: yStopHi.toFixed(1),
            stroke: 'rgba(244, 63, 94, 0.72)',
            'stroke-width': '1.1',
            'stroke-dasharray': '4 3'
          }));
        }
        if (cfg.showStops && yStopLo != null) {
          const slH = Math.max(1, yStopLo - bot);
          gClip.append(mkSvg('rect', {
            x: x1.toFixed(1),
            y: bot.toFixed(1),
            width: Math.max(4, plotW - x1).toFixed(1),
            height: slH.toFixed(1),
            fill: 'rgba(244, 63, 94, 0.065)'
          }));
          gClip.append(mkSvg('line', {
            x1: x1.toFixed(1),
            y1: yStopLo.toFixed(1),
            x2: plotW.toFixed(1),
            y2: yStopLo.toFixed(1),
            stroke: 'rgba(244, 63, 94, 0.72)',
            'stroke-width': '1.1',
            'stroke-dasharray': '4 3'
          }));
        }

        // Bright ВЕРХ & НИЗ solid lines
        const edgeCol = light ? '#0284c7' : '#38bdf8';
        gClip.append(mkSvg('line', {
          x1: x1.toFixed(1), y1: top.toFixed(1), x2: plotW.toFixed(1), y2: top.toFixed(1),
          stroke: edgeCol, 'stroke-width': '1.6'
        }));
        gClip.append(mkSvg('line', {
          x1: x1.toFixed(1), y1: bot.toFixed(1), x2: plotW.toFixed(1), y2: bot.toFixed(1),
          stroke: edgeCol, 'stroke-width': '1.6'
        }));

        // Right-edge label texts & widths (computed first so main pill never overlaps ВЕРХ)
        const topTagTxt = isNarrow ? 'В' : `ВЕРХ ${fmtPx(af.hi)}`;
        const botTagTxt = isNarrow ? 'Н' : `НИЗ ${fmtPx(af.lo)}`;
        const stopHiTxt = `СТОП ${fmtPx(af.stopHi)}`;
        const stopLoTxt = `СТОП ${fmtPx(af.stopLo)}`;
        const tagW = (t) => t.length * 5.8 + 10;
        const topTagW = tagW(topTagTxt);
        const stopHiW = tagW(stopHiTxt);

        // Main active pill: [ФЛЭТ]  2 дн 1 ч · зрелый · сутки 61%
        const hMid = an.horizons[1] || an.horizons[0];
        const mainTxt = isNarrow
          ? `ФЛЭТ · ${af.durText}`
          : `ФЛЭТ · ${af.durText} · ${af.label} · ${hMid ? `${hMid.label} ${hMid.pct}%` : ''}`;
        const pillEstW = mainTxt.length * 6.2 + 18;
        const mainY = Math.max(6, top - 23);
        const nearTopTag = top >= mainY - 10 && top <= mainY + 28;
        const nearStopTag = !isNarrow && yStopHi != null && yStopHi >= mainY - 10 && yStopHi <= mainY + 28;
        const rightReserve = nearTopTag || nearStopTag ? Math.max(topTagW, nearStopTag ? stopHiW : 0) + 12 : 6;
        const mainX = clamp(x1, 6, Math.max(6, plotW - pillEstW - rightReserve));
        drawPill(mainX, mainY, mainTxt, {
          h: 19,
          fontSize: 10.2,
          padX: 8,
          bg: light ? '#0f172a' : 'rgba(12, 24, 42, 0.95)',
          border: '#38bdf8',
          color: '#e0f2fe',
          strokeW: 1.2
        });

        // "шум проколов · K из M" compact contrast pill (placed cleanly away from main pill & right tags)
        if (cfg.showStops && !isNarrow && an.noiseTotal > 0 && plotW - x1 > 210) {
          const noiseTxt = `шум проколов · ${an.noiseReturned} из ${an.noiseTotal}`;
          const nW = noiseTxt.length * 5.7 + 12;
          const nX = clamp(plotW - Math.max(topTagW, stopHiW) - nW - 14, 8, plotW - nW - 8);
          const nY = (yStopHi != null && yStopHi > 22) ? (yStopHi - 19) : (top - 22);
          const hitsMain = nX < mainX + pillEstW + 8 && nX + nW + 8 > mainX && Math.abs(nY - mainY) < 20;
          if (!hitsMain && nY >= 6 && nY < plotH - 24) {
            drawPill(nX, nY, noiseTxt, {
              h: 15,
              fontSize: 9.2,
              padX: 6,
              rx: 4,
              bg: light ? 'rgba(255, 255, 255, 0.92)' : 'rgba(11, 17, 27, 0.84)',
              border: light ? 'rgba(15, 23, 42, 0.22)' : 'rgba(148, 178, 214, 0.26)',
              color: light ? '#1e293b' : '#cbd5e1',
              strokeW: 0.8
            });
          }
        }

        // MAGNET liquidity pills (when available and screen is wide enough)
        if (cfg.showMagnet && !isNarrow && plotW - x1 > 190) {
          if (an.shortsAboveUsd > 0 && top > 44) {
            const sTxt = `▲ за верхом ${fmtUsdCompact(an.shortsAboveUsd)} шортов`;
            const sW = sTxt.length * 5.9 + 14;
            const sX = clamp(x1 + 2, 6, Math.max(6, plotW - sW - Math.max(topTagW, stopHiW) - 12));
            const sY = Math.max(28, (yStopHi != null ? yStopHi : top) - 20);
            if (Math.abs(sY - mainY) > 18 || sX > mainX + pillEstW + 6 || sX + sW + 6 < mainX) {
              drawPill(sX, sY, sTxt, {
                h: 16,
                fontSize: 9.4,
                padX: 6,
                bg: light ? 'rgba(236, 253, 245, 0.95)' : 'rgba(6, 48, 38, 0.92)',
                border: 'rgba(52, 211, 153, 0.55)',
                color: light ? '#065f46' : '#6ee7b7'
              });
            }
          }
          if (an.longsBelowUsd > 0 && bot < plotH - 36) {
            const lTxt = `▼ под низом ${fmtUsdCompact(an.longsBelowUsd)} лонгов`;
            const lW = lTxt.length * 5.9 + 14;
            const lX = clamp(x1 + 2, 6, Math.max(6, plotW - lW - Math.max(topTagW, stopHiW) - 12));
            const lY = Math.min(plotH - 22, (yStopLo != null ? yStopLo : bot) + 5);
            drawPill(lX, lY, lTxt, {
              h: 16,
              fontSize: 9.4,
              padX: 6,
              bg: light ? 'rgba(255, 241, 242, 0.95)' : 'rgba(58, 16, 28, 0.92)',
              border: 'rgba(251, 113, 133, 0.55)',
              color: light ? '#9f1239' : '#fda4af'
            });
          }
        }

        // Right-edge tags: ВЕРХ, НИЗ, СТОП (with overlap guard)
        const rightTag = (y, label, bg, color) => {
          if (y == null || y < 8 || y > plotH - 12) return;
          const tw = tagW(label);
          const tx = plotW - tw - 4;
          drawPill(tx, y - 8, label, {
            h: 16,
            fontSize: 9.0,
            padX: 5,
            rx: 4,
            bg,
            border: bg,
            color,
            strokeW: 0.5
          });
        };

        rightTag(top, topTagTxt, '#0284c7', '#f0f9ff');
        rightTag(bot, botTagTxt, '#0284c7', '#f0f9ff');
        if (cfg.showStops && !isNarrow && yStopHi != null && Math.abs(yStopHi - top) >= 16) {
          rightTag(yStopHi, stopHiTxt, 'rgba(225, 29, 72, 0.92)', '#fff1f2');
        }
        if (cfg.showStops && !isNarrow && yStopLo != null && Math.abs(yStopLo - bot) >= 16) {
          rightTag(yStopLo, stopLoTxt, 'rgba(225, 29, 72, 0.92)', '#fff1f2');
        }
      }
    }

    // 3. Hover highlight line from sidebar "УРОВНИ ФЛЭТА"
    const ft = getSelectedOrFocusFlat(model);
    if (hoveredLevelKey && ft) {
      const val = getLevelPrice(ft, hoveredLevelKey, model.curPx);
      const yh = pxY(val);
      if (yh != null && yh >= 2 && yh <= plotH - 2) {
        const hlCol = light ? '#0284c7' : '#38bdf8';
        overlaySvg.append(mkSvg('line', {
          x1: 0,
          y1: yh.toFixed(1),
          x2: plotW.toFixed(1),
          y2: yh.toFixed(1),
          stroke: hlCol,
          'stroke-width': '1.8',
          'stroke-dasharray': '6 4'
        }));
        const lbl = `${fmtPx(val)}`;
        const lw = lbl.length * 6.5 + 14;
        drawPill(Math.max(6, plotW - lw - 4), yh - 9.5, lbl, {
          h: 19,
          fontSize: 10.5,
          padX: 7,
          bg: hlCol,
          border: '#e0f2fe',
          color: light ? '#ffffff' : '#08121f',
          strokeW: 1
        });
      }
    }
  }

  function getSelectedOrFocusFlat(model) {
    if (!model) return null;
    if (selectedFlatId) {
      const found = model.flats.find((f) => f.id === selectedFlatId);
      if (found) return found;
    }
    return model.focusTarget;
  }

  function getLevelPrice(f, key, curPx) {
    switch (key) {
      case 'stopHi': return f.stopHi;
      case 'hi': return f.hi;
      case 'maxClose': return f.maxClose;
      case 'curPx': return curPx;
      case 'mid': return f.mid;
      case 'minClose': return f.minClose;
      case 'lo': return f.lo;
      case 'stopLo': return f.stopLo;
      default: return NaN;
    }
  }

  // =========================================================================
  // 3.3. FOCUS & NAVIGATOR
  // =========================================================================
  function clearFocusAnchor() {
    if (!focusAnchor) return;
    try { focusAnchor.setData([]); } catch {}
  }

  function resetFocusView() {
    isFocused = false;
    selectedFlatId = null;
    clearFocusAnchor();
    try { series.priceScale().setAutoScale(true); } catch {}
    lastPanelSig = '';
    lastNavSig = '';
    scheduleAll();
  }

  function focusFlat(flat, model) {
    if (!flat || !model) return;
    selectedFlatId = flat.id;
    isFocused = true;
    const padL = Math.max(8, Math.round(flat.len * 0.25));
    const padR = flat.isActive ? 16 : Math.max(8, Math.round(flat.len * 0.25));
    try {
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, flat.startIdx - padL),
        to: Math.min(model.barsCount + 16, flat.endIdx + padR)
      });
    } catch {}
    if (focusAnchor && Number.isFinite(flat.stopHi) && Number.isFinite(flat.stopLo)) {
      try {
        const rangePad = (flat.stopHi - flat.stopLo) * 0.14;
        const pts = [];
        if (flat.startTime !== flat.endTime) {
          pts.push({ time: flat.startTime, value: flat.stopHi + rangePad });
          pts.push({ time: flat.endTime, value: flat.stopLo - rangePad });
        } else {
          pts.push({ time: flat.startTime, value: flat.stopHi + rangePad });
        }
        focusAnchor.setData(pts);
        series.priceScale().setAutoScale(true);
      } catch {}
    }
    lastPanelSig = '';
    lastNavSig = '';
    scheduleAll();
  }

  function stepFlat(dir) {
    const model = getModel(getState ? getState() : null);
    const list = getVisibleFlats(model);
    if (!list.length) return;
    let curIdx = selectedFlatId ? list.findIndex((f) => f.id === selectedFlatId) : list.length - 1;
    if (curIdx === -1) curIdx = list.length - 1;
    const nextIdx = clamp(curIdx + dir, 0, list.length - 1);
    focusFlat(list[nextIdx], model);
  }

  function renderNav(model) {
    const cb = flatCb();
    const vis = getVisibleFlats(model);
    const show = !!(cb && cb.checked && vis.length > 0);
    if (!show) {
      navEl.hidden = true;
      lastNavSig = '';
      return;
    }
    navEl.hidden = false;
    const n = vis.length;
    const selIdx = selectedFlatId ? vis.findIndex((f) => f.id === selectedFlatId) : -1;
    const compact = (chartBox.clientWidth || 0) < 600;
    const sig = `${n}|${selIdx}|${cfg.filter}|${cfg.sensitivity}|${compact ? 1 : 0}|${isFocused ? 1 : 0}`;
    if (sig === lastNavSig) return;
    lastNavSig = sig;

    let label;
    if (selIdx >= 0) {
      const f = vis[selIdx];
      label = compact
        ? `Флэт ${selIdx + 1}/${n}`
        : `Флэт ${selIdx + 1} из ${n} · ${f.durText}`;
    } else {
      label = compact
        ? `Флэты · ${n}`
        : `Флэты · ${n} на графике — листайте ‹ › или [ ]`;
    }

    navEl.innerHTML = `
      <button type="button" class="ths-p8-nav-btn" data-act="prev" title="Предыдущий флэт ([)" aria-label="Предыдущий флэт">‹</button>
      <span class="ths-p8-nav-lbl">${escHtml(label)}</span>
      <button type="button" class="ths-p8-nav-btn" data-act="next" title="Следующий флэт (])" aria-label="Следующий флэт">›</button>
      ${isFocused ? '<button type="button" class="ths-p8-nav-btn is-close" data-act="clear" title="Сбросить фокус" aria-label="Сбросить фокус">✕</button>' : ''}
    `;

    navEl.querySelector('[data-act="prev"]').addEventListener('click', (e) => { e.stopPropagation(); stepFlat(-1); });
    navEl.querySelector('[data-act="next"]').addEventListener('click', (e) => { e.stopPropagation(); stepFlat(1); });
    const clr = navEl.querySelector('[data-act="clear"]');
    if (clr) clr.addEventListener('click', (e) => { e.stopPropagation(); resetFocusView(); });
  }

  // =========================================================================
  // 3.4. SIDEBAR INSPECTOR PANEL (.ths-p8-panel) & SYS CHIP (.ths-p8-sys-chip)
  // =========================================================================
  function mountPanels() {
    const layersPane = document.querySelector('#terminal aside .u2-layers-pane');
    if (layersPane && (!panelEl || !document.body.contains(panelEl))) {
      panelEl = document.createElement('section');
      panelEl.className = 'ths-p8-panel';
      panelEl.hidden = true;
      layersPane.append(panelEl);
    }

    const sysPane = document.querySelector('#terminal aside .u2-sys-pane');
    if (sysPane && (!sysChipEl || !document.body.contains(sysChipEl))) {
      sysChipEl = document.createElement('div');
      sysChipEl.className = 'ths-p8-sys-chip';
      sysChipEl.hidden = true;
      const p6 = sysPane.querySelector('.ths-p6-panel');
      if (p6) sysPane.insertBefore(sysChipEl, p6);
      else sysPane.append(sysChipEl);
    }
  }

  function renderSysChip(model) {
    if (!sysChipEl) return;
    const cb = flatCb();
    const show = !!(cb && cb.checked && model && model.focusTarget);
    if (!show) {
      sysChipEl.hidden = true;
      lastChipSig = '';
      return;
    }
    sysChipEl.hidden = false;
    const ft = model.focusTarget;
    const an = model.analytics;
    const status = model.activeFlat ? ft.badge : 'ВНЕ ФЛЭТА';
    const posTxt = model.activeFlat ? `${Math.round(an.posPct)}% от низа` : `посл. ${ft.durText}`;
    const sig = `${status}|${ft.durText}|${posTxt}`;
    if (sig === lastChipSig) return;
    lastChipSig = sig;

    sysChipEl.innerHTML = `
      <span class="ths-p8-chip-txt"><b>▭ Флэт:</b> ${escHtml(status)} · ${escHtml(ft.durText)} · ${escHtml(posTxt)}</span>
      <button type="button" class="ths-p8-chip-btn">Открыть →</button>
    `;
    sysChipEl.querySelector('.ths-p8-chip-btn').addEventListener('click', () => {
      const layerTab = document.querySelector('#terminal aside .u2-aside-tab[aria-selected="false"]');
      const allTabs = Array.from(document.querySelectorAll('#terminal aside .u2-aside-tab'));
      const targetTab = allTabs.find((t) => /слои/i.test(t.textContent || '')) || layerTab;
      if (targetTab) targetTab.click();
      setTimeout(() => {
        if (panelEl) panelEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    });
  }

  function renderPanel(model) {
    if (!panelEl) return;
    const cb = flatCb();
    const show = !!(cb && cb.checked);
    if (!show) {
      panelEl.hidden = true;
      lastPanelSig = '';
      return;
    }
    panelEl.hidden = false;

    if (!model || !model.focusTarget || !model.analytics) {
      const eSig = `empty|${model ? model.coin : ''}|${model ? model.tf : ''}`;
      if (eSig === lastPanelSig) return;
      lastPanelSig = eSig;
      panelEl.innerHTML = `
        <div class="ths-p8-head">
          <div class="ths-p8-title">▭ Флэт · <em>Коридор</em></div>
          <button type="button" class="ths-p8-hide-btn">Скрыть</button>
        </div>
        <div class="ths-p8-empty">На текущем участке (${escHtml(model?.tf || '')}) выраженных боковиков не найдено. Переключите таймфрейм или монету.</div>
      `;
      panelEl.querySelector('.ths-p8-hide-btn').addEventListener('click', () => {
        if (cb) { cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); }
      });
      return;
    }

    const ft = model.focusTarget;
    const an = model.analytics;
    const active = !!model.activeFlat;
    const isArmedHere = !!(armedAlert && armedAlert.coin === model.coin && armedAlert.tf === model.tf);
    const sig = `${model.coin}|${model.tf}|${ft.id}|${ft.len}|${model.curPx.toFixed(4)}|${an.shortsAboveUsd.toFixed(0)}|${an.longsBelowUsd.toFixed(0)}|${selectedFlatId || ''}|${copiedKey || ''}|${active ? 1 : 0}|${settingsOpen ? 1 : 0}|${cfg.sensitivity}|${cfg.filter}|${cfg.showGrid ? 1 : 0}${cfg.showStops ? 1 : 0}${cfg.showMagnet ? 1 : 0}|${isArmedHere ? 1 : 0}`;
    if (sig === lastPanelSig) return;
    lastPanelSig = sig;

    const sensBtns = Object.entries(SENS_PRESETS).map(([k, v]) => (
      `<button type="button" data-sens="${k}" class="${cfg.sensitivity === k ? 'is-on' : ''}">${escHtml(v.label)}</button>`
    )).join('');
    const filtBtns = [['all', 'Все'], ['mature', 'Долгие'], ['active', 'Активный']].map(([k, lbl]) => (
      `<button type="button" data-filt="${k}" class="${cfg.filter === k ? 'is-on' : ''}">${lbl}</button>`
    )).join('');
    const settingsHtml = settingsOpen ? `
      <div class="ths-p8-settings">
        <div class="ths-p8-set-row">
          <span>Чувствительность</span>
          <div class="ths-p8-seg">${sensBtns}</div>
        </div>
        <div class="ths-p8-set-row">
          <span>На графике</span>
          <div class="ths-p8-seg">${filtBtns}</div>
        </div>
        <div class="ths-p8-toggles">
          <button type="button" data-tog="showGrid" class="${cfg.showGrid ? 'is-on' : ''}">Сетка</button>
          <button type="button" data-tog="showStops" class="${cfg.showStops ? 'is-on' : ''}">Стоп-зоны</button>
          <button type="button" data-tog="showMagnet" class="${cfg.showMagnet ? 'is-on' : ''}">MAGNET</button>
        </div>
      </div>` : '';

    const badgeCls = active ? `is-${ft.stage}` : 'is-out';
    const badgeTxt = active ? ft.badge : 'ВНЕ ФЛЭТА';
    const upUsdHtml = an.shortsAboveUsd > 0 ? `<div class="ths-p8-edge-liq is-short">за ним ${fmtUsdCompact(an.shortsAboveUsd)} шортов</div>` : '';
    const dnUsdHtml = an.longsBelowUsd > 0 ? `<div class="ths-p8-edge-liq is-long">под ним ${fmtUsdCompact(an.longsBelowUsd)} лонгов</div>` : '';

    const horizonRows = an.horizons.map((h) => {
      const cls = h.pct >= 65 ? 'is-hi' : h.pct >= 40 ? 'is-mid' : 'is-lo';
      return `
        <div class="ths-p8-hrow">
          <span class="ths-p8-hlbl">${escHtml(h.label)}</span>
          <div class="ths-p8-hbar"><i class="${cls}" style="width:${h.pct}%"></i></div>
          <b class="ths-p8-hpct">${h.pct}%</b>
        </div>`;
    }).join('');

    const levels = [
      { key: 'stopHi', name: 'Стоп сверху', px: ft.stopHi, cls: 'is-stop' },
      { key: 'hi', name: 'Верх', px: ft.hi, cls: 'is-edge' },
      { key: 'maxClose', name: 'Макс. закрытие', px: ft.maxClose, cls: '' },
      { key: 'curPx', name: 'ЦЕНА СЕЙЧАС', px: model.curPx, cls: 'is-cur' },
      { key: 'mid', name: 'Середина', px: ft.mid, cls: '' },
      { key: 'minClose', name: 'Мин. закрытие', px: ft.minClose, cls: '' },
      { key: 'lo', name: 'Низ', px: ft.lo, cls: 'is-edge' },
      { key: 'stopLo', name: 'Стоп снизу', px: ft.stopLo, cls: 'is-stop' }
    ];
    const levelRows = levels.map((lv) => {
      const dp = model.curPx > 0 ? ((lv.px - model.curPx) / model.curPx) * 100 : 0;
      const isCur = lv.key === 'curPx';
      const rightTxt = copiedKey === lv.key ? '✓ скопир.' : (isCur ? '' : fmtPctRu(dp, 1, true));
      return `
        <button type="button" class="ths-p8-lv ${lv.cls}" data-lv="${lv.key}" data-px="${escHtml(fmtPxRaw(lv.px))}">
          <span class="ths-p8-lv-dot"></span>
          <span class="ths-p8-lv-name">${escHtml(lv.name)}</span>
          <span class="ths-p8-lv-px">${escHtml(fmtPx(lv.px))}</span>
          <span class="ths-p8-lv-pct">${escHtml(rightTxt)}</span>
        </button>`;
    }).join('');

    const visPastAll = getVisibleFlats(model).filter((f) => !f.isActive);
    const pastList = visPastAll.slice().reverse();
    const pastCountTxt = cfg.filter === 'all' ? `${pastList.length}` : `${pastList.length} из ${model.pastFlats.length}`;
    const pastHtml = pastList.length ? pastList.map((f) => {
      const up = f.deltaPct >= 0;
      const isSel = selectedFlatId === f.id;
      return `
        <button type="button" class="ths-p8-past-row ${isSel ? 'is-selected' : ''}" data-fid="${escHtml(f.id)}">
          <span class="ths-p8-past-stage is-${f.stage}">${escHtml(f.label)}</span>
          <b class="ths-p8-past-dur">${escHtml(f.durText)}</b>
          <span class="ths-p8-past-del ${up ? 'is-up' : 'is-dn'}">${up ? '▲' : '▼'} ${escHtml(fmtPctRu(f.deltaPct, 1, true))}</span>
          <span class="ths-p8-past-w">${escHtml(f.widthPct.toFixed(1).replace('.', ','))}%</span>
        </button>`;
    }).join('') : `<div class="ths-p8-empty">${cfg.filter === 'active' ? 'Фильтр «Активный» скрывает прошлые флэты.' : 'Нет прошлых завершённых флэтов по текущему фильтру.'}</div>`;

    const statsLine = an.totalPast > 0
      ? `<b>${an.falseFirstCount} из ${an.totalPast}</b> первых выходов ложные · ещё на ширину коридора уходят <b>${an.fullWidthPct}%</b> · 3 закрытия за краем — ложных <b>${an.false3Count} из ${an.totalPast}</b>`
      : 'Недостаточно завершённых флэтов в текущем окне для исторической статистики.';

    const gridStepStr = String(an.grid.stepPct).replace('.', ',');

    panelEl.innerHTML = `
      <div class="ths-p8-head">
        <div class="ths-p8-title">▭ Флэт · <em>Коридор</em></div>
        <div class="ths-p8-head-btns">
          <button type="button" class="ths-p8-cfg-btn ${settingsOpen ? 'is-open' : ''}" title="Настройки и фильтры флэта" aria-expanded="${settingsOpen}">⚙</button>
          <button type="button" class="ths-p8-hide-btn">Скрыть</button>
        </div>
      </div>
      ${settingsHtml}
      <div class="ths-p8-desc">Наведите на уровень — подсвечу на графике. Нажмите на прошлый флэт — покажу крупно.</div>

      <div class="ths-p8-status-row">
        <span class="ths-p8-badge ${badgeCls}">${escHtml(badgeTxt)}</span>
        <b class="ths-p8-dur">${escHtml(ft.durText)}</b>
        <span class="ths-p8-since">${escHtml(ft.startDateText)}</span>
      </div>

      <div class="ths-p8-edges">
        <div class="ths-p8-edge is-up">
          <div class="ths-p8-edge-lbl">▲ ВЕРХ</div>
          <div class="ths-p8-edge-px">${escHtml(fmtPx(ft.hi))}</div>
          <div class="ths-p8-edge-sub">${escHtml(fmtPctRu(an.distUpPct, 1, true))} · касание за сутки ${an.touchUp1d}%</div>
          ${upUsdHtml}
        </div>
        <div class="ths-p8-edge is-dn">
          <div class="ths-p8-edge-lbl">▼ НИЗ</div>
          <div class="ths-p8-edge-px">${escHtml(fmtPx(ft.lo))}</div>
          <div class="ths-p8-edge-sub">${escHtml(fmtPctRu(an.distDnPct, 1, true))} · касание за сутки ${an.touchDn1d}%</div>
          ${dnUsdHtml}
        </div>
      </div>

      <div class="ths-p8-pos-wrap">
        <div class="ths-p8-pos-track">
          <i class="ths-p8-pos-dot" style="left:${an.posPct.toFixed(1)}%"></i>
        </div>
        <div class="ths-p8-pos-meta">
          <span>цена <b>${escHtml(an.posLabel)}</b></span>
          <span>${Math.round(an.posPct)}% от низа · сер. ${escHtml(fmtPx(ft.mid))}</span>
        </div>
        <div class="ths-p8-dims">
          ширина <b>${escHtml(ft.widthPct.toFixed(1).replace('.', ','))}%</b> · <b>${escHtml(ft.widthAtr.toFixed(1).replace('.', ','))} ATR</b> · отскоков <b>${ft.bounces}</b> · сетка <b>${an.grid.count} × ${gridStepStr}%</b>
        </div>
      </div>

      <div class="ths-p8-sec">
        <div class="ths-p8-sec-title">ПРОДЕРЖИТСЯ ЕЩЁ</div>
        <div class="ths-p8-horizons">${horizonRows}</div>
        <div class="ths-p8-factors">
          <span>${escHtml(an.factorPos)}</span>
          <span>${escHtml(an.factorAge)}</span>
        </div>
      </div>

      <div class="ths-p8-sec">
        <div class="ths-p8-sec-title">ЕСЛИ ВЫЙДЕТ</div>
        <div class="ths-p8-split">
          <i class="is-up" style="width:${an.pUp}%"></i>
          <i class="is-dn" style="width:${an.pDn}%"></i>
        </div>
        <div class="ths-p8-split-nums">
          <span class="is-up">▲ ${an.pUp}%</span>
          <small>ближе тот край</small>
          <span class="is-dn">${an.pDn}% ▼</span>
        </div>
        <div class="ths-p8-hist">${statsLine}</div>
      </div>

      <div class="ths-p8-actions">
        <button type="button" class="ths-p8-act-btn is-primary" data-act="zoom">🔎 Крупно</button>
        <button type="button" class="ths-p8-act-btn" data-act="reset">↺ Весь график</button>
        <button type="button" class="ths-p8-act-btn ths-p8-alert-btn ${isArmedHere ? 'is-armed' : ''}" data-act="alert">${isArmedHere ? '🔔 Жду выход' : '🔔 О выходе'}</button>
      </div>

      <div class="ths-p8-sec">
        <div class="ths-p8-sec-title">УРОВНИ ФЛЭТА <span>клик — скопировать</span></div>
        <div class="ths-p8-levels">${levelRows}</div>
      </div>

      <div class="ths-p8-sec">
        <div class="ths-p8-sec-title">ПРОШЛЫЕ ФЛЭТЫ <span>${pastCountTxt} · нажмите — покажу крупно</span></div>
        <div class="ths-p8-past">${pastHtml}</div>
      </div>
    `;

    // Bindings
    panelEl.querySelector('.ths-p8-cfg-btn').addEventListener('click', () => {
      settingsOpen = !settingsOpen;
      lastPanelSig = '';
      scheduleAll();
    });
    panelEl.querySelectorAll('[data-sens]').forEach((b) => {
      b.addEventListener('click', () => {
        cfg.sensitivity = b.dataset.sens;
        saveCfg();
        cachedSig = '';
        selectedFlatId = null;
        isFocused = false;
        clearFocusAnchor();
        lastPanelSig = '';
        lastNavSig = '';
        scheduleAll();
      });
    });
    panelEl.querySelectorAll('[data-filt]').forEach((b) => {
      b.addEventListener('click', () => {
        cfg.filter = b.dataset.filt;
        saveCfg();
        lastPanelSig = '';
        lastNavSig = '';
        scheduleAll();
      });
    });
    panelEl.querySelectorAll('[data-tog]').forEach((b) => {
      b.addEventListener('click', () => {
        const k = b.dataset.tog;
        cfg[k] = !cfg[k];
        saveCfg();
        lastPanelSig = '';
        scheduleAll();
      });
    });
    panelEl.querySelector('.ths-p8-hide-btn').addEventListener('click', () => {
      if (cb) { cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    panelEl.querySelector('[data-act="zoom"]').addEventListener('click', () => {
      focusFlat(getSelectedOrFocusFlat(model) || model.focusTarget, model);
    });
    panelEl.querySelector('[data-act="reset"]').addEventListener('click', () => {
      resetFocusView();
      const resetBtn = byId('reset');
      if (resetBtn) resetBtn.click();
    });
    panelEl.querySelector('[data-act="alert"]').addEventListener('click', () => {
      if (isArmedHere) {
        armedAlert = null;
      } else {
        armedAlert = { coin: model.coin, tf: model.tf, hi: ft.hi, lo: ft.lo, armedAt: Date.now() };
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
            Notification.requestPermission().catch(() => {});
          }
        } catch {}
      }
      saveAlert();
      lastPanelSig = '';
      scheduleAll();
    });

    panelEl.querySelectorAll('.ths-p8-lv').forEach((btn) => {
      const key = btn.dataset.lv;
      const px = btn.dataset.px;
      btn.addEventListener('pointerenter', () => { hoveredLevelKey = key; scheduleAll(); });
      btn.addEventListener('pointerleave', () => { if (hoveredLevelKey === key) { hoveredLevelKey = null; scheduleAll(); } });
      btn.addEventListener('click', () => {
        if (!px) return;
        try { navigator.clipboard?.writeText(px); } catch {}
        copiedKey = key;
        clearTimeout(copiedTimer);
        lastPanelSig = '';
        scheduleAll();
        copiedTimer = setTimeout(() => {
          if (copiedKey === key) { copiedKey = null; lastPanelSig = ''; scheduleAll(); }
        }, 1400);
      });
    });

    panelEl.querySelectorAll('.ths-p8-past-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.dataset.fid;
        const found = model.flats.find((f) => f.id === fid);
        if (found) focusFlat(found, model);
      });
    });
  }

  // =========================================================================
  // SCHEDULING, RIGHT OFFSET & EVENTS
  // =========================================================================
  function syncRightOffset(model) {
    const cb = flatCb();
    const vecOn = !!byId('thsP7Vector')?.checked;
    const needWide = !!(cb && cb.checked && model && model.activeFlat);
    if (needWide && !vecOn && !appliedRightOffset) {
      appliedRightOffset = true;
      try { chart.timeScale().applyOptions({ rightOffset: 16 }); } catch {}
    } else if (!needWide && appliedRightOffset) {
      appliedRightOffset = false;
      if (!vecOn) {
        try { chart.timeScale().applyOptions({ rightOffset: 4 }); } catch {}
      }
    }
  }

  function renderAll() {
    rafId = 0;
    mountPanels();
    const cb = flatCb();
    const st = getState ? getState() : null;
    if (!cb || !cb.checked) {
      syncRightOffset(null);
      while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
      renderNav(null);
      renderPanel(null);
      renderSysChip(null);
      return;
    }
    const model = getModel(st);
    checkBreakoutAlert(model);
    syncRightOffset(model);
    renderOverlay(model);
    renderNav(model);
    renderPanel(model);
    renderSysChip(model);
  }

  function scheduleAll() {
    if (!rafId) rafId = requestAnimationFrame(renderAll);
  }

  // Manual pan/zoom clears focus anchor automatically
  let dragStart = null;
  chartBox.addEventListener('pointerdown', (e) => { dragStart = { x: e.clientX, y: e.clientY }; }, { passive: true });
  chartBox.addEventListener('pointermove', (e) => {
    if (e.buttons) {
      if (isFocused && dragStart && (Math.abs(e.clientX - dragStart.x) > 8 || Math.abs(e.clientY - dragStart.y) > 8)) {
        isFocused = false;
        clearFocusAnchor();
        lastNavSig = '';
      }
      scheduleAll();
    }
  }, { passive: true });
  chartBox.addEventListener('wheel', () => {
    if (isFocused) {
      isFocused = false;
      clearFocusAnchor();
      lastNavSig = '';
    }
    scheduleAll();
  }, { passive: true });

  // Keyboard shortcuts [ and ] to browse flats
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable) return;
    const cb = flatCb();
    if (!cb || !cb.checked) return;
    if (e.code === 'BracketLeft') { e.preventDefault(); stepFlat(-1); }
    else if (e.code === 'BracketRight') { e.preventDefault(); stepFlat(1); }
  });

  // Listen to checkbox toggle (delegated on #options too in case loaded late)
  const opts = byId('options');
  if (opts) {
    opts.addEventListener('change', (e) => {
      if (e.target && e.target.id === FLAT_CB_ID) {
        if (!e.target.checked) {
          isFocused = false;
          selectedFlatId = null;
          hoveredLevelKey = null;
          clearFocusAnchor();
        }
        lastPanelSig = '';
        lastChipSig = '';
        lastNavSig = '';
        scheduleAll();
      }
    });
  }

  const resetBtnEl = byId('reset');
  if (resetBtnEl) {
    resetBtnEl.addEventListener('click', () => {
      isFocused = false;
      selectedFlatId = null;
      clearFocusAnchor();
      lastNavSig = '';
      lastPanelSig = '';
      scheduleAll();
    });
  }

  window.addEventListener('ths:pair-changing', () => {
    cachedModel = null;
    cachedSig = '';
    selectedFlatId = null;
    hoveredLevelKey = null;
    isFocused = false;
    lastPanelSig = '';
    lastChipSig = '';
    lastNavSig = '';
    clearFocusAnchor();
    while (overlaySvg.firstChild) overlaySvg.removeChild(overlaySvg.firstChild);
    scheduleAll();
  });
  window.addEventListener('ths:painted', () => { cachedSig = ''; scheduleAll(); });
  window.addEventListener('ths:archive-ready', () => { cachedSig = ''; scheduleAll(); });
  window.addEventListener('ths:lanes-sync', scheduleAll);
  window.addEventListener('resize', scheduleAll);
  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleAll); } catch {}
  try { chart.timeScale().subscribeVisibleTimeRangeChange(scheduleAll); } catch {}
  new MutationObserver(() => {
    lastPanelSig = '';
    scheduleAll();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-ths-mode', 'data-ths-theme'] });

  setTimeout(() => { mountPanels(); scheduleAll(); }, 180);
  setTimeout(() => { mountPanels(); scheduleAll(); }, 750);
  setInterval(scheduleAll, 3000);

  window.__THS_P8_FLAT__ = {
    getModel: () => cachedModel,
    focusFlatById: (id) => {
      const m = getModel(getState ? getState() : null);
      const f = m && m.flats.find((x) => x.id === id);
      if (f) focusFlat(f, m);
    },
    stepFlat,
    resetFocusView
  };
})();
