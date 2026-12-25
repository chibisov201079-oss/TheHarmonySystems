'use strict';
/* THS RADAR LITE — unified math & probability kernel (window.__THS_MATH__)
   Wilder ATR / RSI / RMA / ADX-DI, SMA, EMA, OHLC Parkinson / Garman-Klass vol,
   analytic barrier touch probability erfc(|d| / (sigma_T * sqrt(2))).
*/
(() => {
  const TF_SEC = {
    '5m': 300,
    '15m': 900,
    '1h': 3600,
    '4h': 14400,
    '1d': 86400,
    '1w': 604800
  };

  function trueRange(bars) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const out = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      if (!b) continue;
      if (i === 0) {
        out[i] = Math.max(0, b.high - b.low);
      } else {
        const pc = bars[i - 1].close;
        out[i] = Math.max(
          b.high - b.low,
          Math.abs(b.high - pc),
          Math.abs(b.low - pc)
        );
      }
    }
    return out;
  }

  function sma(vals, period = 20) {
    const n = Array.isArray(vals) ? vals.length : 0;
    const out = new Array(n).fill(NaN);
    if (period <= 0 || n < period) return out;
    let sum = 0;
    let cnt = 0;
    for (let i = 0; i < n; i++) {
      const v = vals[i];
      if (Number.isFinite(v)) { sum += v; cnt++; }
      if (i >= period) {
        const old = vals[i - period];
        if (Number.isFinite(old)) { sum -= old; cnt--; }
      }
      if (i >= period - 1 && cnt === period) out[i] = sum / period;
    }
    return out;
  }

  function ema(vals, period = 20) {
    const n = Array.isArray(vals) ? vals.length : 0;
    const out = new Array(n).fill(NaN);
    if (period <= 0 || n < period) return out;
    const k = 2 / (period + 1);
    let sum = 0;
    let cnt = 0;
    let start = -1;
    for (let i = 0; i < n; i++) {
      const v = vals[i];
      if (!Number.isFinite(v)) {
        if (start === -1) { sum = 0; cnt = 0; }
        continue;
      }
      if (start === -1) {
        sum += v;
        cnt++;
        if (cnt === period) {
          out[i] = sum / period;
          start = i;
        }
      } else {
        out[i] = v * k + out[i - 1] * (1 - k);
      }
    }
    return out;
  }

  function rma(vals, period = 14) {
    const n = Array.isArray(vals) ? vals.length : 0;
    const out = new Array(n).fill(NaN);
    if (period <= 0 || n === 0) return out;
    let seed = 0;
    let cnt = 0;
    let started = false;
    let prev = NaN;
    for (let i = 0; i < n; i++) {
      const v = vals[i];
      if (!Number.isFinite(v)) continue;
      if (!started) {
        seed += v;
        cnt++;
        if (cnt === period) {
          prev = seed / period;
          out[i] = prev;
          started = true;
        }
      } else {
        prev = (prev * (period - 1) + v) / period;
        out[i] = prev;
      }
    }
    return out;
  }

  function atrSeries(bars, period = 14) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const out = new Array(n).fill(NaN);
    if (n === 0 || period <= 0) return out;
    const tr = trueRange(bars);
    if (n === 1) {
      out[0] = tr[0];
      return out;
    }
    if (n - 1 < period) {
      let sum = 0;
      for (let i = 1; i < n; i++) {
        sum += tr[i];
        out[i] = sum / i;
      }
      return out;
    }
    let seed = 0;
    for (let i = 1; i <= period; i++) seed += tr[i];
    let prev = seed / period;
    out[period] = prev;
    for (let i = period + 1; i < n; i++) {
      prev = (prev * (period - 1) + tr[i]) / period;
      out[i] = prev;
    }
    return out;
  }

  function lastFinite(arr, fallback = 0) {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (Number.isFinite(arr[i])) return arr[i];
    }
    return fallback;
  }

  function atr(bars, period = 14) {
    if (!Array.isArray(bars) || !bars.length) return 0;
    return lastFinite(atrSeries(bars, period), 0);
  }

  function rsiSeries(closes, period = 14) {
    const n = Array.isArray(closes) ? closes.length : 0;
    const out = new Array(n).fill(NaN);
    if (n <= period || period <= 0) return out;
    let sumG = 0;
    let sumL = 0;
    for (let i = 1; i <= period; i++) {
      const d = closes[i] - closes[i - 1];
      if (d > 0) sumG += d;
      else sumL -= d;
    }
    let avgG = sumG / period;
    let avgL = sumL / period;
    out[period] = avgL === 0 ? (avgG === 0 ? 50 : 100) : 100 - 100 / (1 + avgG / avgL);
    for (let i = period + 1; i < n; i++) {
      const d = closes[i] - closes[i - 1];
      const g = d > 0 ? d : 0;
      const l = d < 0 ? -d : 0;
      avgG = (avgG * (period - 1) + g) / period;
      avgL = (avgL * (period - 1) + l) / period;
      out[i] = avgL === 0 ? (avgG === 0 ? 50 : 100) : 100 - 100 / (1 + avgG / avgL);
    }
    return out;
  }

  function rsi(closes, period = 14) {
    if (!Array.isArray(closes) || closes.length < 2) return 50;
    if (closes.length <= period) {
      let g = 0, l = 0;
      for (let i = 1; i < closes.length; i++) {
        const d = closes[i] - closes[i - 1];
        if (d > 0) g += d;
        else l -= d;
      }
      return l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
    }
    return lastFinite(rsiSeries(closes, period), 50);
  }

  function adxSeries(bars, period = 14) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const adxOut = new Array(n).fill(NaN);
    const pdiOut = new Array(n).fill(NaN);
    const mdiOut = new Array(n).fill(NaN);
    const atrOut = new Array(n).fill(NaN);
    const dxOut = new Array(n).fill(NaN);
    const tr = trueRange(bars);

    if (n <= period || period <= 0) {
      return { adx: adxOut, plusDI: pdiOut, minusDI: mdiOut, atr: atrOut, dx: dxOut, tr };
    }

    const pdm = new Array(n).fill(0);
    const mdm = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
      const up = bars[i].high - bars[i - 1].high;
      const dn = bars[i - 1].low - bars[i].low;
      pdm[i] = up > dn && up > 0 ? up : 0;
      mdm[i] = dn > up && dn > 0 ? dn : 0;
    }

    let trS = 0;
    let pS = 0;
    let mS = 0;
    for (let i = 1; i <= period; i++) {
      trS += tr[i];
      pS += pdm[i];
      mS += mdm[i];
    }

    let trRma = trS / period;
    let pRma = pS / period;
    let mRma = mS / period;

    let dxSeed = 0;
    let dxCnt = 0;
    let adxVal = NaN;

    for (let i = period; i < n; i++) {
      if (i > period) {
        trRma = (trRma * (period - 1) + tr[i]) / period;
        pRma = (pRma * (period - 1) + pdm[i]) / period;
        mRma = (mRma * (period - 1) + mdm[i]) / period;
      }
      atrOut[i] = trRma;
      const pdi = trRma > 0 ? (100 * pRma) / trRma : 0;
      const mdi = trRma > 0 ? (100 * mRma) / trRma : 0;
      pdiOut[i] = pdi;
      mdiOut[i] = mdi;
      const denom = pdi + mdi;
      const dx = denom > 0 ? (100 * Math.abs(pdi - mdi)) / denom : 0;
      dxOut[i] = dx;

      if (!Number.isFinite(adxVal)) {
        dxSeed += dx;
        dxCnt++;
        if (dxCnt === period) {
          adxVal = dxSeed / period;
          adxOut[i] = adxVal;
        }
      } else {
        adxVal = (adxVal * (period - 1) + dx) / period;
        adxOut[i] = adxVal;
      }
    }

    return { adx: adxOut, plusDI: pdiOut, minusDI: mdiOut, atr: atrOut, dx: dxOut, tr };
  }

  function adx(bars, period = 14) {
    const s = adxSeries(bars, period);
    return {
      adx: lastFinite(s.adx, 0),
      plusDI: lastFinite(s.plusDI, 0),
      minusDI: lastFinite(s.minusDI, 0),
      atr: lastFinite(s.atr, atr(bars, period))
    };
  }

  function parkinsonVol(bars, lookback = 24) {
    if (!Array.isArray(bars) || !bars.length) return 0;
    const start = Math.max(0, bars.length - lookback);
    let sum = 0;
    let cnt = 0;
    for (let i = start; i < bars.length; i++) {
      const b = bars[i];
      if (!b || !(b.high > 0) || !(b.low > 0) || b.high < b.low) continue;
      const hl = Math.log(b.high / b.low);
      sum += hl * hl;
      cnt++;
    }
    if (!cnt) return 0;
    return Math.sqrt(sum / (4 * cnt * Math.LN2));
  }

  function garmanKlassVol(bars, lookback = 24) {
    if (!Array.isArray(bars) || !bars.length) return 0;
    const c2 = 2 * Math.LN2 - 1;
    const start = Math.max(0, bars.length - lookback);
    let sum = 0;
    let cnt = 0;
    for (let i = start; i < bars.length; i++) {
      const b = bars[i];
      if (!b || !(b.high > 0) || !(b.low > 0) || !(b.open > 0) || !(b.close > 0) || b.high < b.low) continue;
      const hl = Math.log(b.high / b.low);
      const co = Math.log(b.close / b.open);
      sum += 0.5 * hl * hl - c2 * co * co;
      cnt++;
    }
    if (!cnt) return 0;
    const mean = sum / cnt;
    if (mean > 0 && Number.isFinite(mean)) return Math.sqrt(mean);
    return parkinsonVol(bars, lookback);
  }

  function sigmaForHorizon(bars, tf, horizonDays, lookback = 30) {
    const tfSec = TF_SEC[tf] || 3600;
    const barsPerDay = 86400 / tfSec;
    const gk = garmanKlassVol(bars, lookback);
    const pk = gk > 0 ? gk : parkinsonVol(bars, lookback);
    const lastClose = Array.isArray(bars) && bars.length ? bars[bars.length - 1].close : 0;
    const a = atr(bars, 14);
    const atrRel = lastClose > 0 && a > 0 ? (a / lastClose) * 0.75 : 0;
    const effSigmaBar = Math.max(pk || 0, atrRel * 0.65, 1e-4);
    return effSigmaBar * Math.sqrt(Math.max(0.01, horizonDays * barsPerDay));
  }

  // Abramowitz & Stegun 7.1.26 approximation (|err| < 1.5e-7)
  function erfc(x) {
    if (!Number.isFinite(x)) return x > 0 ? 0 : 2;
    const z = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * z);
    const poly = (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
    const res = poly * Math.exp(-z * z);
    return x >= 0 ? res : 2 - res;
  }

  // Reflection principle first-passage probability: P(max_{0<=t<=T} B_t >= |d|) = erfc(|d| / (sigma_T * sqrt(2)))
  function barrierTouchProb(dist, sigmaT) {
    if (!(sigmaT > 0) || !Number.isFinite(sigmaT)) return 0;
    const ad = Math.abs(dist);
    if (!Number.isFinite(ad)) return 0;
    if (ad <= 0) return 1;
    const p = erfc(ad / (sigmaT * Math.SQRT2));
    return Math.max(0, Math.min(1, p));
  }

  window.__THS_MATH__ = {
    TF_SEC,
    trueRange,
    sma,
    ema,
    rma,
    atrSeries,
    atr,
    rsiSeries,
    rsi,
    adxSeries,
    adx,
    parkinsonVol,
    garmanKlassVol,
    sigmaForHorizon,
    erfc,
    barrierTouchProb
  };
})();