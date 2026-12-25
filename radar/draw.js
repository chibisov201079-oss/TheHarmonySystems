'use strict';
(() => {
  const api = window.__THS_RADAR__;
  const chartBox = document.getElementById('chart');
  if (!api || !chartBox) return;

  const { chart, series, getState, fmt } = api;

  const el = (tag, attrs = {}, children = []) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (v != null) n.setAttribute(k, String(v));
    }
    for (const c of children) if (c) n.append(c);
    return n;
  };

  const fmtPx = (n) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1000) return fmt(Math.round(v));
    if (a >= 10) return fmt(Number(v.toFixed(2)));
    if (a >= 0.1) return fmt(Number(v.toFixed(4)));
    return fmt(Number(v.toPrecision(4)));
  };

  const STORE_KEY = 'ths-radar-drawings-v1';
  let store = {};
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY));
    if (raw && typeof raw === 'object') store = raw;
  } catch {}
  const saveStore = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch {}
  };

  const curCoin = () => getState()?.coin || 'BTC';
  const getCoinList = () => {
    const c = curCoin();
    if (!Array.isArray(store[c])) store[c] = [];
    return store[c];
  };

  // Overlay Canvas (High-DPI)
  const canvas = el('canvas', { class: 'u2-draw-canvas' });
  chartBox.append(canvas);
  const ctx = canvas.getContext('2d');

  // Floating Left Vertical Drawing Dock
  const TOOLS = [
    { id: 'cursor', ico: '✚', title: 'Курсор (Esc)' },
    { id: 'ruler', ico: '📏', title: 'Линейка: % / $ / свечи и время (Shift+R)' },
    { id: 'hline', ico: '―', title: 'Горизонтальный уровень (Alt+H)' },
    { id: 'trend', ico: '╱', title: 'Линия тренда (Alt+T)' },
    { id: 'zone', ico: '▭', title: 'Прямоугольник / Зона (Alt+Z)' },
    { id: 'sep' },
    { id: 'laser', ico: '✨', title: 'Указка — светящийся след для обзоров (Alt+P)' },
    { id: 'spot', ico: '🔦', title: 'Прожектор — подсветка вокруг курсора (Alt+S)' },
    { id: 'sep' },
    { id: 'undo', ico: '↩', title: 'Отменить последний рисунок (Ctrl+Z)' },
    { id: 'clear', ico: '🗑', title: 'Удалить все рисунки на этой монете' }
  ];

  let activeTool = 'cursor';
  let draft = null; // in-progress 2-point drawing or active ruler
  let activeRuler = null; // temporary measurement box
  let laserPts = []; // { x, y, ts }
  let spotPt = null; // { x, y }
  let animRaf = 0;

  const btnMap = new Map();
  const countBadge = el('span', { class: 'u2-draw-cnt', hidden: '' });

  const dock = el('div', { class: 'u2-draw-dock', role: 'toolbar', 'aria-label': 'Инструменты рисования' });
  TOOLS.forEach((t) => {
    if (t.id === 'sep') {
      dock.append(el('div', { class: 'u2-draw-sep' }));
      return;
    }
    const b = el('button', {
      type: 'button',
      class: `u2-draw-btn${t.id === 'cursor' ? ' is-active' : ''}`,
      title: t.title,
      'data-tool': t.id,
      text: t.ico
    });
    if (t.id === 'clear') b.append(countBadge);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (t.id === 'undo') {
        const list = getCoinList();
        if (activeRuler) { activeRuler = null; }
        else if (list.length) { list.pop(); saveStore(); }
        syncBadge();
        renderAll();
        return;
      }
      if (t.id === 'clear') {
        store[curCoin()] = [];
        activeRuler = null;
        draft = null;
        saveStore();
        syncBadge();
        renderAll();
        return;
      }
      setTool(activeTool === t.id && t.id !== 'cursor' ? 'cursor' : t.id);
    });
    btnMap.set(t.id, b);
    dock.append(b);
  });
  const drawFab = el('button', {
    type: 'button',
    class: 'u2-draw-fab',
    'aria-expanded': 'false',
    title: 'Инструменты рисования',
    text: '✎'
  });
  drawFab.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = dock.classList.toggle('is-open');
    drawFab.classList.toggle('is-open', open);
    drawFab.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (dock.classList.contains('is-open') && !dock.contains(e.target) && e.target !== drawFab) {
      dock.classList.remove('is-open');
      drawFab.classList.remove('is-open');
      drawFab.setAttribute('aria-expanded', 'false');
    }
  });
  chartBox.append(drawFab, dock);

  function syncBadge() {
    const n = getCoinList().length;
    countBadge.textContent = String(n);
    countBadge.hidden = n === 0;
  }

  function setTool(id) {
    activeTool = id;
    draft = null;
    if (id !== 'spot') spotPt = null;
    if (id !== 'laser') laserPts = [];
    btnMap.forEach((b, k) => b.classList.toggle('is-active', k === id));
    const interactive = id === 'ruler' || id === 'hline' || id === 'trend' || id === 'zone';
    canvas.classList.toggle('is-interactive', interactive);
    renderAll();
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = chartBox.clientWidth;
    const h = chartBox.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    renderAll();
  }

  // Convert screen (x, y) -> data anchor { t, off, p }
  function ptToData(x, y) {
    const p = series.coordinateToPrice(y);
    if (p == null || !Number.isFinite(p)) return null;
    const ts = chart.timeScale();
    const t = ts.coordinateToTime(x);
    const logical = ts.coordinateToLogical(x);
    const bars = getState()?.bars || [];
    const lastIdx = Math.max(0, bars.length - 1);
    const off = logical != null && Number.isFinite(logical) ? (logical - lastIdx) : null;
    return { t: typeof t === 'number' ? t : null, off, p };
  }

  // Convert data anchor { t, off, p } -> screen (x, y)
  function dataToPt(anc) {
    if (!anc) return null;
    const y = series.priceToCoordinate(anc.p);
    if (y == null || !Number.isFinite(y)) return null;
    const ts = chart.timeScale();
    let x = null;
    if (anc.t != null) {
      x = ts.timeToCoordinate(anc.t);
    }
    if ((x == null || !Number.isFinite(x)) && anc.off != null) {
      const bars = getState()?.bars || [];
      const lastIdx = Math.max(0, bars.length - 1);
      x = ts.logicalToCoordinate(lastIdx + anc.off);
    }
    if (x == null || !Number.isFinite(x)) return null;
    return { x, y };
  }

  function tfSeconds() {
    const tf = getState()?.tf || '1h';
    if (tf === '15m') return 900;
    if (tf === '4h') return 14400;
    if (tf === '1d') return 86400;
    return 3600;
  }

  function fmtBarsDur(barDiff) {
    const absB = Math.max(0, Math.round(Math.abs(barDiff)));
    const sec = absB * tfSeconds();
    const hrs = Math.round(sec / 3600);
    let durStr = `${Math.round(sec / 60)}м`;
    if (hrs >= 48) durStr = `${(hrs / 24).toFixed(1).replace('.0', '')} дн`;
    else if (hrs >= 1) durStr = `${hrs} ч`;
    return `${absB} св. · ${durStr}`;
  }

  function drawRoundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function paintDrawingsToCtx(c, scaleX = 1, scaleY = 1, ox = 0, oy = 0, W = chartBox.clientWidth, H = chartBox.clientHeight) {
    const plotW = Math.max(100, W - 58);
    const list = getCoinList();
    const all = [...list];
    if (activeRuler) all.push(activeRuler);
    if (draft) all.push(draft);

    c.save();
    c.translate(ox, oy);
    c.scale(scaleX, scaleY);

    all.forEach((item) => {
      if (item.type === 'hline') {
        const y = series.priceToCoordinate(item.p);
        if (y == null || y < 0 || y > H - 22) return;
        c.strokeStyle = 'rgba(243, 214, 155, 0.85)';
        c.lineWidth = 1.5;
        c.setLineDash([5, 4]);
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(plotW, y);
        c.stroke();
        c.setLineDash([]);
        // Glass pill on left
        const lbl = fmtPx(item.p);
        c.font = '600 10.5px ui-monospace, SFMono-Regular, monospace';
        const tw = c.measureText(lbl).width + 16;
        drawRoundRect(c, 48, y - 10, tw, 20, 10);
        c.fillStyle = 'rgba(18, 24, 34, 0.55)';
        c.fill();
        c.strokeStyle = 'rgba(243, 214, 155, 0.65)';
        c.lineWidth = 1;
        c.stroke();
        c.fillStyle = '#f3d69b';
        c.fillText(lbl, 56, y + 3.5);
      } else if (item.type === 'trend') {
        const a = dataToPt(item.a);
        const b = dataToPt(item.b);
        if (!a || !b) return;
        c.strokeStyle = '#5ea0ff';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
        [a, b].forEach((pt) => {
          c.beginPath();
          c.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
          c.fillStyle = '#5ea0ff';
          c.fill();
        });
      } else if (item.type === 'zone') {
        const a = dataToPt(item.a);
        const b = dataToPt(item.b);
        if (!a || !b) return;
        const rx = Math.min(a.x, b.x);
        const ry = Math.min(a.y, b.y);
        const rw = Math.abs(b.x - a.x);
        const rh = Math.abs(b.y - a.y);
        c.fillStyle = 'rgba(94, 160, 255, 0.14)';
        c.strokeStyle = 'rgba(94, 160, 255, 0.65)';
        c.lineWidth = 1.2;
        c.fillRect(rx, ry, rw, rh);
        c.strokeRect(rx, ry, rw, rh);
      } else if (item.type === 'ruler') {
        const a = dataToPt(item.a);
        const b = dataToPt(item.b);
        if (!a || !b) return;
        const diff = item.b.p - item.a.p;
        const pct = item.a.p > 0 ? (diff / item.a.p) * 100 : 0;
        const isUp = diff >= 0;
        const col = isUp ? '#18d49c' : '#f24e63';
        const fill = isUp ? 'rgba(24, 212, 156, 0.15)' : 'rgba(242, 78, 99, 0.15)';
        const rx = Math.min(a.x, b.x);
        const ry = Math.min(a.y, b.y);
        const rw = Math.abs(b.x - a.x);
        const rh = Math.abs(b.y - a.y);
        c.fillStyle = fill;
        c.strokeStyle = col;
        c.lineWidth = 1.3;
        c.fillRect(rx, ry, rw, rh);
        c.strokeRect(rx, ry, rw, rh);

        // Center arrow
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.setLineDash([4, 3]);
        c.stroke();
        c.setLineDash([]);

        // Floating measurement badge
        const sign = isUp ? '+' : '−';
        const line1 = `${sign}${Math.abs(pct).toFixed(2)}%  (${sign}${fmtPx(Math.abs(diff))})`;
        const barDiff = (item.b.off != null && item.a.off != null) ? (item.b.off - item.a.off) : 0;
        const line2 = fmtBarsDur(barDiff);
        c.font = '700 11px ui-monospace, SFMono-Regular, monospace';
        const w1 = c.measureText(line1).width;
        c.font = '500 10px system-ui, sans-serif';
        const w2 = c.measureText(line2).width;
        const bw = Math.max(w1, w2) + 20;
        const bh = 36;
        const bx = Math.max(50, Math.min(plotW - bw - 8, (a.x + b.x) / 2 - bw / 2));
        const by = Math.max(10, Math.min(H - bh - 28, isUp ? ry - bh - 6 : ry + rh + 6));
        drawRoundRect(c, bx, by, bw, bh, 9);
        c.fillStyle = 'rgba(11, 17, 26, 0.84)';
        c.fill();
        c.strokeStyle = col;
        c.lineWidth = 1.2;
        c.stroke();
        c.fillStyle = col;
        c.font = '700 11px ui-monospace, SFMono-Regular, monospace';
        c.fillText(line1, bx + 10, by + 14);
        c.fillStyle = '#cbd5e1';
        c.font = '500 10px system-ui, sans-serif';
        c.fillText(line2, bx + 10, by + 28);
      }
    });

    c.restore();
  }

  function renderAll() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = chartBox.clientWidth;
    const h = chartBox.clientHeight;
    if (!w || !h) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Drawings & Ruler
    paintDrawingsToCtx(ctx, dpr, dpr, 0, 0, w, h);

    ctx.save();
    ctx.scale(dpr, dpr);

    // 2. Spotlight ("Прожектор")
    if (activeTool === 'spot' && spotPt) {
      const grad = ctx.createRadialGradient(spotPt.x, spotPt.y, 46, spotPt.x, spotPt.y, 175);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.55, 'rgba(6, 10, 18, 0.35)');
      grad.addColorStop(1, 'rgba(6, 10, 18, 0.72)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(spotPt.x, spotPt.y, 58, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(243, 214, 155, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 3. Laser Pointer Trail ("Указка")
    const now = performance.now();
    if (laserPts.length) {
      laserPts = laserPts.filter((pt) => now - pt.ts < 850);
      if (laserPts.length >= 2) {
        for (let i = 1; i < laserPts.length; i++) {
          const p0 = laserPts[i - 1];
          const p1 = laserPts[i];
          const age = 1 - (now - p1.ts) / 850;
          if (age <= 0) continue;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = `rgba(243, 214, 155, ${(age * 0.92).toFixed(2)})`;
          ctx.lineWidth = Math.max(1.2, age * 5.2);
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        const head = laserPts.at(-1);
        ctx.beginPath();
        ctx.arc(head.x, head.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#fff7d6';
        ctx.shadowColor = '#f3d69b';
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
        scheduleAnim();
      }
    }

    ctx.restore();
  }

  function scheduleAnim() {
    if (animRaf) return;
    animRaf = requestAnimationFrame(() => {
      animRaf = 0;
      renderAll();
    });
  }

  // Interactive Drawing Events on Canvas
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) {
      draft = null;
      activeRuler = null;
      setTool('cursor');
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const anc = ptToData(x, y);
    if (!anc) return;

    if (activeTool === 'hline') {
      getCoinList().push({ type: 'hline', p: anc.p });
      saveStore();
      syncBadge();
      setTool('cursor');
      return;
    }

    if (activeTool === 'trend' || activeTool === 'zone' || activeTool === 'ruler') {
      if (!draft) {
        if (activeTool === 'ruler') activeRuler = null;
        draft = { type: activeTool, a: anc, b: anc };
      } else {
        draft.b = anc;
        if (activeTool === 'ruler') {
          activeRuler = draft;
        } else {
          getCoinList().push(draft);
          saveStore();
          syncBadge();
        }
        draft = null;
        setTool('cursor');
      }
      renderAll();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!draft) return;
    const rect = canvas.getBoundingClientRect();
    const anc = ptToData(e.clientX - rect.left, e.clientY - rect.top);
    if (!anc) return;
    draft.b = anc;
    renderAll();
  });

  // Passive presenter effects (Laser & Spotlight) on chartBox
  chartBox.addEventListener('pointermove', (e) => {
    if (activeTool !== 'laser' && activeTool !== 'spot') return;
    const rect = chartBox.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (activeTool === 'spot') {
      spotPt = { x, y };
      renderAll();
    } else if (activeTool === 'laser') {
      laserPts.push({ x, y, ts: performance.now() });
      if (laserPts.length > 60) laserPts.shift();
      renderAll();
    }
  }, { passive: true });

  chartBox.addEventListener('pointerleave', () => {
    if (activeTool === 'spot') { spotPt = null; renderAll(); }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'Escape') {
      if (activeTool !== 'cursor' || draft || activeRuler) {
        draft = null;
        activeRuler = null;
        setTool('cursor');
      }
      return;
    }
    if (e.shiftKey && !e.altKey && !e.ctrlKey && e.code === 'KeyR') { e.preventDefault(); setTool('ruler'); return; }
    if (e.altKey && !e.ctrlKey && !e.shiftKey) {
      if (e.code === 'KeyH') { e.preventDefault(); setTool('hline'); }
      else if (e.code === 'KeyT') { e.preventDefault(); setTool('trend'); }
      else if (e.code === 'KeyZ') { e.preventDefault(); setTool('zone'); }
      else if (e.code === 'KeyP') { e.preventDefault(); setTool(activeTool === 'laser' ? 'cursor' : 'laser'); }
      else if (e.code === 'KeyS') { e.preventDefault(); setTool(activeTool === 'spot' ? 'cursor' : 'spot'); }
    }
  });

  // Keep drawings locked 1:1 with candles on zoom/pan/resize/coin-change
  let syncRaf = 0;
  const scheduleSync = () => {
    if (syncRaf) return;
    syncRaf = requestAnimationFrame(() => { syncRaf = 0; renderAll(); });
  };
  try { chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleSync); } catch {}
  chartBox.addEventListener('wheel', scheduleSync, { passive: true });
  chartBox.addEventListener('pointermove', (e) => { if (e.buttons) scheduleSync(); }, { passive: true });
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('ths:painted', () => {
    syncBadge();
    resizeCanvas();
  });

  // Export hook so Chart PNG screenshots include all user drawings & ruler!
  window.__THS_DRAW_ON_CANVAS__ = (targetCtx, ox, oy, targetW, targetH) => {
    const w = chartBox.clientWidth || targetW;
    const h = chartBox.clientHeight || targetH;
    paintDrawingsToCtx(targetCtx, targetW / w, targetH / h, ox, oy, w, h);
  };

  syncBadge();
  setTimeout(resizeCanvas, 180);
})();
