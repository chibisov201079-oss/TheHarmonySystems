/* THS Cycle Compass R3 — Native HiDPI Canvas engine (CSP-safe, zero external deps) */
(function () {
  'use strict';

  const root = document.getElementById('cycle-compass');
  if (!root) return;

  const C = {
    bg: '#0b0e14',
    grid: 'rgba(255,255,255,0.065)',
    zero: 'rgba(255,255,255,0.16)',
    axis: '#99a6b6',
    text: '#e1e5ec',
    gold: '#dfc28c',
    goldSoft: 'rgba(223,194,140,0.55)',
    green: '#48d7ac',
    red: '#e66570',
    ice: '#7dd3fc',
    muted: 'rgba(171,180,195,0.65)',
    faded: 'rgba(225,229,236,0.34)'
  };

  let DATA = null;
  let activeAsset = null;
  let macroRange = 'all';
  let activeTab = 'macro';
  let lastBtcModel = null;

  const $ = id => document.getElementById(id);

  // ---------------- MATH HELPERS ----------------
  function addDaysISO(iso, days) {
    const dt = new Date(iso + 'T00:00:00Z');
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
  }

  function isoToMs(iso) { return Date.parse(iso + 'T00:00:00Z'); }

  function solveLinearSystem(A, b) {
    const m = b.length;
    const M = A.map((row, i) => row.concat([b[i]]));
    for (let col = 0; col < m; col++) {
      let piv = col;
      for (let r = col + 1; r < m; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      }
      const tmp = M[col]; M[col] = M[piv]; M[piv] = tmp;
      const div = M[col][col] || 1e-12;
      for (let j = col; j <= m; j++) M[col][j] /= div;
      for (let r = 0; r < m; r++) {
        if (r === col) continue;
        const f = M[r][col];
        for (let j = col; j <= m; j++) M[r][j] -= f * M[col][j];
      }
    }
    return M.map(row => row[m]);
  }

  function detrendLog(closes, mode) {
    const n = closes.length;
    const y = closes.map(c => Math.log(c));
    if (mode === 'poly2') {
      let s0 = n, s1 = 0, s2 = 0, s3 = 0, s4 = 0, sy = 0, suy = 0, su2y = 0;
      for (let i = 0; i < n; i++) {
        const u = (2 * i) / (n - 1) - 1;
        const u2 = u * u;
        s1 += u; s2 += u2; s3 += u2 * u; s4 += u2 * u2;
        sy += y[i]; suy += u * y[i]; su2y += u2 * y[i];
      }
      const coef = solveLinearSystem([[s0, s1, s2], [s1, s2, s3], [s2, s3, s4]], [sy, suy, su2y]);
      return y.map((v, i) => {
        const u = (2 * i) / (n - 1) - 1;
        return v - (coef[0] + coef[1] * u + coef[2] * u * u);
      });
    }
    const mx = (n - 1) / 2;
    let my = 0;
    for (let i = 0; i < n; i++) my += y[i];
    my /= n;
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) {
      const dx = i - mx;
      num += dx * (y[i] - my);
      den += dx * dx;
    }
    const b = num / den;
    const a = my - b * mx;
    return y.map((v, i) => v - (a + b * i));
  }

  function fitHarmonics(x, periods, horizon) {
    const n = x.length;
    const k = periods.length;
    const cols = 2 * k;
    const XtX = Array.from({ length: cols }, () => new Array(cols).fill(0));
    const Xty = new Array(cols).fill(0);
    const omegas = periods.map(p => (2 * Math.PI) / p);

    for (let t = 0; t < n; t++) {
      const row = new Array(cols);
      for (let j = 0; j < k; j++) {
        const ang = omegas[j] * t;
        row[2 * j] = Math.cos(ang);
        row[2 * j + 1] = Math.sin(ang);
      }
      for (let a = 0; a < cols; a++) {
        Xty[a] += row[a] * x[t];
        for (let b = a; b < cols; b++) XtX[a][b] += row[a] * row[b];
      }
    }
    for (let a = 0; a < cols; a++) {
      for (let b = 0; b < a; b++) XtX[a][b] = XtX[b][a];
    }
    const coef = solveLinearSystem(XtX, Xty);

    const total = n + horizon;
    const wave = new Array(total);
    for (let t = 0; t < total; t++) {
      let val = 0;
      for (let j = 0; j < k; j++) {
        const ang = omegas[j] * t;
        val += coef[2 * j] * Math.cos(ang) + coef[2 * j + 1] * Math.sin(ang);
      }
      wave[t] = val;
    }
    return wave;
  }

  // ---------------- CANVAS SETUP ----------------
  function setupCanvas(canvas, cssHeight) {
    const rect = canvas.parentElement.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = cssHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function fmtPrice(v) {
    if (v >= 1000) return v.toLocaleString('ru-RU', { maximumFractionDigits: 0 });
    return v.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  }

  // ---------------- CHART 1: BENNER + MACRO ----------------
  function drawMacro(hoverX) {
    if (!DATA) return;
    const canvas = $('cc-macro-canvas');
    const tip = $('cc-macro-tip');
    const { ctx, w, h } = setupCanvas(canvas, wMobile() ? 380 : 450);

    const pad = { l: 68, r: 48, t: 28, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    let minY = 1872, maxY = 2054;
    if (macroRange === 'modern') { minY = 1970; maxY = 2042; }
    if (macroRange === 'now') { minY = 2010; maxY = 2037; }
    const minMs = Date.UTC(minY, 0, 1);
    const maxMs = Date.UTC(maxY, 11, 31);

    const xOf = ms => pad.l + ((ms - minMs) / (maxMs - minMs)) * pw;
    const yBen = v => pad.t + ((1.95 - v) / 3.35) * ph; // range [-1.4, 1.95]
    const yMac = v => pad.t + ((2.4 - v) / 4.8) * ph;   // range [-2.4, 2.4]

    // Grid Y
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    const yTicks = [
      { v: 1.55, lbl: 'A · Паника' },
      { v: 1.0, lbl: 'B · Пик' },
      { v: 0, lbl: '0' },
      { v: -1.0, lbl: 'C · Дно' }
    ];
    yTicks.forEach(t => {
      const y = yBen(t.v);
      ctx.strokeStyle = t.v === 0 ? C.zero : C.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillStyle = C.axis;
      ctx.textAlign = 'right';
      ctx.fillText(t.lbl, pad.l - 7, y + 4);
    });

    // Right axis ticks (Macro sigma)
    const showMacro = $('cc-chk-macro').checked;
    if (showMacro) {
      [-2, -1, 0, 1, 2].forEach(s => {
        const y = yMac(s);
        ctx.fillStyle = 'rgba(125,211,252,0.75)';
        ctx.textAlign = 'left';
        ctx.fillText((s > 0 ? '+' : '') + s + 'σ', w - pad.r + 6, y + 4);
      });
    }

    // Grid X (years)
    const span = maxY - minY;
    const step = span > 120 ? 20 : (span > 50 ? 10 : 5);
    const firstYr = Math.ceil(minY / step) * step;
    for (let yr = firstYr; yr <= maxY; yr += step) {
      const x = xOf(Date.UTC(yr, 0, 1));
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, h - pad.b); ctx.stroke();
      ctx.fillStyle = C.axis;
      ctx.textAlign = 'center';
      ctx.fillText(String(yr), x, h - 12);
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(pad.l, pad.t, pw, ph); ctx.clip();

    // Macro overlay
    const m = DATA.macro;
    if (showMacro) {
      const splitMs = isoToMs(m.split);
      ctx.lineWidth = 1.7;
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < m.dates.length; i++) {
        const ms = isoToMs(m.dates[i]);
        if (ms > splitMs) break;
        const x = xOf(ms), y = yMac(m.index[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
      ctx.beginPath();
      started = false;
      for (let i = 0; i < m.dates.length; i++) {
        const ms = isoToMs(m.dates[i]);
        if (ms < splitMs) continue;
        const x = xOf(ms), y = yMac(m.index[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Benner Row A dashed line
    const b = DATA.benner;
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = 'rgba(230,101,112,0.5)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    b.rowA.forEach((yr, i) => {
      const x = xOf(Date.UTC(yr, 6, 1)), y = yBen(1.55);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Benner Zig-Zag B <-> C
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    b.zzYears.forEach((yr, i) => {
      const x = xOf(Date.UTC(yr, 6, 1)), y = yBen(b.zzVals[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Markers & labels (with anti-overlap spacing)
    const showLabels = $('cc-chk-labels').checked;
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    let lastTopX = -999, lastBotX = -999;
    b.zzYears.forEach((yr, i) => {
      const ms = Date.UTC(yr, 6, 1);
      if (ms < minMs || ms > maxMs) return;
      const x = xOf(ms), v = b.zzVals[i], y = yBen(v);
      ctx.fillStyle = v > 1.2 ? C.red : (v > 0 ? C.gold : C.green);
      ctx.beginPath(); ctx.arc(x, y, v > 1.2 ? 4.5 : 3.8, 0, Math.PI * 2); ctx.fill();
      if (showLabels) {
        const isTop = v > 0;
        const prevX = isTop ? lastTopX : lastBotX;
        if (x - prevX >= 34 && x > pad.l + 14 && x < w - pad.r - 14) {
          ctx.fillStyle = '#cdd5e0';
          ctx.textAlign = 'center';
          ctx.fillText(String(yr), x, isTop ? y - 8 : y + 14);
          if (isTop) lastTopX = x; else lastBotX = x;
        }
      }
    });

    // Row A diamonds
    let lastAX = -999;
    b.rowA.forEach(yr => {
      const ms = Date.UTC(yr, 6, 1);
      if (ms < minMs || ms > maxMs) return;
      const x = xOf(ms), y = yBen(1.55);
      ctx.fillStyle = C.red;
      ctx.beginPath();
      ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y);
      ctx.closePath(); ctx.fill();
      if (showLabels && x - lastAX >= 34 && x > pad.l + 14 && x < w - pad.r - 14) {
        ctx.fillStyle = '#fca5a5';
        ctx.textAlign = 'center';
        ctx.fillText(String(yr), x, y - 9);
        lastAX = x;
      }
    });

    // NOW 2026 vertical line
    const nowX = xOf(Date.UTC(2026, 11, 21));
    if (nowX >= pad.l && nowX <= w - pad.r) {
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = C.green;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(nowX, pad.t); ctx.lineTo(nowX, h - pad.b); ctx.stroke();
      ctx.setLineDash([]);
      const lblW = 94;
      const flipLeft = nowX + lblW + 8 > w - pad.r;
      const bx = flipLeft ? nowX - lblW - 5 : nowX + 5;
      ctx.fillStyle = 'rgba(11,14,20,0.92)';
      ctx.fillRect(bx, pad.t + 4, lblW, 18);
      ctx.fillStyle = C.green;
      ctx.textAlign = 'left';
      ctx.fillText('СЕЙЧАС · 2026', bx + 5, pad.t + 16);
    }

    // Hover crosshair
    if (hoverX != null && hoverX >= pad.l && hoverX <= w - pad.r) {
      ctx.strokeStyle = 'rgba(223,194,140,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(hoverX, pad.t); ctx.lineTo(hoverX, h - pad.b); ctx.stroke();

      const ms = minMs + ((hoverX - pad.l) / pw) * (maxMs - minMs);
      const yrFloat = new Date(ms).getUTCFullYear();
      let nearIdx = 0, bestDist = Infinity;
      b.zzYears.forEach((y, i) => {
        const d = Math.abs(y - yrFloat);
        if (d < bestDist) { bestDist = d; nearIdx = i; }
      });
      const lines = [`Год: ${yrFloat}`];
      if (bestDist <= 3) lines.push(`Беннер: ${b.zzLabels[nearIdx]}`);
      if (showMacro) {
        const iso = new Date(ms).toISOString().slice(0, 7) + '-01';
        const mi = m.dates.indexOf(iso);
        if (mi >= 0) lines.push(`Макроиндекс THS: ${m.index[mi].toFixed(2)}σ`);
      }
      tip.hidden = false;
      tip.textContent = lines.join('\n');
      tip.style.left = Math.min(w - 220, Math.max(10, hoverX + 12)) + 'px';
      tip.style.top = (pad.t + 12) + 'px';
    } else {
      tip.hidden = true;
    }

    ctx.restore();
  }

  // ---------------- CHART 2: US CRISIS INDICATORS ----------------
  function drawCrisis(hoverX) {
    if (!DATA) return;
    const canvas = $('cc-crisis-canvas');
    const tip = $('cc-crisis-tip');
    const { ctx, w, h } = setupCanvas(canvas, 240);
    const m = DATA.macro;

    const lastTdsp = m.tdsp.v[m.tdsp.v.length - 1];
    const lastTdspD = m.tdsp.d[m.tdsp.d.length - 1];
    const lastSpread = m.spread.v[m.spread.v.length - 1];
    $('cc-kpi-tdsp').textContent = `TDSP: ${lastTdsp.toFixed(2)}%`;
    $('cc-kpi-spread').textContent = `на ${lastTdspD} · 10Y–2Y: ${lastSpread.toFixed(2)}%`;

    const pad = { l: 48, r: 44, t: 18, b: 30 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;
    const minMs = Date.UTC(2000, 0, 1);
    const maxMs = Date.UTC(2027, 2, 1);

    const xOf = ms => pad.l + ((ms - minMs) / (maxMs - minMs)) * pw;
    const yTdsp = v => pad.t + ((17 - v) / 10) * ph;     // 7%..17%
    const ySp = v => pad.t + ((3.5 - v) / 5.5) * ph;     // -2%..3.5%

    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    [8, 10, 12, 14, 16].forEach(v => {
      const y = yTdsp(v);
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillStyle = C.gold;
      ctx.textAlign = 'right';
      ctx.fillText(v + '%', pad.l - 6, y + 4);
    });
    [-1, 0, 1, 2, 3].forEach(v => {
      const y = ySp(v);
      ctx.fillStyle = C.green;
      ctx.textAlign = 'left';
      ctx.fillText(v + '%', w - pad.r + 6, y + 4);
    });
    for (let yr = 2000; yr <= 2025; yr += 5) {
      const x = xOf(Date.UTC(yr, 0, 1));
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, h - pad.b); ctx.stroke();
      ctx.fillStyle = C.axis;
      ctx.textAlign = 'center';
      ctx.fillText(String(yr), x, h - 10);
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(pad.l, pad.t, pw, ph); ctx.clip();

    // Zero line for spread
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(230,101,112,0.35)';
    ctx.beginPath(); ctx.moveTo(pad.l, ySp(0)); ctx.lineTo(w - pad.r, ySp(0)); ctx.stroke();
    ctx.setLineDash([]);

    // Spread 10Y-2Y
    ctx.strokeStyle = C.green;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    m.spread.d.forEach((d, i) => {
      const x = xOf(isoToMs(d)), y = ySp(m.spread.v[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // TDSP
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    m.tdsp.d.forEach((d, i) => {
      const x = xOf(isoToMs(d)), y = yTdsp(m.tdsp.v[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    if (hoverX != null && hoverX >= pad.l && hoverX <= w - pad.r) {
      ctx.strokeStyle = 'rgba(223,194,140,0.45)';
      ctx.beginPath(); ctx.moveTo(hoverX, pad.t); ctx.lineTo(hoverX, h - pad.b); ctx.stroke();
      const ms = minMs + ((hoverX - pad.l) / pw) * (maxMs - minMs);
      const iso = new Date(ms).toISOString().slice(0, 10);
      const findNear = (arrD, arrV) => {
        let best = 0;
        for (let i = 0; i < arrD.length; i++) if (arrD[i] <= iso) best = i;
        return arrV[best];
      };
      tip.hidden = false;
      tip.textContent = `${iso.slice(0, 7)}\nTDSP: ${findNear(m.tdsp.d, m.tdsp.v).toFixed(2)}%\n10Y–2Y: ${findNear(m.spread.d, m.spread.v).toFixed(2)}%`;
      tip.style.left = Math.min(w - 190, Math.max(10, hoverX + 12)) + 'px';
      tip.style.top = (pad.t + 8) + 'px';
    } else {
      tip.hidden = true;
    }
    ctx.restore();
  }

  // ---------------- CHART 3: 3-PANEL BTC / ASSET ANALYZER ----------------
  function computeBtcModel() {
    if (!activeAsset) return null;
    const allD = activeAsset.dates;
    const allC = activeAsset.closes;
    const stepDays = activeAsset.stepDays;
    const isWeekly = stepDays >= 6;
    const unitLabel = isWeekly ? 'нед.' : 'дн.';

    const cutVal = $('cc-cut').value || allD[allD.length - 1];
    let cutIdx = allD.findIndex(d => d >= cutVal);
    if (cutIdx < 0) cutIdx = allD.length - 1;
    if (allD[cutIdx] > cutVal && cutIdx > 0) cutIdx--;

    const reqN = parseInt($('cc-win').value, 10);
    const mode = $('cc-mode').value;
    const detMode = $('cc-detrend').value;
    const horizon = isWeekly ? 104 : 240;

    const startIdx = Math.max(0, cutIdx - reqN + 1);
    const winD = allD.slice(startIdx, cutIdx + 1);
    const winC = allC.slice(startIdx, cutIdx + 1);
    const n = winC.length;

    const afterD = allD.slice(cutIdx + 1, Math.min(allD.length, cutIdx + 1 + horizon));
    const afterC = allC.slice(cutIdx + 1, Math.min(allC.length, cutIdx + 1 + horizon));

    const x = detrendLog(winC, detMode);
    let meanX = 0;
    for (let i = 0; i < n; i++) meanX += x[i];
    meanX /= n;
    let varX = 0;
    for (let i = 0; i < n; i++) varX += (x[i] - meanX) ** 2;
    const stdX = Math.sqrt(varX / n) || 1;
    const xn = x.map(v => (v - meanX) / stdX);

    let rho = 0;
    for (let i = 0; i < n - 1; i++) rho += xn[i] * xn[i + 1];
    rho /= Math.max(1, n - 1);
    rho = Math.max(-0.99, Math.min(0.995, rho));

    const chi95 = -Math.log(0.05);
    const maxPeriod = Math.min(isWeekly ? 300 : 250, Math.floor(n / 2.5));
    const periodsGrid = [], powers = [], thresh = [];
    for (let p = 20; p <= maxPeriod; p += 0.5) {
      const w = (2 * Math.PI) / p;
      let re = 0, im = 0;
      for (let t = 0; t < n; t++) {
        const ang = w * t;
        re += xn[t] * Math.cos(ang);
        im += xn[t] * Math.sin(ang);
      }
      const pwr = (re * re + im * im) / n;
      const pred = (1 - rho * rho) / (1 + rho * rho - 2 * rho * Math.cos(w));
      periodsGrid.push(p); powers.push(pwr); thresh.push(pred * chi95);
    }

    const sigPeaks = [], allPeaks = [];
    for (let i = 1; i < periodsGrid.length - 1; i++) {
      if (powers[i] > powers[i - 1] && powers[i] >= powers[i + 1]) {
        const item = { p: periodsGrid[i], pwr: powers[i], th: thresh[i] };
        allPeaks.push(item);
        if (powers[i] > thresh[i]) sigPeaks.push(item);
      }
    }
    sigPeaks.sort((a, b) => b.pwr - a.pwr);
    allPeaks.sort((a, b) => b.pwr - a.pwr);

    let chosen = [];
    if (mode === 'fixed163_149') chosen = [163, 149];
    else if (mode === 'fixed163') chosen = [163];
    else {
      const cnt = mode === 'top1' ? 1 : (mode === 'top3' ? 3 : 2);
      const pool = sigPeaks.length ? sigPeaks : allPeaks;
      for (const pk of pool) {
        if (chosen.every(c => Math.abs(1 / pk.p - 1 / c) > 1 / n)) chosen.push(pk.p);
        if (chosen.length === cnt) break;
      }
      if (!chosen.length && allPeaks.length) chosen = [allPeaks[0].p];
    }

    const wave = fitHarmonics(x, chosen, horizon);
    const fullDates = winD.slice();
    const lastDate = winD[winD.length - 1];
    for (let h = 1; h <= horizon; h++) fullDates.push(addDaysISO(lastDate, h * stepDays));

    const troughs = [], peaks = [];
    for (let i = Math.max(1, n - 14); i < wave.length - 1; i++) {
      if (wave[i] < wave[i - 1] && wave[i] <= wave[i + 1]) troughs.push({ i, d: fullDates[i], v: wave[i] });
      else if (wave[i] > wave[i - 1] && wave[i] >= wave[i + 1]) peaks.push({ i, d: fullDates[i], v: wave[i] });
    }

    // Update KPIs
    $('cc-kpi-btc-date').textContent = `${activeAsset.name} · ${lastDate}`;
    $('cc-kpi-btc-price').textContent = `Закрытие: ${fmtPrice(winC[n - 1])} · N=${n}`;
    $('cc-kpi-btc-per').textContent = chosen.map(p => `${p} ${unitLabel}`).join(' + ');
    $('cc-kpi-btc-ar1').textContent = `AR(1) ρ = ${rho.toFixed(4)} · Значимых пиков: ${sigPeaks.length}`;
    const nearCut = addDaysISO(lastDate, -10 * stepDays);
    const nt = troughs.find(t => t.d >= nearCut);
    const np = peaks.find(p => p.d >= lastDate);
    $('cc-kpi-btc-trough').textContent = nt ? nt.d : '—';
    $('cc-kpi-btc-peak').textContent = np ? np.d : '—';

    return {
      winD, winC, afterD, afterC, x, wave, fullDates, lastDate, n,
      periodsGrid, powers, thresh, sigPeaks, chosen, troughs, peaks,
      maxPeriod, unitLabel, isWeekly
    };
  }

  function drawBtc(hoverX, hoverY) {
    const M = lastBtcModel || computeBtcModel();
    if (!M) return;
    lastBtcModel = M;

    const canvas = $('cc-btc-canvas');
    const tip = $('cc-btc-tip');
    const totalH = wMobile() ? 660 : 740;
    const { ctx, w, h } = setupCanvas(canvas, totalH);

    const padL = 62, padR = 20;
    const pw = w - padL - padR;

    const p1 = { t: 26, b: Math.floor(h * 0.30) };
    const p2 = { t: p1.b + 38, b: Math.floor(h * 0.63) };
    const p3 = { t: p2.b + 42, b: h - 34 };

    const totalBars = M.fullDates.length;
    const xBar = i => padL + (i / (totalBars - 1)) * pw;

    // ---- PANEL 1: PRICE ----
    const allP = M.winC.concat(M.afterC);
    const minP = Math.min(...allP) * 0.96, maxP = Math.max(...allP) * 1.04;
    const yP = v => p1.t + ((maxP - v) / (maxP - minP || 1)) * (p1.b - p1.t);

    drawPanelFrame(ctx, w, padL, padR, p1, activeAsset.name, minP, maxP, v => fmtPrice(v));
    drawTimeTicks(ctx, M.fullDates, xBar, p1.t, p1.b, false);

    ctx.save();
    ctx.beginPath(); ctx.rect(padL, p1.t, pw, p1.b - p1.t); ctx.clip();
    ctx.strokeStyle = C.green;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    M.winC.forEach((v, i) => { const x = xBar(i), y = yP(v); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.stroke();

    if (M.afterC.length) {
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = C.faded;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(xBar(M.n - 1), yP(M.winC[M.n - 1]));
      M.afterC.forEach((v, j) => ctx.lineTo(xBar(M.n + j), yP(v)));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    drawCutoff(ctx, xBar(M.n - 1), p1.t, p1.b, M.lastDate);
    ctx.restore();

    // ---- PANEL 2: DETREND + WAVE ----
    const allW = M.x.concat(M.wave);
    const maxAbs = Math.max(0.05, ...allW.map(Math.abs)) * 1.15;
    const yW = v => p2.t + ((maxAbs - v) / (2 * maxAbs)) * (p2.b - p2.t);

    drawPanelFrame(ctx, w, padL, padR, p2, 'Детренд (ln) + Волна', -maxAbs, maxAbs, v => v.toFixed(2));
    drawTimeTicks(ctx, M.fullDates, xBar, p2.t, p2.b, true);

    ctx.save();
    ctx.beginPath(); ctx.rect(padL, p2.t, pw, p2.b - p2.t); ctx.clip();
    ctx.strokeStyle = C.zero;
    ctx.beginPath(); ctx.moveTo(padL, yW(0)); ctx.lineTo(w - padR, yW(0)); ctx.stroke();

    ctx.strokeStyle = C.muted;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    M.x.forEach((v, i) => { const x = xBar(i), y = yW(v); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.stroke();

    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    M.wave.forEach((v, i) => { const x = xBar(i), y = yW(v); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.stroke();

    // Troughs (green ▲) & Peaks (red ▼)
    M.troughs.forEach(t => {
      const x = xBar(t.i), y = yW(t.v);
      ctx.fillStyle = C.green;
      ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x - 5.5, y + 4); ctx.lineTo(x + 5.5, y + 4); ctx.closePath(); ctx.fill();
    });
    M.peaks.forEach(p => {
      const x = xBar(p.i), y = yW(p.v);
      ctx.fillStyle = C.red;
      ctx.beginPath(); ctx.moveTo(x, y + 6); ctx.lineTo(x - 5.5, y - 4); ctx.lineTo(x + 5.5, y - 4); ctx.closePath(); ctx.fill();
    });

    drawCutoff(ctx, xBar(M.n - 1), p2.t, p2.b, '');
    ctx.restore();

    // ---- PANEL 3: SPECTRUM + AR(1) 95% ----
    const maxS = Math.max(5, ...M.powers, ...M.thresh) * 1.08;
    const xPer = p => padL + ((p - 20) / (M.maxPeriod - 20)) * pw;
    const yS = v => p3.t + ((maxS - v) / maxS) * (p3.b - p3.t);

    drawPanelFrame(ctx, w, padL, padR, p3, `Спектр · Порог AR(1) 95% (${M.unitLabel})`, 0, maxS, v => v.toFixed(0));

    // Period ticks
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    const pStep = M.maxPeriod > 260 ? 50 : 30;
    for (let p = 20; p <= M.maxPeriod; p += pStep) {
      const x = xPer(p);
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(x, p3.t); ctx.lineTo(x, p3.b); ctx.stroke();
      ctx.fillStyle = C.axis;
      ctx.textAlign = 'center';
      ctx.fillText(String(p), x, p3.b + 16);
    }
    ctx.fillStyle = C.axis;
    ctx.textAlign = 'center';
    ctx.fillText(`Период (${M.isWeekly ? 'недель' : 'баров / дней'})`, padL + pw / 2, h - 4);

    ctx.save();
    ctx.beginPath(); ctx.rect(padL, p3.t, pw, p3.b - p3.t); ctx.clip();

    // Selected periods vertical guides
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = C.goldSoft;
    ctx.lineWidth = 1.3;
    M.chosen.forEach(p => {
      const x = xPer(p);
      ctx.beginPath(); ctx.moveTo(x, p3.t); ctx.lineTo(x, p3.b); ctx.stroke();
    });
    ctx.setLineDash([]);

    // Spectrum curve
    ctx.strokeStyle = C.green;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    M.periodsGrid.forEach((p, i) => {
      const x = xPer(p), y = yS(M.powers[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // AR(1) 95% threshold curve
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    M.periodsGrid.forEach((p, i) => {
      const x = xPer(p), y = yS(M.thresh[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Significant peaks diamonds
    M.sigPeaks.forEach(s => {
      const x = xPer(s.p), y = yS(s.pwr);
      ctx.fillStyle = C.gold;
      ctx.beginPath();
      ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y);
      ctx.closePath(); ctx.fill();
    });
    ctx.restore();

    // Hover crosshair & tooltip
    if (hoverX != null && hoverY != null && hoverX >= padL && hoverX <= w - padR) {
      if (hoverY >= p3.t && hoverY <= p3.b) {
        const per = 20 + ((hoverX - padL) / pw) * (M.maxPeriod - 20);
        const idx = Math.max(0, Math.min(M.periodsGrid.length - 1, Math.round((per - 20) * 2)));
        ctx.strokeStyle = C.goldSoft;
        ctx.beginPath(); ctx.moveTo(hoverX, p3.t); ctx.lineTo(hoverX, p3.b); ctx.stroke();
        const pwr = M.powers[idx], th = M.thresh[idx];
        tip.hidden = false;
        tip.textContent = `Период: ${M.periodsGrid[idx]} ${M.unitLabel}\nСпектр: ${pwr.toFixed(2)}\nПорог AR(1) 95%: ${th.toFixed(2)}${pwr > th ? '\n★ Значимый пик' : ''}`;
        tip.style.left = Math.min(w - 210, Math.max(10, hoverX + 12)) + 'px';
        tip.style.top = (p3.t + 8) + 'px';
      } else if (hoverY >= p1.t && hoverY <= p2.b) {
        const idx = Math.max(0, Math.min(totalBars - 1, Math.round(((hoverX - padL) / pw) * (totalBars - 1))));
        ctx.strokeStyle = C.goldSoft;
        ctx.beginPath();
        ctx.moveTo(hoverX, p1.t); ctx.lineTo(hoverX, p1.b);
        ctx.moveTo(hoverX, p2.t); ctx.lineTo(hoverX, p2.b);
        ctx.stroke();
        const lines = [`Дата: ${M.fullDates[idx]}`];
        if (idx < M.n) {
          lines.push(`Цена: ${fmtPrice(M.winC[idx])}`);
          lines.push(`Детренд: ${M.x[idx].toFixed(4)}`);
        } else if (idx - M.n < M.afterC.length) {
          lines.push(`Факт после среза: ${fmtPrice(M.afterC[idx - M.n])}`);
        }
        lines.push(`Волна: ${M.wave[idx].toFixed(4)}`);
        tip.hidden = false;
        tip.textContent = lines.join('\n');
        tip.style.left = Math.min(w - 220, Math.max(10, hoverX + 12)) + 'px';
        tip.style.top = (hoverY < p2.t ? p1.t + 8 : p2.t + 8) + 'px';
      } else {
        tip.hidden = true;
      }
    } else {
      tip.hidden = true;
    }
  }

  function drawPanelFrame(ctx, w, padL, padR, box, title, minV, maxV, fmt) {
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = C.gold;
    ctx.textAlign = 'left';
    ctx.fillText(title, padL, box.t - 8);

    ctx.font = '500 10px "IBM Plex Mono", monospace';
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const val = maxV - f * (maxV - minV);
      const y = box.t + f * (box.b - box.t);
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.fillStyle = C.axis;
      ctx.textAlign = 'right';
      ctx.fillText(fmt(val), padL - 7, y + 3.5);
    }
  }

  function drawTimeTicks(ctx, dates, xBar, top, bottom, showLabels) {
    const n = dates.length;
    const count = wMobile() ? 4 : 6;
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    for (let k = 0; k <= count; k++) {
      const i = Math.min(n - 1, Math.round((k / count) * (n - 1)));
      const x = xBar(i);
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
      if (showLabels) {
        ctx.fillStyle = C.axis;
        ctx.textAlign = 'center';
        ctx.fillText(dates[i].slice(0, 7), x, bottom + 15);
      }
    }
  }

  function drawCutoff(ctx, x, top, bottom, label) {
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
    ctx.setLineDash([]);
    if (label) {
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = C.gold;
      ctx.textAlign = 'right';
      ctx.fillText('Срез ' + label, x - 5, top + 12);
    }
  }

  function wMobile() { return window.innerWidth < 640; }

  function bindHover(canvas, drawFn) {
    const move = ev => {
      const rect = canvas.getBoundingClientRect();
      const pt = ev.touches ? ev.touches[0] : ev;
      drawFn(pt.clientX - rect.left, pt.clientY - rect.top);
    };
    const leave = () => drawFn(null, null);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('touchmove', move, { passive: true });
    canvas.addEventListener('mouseleave', leave);
    canvas.addEventListener('touchend', leave);
  }

  // ---------------- CONTROLS & DATA LOADING ----------------
  function setStatus(msg, cls) {
    const el = $('cc-status');
    el.textContent = msg;
    el.className = 'cc-status' + (cls ? ' ' + cls : '');
  }

  function syncCutBounds() {
    const ds = activeAsset.dates;
    const minIdx = Math.min(ds.length - 1, Math.min(200, Math.floor(ds.length / 2)));
    const inp = $('cc-cut');
    inp.min = ds[minIdx];
    inp.max = ds[ds.length - 1];
    inp.value = ds[ds.length - 1];
  }

  function recalcAndDrawBtc() {
    lastBtcModel = computeBtcModel();
    drawBtc(null, null);
  }

  async function loadLiveBinance(symbol, btn) {
    const prev = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Загрузка…';
    setStatus(`Запрос последних 1000 закрытых свечей ${symbol} с Binance…`, '');
    try {
      const res = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1d&limit=1000`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const rows = await res.json();
      const todayISO = new Date().toISOString().slice(0, 10);
      const dates = [], closes = [];
      for (const r of rows) {
        const iso = new Date(r[0]).toISOString().slice(0, 10);
        if (iso >= todayISO) continue;
        dates.push(iso); closes.push(parseFloat(r[4]));
      }
      if (dates.length < 100) throw new Error('Недостаточно свечей');
      activeAsset = { name: `${symbol} (Live D1)`, stepDays: 1, dates, closes };
      syncCutBounds();
      recalcAndDrawBtc();
      setStatus(`Обновлено: ${dates.length} закрытых свечей ${symbol} (до ${dates[dates.length - 1]} UTC).`, 'ok');
    } catch (err) {
      setStatus(`Не удалось загрузить ${symbol} (${err.message}). Оставлен встроенный архив.`, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
  }

  function bindEvents() {
    root.querySelectorAll('.cc-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.ccTab;
        root.querySelectorAll('.cc-tab').forEach(b => b.classList.toggle('on', b === btn));
        root.querySelectorAll('.cc-pane').forEach(p => p.classList.toggle('on', p.id === 'cc-pane-' + activeTab));
        if (activeTab === 'btc') recalcAndDrawBtc();
        else { drawMacro(null); drawCrisis(null); }
      });
    });

    $('cc-chk-labels').addEventListener('change', () => drawMacro(null));
    $('cc-chk-macro').addEventListener('change', () => drawMacro(null));
    root.querySelectorAll('[data-cc-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        macroRange = btn.dataset.ccRange;
        root.querySelectorAll('[data-cc-range]').forEach(b => b.classList.toggle('on', b === btn));
        drawMacro(null);
      });
    });

    $('cc-live-btc').addEventListener('click', e => loadLiveBinance('BTCUSDT', e.currentTarget));
    $('cc-live-eth').addEventListener('click', e => loadLiveBinance('ETHUSDT', e.currentTarget));
    $('cc-reset-btc').addEventListener('click', () => {
      activeAsset = { name: 'BTC/USD (D1)', stepDays: 1, dates: DATA.btc.dates.slice(), closes: DATA.btc.closes.slice() };
      syncCutBounds();
      recalcAndDrawBtc();
      setStatus('Встроенный архив BTC/USD (D1, 2015–2026).', 'ok');
    });

    $('cc-csv').addEventListener('change', async e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const map = new Map();
        text.trim().split(/\r?\n/).forEach(line => {
          const p = line.split(/[;,]/).map(s => s.trim().replace(/^"|"$/g, ''));
          if (p.length < 2) return;
          const d = p[0].slice(0, 10), v = parseFloat(p[1]);
          if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(v) && v > 0) map.set(d, v);
        });
        const dates = Array.from(map.keys()).sort();
        if (dates.length < 120) throw new Error('Нужно минимум 120 строк формата YYYY-MM-DD,close');
        const closes = dates.map(d => map.get(d));
        const gaps = [];
        for (let i = 1; i < Math.min(dates.length, 60); i++) {
          const dt = (isoToMs(dates[i]) - isoToMs(dates[i - 1])) / 86400000;
          if (dt > 0) gaps.push(dt);
        }
        gaps.sort((a, b) => a - b);
        const stepDays = (gaps[Math.floor(gaps.length / 2)] || 1) >= 5 ? 7 : 1;
        const label = file.name.replace(/\.csv$/i, '').toUpperCase();
        activeAsset = { name: `${label} (${stepDays === 7 ? 'W1' : 'D1'})`, stepDays, dates, closes };
        syncCutBounds();
        recalcAndDrawBtc();
        setStatus(`Загружен CSV ${file.name}: ${dates.length} баров (${stepDays === 7 ? 'W1, спектр до 300 нед.' : 'D1'}). Обработано локально.`, 'ok');
      } catch (err) {
        setStatus(`Ошибка CSV: ${err.message}`, 'err');
      }
      e.target.value = '';
    });

    $('cc-cut').addEventListener('change', () => {
      root.querySelectorAll('[data-cc-cut]').forEach(b => b.classList.remove('on'));
      recalcAndDrawBtc();
    });
    root.querySelectorAll('[data-cc-cut]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.ccCut === 'latest' ? activeAsset.dates[activeAsset.dates.length - 1] : btn.dataset.ccCut;
        $('cc-cut').value = val;
        root.querySelectorAll('[data-cc-cut]').forEach(b => b.classList.toggle('on', b === btn));
        recalcAndDrawBtc();
      });
    });

    ['cc-win', 'cc-mode', 'cc-detrend'].forEach(id => $(id).addEventListener('change', recalcAndDrawBtc));

    bindHover($('cc-macro-canvas'), x => drawMacro(x));
    bindHover($('cc-crisis-canvas'), x => drawCrisis(x));
    bindHover($('cc-btc-canvas'), (x, y) => drawBtc(x, y));

    let rTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(rTimer);
      rTimer = setTimeout(() => {
        if (activeTab === 'btc') drawBtc(null, null);
        else { drawMacro(null); drawCrisis(null); }
      }, 120);
    });
  }

  async function init() {
    try {
      let res = await fetch('data/cycle-compass-r3.json');
      if (!res.ok) res = await fetch('https://raw.githubusercontent.com/chibisov201079-oss/TheHarmonySystems/main/data/cycle-compass-r3.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      DATA = await res.json();
      activeAsset = { name: 'BTC/USD (D1)', stepDays: 1, dates: DATA.btc.dates.slice(), closes: DATA.btc.closes.slice() };
      syncCutBounds();
      bindEvents();
      drawMacro(null);
      drawCrisis(null);
    } catch (err) {
      setStatus('Не удалось загрузить данные Cycle Compass (' + err.message + ').', 'err');
    }
  }

  init();
})();
