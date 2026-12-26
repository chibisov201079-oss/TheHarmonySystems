'use strict';
(() => {
  const byId = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (v !== null && v !== undefined) node.setAttribute(k, String(v));
    }
    for (const c of children) if (c != null) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
    return node;
  };
  const svgEl = (tag, attrs = {}, children = []) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== null && v !== undefined) node.setAttribute(k, String(v));
    }
    for (const c of children) if (c != null) node.append(c);
    return node;
  };

  const api = window.__THS_RADAR__;
  const aside = document.querySelector('#terminal aside');
  const plot = document.querySelector('#terminal .plot');
  const optionsBox = byId('options');
  const chartBox = byId('chart');
  if (!api || !aside || !plot || !chartBox) return;

  const { chart, series, getState, fmt } = api;

  const fmtPx = (n) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1000) return fmt(Math.round(v));
    if (a >= 10) return fmt(Number(v.toFixed(2)));
    if (a >= 0.1) return fmt(Number(v.toFixed(4)));
    return fmt(Number(v.toPrecision(4)));
  };
  const toBinanceSym = (coin) => {
    const c = String(coin || 'BTC');
    return (c.startsWith('k') ? '1000' + c.slice(1) : c).toUpperCase() + 'USDT';
  };
  const fmtMoney = (n) => {
    const a = Math.abs(n);
    const sign = n < 0 ? '−' : '';
    if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)} млрд`;
    if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)} млн`;
    if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)} тыс`;
    return `${sign}$${a.toFixed(0)}`;
  };
  const percentile = (sorted, p) => {
    if (!sorted.length) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
    return sorted[idx];
  };
  const beep = () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {}
  };
  const showToast = (msg) => {
    const t = el('div', { class: 'ths-p4-toast', role: 'status', text: msg });
    document.body.append(t);
    setTimeout(() => t.remove(), 5500);
  };

  // =========================================================
  // 1. FOCUS MODE (±1% / ±2% / ±3% / ±5%) + SMART LEVEL + ALERT
  // =========================================================
  let focusPct = 0;
  let focusLines = [];
  let pickingSmart = false;
  let smartLevels = {}; // per coin: { price, touches, alertOn, lastSide, fired }
  let smartLineObj = null;

  const focusBtns = [1, 2, 3, 5].map((pct) => {
    const b = el('button', { type: 'button', class: 'ths-p4-chip blue', 'aria-pressed': 'false', text: `±${pct}%` });
    b.addEventListener('click', () => {
      focusPct = focusPct === pct ? 0 : pct;
      focusBtns.forEach((x, idx) => x.setAttribute('aria-pressed', String([1, 2, 3, 5][idx] === focusPct)));
      drawFocusLines();
    });
    return b;
  });

  const smartBtn = el('button', {
    type: 'button',
    class: 'ths-p4-chip',
    'aria-pressed': 'false',
    title: 'Кликни по графику рядом с уровнем — линия примагнитится к максимуму разворотов',
    text: '✦ Умный уровень'
  });
  const smartText = el('span');
  const smartAlertBtn = el('button', { type: 'button', class: 'ths-p4-mini-btn', 'aria-pressed': 'false', text: '🔔 Алерт' });
  const smartClearBtn = el('button', { type: 'button', class: 'ths-p4-mini-btn', title: 'Убрать умный уровень', text: '✕' });
  const smartPill = el('span', { class: 'ths-p4-smart-pill', hidden: '' }, [smartText, smartAlertBtn, smartClearBtn]);


  async function downloadChartPng() {
    try {
      const shot = chart.takeScreenshot();
      if (!shot || !shot.width || !shot.height) {
        showToast('График ещё не готов для снимка.');
        return;
      }
      const { coin, tf, bars } = getState();
      const px = bars && bars.length ? fmtPx(bars.at(-1).close) : '';
      const headH = 44;
      const footH = 26;
      const out = document.createElement('canvas');
      out.width = shot.width;
      out.height = shot.height + headH + footH;
      const ctx = out.getContext('2d');
      const isLight = document.body.getAttribute('data-ths-mode') === 'light';
      const themeBg = getComputedStyle(document.body).getPropertyValue('--u2-bg').trim() || '#0e1621';
      ctx.fillStyle = themeBg;
      ctx.fillRect(0, 0, out.width, out.height);
      // Header bar
      ctx.fillStyle = '#14171c';
      ctx.fillRect(0, 0, out.width, headH);
      ctx.strokeStyle = '#30353b';
      ctx.beginPath();
      ctx.moveTo(0, headH - 0.5);
      ctx.lineTo(out.width, headH - 0.5);
      ctx.stroke();
      ctx.fillStyle = '#efd094';
      ctx.font = '600 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(`THS RADAR LITE  •  ${coin}/USD  (${tf})`, 16, 27);
      if (px) {
        ctx.fillStyle = '#eef2f7';
        ctx.font = '600 16px ui-monospace, monospace';
        const pxTxt = `$${px}`;
        const m = ctx.measureText(pxTxt);
        ctx.fillText(pxTxt, out.width - m.width - 16, 27);
      }
      // Chart body + pack5 SVG overlays (HTF impulses, S/R zones, flat, targets) + active drawings
      ctx.drawImage(shot, 0, headH);
      const cw = chartBox.clientWidth || shot.width;
      const ch = chartBox.clientHeight || shot.height;
      const p5Svg = chartBox.querySelector('svg.ths-p5-flat-svg');
      if (p5Svg && p5Svg.childNodes.length) {
        try {
          const clone = p5Svg.cloneNode(true);
          clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          clone.setAttribute('width', String(cw));
          clone.setAttribute('height', String(ch));
          clone.setAttribute('viewBox', `0 0 ${cw} ${ch}`);
          const xml = new XMLSerializer().serializeToString(clone);
          const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
          await new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              ctx.drawImage(img, 0, headH, shot.width, shot.height);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = svgUrl;
          });
        } catch {}
      }
      const htfLeg = chartBox.querySelector('.ths-p5-htf-legend');
      if (htfLeg && !htfLeg.hidden && htfLeg.textContent) {
        const sx = shot.width / cw;
        const sy = shot.height / ch;
        ctx.save();
        ctx.translate(0, headH);
        ctx.scale(sx, sy);
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const txt = htfLeg.textContent.trim();
        const tw = ctx.measureText(txt).width + 18;
        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(13, 21, 34, 0.88)';
        ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.2)' : 'rgba(96, 195, 255, 0.45)';
        ctx.lineWidth = 1;
        ctx.fillRect(10, 8, tw, 22);
        ctx.strokeRect(10, 8, tw, 22);
        ctx.fillStyle = isLight ? '#0f172a' : '#dbeafe';
        ctx.fillText(txt, 19, 23);
        ctx.restore();
      }
      if (typeof window.__THS_DRAW_ON_CANVAS__ === 'function') {
        try { window.__THS_DRAW_ON_CANVAS__(ctx, 0, headH, shot.width, shot.height); } catch {}
      }
      if (p4GlassData && p4GlassData.length) {
        const sx = shot.width / cw;
        const sy = shot.height / ch;
        const items = [];
        for (const d of p4GlassData) {
          const y = series.priceToCoordinate(d.price);
          if (y == null || !Number.isFinite(y) || y < 10 || y > ch - 26) continue;
          items.push({ ...d, y });
        }
        items.sort((a, b) => a.y - b.y);
        for (let i = 1; i < items.length; i++) {
          if (items[i].y - items[i - 1].y < 21) items[i].y = items[i - 1].y + 21;
        }
        ctx.save();
        ctx.translate(0, headH);
        ctx.scale(sx, sy);
        items.forEach((it) => {
          const lbl = `${it.title}  |  ${fmtPx(it.price)}`;
          ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
          const tw = ctx.measureText(lbl).width + 18;
          const px = cw - 66 - tw;
          const py = Math.round(it.y - 10);
          const ph = 20;
          const r = 10;
          ctx.beginPath();
          ctx.moveTo(px + r, py);
          ctx.arcTo(px + tw, py, px + tw, py + ph, r);
          ctx.arcTo(px + tw, py + ph, px, py + ph, r);
          ctx.arcTo(px, py + ph, px, py, r);
          ctx.arcTo(px, py, px + tw, py, r);
          ctx.closePath();
          ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(10, 15, 22, 0.45)';
          ctx.fill();
          ctx.strokeStyle = it.color || '#94a3b8';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.fillStyle = it.color || '#e2e8f0';
          ctx.fillText(lbl, px + 9, py + 13.5);
        });
        ctx.restore();
      }
      // Footer
      ctx.fillStyle = '#14171c';
      ctx.fillRect(0, headH + shot.height, out.width, footH);
      ctx.fillStyle = '#8b95a5';
      ctx.font = '11px system-ui, -apple-system, sans-serif';
      const ts = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
      ctx.fillText(`The Harmony Systems • @TheHarmony_Systems • ${ts} • Не финансовая рекомендация`, 16, headH + shot.height + 17);

      const a = document.createElement('a');
      a.download = `THS-RADAR-${coin}-${tf}.png`;
      a.href = out.toDataURL('image/png');
      a.click();
      showToast(`📷 Снимок графика ${coin} (${tf}) сохранён.`);
    } catch {
      showToast('Не удалось сделать снимок графика.');
    }
  }

  const shotChartBtn = el('button', {
    type: 'button',
    class: 'ths-p4-chip',
    title: 'Скачать PNG-скриншот самого графика со всеми слоями',
    text: '📷 График PNG'
  });
  shotChartBtn.addEventListener('click', downloadChartPng);

  const shotCardBtn = el('button', {
    type: 'button',
    class: 'ths-p4-chip',
    title: 'Открыть генератор фирменной карточки 1:1 / 9:16',
    text: '🖼 Карточка'
  });
  shotCardBtn.addEventListener('click', () => {
    const topBtn = Array.from(document.querySelectorAll('.ths-bar-actions button')).find((b) => b.textContent.includes('Снимок'));
    if (topBtn) {
      topBtn.click();
      topBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  const p4Bar = el('div', { class: 'ths-p4-bar' }, [
    el('div', { class: 'ths-p4-group' }, [el('span', { class: 'ths-p4-label', text: 'Фокус:' }), ...focusBtns]),
    el('span', { class: 'ths-p4-sep' }),
    el('div', { class: 'ths-p4-group' }, [smartBtn, smartPill]),
    el('span', { class: 'ths-p4-sep' }),
    el('div', { class: 'ths-p4-group' }, [shotChartBtn, shotCardBtn])
  ]);
  chartBox.before(p4Bar);

  function clearFocusLines() {
    focusLines.forEach((l) => series.removePriceLine(l));
    focusLines = [];
  }
  // Visual Focus Spotlight Masks (dim outside ±X% corridor + left price pills)
  const focusTopMask = el('div', { class: 'ths-focus-mask ths-focus-mask-top', hidden: '' });
  const focusBotMask = el('div', { class: 'ths-focus-mask ths-focus-mask-bot', hidden: '' });
  const focusTopPill = el('div', { class: 'ths-focus-pill', hidden: '' });
  const focusBotPill = el('div', { class: 'ths-focus-pill', hidden: '' });
  chartBox.append(focusTopMask, focusBotMask, focusTopPill, focusBotPill);
  let focusBounds = null;

  function updateFocusOverlay() {
    if (!focusPct || !focusBounds) {
      focusTopMask.hidden = true;
      focusBotMask.hidden = true;
      focusTopPill.hidden = true;
      focusBotPill.hidden = true;
      return;
    }
    const h = chartBox.clientHeight;
    if (!h) return;
    const yHi = series.priceToCoordinate(focusBounds.hi);
    const yLo = series.priceToCoordinate(focusBounds.lo);
    if (yHi == null || yLo == null) {
      focusTopMask.hidden = true;
      focusBotMask.hidden = true;
      focusTopPill.hidden = true;
      focusBotPill.hidden = true;
      return;
    }
    const topH = Math.max(0, Math.min(h, yHi));
    const botTop = Math.max(0, Math.min(h, yLo));
    focusTopMask.style.top = '0px';
    focusTopMask.style.height = `${topH}px`;
    focusTopMask.hidden = topH < 2;

    focusBotMask.style.top = `${botTop}px`;
    focusBotMask.style.height = `${Math.max(0, h - botTop)}px`;
    focusBotMask.hidden = (h - botTop) < 2;

    if (yHi > 12 && yHi < h - 24) {
      focusTopPill.textContent = fmtPx(focusBounds.hi);
      focusTopPill.style.top = `${Math.round(yHi - 10)}px`;
      focusTopPill.hidden = false;
    } else {
      focusTopPill.hidden = true;
    }
    if (yLo > 12 && yLo < h - 24) {
      focusBotPill.textContent = fmtPx(focusBounds.lo);
      focusBotPill.style.top = `${Math.round(yLo - 10)}px`;
      focusBotPill.hidden = false;
    } else {
      focusBotPill.hidden = true;
    }
  }

  let focusRaf = 0;
  const scheduleFocusOverlay = () => {
    if (!focusPct || focusRaf) return;
    focusRaf = requestAnimationFrame(() => {
      focusRaf = 0;
      updateFocusOverlay();
    });
  };
  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleFocusOverlay); } catch {}
  chartBox.addEventListener('wheel', scheduleFocusOverlay, { passive: true });
  chartBox.addEventListener('pointermove', (e) => { if (e.buttons) scheduleFocusOverlay(); }, { passive: true });
  window.addEventListener('resize', scheduleFocusOverlay);

  function drawFocusLines() {
    clearFocusLines();
    if (!focusPct) {
      focusBounds = null;
      updateFocusOverlay();
      return;
    }
    const { bars } = getState();
    if (!bars || !bars.length) return;
    const px = bars.at(-1).close;
    const hi = px * (1 + focusPct / 100);
    const lo = px * (1 - focusPct / 100);
    focusBounds = { hi, lo };
    focusLines.push(
      series.createPriceLine({ price: hi, title: '', color: '#5ea0ff', lineWidth: 1, lineStyle: 3, axisLabelVisible: false }),
      series.createPriceLine({ price: lo, title: '', color: '#5ea0ff', lineWidth: 1, lineStyle: 3, axisLabelVisible: false })
    );
    updateFocusOverlay();
    setTimeout(updateFocusOverlay, 60);
  }

  function clearSmartLine() {
    if (smartLineObj) {
      series.removePriceLine(smartLineObj);
      smartLineObj = null;
    }
  }
  function renderSmartLevel() {
    clearSmartLine();
    const { coin, bars } = getState();
    const sl = smartLevels[coin];
    if (!sl) {
      smartPill.hidden = true;
      return;
    }
    smartLineObj = series.createPriceLine({
      price: sl.price,
      title: `✦ Умный · ${sl.touches} кас.${sl.alertOn ? ' 🔔' : ''}`,
      color: '#efd094',
      lineWidth: 2,
      lineStyle: 0,
      axisLabelVisible: true
    });
    smartText.textContent = `${fmtPx(sl.price)} · ${sl.touches} кас.`;
    smartAlertBtn.setAttribute('aria-pressed', String(!!sl.alertOn));
    smartAlertBtn.textContent = sl.alertOn ? '🔔 Вкл' : '🔔 Алерт';
    smartPill.hidden = false;

    // Check alert trigger on price cross
    if (sl.alertOn && bars && bars.length) {
      const lastPx = bars.at(-1).close;
      const curSide = lastPx >= sl.price ? 1 : -1;
      if (sl.lastSide && curSide !== sl.lastSide && !sl.fired) {
        sl.fired = true;
        beep();
        showToast(`🔔 ${coin}: цена пересекла умный уровень ${fmtPx(sl.price)} (${curSide > 0 ? 'вверх ↑' : 'вниз ↓'})`);
      }
      sl.lastSide = curSide;
    }
  }

  function findBestSmartLevel(rawPrice, bars, atr) {
    const closed = bars.slice(0, -1);
    const win = Math.max(atr * 1.5, rawPrice * 0.008);
    const tol = Math.max(atr * 0.16, rawPrice * 0.0012);
    const lo = rawPrice - win;
    const hi = rawPrice + win;
    const steps = 48;
    let bestPrice = rawPrice;
    let bestScore = -1;
    let bestTouches = 0;

    for (let s = 0; s <= steps; s++) {
      const cand = lo + ((hi - lo) * s) / steps;
      let score = 0;
      let touches = 0;
      for (let i = 1; i < closed.length - 1; i++) {
        const b = closed[i];
        const hitHi = Math.abs(b.high - cand) <= tol && b.close <= cand + tol * 0.5;
        const hitLo = Math.abs(b.low - cand) <= tol && b.close >= cand - tol * 0.5;
        if (hitHi || hitLo) {
          touches++;
          score += 1;
          // Bonus for local pivot reversal
          if (hitHi && b.high >= closed[i - 1].high && b.high >= closed[i + 1].high) score += 1.5;
          if (hitLo && b.low <= closed[i - 1].low && b.low <= closed[i + 1].low) score += 1.5;
        }
      }
      // Mild preference for closer to user click on tie
      score -= (Math.abs(cand - rawPrice) / win) * 0.35;
      if (score > bestScore) {
        bestScore = score;
        bestPrice = cand;
        bestTouches = touches;
      }
    }
    return { price: bestPrice, touches: bestTouches };
  }

  smartBtn.addEventListener('click', () => {
    pickingSmart = !pickingSmart;
    smartBtn.setAttribute('aria-pressed', String(pickingSmart));
    chartBox.style.cursor = pickingSmart ? 'crosshair' : '';
    if (pickingSmart) showToast('Кликни в нужное место на графике — уровень примагнитится к касаниям.');
  });

  chart.subscribeClick((param) => {
    if (!pickingSmart || !param || !param.point) return;
    const rawPrice = series.coordinateToPrice(param.point.y);
    const { coin, bars, data } = getState();
    if (!(rawPrice > 0) || !bars || bars.length < 15) return;
    const atr = data?.atr || rawPrice * 0.01;
    const found = findBestSmartLevel(rawPrice, bars, atr);
    const lastPx = bars.at(-1).close;
    smartLevels[coin] = {
      price: found.price,
      touches: found.touches,
      alertOn: false,
      lastSide: lastPx >= found.price ? 1 : -1,
      fired: false
    };
    pickingSmart = false;
    smartBtn.setAttribute('aria-pressed', 'false');
    chartBox.style.cursor = '';
    renderSmartLevel();
    updateFalseBreakouts();
  });

  smartAlertBtn.addEventListener('click', () => {
    const { coin, bars } = getState();
    const sl = smartLevels[coin];
    if (!sl) return;
    sl.alertOn = !sl.alertOn;
    sl.fired = false;
    if (bars && bars.length) sl.lastSide = bars.at(-1).close >= sl.price ? 1 : -1;
    renderSmartLevel();
    if (sl.alertOn) showToast(`🔔 Алерт включён на ${coin} (${fmtPx(sl.price)}). Сработает при открытой вкладке.`);
  });

  smartClearBtn.addEventListener('click', () => {
    const { coin } = getState();
    delete smartLevels[coin];
    renderSmartLevel();
    updateFalseBreakouts();
  });

  // =========================================================
  // 2. PRO LAYERS IN #options: SAFE SL/TP + IMPULSE LADDER (Ц1–Ц4)
  // =========================================================
  const p4StoreKey = 'ths-radar-p4-v1';
  let p4Prefs = { sltp: false, ladder: false, dailyOpen: false, surge: false, cursorDelta: true, ladderScale: 'work', bottomDeck: false };
  try {
    const sv = JSON.parse(localStorage.getItem(p4StoreKey));
    if (sv && typeof sv === 'object') p4Prefs = { ...p4Prefs, ...sv };
  } catch {}
  const saveP4 = () => { try { localStorage.setItem(p4StoreKey, JSON.stringify(p4Prefs)); } catch {} };

  const mkP4Cb = (id, key, label) => {
    const cb = el('input', { type: 'checkbox', id });
    cb.checked = !!p4Prefs[key];
    cb.addEventListener('change', () => {
      p4Prefs[key] = cb.checked;
      saveP4();
      drawP4Layers();
      if (key === 'cursorDelta' && !cb.checked) hideCursorDelta();
    });
    return { cb, wrap: el('label', {}, [cb, label]) };
  };
  const cbSltp = mkP4Cb('thsP4Sltp', 'sltp', 'Расчётные SL / TP');
  const cbLadder = mkP4Cb('thsP4Ladder', 'ladder', 'Лесенка хода (Ц1–Ц4)');
  const cbDailyOpen = mkP4Cb('thsP4DailyOpen', 'dailyOpen', 'Точки открытия дней');
  const cbSurge = mkP4Cb('thsP4Surge', 'surge', 'Размах (сверхсвечи)');
  const cbCursorDelta = mkP4Cb('thsP4CursorDelta', 'cursorDelta', 'Зона от цены до курсора');
  const cbBottomDeck = mkP4Cb('thsP4BottomDeck', 'bottomDeck', 'Нижняя панель (OI / Толпа)');
  if (optionsBox) optionsBox.append(cbSltp.wrap, cbLadder.wrap, cbDailyOpen.wrap, cbSurge.wrap, cbCursorDelta.wrap, cbBottomDeck.wrap);

  // Live Cursor-to-Price Delta Zone (Shift + Q to toggle)
  const cursorZone = el('div', { class: 'ths-cursor-zone', hidden: '' });
  const cursorPill = el('div', { class: 'ths-cursor-pill', hidden: '' });
  chartBox.append(cursorZone, cursorPill);

  function hideCursorDelta() {
    cursorZone.hidden = true;
    cursorPill.hidden = true;
  }

  try {
    chart.subscribeCrosshairMove((param) => {
      if (!p4Prefs.cursorDelta || !param || !param.point) {
        hideCursorDelta();
        return;
      }
      const { bars } = getState();
      if (!bars || !bars.length) { hideCursorDelta(); return; }
      const { x, y } = param.point;
      const w = chartBox.clientWidth;
      const h = chartBox.clientHeight;
      if (x < 0 || y < 0 || x > w - 58 || y > h - 22) {
        hideCursorDelta();
        return;
      }
      const curPx = bars.at(-1).close;
      const hoverPx = series.coordinateToPrice(y);
      const yCur = series.priceToCoordinate(curPx);
      if (hoverPx == null || yCur == null || !Number.isFinite(hoverPx) || hoverPx <= 0) {
        hideCursorDelta();
        return;
      }
      const diff = hoverPx - curPx;
      const pct = (diff / curPx) * 100;
      if (Math.abs(pct) < 0.03) { hideCursorDelta(); return; }
      const isUp = diff >= 0;
      const topY = Math.max(0, Math.min(y, yCur));
      const botY = Math.min(h - 22, Math.max(y, yCur));
      cursorZone.style.top = `${topY}px`;
      cursorZone.style.height = `${Math.max(1, botY - topY)}px`;
      cursorZone.className = `ths-cursor-zone ${isUp ? 'is-up' : 'is-down'}`;
      cursorZone.hidden = false;

      const sign = isUp ? '+' : '−';
      cursorPill.textContent = `${sign}${Math.abs(pct).toFixed(2)}% (${sign}${fmtPx(Math.abs(diff))})`;
      cursorPill.className = `ths-cursor-pill ${isUp ? 'is-up' : 'is-down'}`;
      const pillLeft = Math.min(w - 190, Math.max(12, x + 16));
      const pillTop = Math.min(h - 46, Math.max(8, y - 14));
      cursorPill.style.left = `${pillLeft}px`;
      cursorPill.style.top = `${pillTop}px`;
      cursorPill.hidden = false;
    });
    chartBox.addEventListener('pointerleave', hideCursorDelta);
  } catch {}

  document.addEventListener('keydown', (e) => {
    if (!e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.code !== 'KeyQ') return;
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    e.preventDefault();
    cbCursorDelta.cb.checked = !cbCursorDelta.cb.checked;
    cbCursorDelta.cb.dispatchEvent(new Event('change', { bubbles: true }));
    showToast(cbCursorDelta.cb.checked ? 'Зона от цены до курсора: ВКЛ' : 'Зона от цены до курсора: ВЫКЛ');
  });

  // Quick strip under chart when Safe SL/TP is active
  const sltpVals = el('div', { class: 'ths-p4-sltp-vals' });
  const sltpLongBtn = el('button', { type: 'button', class: 'ths-p4-mini-btn', text: '↑ Лонг в Риск' });
  const sltpShortBtn = el('button', { type: 'button', class: 'ths-p4-mini-btn', text: '↓ Шорт в Риск' });
  const sltpBar = el('div', { class: 'ths-p4-sltp-bar', hidden: '' }, [
    sltpVals,
    el('div', { class: 'ths-p4-sltp-acts' }, [sltpLongBtn, sltpShortBtn])
  ]);
  const flowInfo = byId('flowInfo');
  if (flowInfo) flowInfo.after(sltpBar);
  else chartBox.after(sltpBar);

  let p4Lines = [];
  let p4GlassData = [];
  let lastSafeLevels = null;

  // Container for frosted-glass oval pill badges (replaces harsh solid axis rectangles)
  const glassLayer = el('div', { class: 'ths-glass-layer' });
  chartBox.append(glassLayer);

  function renderGlassPills() {
    const h = chartBox.clientHeight;
    const cw = chartBox.clientWidth || 0;
    const lanes = window.__THS_LANES__;
    if (lanes) lanes.clear('p4');
    if (!h || !p4GlassData.length) {
      glassLayer.replaceChildren();
      window.dispatchEvent(new CustomEvent('ths:lanes-sync'));
      return;
    }
    const items = [];
    for (const d of p4GlassData) {
      const y = series.priceToCoordinate(d.price);
      if (y == null || !Number.isFinite(y) || y < 10 || y > h - 26) continue;
      items.push({ ...d, y });
    }
    items.sort((a, b) => a.y - b.y);
    const rightOff = lanes ? lanes.getRightOffset('axis', { w: cw }) : 66;
    const pillH = 20;
    const nodes = items.map((it) => {
      const estW = Math.min(180, Math.max(96, (it.title.length + fmtPx(it.price).length) * 6.4 + 26));
      const desiredY = it.y - pillH / 2;
      const resolvedY = lanes
        ? lanes.claimY('p4', 'axis', desiredY, pillH, 6, h - 26, 3, { x: Math.max(8, cw - rightOff - estW), w: estW })
        : desiredY;
      const pill = el('div', { class: 'ths-glass-pill' }, [
        el('span', { class: 'ths-gp-txt', text: it.title }),
        el('span', { class: 'ths-gp-px', text: fmtPx(it.price) })
      ]);
      pill.style.top = `${Math.round(resolvedY)}px`;
      pill.style.right = `${rightOff}px`;
      pill.style.setProperty('--gp-col', it.color);
      return pill;
    });
    glassLayer.replaceChildren(...nodes);
    window.dispatchEvent(new CustomEvent('ths:lanes-sync'));
  }

  let glassRaf = 0;
  const scheduleGlassPills = () => {
    if (glassRaf || !p4GlassData.length) return;
    glassRaf = requestAnimationFrame(() => {
      glassRaf = 0;
      renderGlassPills();
    });
  };
  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleGlassPills); } catch {}
  chartBox.addEventListener('wheel', scheduleGlassPills, { passive: true });
  chartBox.addEventListener('pointermove', (e) => { if (e.buttons) scheduleGlassPills(); }, { passive: true });
  window.addEventListener('resize', scheduleGlassPills);

  function clearP4Lines() {
    p4Lines.forEach((l) => series.removePriceLine(l));
    p4Lines = [];
    p4GlassData = [];
    glassLayer.replaceChildren();
    window.__THS_LANES__?.clear('p4');
  }
  function addP4Line(price, title, color, style = 2, width = 1) {
    if (!Number.isFinite(price) || price <= 0) return;
    p4Lines.push(series.createPriceLine({ price, title: '', color, lineWidth: width, lineStyle: style, axisLabelVisible: false }));
    if (title) p4GlassData.push({ price, title, color });
  }

  function computeSafeSLTP(bars, data) {
    const closed = bars.slice(0, -1);
    const px = bars.at(-1).close;
    const atr = data?.atr || px * 0.01;
    // Collect swing highs above price and swing lows below price
    const highs = [];
    const lows = [];
    if (data?.high > px) highs.push(data.high);
    if (data?.low < px) lows.push(data.low);
    for (let i = 2; i < closed.length - 2; i++) {
      const b = closed[i];
      if (b.high > closed[i - 1].high && b.high > closed[i - 2].high && b.high >= closed[i + 1].high && b.high >= closed[i + 2].high && b.high > px + atr * 0.35) {
        highs.push(b.high);
      }
      if (b.low < closed[i - 1].low && b.low < closed[i - 2].low && b.low <= closed[i + 1].low && b.low <= closed[i + 2].low && b.low < px - atr * 0.35) {
        lows.push(b.low);
      }
    }
    const res = highs.length ? Math.min(...highs) : px + atr * 2.2;
    const sup = lows.length ? Math.max(...lows) : px - atr * 2.2;
    const tpLong = Math.max(px + atr * 0.3, res - atr * 0.15);
    const slShort = res + atr * 0.65;
    const tpShort = Math.min(px - atr * 0.3, sup + atr * 0.15);
    const slLong = Math.max(px * 0.01, sup - atr * 0.65);
    return { px, tpLong, slShort, tpShort, slLong, res, sup };
  }

  // Compact status bar under chart for Impulse Ladder v2 (direction, start, balance, invalidation)
  const ladderBar = el('div', { class: 'ths-p4-ladder-bar', hidden: '' });
  sltpBar.after(ladderBar);

  function fmtDurShort(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return 'только начался';
    const hrs = Math.round(sec / 3600);
    if (hrs < 1) return `${Math.max(1, Math.round(sec / 60))} м`;
    if (hrs < 48) return `${hrs} ч`;
    const days = (hrs / 24).toFixed(1).replace('.0', '');
    return `${days} дн`;
  }

  function detectSwings(closed, atr, atrMult, pctMin) {
    const swings = [];
    let dir = 0;
    let pivotIdx = 0;
    let pivotPx = closed[0].close;
    for (let i = 1; i < closed.length; i++) {
      const b = closed[i];
      const thr = Math.max(atr * atrMult, pivotPx * pctMin);
      if (dir === 0) {
        if (b.high - pivotPx >= thr) { dir = 1; pivotPx = b.high; pivotIdx = i; }
        else if (pivotPx - b.low >= thr) { dir = -1; pivotPx = b.low; pivotIdx = i; }
      } else if (dir === 1) {
        if (b.high > pivotPx) { pivotPx = b.high; pivotIdx = i; }
        else if (pivotPx - b.low >= thr) {
          swings.push({ dir: 1, idx: pivotIdx, price: pivotPx });
          dir = -1; pivotPx = b.low; pivotIdx = i;
        }
      } else {
        if (b.low < pivotPx) { pivotPx = b.low; pivotIdx = i; }
        else if (b.high - pivotPx >= thr) {
          swings.push({ dir: -1, idx: pivotIdx, price: pivotPx });
          dir = 1; pivotPx = b.high; pivotIdx = i;
        }
      }
    }
    return swings;
  }

  function computeImpulseLadder(bars, data) {
    const closed = bars.slice(0, -1);
    if (closed.length < 40) return null;
    const atr = data?.atr || closed.at(-1).close * 0.01;
    // Structural swing threshold: 'work' (1-3d swings) vs 'major' (multi-day trend waves)
    let swings;
    if (p4Prefs.ladderScale === 'major') {
      swings = detectSwings(closed, atr, 4.4, 0.048);
      if (swings.length < 5) swings = detectSwings(closed, atr, 3.5, 0.034);
      if (swings.length < 5) swings = detectSwings(closed, atr, 2.8, 0.022);
    } else {
      swings = detectSwings(closed, atr, 2.8, 0.022);
      if (swings.length < 6) swings = detectSwings(closed, atr, 2.1, 0.014);
      if (swings.length < 5) swings = detectSwings(closed, atr, 1.6, 0.008);
    }
    if (swings.length < 4) return null;

    const pcts = [];
    for (let i = 1; i < swings.length; i++) {
      const a = swings[i - 1].price;
      const b = swings[i].price;
      if (a > 0) pcts.push(Math.abs((b - a) / a));
    }
    pcts.sort((a, b) => a - b);

    const lastSwing = swings.at(-1);
    const activeDir = -lastSwing.dir; // moving away from last confirmed structural pivot
    const basePx = lastSwing.price;
    const curPx = bars.at(-1).close;
    const signedMove = activeDir > 0 ? (curPx - basePx) / basePx : (basePx - curPx) / basePx;

    // Track extreme reached so far in this active wave
    let peakPx = curPx;
    for (let i = lastSwing.idx; i < bars.length; i++) {
      if (activeDir > 0 && bars[i].high > peakPx) peakPx = bars[i].high;
      if (activeDir < 0 && bars[i].low < peakPx) peakPx = bars[i].low;
    }
    const maxMoveSoFar = Math.abs((peakPx - basePx) / basePx);

    // Duration since wave start
    const startBar = closed[lastSwing.idx] || closed[0];
    const lastBar = bars.at(-1);
    const durSec = (lastBar?.time && startBar?.time) ? (lastBar.time - startBar.time) : 0;

    // Conditional survival pool: past swings that reached at least 55% of current progress
    const floorMove = Math.max(0, signedMove * 0.55);
    const condPool = pcts.filter((v) => v >= floorMove);
    const pool = condPool.length >= 4 ? condPool : pcts;

    const qs = [
      { tag: 'Ц1', q: 0.24, kind: 't1' },
      { tag: 'Ц2', q: 0.40, kind: 't2' },
      { tag: '◆ Баланс', q: 0.52, kind: 'bal' },
      { tag: 'Ц3', q: 0.66, kind: 't3' },
      { tag: 'Ц4', q: 0.82, kind: 't4' }
    ];
    const levels = qs.map(({ tag, q, kind }) => {
      const move = percentile(pcts, q);
      const reached = pool.filter((v) => v >= move).length;
      const rawPct = Math.round((reached / pool.length) * 100);
      const reachPct = Math.max(5, Math.min(95, rawPct));
      const price = activeDir > 0 ? basePx * (1 + move) : basePx * (1 - move);
      const hit = activeDir > 0 ? curPx >= price : curPx <= price;
      return { tag, kind, price, movePct: move * 100, reachPct, hit };
    });

    // Invalidation level ("↺ Отбой"): ~25% retracement buffer above/below origin once wave progresses
    const invPx = maxMoveSoFar > 0.025
      ? (activeDir > 0 ? basePx + (peakPx - basePx) * 0.25 : basePx - (basePx - peakPx) * 0.25)
      : (activeDir > 0 ? basePx * 0.994 : basePx * 1.006);
    const t1 = levels[0];
    const bal = levels.find((l) => l.kind === 'bal');
    const failPct = Math.max(8, Math.min(55, 100 - (t1 ? t1.reachPct : 75)));

    return {
      activeDir,
      basePx,
      curPx,
      durSec,
      curMovePct: signedMove * 100,
      levels,
      balance: bal,
      invPx,
      failPct,
      sample: pcts.length
    };
  }

  function drawP4Layers() {
    clearP4Lines();
    sltpBar.hidden = true;
    ladderBar.hidden = true;
    const { bars, data } = getState();
    if (!bars || bars.length < 25 || !data) return;

    if (p4Prefs.sltp) {
      const s = computeSafeSLTP(bars, data);
      lastSafeLevels = s;
      addP4Line(s.slShort, 'Стоп шорта', '#ff9191', 2, 1);
      addP4Line(s.tpLong, 'Тейк лонга', '#57d6ae', 0, 1);
      addP4Line(s.tpShort, 'Тейк шорта', '#57d6ae', 0, 1);
      addP4Line(s.slLong, 'Стоп лонга', '#ff9191', 2, 1);

      sltpVals.replaceChildren(
        el('span', {}, ['Лонг: TP ', el('b', { class: 'up', text: fmtPx(s.tpLong) }), ' · SL ', el('b', { class: 'down', text: fmtPx(s.slLong) })]),
        el('span', {}, ['Шорт: TP ', el('b', { class: 'up', text: fmtPx(s.tpShort) }), ' · SL ', el('b', { class: 'down', text: fmtPx(s.slShort) })])
      );
      sltpBar.hidden = false;
    }

    if (p4Prefs.ladder) {
      const lad = computeImpulseLadder(bars, data);
      if (lad) {
        lad.levels.forEach((lv) => {
          const mark = lv.hit ? ' ✓' : '';
          if (lv.kind === 'bal') {
            addP4Line(lv.price, `◆ Баланс${mark} · ${lv.reachPct}%`, '#f3d69b', 0, 2);
          } else {
            const col = lv.kind === 't1' ? '#57d6ae' : lv.kind === 't2' ? '#79b8ff' : '#a594ef';
            addP4Line(lv.price, `${lv.tag}${mark} · ${lv.reachPct}%`, col, lv.hit ? 3 : 2, 1);
          }
        });
        addP4Line(lad.invPx, `↺ Отбой · ${lad.failPct}%`, '#94a3b8', 2, 1);

        const isUp = lad.activeDir > 0;
        const nextTarget = lad.levels.find((l) => !l.hit && l.kind !== 'bal') || lad.levels[0];
        const mkScaleBtn = (mode, label) => {
          const b = el('button', {
            type: 'button',
            class: `ths-lad-scale-btn${p4Prefs.ladderScale === mode ? ' is-active' : ''}`,
            text: label
          });
          b.addEventListener('click', () => {
            if (p4Prefs.ladderScale === mode) return;
            p4Prefs.ladderScale = mode;
            saveP4();
            drawP4Layers();
          });
          return b;
        };
        const scaleWrap = el('span', { class: 'ths-lad-scale-wrap', title: 'Масштаб волн лесенки' }, [
          mkScaleBtn('work', 'Рабочий'),
          mkScaleBtn('major', 'Крупный')
        ]);
        const ladNodes = [
          scaleWrap,
          el('span', { class: isUp ? 'up' : 'down', text: `${isUp ? '▲ Рост' : '▼ Снижение'} с ${fmtPx(lad.basePx)} · идёт ${fmtDurShort(lad.durSec)}` }),
          el('span', { class: 'ths-lad-sep', text: '·' }),
          el('span', { class: 'ths-lad-bal' }, ['◆ Баланс: ', el('b', { text: fmtPx(lad.balance.price) }), ' (обычно ход кончается здесь)']),
          el('span', { class: 'ths-lad-sep', text: '·' }),
          el('span', { class: 'ths-lad-inv' }, ['↺ Отбой: ', el('b', { text: fmtPx(lad.invPx) })])
        ];
        if (lad.sample < 8) {
          ladNodes.push(el('span', { class: 'ths-p4-badge warn', text: `⚠ малая выборка (n=${lad.sample})` }));
        }
        ladderBar.replaceChildren(...ladNodes);
        ladderBar.hidden = false;

        const summary = {
          active: true,
          dir: lad.activeDir,
          targetPx: nextTarget ? fmtPx(nextTarget.price) : '',
          balPx: lad.balance ? fmtPx(lad.balance.price) : ''
        };
        window.__THS_LADDER_SUMMARY__ = summary;
        window.dispatchEvent(new CustomEvent('ths:ladder', { detail: summary }));
      }
    } else {
      window.__THS_LADDER_SUMMARY__ = { active: false };
      window.dispatchEvent(new CustomEvent('ths:ladder', { detail: { active: false } }));
    }

    // Untouched UTC Daily Opens ("Точки открытия дней")
    if (p4Prefs.dailyOpen && bars.length > 20) {
      const curPx = bars.at(-1).close;
      const dayStarts = [];
      let prevDay = -1;
      for (let i = 0; i < bars.length - 1; i++) {
        const d = Math.floor(bars[i].time / 86400);
        if (d !== prevDay) {
          dayStarts.push({ idx: i, day: d, open: bars[i].open, time: bars[i].time });
          prevDay = d;
        }
      }
      const curDay = Math.floor(bars.at(-1).time / 86400);
      const untouched = [];
      for (const ds of dayStarts) {
        if (ds.day >= curDay) continue; // skip today's still-open day
        let touched = false;
        // Check candles from the NEXT day onward
        for (let j = ds.idx + 1; j < bars.length; j++) {
          if (Math.floor(bars[j].time / 86400) <= ds.day) continue;
          if (bars[j].low <= ds.open && bars[j].high >= ds.open) {
            touched = true;
            break;
          }
        }
        if (!touched) untouched.push(ds);
      }
      untouched
        .sort((a, b) => Math.abs(a.open - curPx) - Math.abs(b.open - curPx))
        .slice(0, 3)
        .forEach((ds) => {
          const dt = new Date(ds.time * 1000);
          const lbl = `${String(dt.getUTCDate()).padStart(2, '0')}.${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
          addP4Line(ds.open, `DO ${lbl}`, '#38bdf8', 3, 1);
        });
    }

    // High-Volatility Surge Candles ("Размах") — anchor 50% equilibrium of latest bull & bear impulse
    if (p4Prefs.surge && bars.length > 25) {
      const atr = data?.atr || bars.at(-1).close * 0.01;
      let lastBull = null;
      let lastBear = null;
      for (let i = bars.length - 2; i >= Math.max(0, bars.length - 120); i--) {
        const b = bars[i];
        const rng = b.high - b.low;
        const body = Math.abs(b.close - b.open);
        if (rng >= atr * 1.95 && rng > 0 && body / rng >= 0.45) {
          if (b.close > b.open && !lastBull) lastBull = b;
          if (b.close < b.open && !lastBear) lastBear = b;
          if (lastBull && lastBear) break;
        }
      }
      if (lastBull) {
        const mid = (lastBull.high + lastBull.low) / 2;
        addP4Line(mid, 'Размах L · 50%', '#22e0a8', 1, 1);
      }
      if (lastBear) {
        const mid = (lastBear.high + lastBear.low) / 2;
        addP4Line(mid, 'Размах S · 50%', '#ff6b81', 1, 1);
      }
    }

    renderGlassPills();
    setTimeout(renderGlassPills, 60);
  }

  function applySafeToRisk(side) {
    if (!lastSafeLevels) return;
    const panel = document.querySelector('.ths-panel');
    if (!panel) return;
    // Open Risk panel if hidden
    if (panel.hidden) {
      const riskToggle = Array.from(document.querySelectorAll('.ths-bar-actions button')).find((b) => b.textContent.includes('Риск'));
      if (riskToggle) riskToggle.click();
    }
    const sideBtn = panel.querySelector(`button[data-side="${side}"]`);
    if (sideBtn) sideBtn.click();
    const inputs = panel.querySelectorAll('.ths-risk-grid input[type="number"]');
    // Order in extras.js: 0:deposit, 1:riskPct, 2:entry, 3:stop, 4:tp1, 5:tp2
    const entry = lastSafeLevels.px;
    const stop = side === 'long' ? lastSafeLevels.slLong : lastSafeLevels.slShort;
    const tp1 = side === 'long' ? lastSafeLevels.tpLong : lastSafeLevels.tpShort;
    const setVal = (inp, val) => {
      if (!inp) return;
      inp.value = String(Number(val.toPrecision(6)));
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    };
    setVal(inputs[2], entry);
    setVal(inputs[3], stop);
    setVal(inputs[4], tp1);
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    updateRiskExtra();
  }
  sltpLongBtn.addEventListener('click', () => applySafeToRisk('long'));
  sltpShortBtn.addEventListener('click', () => applySafeToRisk('short'));

  // =========================================================
  // 3. BOTTOM ANALYTICS DECK: OI / CROWD vs WHALES / 1-3D RANGE
  // =========================================================
  let activeDeckTab = 'oi'; // 'oi' | 'crowd' | 'range'
  let rangeHorizon = 2; // 1 | 2 | 3 days
  let deckCtrl = null;
  const deckCache = new Map(); // key -> { ts, oi, crowd }

  const tabDefs = [
    { id: 'oi', label: 'Открытый интерес' },
    { id: 'crowd', label: 'Толпа и крупные' },
    { id: 'range', label: 'Ход на 1–3 дня' }
  ];
  const deckTabs = tabDefs.map((t) => {
    const b = el('button', { type: 'button', class: 'ths-p4-tab', 'aria-selected': String(t.id === activeDeckTab), text: t.label });
    b.addEventListener('click', () => {
      activeDeckTab = t.id;
      deckTabs.forEach((btn, i) => btn.setAttribute('aria-selected', String(tabDefs[i].id === activeDeckTab)));
      renderDeck();
    });
    return b;
  });

  const deckMeta = el('div', { class: 'ths-p4-deck-meta' });
  const deckToggleBtn = el('button', {
    type: 'button',
    class: 'ths-p4-deck-toggle',
    title: 'Свернуть или развернуть нижнюю панель',
    text: '▴ Развернуть'
  });
  const deckSvgWrap = el('div', { class: 'ths-p4-svg-wrap' });
  const deckSection = el('section', { class: 'ths-p4-deck is-collapsed', 'aria-label': 'Нижняя аналитическая панель' }, [
    el('div', { class: 'ths-p4-deck-head' }, [
      el('div', { class: 'ths-p4-tabs', role: 'tablist' }, deckTabs),
      el('div', { class: 'ths-p4-deck-right' }, [deckMeta, deckToggleBtn])
    ]),
    deckSvgWrap
  ]);
  // Mount deck AFTER ladderBar so ladderBar stays directly under the chart time axis
  ladderBar.after(deckSection);

  let lastDeckExt = null;

  function applyDeckCollapseState() {
    const open = !!p4Prefs.bottomDeck;
    deckSection.classList.toggle('is-collapsed', !open);
    deckSvgWrap.hidden = !open;
    deckToggleBtn.textContent = open ? '▾ Свернуть' : '▴ Развернуть';
    if (cbBottomDeck && cbBottomDeck.cb.checked !== open) {
      cbBottomDeck.cb.checked = open;
    }
    if (open) {
      setTimeout(() => {
        if (lastDeckExt) renderDeckSyncOnly();
        else renderDeck();
      }, 30);
    }
  }

  deckToggleBtn.addEventListener('click', () => {
    p4Prefs.bottomDeck = !p4Prefs.bottomDeck;
    saveP4();
    applyDeckCollapseState();
    cbBottomDeck.cb.dispatchEvent(new Event('change', { bubbles: true }));
  });

  // Clicking any tab while collapsed automatically opens the bottom deck
  deckTabs.forEach((b) => {
    b.addEventListener('click', () => {
      if (!p4Prefs.bottomDeck) {
        p4Prefs.bottomDeck = true;
        saveP4();
        applyDeckCollapseState();
        cbBottomDeck.cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  });

  cbBottomDeck.cb.addEventListener('change', () => {
    p4Prefs.bottomDeck = cbBottomDeck.cb.checked;
    saveP4();
    applyDeckCollapseState();
  });

  applyDeckCollapseState();

  // Map a Unix timestamp (seconds) onto exact X pixel coordinate of the main chart
  function timeToDeckX(tSec, W) {
    try {
      const x = chart.timeScale().timeToCoordinate(tSec);
      if (x != null && Number.isFinite(x)) return x;
      const vr = chart.timeScale().getVisibleRange();
      if (vr && vr.from != null && vr.to != null && vr.to > vr.from) {
        const plotW = Math.max(120, W - 58);
        return ((tSec - vr.from) / (vr.to - vr.from)) * plotW;
      }
    } catch {}
    return null;
  }

  async function fetchDeckExternal(coin, tf) {
    const key = `${coin}:${tf}`;
    const cached = deckCache.get(key);
    if (cached && Date.now() - cached.ts < 60000) return cached;
    if (deckCtrl) deckCtrl.abort();
    deckCtrl = new AbortController();
    const sym = toBinanceSym(coin);
    const period = ['15m', '1h', '4h', '1d'].includes(tf) ? tf : '1h';
    const opts = { signal: deckCtrl.signal };

    const safeJson = async (url) => {
      try {
        const r = await fetch(url, opts);
        if (!r.ok) return null;
        const j = await r.json();
        return Array.isArray(j) && j.length ? j : null;
      } catch {
        return null;
      }
    };

    const [oi, gls, tls] = await Promise.all([
      safeJson(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${sym}&period=${period}&limit=200`),
      safeJson(`https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${sym}&period=${period}&limit=200`),
      safeJson(`https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=${sym}&period=${period}&limit=200`)
    ]);
    const entry = { ts: Date.now(), oi, crowd: gls && tls ? { gls, tls } : null };
    deckCache.set(key, entry);
    lastDeckExt = entry;
    return entry;
  }

  function renderOITab(ext) {
    lastDeckExt = ext;
    const { bars, deriv } = getState();
    deckMeta.replaceChildren();
    deckSvgWrap.replaceChildren();

    if (!ext || !ext.oi || ext.oi.length < 3) {
      const hlOi = deriv?.oi ? `Hyperliquid OI: ${fmtMoney(deriv.oi)}` : 'Нет истории OI Binance для этого тикера';
      deckMeta.append(el('span', { class: 'ths-p4-badge warn', text: hlOi }));
      deckSvgWrap.append(el('div', { class: 'ths-p4-deck-empty', text: 'История OI с Binance Futures недоступна для этой пары или региона. Текущий OI Hyperliquid показан выше.' }));
      return;
    }

    const pts = ext.oi
      .map((x) => ({ t: Math.round(Number(x.timestamp) / 1000), v: Number(x.sumOpenInterestValue) }))
      .filter((x) => Number.isFinite(x.v) && x.v > 0 && Number.isFinite(x.t));
    if (pts.length < 3) return;
    const deltas = [];
    for (let i = 1; i < pts.length; i++) deltas.push({ t: pts[i].t, d: pts[i].v - pts[i - 1].v, v: pts[i].v });

    const lastOi = pts.at(-1).v;
    const lastDelta = deltas.at(-1).d;
    const priceUp = bars && bars.length >= 2 ? bars.at(-1).close >= bars.at(-2).close : true;
    const oiUp = lastDelta >= 0;

    let phase = 'Новые лонги';
    let cls = 'up';
    if (oiUp && !priceUp) { phase = 'Новые шорты'; cls = 'down'; }
    else if (!oiUp && priceUp) { phase = 'Закрытие шортов'; cls = 'up'; }
    else if (!oiUp && !priceUp) { phase = 'Закрытие лонгов'; cls = 'down'; }

    deckMeta.append(
      el('span', { text: `OI ${fmtMoney(lastOi)}` }),
      el('span', { class: `ths-p4-badge ${cls}`, text: `${phase} ${lastDelta >= 0 ? '+' : ''}${fmtMoney(lastDelta)}` })
    );

    if (!p4Prefs.bottomDeck) return;

    const W = Math.max(320, deckSvgWrap.clientWidth || chartBox.clientWidth || 600);
    const plotW = Math.max(200, W - 58);
    const H = 112, padY = 12;

    // Project points to exact chart X coordinates & keep visible slice for clean Y scaling
    const mapped = pts.map((p, i) => ({
      t: p.t,
      v: p.v,
      d: i > 0 ? p.v - pts[i - 1].v : 0,
      x: timeToDeckX(p.t, W)
    })).filter((p) => p.x != null);

    const vis = mapped.filter((p) => p.x >= -24 && p.x <= plotW + 24);
    const use = vis.length >= 3 ? vis : mapped.slice(-48);
    const synced = vis.length >= 3;

    const maxAbsD = Math.max(...use.map((u) => Math.abs(u.d)), 1);
    const minV = Math.min(...use.map((u) => u.v));
    const maxV = Math.max(...use.map((u) => u.v));
    const spanV = Math.max(maxV - minV, 1);
    const midY = H / 2;

    let stepX = 8;
    if (synced && use.length >= 2) {
      const gaps = [];
      for (let i = 1; i < use.length; i++) {
        const g = Math.abs(use[i].x - use[i - 1].x);
        if (g > 0.5 && g < 120) gaps.push(g);
      }
      if (gaps.length) {
        gaps.sort((a, b) => a - b);
        stepX = gaps[Math.floor(gaps.length / 2)];
      }
    } else {
      stepX = (plotW - 16) / Math.max(use.length, 1);
    }
    const barW = Math.max(2, Math.min(24, stepX * 0.68));

    const nodes = [
      svgEl('line', { x1: 0, y1: midY, x2: plotW, y2: midY, stroke: 'rgba(130,160,200,0.22)', 'stroke-dasharray': '3 3', 'stroke-width': 1 })
    ];
    const polyPts = [];
    use.forEach((u, i) => {
      const cx = synced ? u.x : (8 + (i / Math.max(use.length - 1, 1)) * (plotW - 16));
      if (cx < -barW || cx > plotW + barW) return;
      const bh = (Math.abs(u.d) / maxAbsD) * (H * 0.42);
      const yBar = u.d >= 0 ? midY - bh : midY;
      nodes.push(svgEl('rect', {
        x: (cx - barW / 2).toFixed(1),
        y: yBar.toFixed(1),
        width: barW.toFixed(1),
        height: Math.max(1, bh).toFixed(1),
        fill: u.d >= 0 ? 'rgba(24, 212, 156, 0.58)' : 'rgba(242, 78, 99, 0.58)',
        rx: 1
      }));
      const yLine = padY + (1 - (u.v - minV) / spanV) * (H - padY * 2);
      polyPts.push(`${cx.toFixed(1)},${yLine.toFixed(1)}`);
    });
    if (polyPts.length >= 2) {
      nodes.push(svgEl('polyline', { points: polyPts.join(' '), fill: 'none', stroke: '#f3d69b', 'stroke-width': 1.7 }));
    }
    deckSvgWrap.append(svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, style: 'width:100%;height:112px;display:block' }, nodes));
  }

  function renderCrowdTab(ext) {
    lastDeckExt = ext;
    deckMeta.replaceChildren();
    deckSvgWrap.replaceChildren();

    if (!ext || !ext.crowd) {
      deckMeta.append(el('span', { class: 'ths-p4-badge warn', text: 'Нет данных Binance L/S' }));
      deckSvgWrap.append(el('div', { class: 'ths-p4-deck-empty', text: 'Данные «Толпа и крупные» (Binance Global/Top L/S) недоступны для этой пары или региона.' }));
      return;
    }

    const gMap = new Map(ext.crowd.gls.map((x) => [Math.round(Number(x.timestamp) / 1000), Number(x.longAccount) * 100]));
    const pts = ext.crowd.tls
      .map((x) => {
        const t = Math.round(Number(x.timestamp) / 1000);
        const top = Number(x.longAccount) * 100;
        const glb = gMap.get(t);
        return { t, g: glb, top };
      })
      .filter((p) => Number.isFinite(p.g) && Number.isFinite(p.top));

    if (pts.length < 3) return;
    const lastG = pts.at(-1).g;
    const lastT = pts.at(-1).top;
    const gap = lastT - lastG;
    const gapCls = Math.abs(gap) >= 8 ? (gap > 0 ? 'up' : 'down') : 'blue';

    deckMeta.append(
      el('span', { class: 'ths-p4-badge warn', text: `Толпа ${lastG.toFixed(1)}% лонг` }),
      el('span', { class: 'ths-p4-badge blue', text: `Крупные ${lastT.toFixed(1)}% лонг` }),
      el('span', { class: `ths-p4-badge ${gapCls}`, text: `Разрыв ${gap >= 0 ? '+' : ''}${gap.toFixed(1)} п.п.` })
    );

    if (!p4Prefs.bottomDeck) return;

    const W = Math.max(320, deckSvgWrap.clientWidth || chartBox.clientWidth || 600);
    const plotW = Math.max(200, W - 58);
    const H = 112, padY = 12;

    const mapped = pts.map((p) => ({ ...p, x: timeToDeckX(p.t, W) })).filter((p) => p.x != null);
    const vis = mapped.filter((p) => p.x >= -24 && p.x <= plotW + 24);
    const use = vis.length >= 3 ? vis : mapped.slice(-48);
    const synced = vis.length >= 3;

    const all = use.flatMap((u) => [u.g, u.top]);
    const minV = Math.max(0, Math.min(...all) - 3);
    const maxV = Math.min(100, Math.max(...all) + 3);
    const span = Math.max(maxV - minV, 5);

    const gLine = [];
    const tLine = [];
    use.forEach((u, i) => {
      const cx = synced ? u.x : (8 + (i / Math.max(use.length - 1, 1)) * (plotW - 16));
      const yg = padY + (1 - (u.g - minV) / span) * (H - padY * 2);
      const yt = padY + (1 - (u.top - minV) / span) * (H - padY * 2);
      gLine.push(`${cx.toFixed(1)},${yg.toFixed(1)}`);
      tLine.push(`${cx.toFixed(1)},${yt.toFixed(1)}`);
    });

    const nodes = [];
    if (50 >= minV && 50 <= maxV) {
      const y50 = padY + (1 - (50 - minV) / span) * (H - padY * 2);
      nodes.push(svgEl('line', { x1: 0, y1: y50.toFixed(1), x2: plotW, y2: y50.toFixed(1), stroke: 'rgba(130,160,200,0.22)', 'stroke-dasharray': '3 3', 'stroke-width': 1 }));
    }
    nodes.push(
      svgEl('polyline', { points: gLine.join(' '), fill: 'none', stroke: '#f0a64c', 'stroke-width': 1.9 }),
      svgEl('polyline', { points: tLine.join(' '), fill: 'none', stroke: '#5ea0ff', 'stroke-width': 1.9 })
    );
    deckSvgWrap.append(svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, style: 'width:100%;height:112px;display:block' }, nodes));
  }

  let deckSyncRaf = 0;
  function renderDeckSyncOnly() {
    if (!p4Prefs.bottomDeck || !lastDeckExt) return;
    if (activeDeckTab === 'oi') renderOITab(lastDeckExt);
    else if (activeDeckTab === 'crowd') renderCrowdTab(lastDeckExt);
  }
  const scheduleDeckSync = () => {
    if (!p4Prefs.bottomDeck || deckSyncRaf) return;
    if (activeDeckTab !== 'oi' && activeDeckTab !== 'crowd') return;
    deckSyncRaf = requestAnimationFrame(() => {
      deckSyncRaf = 0;
      renderDeckSyncOnly();
    });
  };
  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleDeckSync); } catch {}
  window.addEventListener('resize', scheduleDeckSync);

  function renderRangeTab() {
    const { bars, tf, periods } = getState();
    deckMeta.replaceChildren();
    deckSvgWrap.replaceChildren();

    const hBtns = [1, 2, 3].map((d) => {
      const b = el('button', { type: 'button', 'aria-pressed': String(d === rangeHorizon), text: `${d}д` });
      b.addEventListener('click', () => { rangeHorizon = d; renderRangeTab(); });
      return b;
    });
    deckMeta.append(el('div', { class: 'ths-p4-horizon' }, hBtns));

    if (!bars || bars.length < 30) {
      deckSvgWrap.append(el('div', { class: 'ths-p4-deck-empty', text: 'Недостаточно свечей для расчёта хода.' }));
      return;
    }
    const step = periods[tf] || 3600;
    const barsPerHorizon = Math.max(1, Math.round((rangeHorizon * 86400) / step));
    const closed = bars.slice(0, -1);
    const rets = [];
    for (let end = closed.length - 1; end - barsPerHorizon >= 0; end -= barsPerHorizon) {
      const a = closed[end - barsPerHorizon].close;
      const b = closed[end].close;
      if (a > 0) rets.push(((b - a) / a) * 100);
    }
    rets.reverse();
    if (rets.length < 4) {
      deckSvgWrap.append(el('div', { class: 'ths-p4-deck-empty', text: `На ТФ ${tf} всего ${rets.length} незав. пер. за ${rangeHorizon}д — переключи на 1ч, 4ч или 1Д.` }));
      return;
    }
    const absSorted = rets.map((r) => Math.abs(r)).sort((a, b) => a - b);
    const normPct = percentile(absSorted, 0.68);
    const rarePct = percentile(absSorted, 0.95);
    const curPx = bars.at(-1).close;
    const inNorm = rets.filter((r) => Math.abs(r) <= normPct).length;

    deckMeta.append(
      el('span', { text: `обычно ±${normPct.toFixed(1)}% (${fmtPx(curPx * (1 - normPct / 100))}–${fmtPx(curPx * (1 + normPct / 100))})` }),
      el('span', { class: 'ths-p4-badge warn', text: `редко ±${rarePct.toFixed(1)}%` }),
      el('span', { class: 'ths-p4-badge up', text: `${inNorm}/${rets.length} незав. пер.` })
    );
    if (rets.length < 8) {
      deckMeta.append(el('span', { class: 'ths-p4-badge warn', text: `⚠ малая выборка (n=${rets.length})` }));
    }

    const viewRets = rets.slice(-70);
    const W = 600, H = 116, padX = 8;
    const maxY = Math.max(rarePct * 1.25, ...viewRets.map(Math.abs), 1);
    const midY = H / 2;
    const toY = (v) => midY - (v / maxY) * (H * 0.44);
    const bw = Math.max(2, (W - padX * 2) / viewRets.length - 1.5);

    const nodes = [
      svgEl('line', { x1: padX, y1: midY, x2: W - padX, y2: midY, stroke: '#30353b', 'stroke-width': 1 }),
      svgEl('line', { x1: padX, y1: toY(normPct).toFixed(1), x2: W - padX, y2: toY(normPct).toFixed(1), stroke: '#efd094aa', 'stroke-width': 1 }),
      svgEl('line', { x1: padX, y1: toY(-normPct).toFixed(1), x2: W - padX, y2: toY(-normPct).toFixed(1), stroke: '#efd094aa', 'stroke-width': 1 }),
      svgEl('line', { x1: padX, y1: toY(rarePct).toFixed(1), x2: W - padX, y2: toY(rarePct).toFixed(1), stroke: '#73baff88', 'stroke-dasharray': '3 3', 'stroke-width': 1 }),
      svgEl('line', { x1: padX, y1: toY(-rarePct).toFixed(1), x2: W - padX, y2: toY(-rarePct).toFixed(1), stroke: '#73baff88', 'stroke-dasharray': '3 3', 'stroke-width': 1 })
    ];
    viewRets.forEach((r, i) => {
      const x = padX + (i / viewRets.length) * (W - padX * 2);
      const y = r >= 0 ? toY(r) : midY;
      const bh = Math.abs(toY(r) - midY);
      nodes.push(svgEl('rect', { x: x.toFixed(1), y: y.toFixed(1), width: bw.toFixed(1), height: Math.max(1, bh).toFixed(1), fill: r >= 0 ? '#57d6aeaa' : '#ff9191aa', rx: 1 }));
    });
    deckSvgWrap.append(svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' }, nodes));
  }

  let deckJob = 0;
  async function renderDeck() {
    if (activeDeckTab === 'range') {
      renderRangeTab();
      return;
    }
    const { coin, tf } = getState();
    const job = ++deckJob;
    deckMeta.replaceChildren(el('span', { class: 'ths-p4-label', text: 'Загрузка данных…' }));
    const ext = await fetchDeckExternal(coin, tf);
    if (job !== deckJob) return;
    if (activeDeckTab === 'oi') renderOITab(ext);
    else if (activeDeckTab === 'crowd') renderCrowdTab(ext);
  }

  // =========================================================
  // 4. ASIDE CARD: MTF CONSENSUS (15м / 1ч / 4ч / 1д)
  // =========================================================
  const mtfGrid = el('div', { class: 'ths-p4-mtf-grid' });
  const mtfBarFill = el('div', { class: 'ths-p4-balance-fill', style: 'width:50%' });
  const mtfLblUp = el('span', { class: 'up', text: 'покупатели 50%' });
  const mtfLblDn = el('span', { class: 'down', text: 'продавцы 50%' });
  const mtfCard = el('section', { class: 'ths-p4-card' }, [
    el('h2', {}, ['MTF-перевес', el('small', { text: 'EMA · структура · RSI' })]),
    mtfGrid,
    el('div', { class: 'ths-p4-balance-bar' }, [mtfBarFill]),
    el('div', { class: 'ths-p4-balance-labels' }, [mtfLblUp, mtfLblDn])
  ]);
  aside.append(mtfCard);

  const mtfCache = new Map();
  let mtfJob = 0;

  function scoreBarsBullPct(arr) {
    if (!arr || arr.length < 25) return null;
    const M = window.__THS_MATH__;
    const closed = arr.slice(0, -1);
    const closes = closed.map((b) => b.close);
    const lastVal = (a, fb) => {
      for (let i = a.length - 1; i >= 0; i--) if (Number.isFinite(a[i])) return a[i];
      return fb;
    };
    const e10 = lastVal(M.ema(closes, 10), closes.at(-1));
    const e25 = lastVal(M.ema(closes, Math.min(25, closes.length - 1)), closes.at(-1));
    const last = closed.at(-1);
    const rsi = M.rsi(closes, 14);
    // Recent 8-bar momentum
    const ref8 = closes[Math.max(0, closes.length - 9)];
    const mom = ref8 > 0 ? ((last.close - ref8) / ref8) * 100 : 0;

    let score = 50;
    score += last.close > e10 ? 11 : -11;
    score += e10 > e25 ? 12 : -12;
    score += (rsi - 50) * 0.42;
    score += Math.max(-10, Math.min(10, mom * 2.5));
    score += last.close >= last.open ? 4 : -4;
    return Math.round(Math.max(12, Math.min(88, score)));
  }

  async function fetchHlCandles(coin, interval, count = 60) {
    const stepMs = { '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 }[interval] || 3600000;
    const endTime = Date.now();
    const startTime = endTime - stepMs * count;
    try {
      const r = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'candleSnapshot', req: { coin, interval, startTime, endTime } })
      });
      if (!r.ok) return null;
      const raw = await r.json();
      if (!Array.isArray(raw) || raw.length < 20) return null;
      return raw.map((c) => ({ open: Number(c.o), high: Number(c.h), low: Number(c.l), close: Number(c.c) }));
    } catch {
      return null;
    }
  }

  async function updateMtfConsensus() {
    const { coin, tf, bars } = getState();
    const job = ++mtfJob;
    const cached = mtfCache.get(coin);
    const tfs = [
      { id: '15m', label: '15м' },
      { id: '1h', label: '1ч' },
      { id: '4h', label: '4ч' },
      { id: '1d', label: '1д' }
    ];

    let scores = cached && Date.now() - cached.ts < 90000 ? { ...cached.scores } : null;
    if (!scores) {
      scores = {};
      await Promise.all(tfs.map(async ({ id }) => {
        if (id === tf && bars && bars.length >= 25) {
          scores[id] = scoreBarsBullPct(bars);
        } else {
          const arr = typeof api.getCandles === 'function' ? await api.getCandles(coin, id, 120) : await fetchHlCandles(coin, id, 60);
          scores[id] = scoreBarsBullPct(arr);
        }
      }));
      if (job !== mtfJob) return;
      mtfCache.set(coin, { ts: Date.now(), scores });
    } else if (bars && bars.length >= 25) {
      scores[tf] = scoreBarsBullPct(bars);
    }

    mtfGrid.replaceChildren();
    const valid = [];
    tfs.forEach(({ id, label }) => {
      const s = scores[id];
      const bull = s != null ? s >= 50 : true;
      const shown = s != null ? (bull ? s : 100 - s) : null;
      if (s != null) valid.push(s);
      mtfGrid.append(el('div', { class: `ths-p4-mtf-tile${id === tf ? ' active' : ''}` }, [
        el('div', { class: 'ths-p4-mtf-tf', text: label }),
        el('div', { class: `ths-p4-mtf-val ${s == null ? '' : (bull ? 'up' : 'down')}`, text: shown == null ? '—' : `${bull ? '▲' : '▼'} ${shown}%` }),
        el('div', { class: 'ths-p4-mtf-sub', text: s == null ? '' : (bull ? 'лонг' : 'шорт') })
      ]));
    });
    const avg = valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : 50;
    mtfBarFill.style.width = `${avg}%`;
    mtfLblUp.textContent = `покупатели ${avg}%`;
    mtfLblDn.textContent = `продавцы ${100 - avg}%`;
  }

  // =========================================================
  // 5. ASIDE CARD: 8 FALSE BREAKOUT PATTERNS + UNFILLED IMPULSES
  // =========================================================
  const fbList = el('div', { class: 'ths-p4-fb-list' });
  const fbStat = el('div', { class: 'ths-p4-stat-row' });
  const fbCard = el('section', { class: 'ths-p4-card' }, [
    el('h2', {}, ['Ложный пробой (8 паттернов)', el('small', { text: 'S/R + Умный' })]),
    fbList,
    fbStat
  ]);
  aside.append(fbCard);

  function detectFalseBreakoutsAtLevel(closed, level, isResistance, label, atr) {
    const hits = [];
    const n = closed.length;
    const start = Math.max(2, n - 45);
    const minPoke = atr * 0.08;

    for (let i = start; i < n; i++) {
      const b = closed[i];
      const body = Math.abs(b.close - b.open);
      const upperWick = b.high - Math.max(b.open, b.close);
      const lowerWick = Math.min(b.open, b.close) - b.low;

      if (isResistance) {
        const wicked = b.high > level + minPoke && b.close <= level;
        if (wicked) {
          // Check consecutive wicks
          let streak = 1;
          while (i - streak >= 0 && closed[i - streak].high > level + minPoke && closed[i - streak].close <= level) streak++;
          if (streak >= 3) hits.push({ i, name: `Серия проколов (${streak})`, side: 'Шорт', level, label });
          else if (streak === 2) hits.push({ i, name: 'Двойной хвост', side: 'Шорт', level, label });
          else if (upperWick >= Math.max(body * 2, atr * 0.35)) hits.push({ i, name: 'Пинбар', side: 'Шорт', level, label });
          else hits.push({ i, name: 'Хвостом', side: 'Шорт', level, label });
          continue;
        }
        // Return after closing above level
        if (b.close <= level && closed[i - 1].close > level) {
          let above = 0;
          while (i - 1 - above >= 0 && closed[i - 1 - above].close > level && above < 26) above++;
          if (above === 1) {
            const prev = closed[i - 1];
            const eng = b.open >= Math.max(prev.open, prev.close) && b.close <= Math.min(prev.open, prev.close);
            hits.push({ i, name: eng ? 'Поглощение у уровня' : 'Двумя свечами', side: 'Шорт', level, label });
          } else if (above >= 2 && above <= 5) {
            hits.push({ i, name: `Комбинацией (${above} св.)`, side: 'Шорт', level, label });
          } else if (above >= 6 && above <= 24) {
            hits.push({ i, name: `Долгий возврат (${above} св.)`, side: 'Шорт', level, label });
          }
        }
      } else {
        const wicked = b.low < level - minPoke && b.close >= level;
        if (wicked) {
          let streak = 1;
          while (i - streak >= 0 && closed[i - streak].low < level - minPoke && closed[i - streak].close >= level) streak++;
          if (streak >= 3) hits.push({ i, name: `Серия проколов (${streak})`, side: 'Лонг', level, label });
          else if (streak === 2) hits.push({ i, name: 'Двойной хвост', side: 'Лонг', level, label });
          else if (lowerWick >= Math.max(body * 2, atr * 0.35)) hits.push({ i, name: 'Пинбар', side: 'Лонг', level, label });
          else hits.push({ i, name: 'Хвостом', side: 'Лонг', level, label });
          continue;
        }
        if (b.close >= level && closed[i - 1].close < level) {
          let below = 0;
          while (i - 1 - below >= 0 && closed[i - 1 - below].close < level && below < 26) below++;
          if (below === 1) {
            const prev = closed[i - 1];
            const eng = b.open <= Math.min(prev.open, prev.close) && b.close >= Math.max(prev.open, prev.close);
            hits.push({ i, name: eng ? 'Поглощение у уровня' : 'Двумя свечами', side: 'Лонг', level, label });
          } else if (below >= 2 && below <= 5) {
            hits.push({ i, name: `Комбинацией (${below} св.)`, side: 'Лонг', level, label });
          } else if (below >= 6 && below <= 24) {
            hits.push({ i, name: `Долгий возврат (${below} св.)`, side: 'Лонг', level, label });
          }
        }
      }
    }
    return hits;
  }

  function updateFalseBreakouts() {
    const { coin, bars, data } = getState();
    fbList.replaceChildren();
    fbStat.replaceChildren();
    if (!bars || bars.length < 30 || !data) return;
    const closed = bars.slice(0, -1);
    const atr = data.atr || closed.at(-1).close * 0.01;
    const px = bars.at(-1).close;

    const allHits = [
      ...detectFalseBreakoutsAtLevel(closed, data.high, true, 'Сопротивление', atr),
      ...detectFalseBreakoutsAtLevel(closed, data.low, false, 'Поддержка', atr)
    ];
    const sl = smartLevels[coin];
    if (sl) {
      allHits.push(
        ...detectFalseBreakoutsAtLevel(closed, sl.price, sl.price >= px, 'Умный уровень', atr)
      );
    }

    // Keep latest 4 distinct events
    allHits.sort((a, b) => b.i - a.i);
    const top = allHits.slice(0, 4);
    if (!top.length) {
      fbList.append(el('div', { class: 'ths-p4-fb-item', text: 'За последние 45 свечей ложных пробоев на ключевых S/R не зафиксировано.' }));
    } else {
      top.forEach((h) => {
        const ago = closed.length - 1 - h.i;
        const agoTxt = ago === 0 ? 'последняя свеча' : `${ago} св. назад`;
        fbList.append(el('div', { class: 'ths-p4-fb-item' }, [
          el('div', { class: 'ths-p4-fb-top' }, [
            el('span', { class: 'ths-p4-fb-name', text: h.name }),
            el('span', { class: `ths-p4-badge ${h.side === 'Лонг' ? 'up' : 'down'}`, text: h.side })
          ]),
          el('div', { class: 'ths-p4-fb-meta', text: `${h.label} ${fmtPx(h.level)} · ${agoTxt}` })
        ]));
      });
    }

    // Historical breakout vs bounce rate on 20-bar extremes across loaded history
    let brkCont = 0, brkFail = 0;
    for (let i = 22; i < closed.length - 8; i++) {
      let hi20 = -Infinity, lo20 = Infinity;
      for (let k = i - 20; k < i; k++) {
        if (closed[k].high > hi20) hi20 = closed[k].high;
        if (closed[k].low < lo20) lo20 = closed[k].low;
      }
      if (closed[i].close > hi20) {
        let hitCont = false;
        for (let f = i + 1; f <= i + 6; f++) {
          if (closed[f].high >= hi20 + atr * 1.2) { hitCont = true; break; }
        }
        if (hitCont) brkCont++; else brkFail++;
      } else if (closed[i].close < lo20) {
        let hitCont = false;
        for (let f = i + 1; f <= i + 6; f++) {
          if (closed[f].low <= lo20 - atr * 1.2) { hitCont = true; break; }
        }
        if (hitCont) brkCont++; else brkFail++;
      }
    }
    const tot = brkCont + brkFail;
    if (tot >= 4) {
      const pCont = Math.round((brkCont / tot) * 100);
      fbStat.append(el('span', { text: `История пробоев (${tot}): продолжение ${pCont}% · возврат ${100 - pCont}%` }));
    }

    // Unfilled impulse candle opens (body >= 1.6 ATR, untouched since)
    const impulses = [];
    for (let i = Math.max(0, closed.length - 120); i < closed.length - 1; i++) {
      const b = closed[i];
      if (Math.abs(b.close - b.open) < atr * 1.6) continue;
      let filled = false;
      for (let j = i + 1; j < bars.length; j++) {
        if (bars[j].low <= b.open && bars[j].high >= b.open) { filled = true; break; }
      }
      if (!filled) impulses.push({ open: b.open, up: b.close > b.open, dist: Math.abs(b.open - px) });
    }
    impulses.sort((a, b) => a.dist - b.dist);
    if (impulses.length) {
      const impStr = impulses.slice(0, 2).map((m) => `${m.up ? '↑' : '↓'} ${fmtPx(m.open)}`).join(' · ');
      fbStat.append(el('span', { text: `Непоглощённые импульсы: ${impStr}` }));
    }
  }

  // =========================================================
  // 6. RISK CALCULATOR UPGRADE: BALANCE AFTER SL/TP + LIQ + EMPIRICAL TP CHANCE
  // =========================================================
  const riskPanel = document.querySelector('.ths-panel');
  const riskOut = riskPanel?.querySelector('.ths-risk-out');
  const riskExtra = el('div', { class: 'ths-p4-risk-extra', hidden: '' });
  if (riskOut) riskOut.after(riskExtra);

  function updateRiskExtra() {
    if (!riskPanel || !riskExtra) return;
    let rs = null;
    try { rs = JSON.parse(localStorage.getItem('ths-radar-risk-v1')); } catch {}
    if (!rs) { riskExtra.hidden = true; return; }
    const dep = Number(rs.deposit);
    const rPct = Number(rs.riskPct);
    const en = Number(rs.entry);
    const st = Number(rs.stop);
    const lev = Math.max(1, Number(rs.leverage) || 1);
    const isL = rs.side !== 'short';
    if (!(dep > 0 && rPct > 0 && en > 0 && st > 0 && en !== st) || (isL && st >= en) || (!isL && st <= en)) {
      riskExtra.hidden = true;
      return;
    }
    const dist = Math.abs(en - st);
    const tp1 = Number(rs.tp1) > 0 ? Number(rs.tp1) : (isL ? en + dist * 1.5 : en - dist * 1.5);
    const rr = Math.abs(tp1 - en) / dist;
    const riskUsd = dep * (rPct / 100);
    const tp1Usd = riskUsd * rr;
    const liqPx = isL ? en * (1 - 0.9 / lev) : en * (1 + 0.9 / lev);

    // Empirical TP1-before-SL probability across loaded bars
    const { bars } = getState();
    let empTxt = `безубыток ${Math.round(100 / (1 + rr))}%`;
    if (bars && bars.length > 40) {
      const closed = bars.slice(0, -1);
      const slPct = dist / en;
      const tpPct = Math.abs(tp1 - en) / en;
      let wins = 0, losses = 0;
      for (let i = 0; i < closed.length - 25; i++) {
        const e0 = closed[i].close;
        const sl0 = isL ? e0 * (1 - slPct) : e0 * (1 + slPct);
        const tp0 = isL ? e0 * (1 + tpPct) : e0 * (1 - tpPct);
        for (let j = i + 1; j < Math.min(closed.length, i + 40); j++) {
          const b = closed[j];
          const hitSl = isL ? b.low <= sl0 : b.high >= sl0;
          const hitTp = isL ? b.high >= tp0 : b.low <= tp0;
          if (hitSl && hitTp) { losses++; break; }
          if (hitSl) { losses++; break; }
          if (hitTp) { wins++; break; }
        }
      }
      const nSim = wins + losses;
      if (nSim >= 10) {
        const pWin = Math.round((wins / nSim) * 100);
        const pBe = Math.round(100 / (1 + rr));
        empTxt = `${pWin}% по истории (${nSim} сд.) · безубыток ${pBe}%`;
      }
    }

    riskExtra.replaceChildren(
      el('span', {}, ['Баланс SL/TP1: ', el('b', { class: 'down', text: `$${(dep - riskUsd).toFixed(0)}` }), ' / ', el('b', { class: 'up', text: `$${(dep + tp1Usd).toFixed(0)}` })]),
      el('span', {}, [`Ликв. (×${lev}): `, el('b', { text: liqPx > 0 ? `≈ ${fmtPx(liqPx)}` : '—' })]),
      el('span', {}, ['Шанс TP1 раньше SL: ', el('b', { text: empTxt })])
    );
    riskExtra.hidden = false;
  }

  if (riskPanel) {
    riskPanel.addEventListener('input', () => setTimeout(updateRiskExtra, 30));
    riskPanel.addEventListener('click', () => setTimeout(updateRiskExtra, 30));
  }

  // =========================================================
  // 7. SYNC ALL ON ths:painted
  // =========================================================
  function onPainted() {
    drawFocusLines();
    renderSmartLevel();
    drawP4Layers();
    renderDeck();
    updateMtfConsensus();
    updateFalseBreakouts();
    updateRiskExtra();
  }


  // =========================================================
  // 8. COLLAPSIBLE ASIDE CARDS + SIDEBAR TOGGLE
  // =========================================================
  const terminalEl = byId('terminal');
  const asideStateKey = 'ths-radar-aside-v1';
  let asideState = { hidden: false, collapsed: {} };
  try {
    const sv = JSON.parse(localStorage.getItem(asideStateKey));
    if (sv && typeof sv === 'object') asideState = { hidden: !!sv.hidden, collapsed: sv.collapsed || {} };
  } catch {}
  const saveAsideState = () => { try { localStorage.setItem(asideStateKey, JSON.stringify(asideState)); } catch {} };

  const asideToggleBtn = el('button', {
    type: 'button',
    class: 'ths-p4-chip',
    'aria-pressed': String(asideState.hidden),
    title: 'Скрыть или показать правую панель с карточками',
    text: asideState.hidden ? '◫ Показать панель' : '◫ Скрыть панель'
  });
  function applyAsideHidden() {
    if (!terminalEl) return;
    terminalEl.classList.toggle('ths-aside-hidden', asideState.hidden);
    asideToggleBtn.setAttribute('aria-pressed', String(asideState.hidden));
    asideToggleBtn.textContent = asideState.hidden ? '◫ Показать панель' : '◫ Скрыть панель';
    setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
  }
  asideToggleBtn.addEventListener('click', () => {
    asideState.hidden = !asideState.hidden;
    saveAsideState();
    applyAsideHidden();
  });
  p4Bar.append(el('span', { class: 'ths-p4-sep' }), el('div', { class: 'ths-p4-group' }, [asideToggleBtn]));
  applyAsideHidden();

  function bindCollapsibleCards() {
    const cards = aside.querySelectorAll(':scope > section');
    cards.forEach((sec, idx) => {
      if (sec.dataset.thsCollapsible === '1') return;
      const h2 = sec.querySelector(':scope > h2');
      if (!h2) return;
      sec.dataset.thsCollapsible = '1';
      const key = (h2.textContent || `card_${idx}`).trim().slice(0, 32);
      if (asideState.collapsed[key]) sec.classList.add('ths-collapsed');
      h2.addEventListener('click', () => {
        const isCol = sec.classList.toggle('ths-collapsed');
        asideState.collapsed[key] = isCol;
        saveAsideState();
      });
    });
  }
  bindCollapsibleCards();
  // Re-bind shortly after load in case other deferred scripts appended cards
  setTimeout(bindCollapsibleCards, 300);

  /* v4.1: PDF Guide button in top bar + ARGUS archive hint */
  function mountGuideBtn() {
    const actions = document.querySelector('.ths-bar-actions');
    if (!actions || actions.querySelector('.ths-guide-link')) return;
    const link = el('a', {
      class: 'ths-btn ths-guide-link',
      href: './RADAR_LITE_User_Guide_THS.pdf',
      target: '_blank',
      rel: 'noopener',
      title: 'Открыть подробное PDF-руководство по RADAR LITE',
      text: '📘 Инструкция'
    });
    actions.appendChild(link);
  }
  mountGuideBtn();
  setTimeout(mountGuideBtn, 250);

  /* Clarify ARGUS archive accumulation when selected window has no span yet */
  const freshEl = document.getElementById('fresh');
  const scanTabEl = document.getElementById('scanTab');
  if (freshEl && scanTabEl) {
    const mo = new MutationObserver(() => {
      if (scanTabEl.getAttribute('aria-pressed') !== 'true') return;
      const t = freshEl.textContent || '';
      if (t.includes('Топ-100') && !t.includes('Окно') && !t.includes('Архив')) {
        freshEl.textContent = t + ' · Архив для окна накапливается';
      }
    });
    mo.observe(freshEl, { childList: true, characterData: true, subtree: true });
  }

  window.__THS_P4_STATE__ = {
    getSltp: () => lastSafeLevels,
    computeSltp: (b, d) => (b && b.length >= 25 && d ? computeSafeSLTP(b, d) : null),
    computeLadder: (b, d) => (b && b.length >= 40 && d ? computeImpulseLadder(b, d) : null)
  };
  window.addEventListener('ths:painted', onPainted);
  if (getState().bars && getState().bars.length) onPainted();
})();