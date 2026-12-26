// The profile reads the same price bins as MAGNET. It never rescales the balance.
window.createMagnetProfile = function ({
  host,
  extend,
  series,
  checkbox,
  setCheckbox,
  schedule,
  zones,
  fmtPx,
  fmtUsd,
}) {
  const key = 'ths.profile.v2';
  const spec = {
    mode: ['Вид', { curve: 'Контур', bars: 'Гистограмма' }],
    range: ['Диапазон', { auto: 'Авто', 5: '±5%', 10: '±10%', 20: '±20%' }],
    count: ['Пиков на сторону', { 3: '3', 5: '5', 7: '7' }],
    label: [
      'Подписи',
      {
        dist: 'Сумма и расстояние',
        amount: 'Сумма',
        share: 'Доля профиля',
        change: 'Изменение за 24 ч',
        off: 'Без сумм',
      },
    ],
    width: ['Ширина', { small: 'Узкий', medium: 'Средний', large: 'Широкий' }],
    prev: ['Контур 24 ч', { yes: 'Показать', no: 'Скрыть' }],
    glow: ['Свечение', { yes: 'Вкл', no: 'Выкл' }],
  };
  const cfg = {
    mode: 'curve',
    range: 'auto',
    count: '3',
    label: 'dist',
    width: 'medium',
    prev: 'yes',
    glow: 'yes',
    alpha: '65',
  };
  try {
    const saved = JSON.parse(localStorage.getItem(key)) || {};
    for (const k of Object.keys(spec)) if (Object.hasOwn(spec[k][1], saved[k])) cfg[k] = String(saved[k]);
    if (+saved.alpha >= 15 && +saved.alpha <= 100) cfg.alpha = String(saved.alpha);
  } catch {}
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const root = el('div', 'mp-root');
  const canvas = el('canvas', 'mp-canvas');
  const tip = el('div', 'mp-tip');
  const controls = el('details', 'mp-options');
  const note = el('div', 'mp-note');
  controls.append(el('summary', '', 'Профиль 2.0 · Настройки'));
  for (const [name, [caption, values]] of Object.entries(spec)) {
    const label = el('label', '', caption);
    const input = el('select', '');
    input.name = name;
    for (const [value, title] of Object.entries(values)) input.add(new Option(title, value));
    input.value = cfg[name];
    label.append(input);
    controls.append(label);
  }
  const alpha = el('input', '');
  Object.assign(alpha, {
    type: 'range',
    name: 'alpha',
    min: '15',
    max: '100',
    step: '5',
    value: cfg.alpha,
  });
  const opacity = el('label', '', 'Насыщенность');
  opacity.append(alpha);
  controls.append(opacity, note);
  tip.hidden = root.hidden = true;
  root.append(el('div', 'mp-band'), canvas, tip);
  host.append(root);
  let selected = null,
    hovered = null,
    lastModel,
    lastLayout;
  const pins = new Map();
  function reset() {
    selected = hovered = lastLayout = null;
    tip.hidden = true;
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(cfg));
    } catch {}
    reset();
    schedule();
  }
  controls.oninput = (e) => {
    if (!Object.hasOwn(cfg, e.target.name)) return;
    cfg[e.target.name] = e.target.value;
    save();
  };
  function peaks(model, n = +cfg.count) {
    const band = cfg.range === 'auto' ? 1 : +cfg.range / 100;
    return zones(cfg.range === '20' ? extend(model) : model, n, band);
  }
  const signed = (value) => (value > 0 ? '+' : '') + value.toFixed(1).replace('.', ',') + '%';
  function delta(z) {
    const before = z.usd - z.deltaUsd;
    return before > 0 ? signed((100 * z.deltaUsd) / before) : 'новая';
  }
  function quality(model) {
    return model.estimatedOi ? 'OI оценён по обороту' : 'OI Hyperliquid';
  }
  function describe(z, model) {
    return (
      (z.side === 'short' ? 'Шорты' : 'Лонги') +
      ' · ≈' +
      fmtUsd(z.usd) +
      ' · ' +
      fmtPx(z.pxLo) +
      ' – ' +
      fmtPx(z.pxHi) +
      '. Центр ' +
      fmtPx(z.price) +
      ' (' +
      signed(z.distPct) +
      '). За 24 ч: ' +
      delta(z) +
      '. ' +
      quality(model) +
      '.'
    );
  }
  function hide() {
    root.hidden = true;
    reset();
  }
  function pinFor(id) {
    if (pins.has(id)) return pins.get(id);
    const pin = el('button', 'mp-pin');
    pin.type = 'button';
    pin.onpointerenter = (e) => {
      if (e.pointerType === 'mouse' && !selected) {
        hovered = id;
        schedule();
      }
    };
    pin.onpointerleave = () => {
      hovered = null;
      schedule();
    };
    pin.onfocus = () => {
      hovered = id;
      schedule();
    };
    pin.onblur = () => {
      hovered = null;
      schedule();
    };
    pin.onclick = (e) => {
      e.stopPropagation();
      selected = selected === id ? null : id;
      hovered = null;
      schedule();
    };
    pin.onpointerdown = (e) => e.stopPropagation();
    pin.onkeydown = (e) => {
      if (e.key === 'Escape') {
        reset();
        pin.blur();
        schedule();
      }
    };
    pins.set(id, pin);
    root.append(pin);
    return pin;
  }
  host.addEventListener(
    'pointerdown',
    (e) => {
      if (selected && !root.contains(e.target)) {
        reset();
        schedule();
      }
    },
    true,
  );
  function contourWidth(right) {
    return Math.round(Math.min(right * 0.24, { small: 80, medium: 126, large: 188 }[cfg.width]));
  }

  function space(right) {
    const labels = cfg.label === 'off' ? 0 : right > 440 ? 165 : 84;
    // On phones share horizontal space with the contour, keeping the peak visible.
    return Math.min(contourWidth(right) + labels + 12, Math.max(94, right * 0.40));
  }

  function draw(model, right, height) {
    if (!checkbox.checked || !model || !right || height < 90) return hide();
    if (cfg.range === '20') model = extend(model);
    const { minPx, step, shortBins, longBins } = model.nowSnap;
    const width = contourWidth(right);
    const bottom = height - 27;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const toY = (price) => series.priceToCoordinate(price);
    const light = document.body.dataset.thsMode === 'light';
    const layout = [
      right,
      height,
      toY(minPx),
      toY(model.refPrice),
      toY(minPx + step * shortBins.length),
      selected,
      hovered,
      dpr,
      light,
    ].join('/');
    if (lastModel === model && lastLayout === layout && !root.hidden) return;
    if (lastModel && (lastModel.coin !== model.coin || lastModel.tf !== model.tf)) reset();
    lastModel = model;
    lastLayout = layout;
    root.hidden = false;
    const band = cfg.range === 'auto' ? 1 : +cfg.range / 100;
    const samples = [];
    let maximum = 0,
      total = 0;
    for (let i = 0; i < shortBins.length; i++) {
      const price = minPx + (i + 0.5) * step;
      if (Math.abs(price / model.refPrice - 1) > band) continue;
      const side = price > model.refPrice ? 'short' : 'long';
      const bins = side + 'Bins';
      const value = model.nowSnap[bins][i];
      const prev = model.prevSnap[bins][i];
      const y = toY(price);
      if (!Number.isFinite(y)) continue;
      total += value;
      maximum = Math.max(maximum, value, cfg.prev === 'yes' ? prev : 0);
      samples.push({ i, price, y, value, prev, side });
    }
    const left = Math.max(0, right - width - 195);
    canvas.width = Math.ceil((right - left) * dpr);
    canvas.height = Math.ceil(bottom * dpr);
    Object.assign(canvas.style, { left: left + 'px', width: right - left + 'px', height: bottom + 'px' });
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.translate(-left, 0);
    const x = (value) => right - (width * value) / (maximum || 1);
    const colors = light ? { short: '#008763', long: '#c02c49' } : { short: '#31e3a4', long: '#ff596d' };
    const enabled = new Set();
    tip.hidden = true;
    const occupied = [];
    for (const side of ['short', 'long']) {
      const pts = samples.filter((p) => p.side === side);
      if (!pts.length) continue;
      const color = colors[side];
      const dy = Math.abs(toY(pts[0].price + step) - pts[0].y);
      ctx.save();
      ctx.globalAlpha = +cfg.alpha / 100;
      ctx.fillStyle = color;
      if (cfg.mode === 'bars') {
        for (const p of pts)
          if (p.value) ctx.fillRect(x(p.value), p.y - dy / 2, right - x(p.value), Math.max(1, dy - 0.7));
      } else {
        ctx.beginPath();
        ctx.moveTo(right, pts[0].y + dy / 2);
        for (const p of pts) ctx.lineTo(x(p.value), p.y);
        ctx.lineTo(right, pts.at(-1).y - dy / 2);
        const grad = ctx.createLinearGradient(right - width, 0, right, 0);
        grad.addColorStop(0, color + 'ed');
        grad.addColorStop(1, color + '26');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      if (cfg.prev === 'yes') {
        ctx.beginPath();
        pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](x(p.prev), p.y));
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = light ? '#475569' : '#d0dded';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }
    note.textContent =
      'Оценка MAGNET · ' +
      quality(model) +
      '. Сетка ' +
      fmtPx(minPx) +
      ' – ' +
      fmtPx(model.nowSnap.maxPx) +
      '. Авто — вся исходная сетка. Пунктир — оценка 24 ч назад. Доля от суммы в выбранном диапазоне. Баланс рассчитан отдельно в пределах ±10%.';
    // Rank only visible peaks. Off-screen values must not exhaust the label budget.
    const matches = peaks(model, 7).sort((a, b) => b.usd - a.usd);
    const counts = { short: 0, long: 0 };
    for (const z of matches) {
      if (cfg.label === 'off' || !z.usd) break;
      if (counts[z.side] >= +cfg.count) continue;
      const point = samples.find((p) => p.i === z.peakIndex && p.side === z.side);
      if (!point || point.y < 10 || point.y > bottom - 10) continue;
      const id = z.side + z.peakIndex;
      const px = x(point.value),
        py = point.y,
        color = colors[z.side];
      const extra = {
        dist: signed(z.distPct),
        share: ((100 * z.usd) / (total || 1)).toFixed(1) + '%',
        change: delta(z),
      }[cfg.label];
      const label = '≈' + fmtUsd(z.usd) + (extra && right > 440 ? ' · ' + extra : '');
      const pin = pinFor(id);
      pin.hidden = false;
      if (pin.textContent !== label) pin.textContent = label;
      pin.setAttribute('aria-label', describe(z, model));
      pin.style.setProperty('--mp-color', color);
      pin.classList.toggle('mp-glow', cfg.glow === 'yes');
      const boxWidth = pin.offsetWidth;
      const x0 = Math.max(3, right - space(right) + 3, px - boxWidth - 14);
      let y = null;
      for (const shift of [0, -25, 25, -50, 50]) {
        if (!shift && x0 + boxWidth + 4 > px) continue;
        const cy = py + shift;
        if (cy < 14 || cy > bottom - 14 || occupied.some((v) => Math.abs(v - cy) < 24)) continue;
        y = cy;
        break;
      }
      if (y === null) {
        pin.hidden = true;
        continue;
      }
      pin.classList.toggle('mp-major', counts[z.side]++ === 0);
      occupied.push(y);
      enabled.add(id);
      pin.style.left = x0 + 'px';
      pin.style.top = y + 'px';
      pin.setAttribute('aria-pressed', String(selected === id));
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(Math.max(x0, Math.min(px, x0 + boxWidth)), y);
      ctx.lineTo(px, py);
      ctx.stroke();
      if (cfg.glow === 'yes') {
        ctx.shadowBlur = 12;
        ctx.shadowColor = color;
      }
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();
      if ((selected || hovered) === id) {
        tip.hidden = false;
        tip.style.left = Math.max(4, Math.min(right - 224, x0 - 32)) + 'px';
        tip.style.top = Math.max(2, y > bottom / 2 ? y - 147 : y + 15) + 'px';
        tip.style.borderColor = color;
        if (tip.dataset.id !== id || tip.model !== model || tip.pinned !== selected) {
          tip.dataset.id = id;
          tip.model = model;
          tip.pinned = selected;
          tip.replaceChildren(el('b', '', model.coin + ' · MAGNET'), el('div', '', describe(z, model)));
          if (selected) {
            const ask = el('button', '', 'Спросить THS AI ↗');
            ask.type = 'button';
            ask.onclick = () =>
              window.dispatchEvent(new CustomEvent('ths:profile-ask', { detail: { id } }));
            tip.append(ask);
          }
        }
        if (selected) {
          const lo = toY(z.pxHi),
            hi = toY(z.pxLo);
          root.style.setProperty('--mp-top', Math.max(0, lo) + 'px');
          root.style.setProperty(
            '--mp-height',
            Math.max(2, Math.min(bottom, hi) - Math.max(0, lo)) + 'px',
          );
          root.style.setProperty('--mp-width', right + 'px');
          root.style.setProperty('--mp-highlight', color);
        }
      }
    }
    for (const [id, pin] of pins)
      if (!enabled.has(id)) {
        pin.remove();
        pins.delete(id);
      }
    if (!enabled.has(selected)) selected = null;
    if (!enabled.has(hovered)) hovered = null;
    root.classList.toggle('mp-selected', !!selected);
  }
  return {
    draw,
    hide,
    space,
    peaks,
    describe,
    mount(panel) {
      panel.querySelector('.ths-p6-modes').after(controls);
    },
    show(n) {
      if (n) {
        cfg.count = String(n);
        controls.querySelector('[name=count]').value = cfg.count;
      }
      if (cfg.label === 'off') {
        cfg.label = 'dist';
        controls.querySelector('[name=label]').value = 'dist';
      }
      setCheckbox(checkbox, true);
      save();
    },
  };
};
