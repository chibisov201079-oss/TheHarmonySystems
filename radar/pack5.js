'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const api = window.__THS_RADAR__;
  const optionsBox = byId('options');
  const chartBox = byId('chart');
  if (!api || !chartBox) return;

  const { chart, series, getState } = api;
  const FLAT_KEY = 'ths_p5_flat_on';
  const SNAP_KEY = 'ths_p5_clean_snapshot_v1';

  // Ensure #chart is the positioning container for overlays
  if (getComputedStyle(chartBox).position === 'static') {
    chartBox.style.position = 'relative';
  }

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

  // 3. Flat / consolidation box detector overlay inside #chart (#thsP5Flat)
  const svgNS = 'http://www.w3.org/2000/svg';
  const flatSvg = document.createElementNS(svgNS, 'svg');
  flatSvg.setAttribute('class', 'ths-p5-flat-svg');
  chartBox.append(flatSvg);

  function detectFlatBox(bars) {
    if (!bars || bars.length < 16) return null;
    const closed = bars.slice(0, -1);
    const n = closed.length;

    let atrSum = 0;
    const atrStart = Math.max(1, n - 20);
    for (let i = atrStart; i < n; i++) {
      const tr = Math.max(
        closed[i].high - closed[i].low,
        Math.abs(closed[i].high - closed[i - 1].close),
        Math.abs(closed[i].low - closed[i - 1].close)
      );
      atrSum += tr;
    }
    const atr = atrSum / Math.max(1, n - atrStart);

    // First look for active flat ending at latest bar; if price just broke out, find the most recent flat within last 35 bars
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

  let flatRaf = 0;
  function renderFlat() {
    flatRaf = 0;
    while (flatSvg.firstChild) flatSvg.removeChild(flatSvg.firstChild);
    if (!flatCb || !flatCb.checked) return;
    const st = getState ? getState() : null;
    if (!st || !st.bars || st.bars.length < 16) return;
    const box = detectFlatBox(st.bars);
    if (!box) return;

    const x1 = chart.timeScale().timeToCoordinate(box.startTime);
    const x2 = chart.timeScale().timeToCoordinate(box.endTime);
    const yTop = series.priceToCoordinate(box.hi);
    const yBot = series.priceToCoordinate(box.lo);
    if ([x1, x2, yTop, yBot].some((v) => v == null || !Number.isFinite(v))) return;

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
    flatSvg.append(rect);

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
    flatSvg.append(pill);

    const txt = document.createElementNS(svgNS, 'text');
    txt.setAttribute('x', (left + 10).toFixed(1));
    txt.setAttribute('y', (pillY + 14).toFixed(1));
    txt.setAttribute('fill', '#e0f2fe');
    txt.setAttribute('font-size', '11.5');
    txt.setAttribute('font-weight', '700');
    txt.setAttribute('font-family', 'Inter, system-ui, sans-serif');
    txt.textContent = label;
    flatSvg.append(txt);
  }

  function scheduleFlat() {
    if (!flatRaf) flatRaf = requestAnimationFrame(() => {
      renderFlat();
      updateCountdownAndWatermark();
    });
  }

  if (flatCb) {
    flatCb.addEventListener('change', () => {
      try { localStorage.setItem(FLAT_KEY, flatCb.checked ? '1' : '0'); } catch {}
      scheduleFlat();
    });
  }

  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleFlat); } catch {}
  window.addEventListener('resize', scheduleFlat);
  setInterval(scheduleFlat, 2000);

  // 4. Add "Чистый график" & "Вернуть" buttons into ui2 layers panel after ui2 initializes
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
      scheduleFlat();
    });

    btnRestore.addEventListener('click', () => {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(SNAP_KEY) || 'null'); } catch {}
      if (!Array.isArray(saved) || !saved.length) return;
      const set = new Set(saved);
      const cbs = Array.from(optionsBox.querySelectorAll('input[type="checkbox"]'));
      cbs.forEach((c) => setChecked(c, set.has(c.id)));
      scheduleFlat();
    });

    bar.append(btnClean, btnRestore);
    searchInp.before(bar);
  }

  setTimeout(() => {
    mountCleanChartButtons();
    scheduleFlat();
  }, 150);
  setTimeout(mountCleanChartButtons, 600);
})();