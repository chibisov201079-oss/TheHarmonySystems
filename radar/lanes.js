'use strict';
(() => {
  const slots = new Map(); // source -> Array<{ lane, x, y, w, h }>

  function clear(source) {
    if (!source) {
      slots.clear();
      return;
    }
    slots.delete(source);
  }

  function hasSource(source, lane) {
    const arr = slots.get(source);
    if (!arr || !arr.length) return false;
    if (!lane) return true;
    return arr.some((s) => s.lane === lane);
  }

  // Keep the contour at the price axis and reserve space for its amount labels.
  function profileSpace() {
    if (!document.getElementById('thsP6LiqProfile')?.checked) return 0;
    const right = window.__THS_RADAR__.chart.timeScale().width();
    return window.__THS_P6_MAGNET__?.profile.space(right) || 0;
  }

  function getRightOffset(lane, opts) {
    const w = (opts && opts.w) || window.innerWidth || 1280;
    const space = profileSpace();
    if (space) {
      const axis = w - window.__THS_RADAR__.chart.timeScale().width();
      return axis + space;
    }
    const profOn = !!document.getElementById('thsP6LiqProfile')?.checked;
    if (lane === 'axis') {
      if (w < 520) return profOn ? 114 : 58;
      return profOn ? 158 : 66;
    }
    if (lane === 'mid') {
      const hasP4Axis = hasSource('p4', 'axis');
      if (hasP4Axis) {
        if (w < 520) return profOn ? 124 : 66;
        if (w < 640) return profOn ? 176 : 136;
        return profOn ? 310 : 238;
      }
      return profOn ? (w < 520 ? 118 : 162) : (w < 520 ? 60 : 72);
    }
    return 72;
  }

  function useLeftLane(w) {
    const width = w || window.innerWidth || 1280;
    return width < 520 && hasSource('p4', 'axis');
  }

  function overlapsY(y, h, s, gap) {
    return y < s.y + s.h + gap && y + h + gap > s.y;
  }

  function overlapsRect(x, y, w, h, s, gap) {
    const sx = Number.isFinite(s.x) ? s.x : 0;
    const sw = Number.isFinite(s.w) && s.w > 0 ? s.w : 150;
    const xHit = x < sx + sw + gap && x + w + gap > sx;
    if (!xHit) return false;
    return y < s.y + s.h + gap && y + h + gap > s.y;
  }

  function collect(filterFn) {
    const out = [];
    for (const [src, arr] of slots.entries()) {
      for (const s of arr) {
        if (filterFn(src, s)) out.push(s);
      }
    }
    return out;
  }

  function clamp(v, lo, hi) {
    if (hi < lo) return lo;
    return Math.max(lo, Math.min(hi, v));
  }

  function claimY(source, lane, desiredY, h, minY, maxY, gap = 4, rectMeta = null) {
    const lo = Number.isFinite(minY) ? minY : 6;
    const hi = Math.max(lo, (Number.isFinite(maxY) ? maxY : 600) - h);
    const startY = clamp(desiredY, lo, hi);
    const blockers = collect(() => true);

    const isFree = (candY) => !blockers.some((s) => s.lane === lane || !rectMeta
      ? overlapsY(candY, h, s, gap)
      : overlapsRect(rectMeta.x, candY, rectMeta.w, h, s, gap));
    let bestY = startY;
    if (!isFree(startY)) {
      const maxSpan = Math.max(hi - startY, startY - lo);
      let found = false;
      for (let step = 4; step <= maxSpan + 4; step += 4) {
        const down = startY + step;
        if (down <= hi && isFree(down)) {
          bestY = down;
          found = true;
          break;
        }
        const up = startY - step;
        if (up >= lo && isFree(up)) {
          bestY = up;
          found = true;
          break;
        }
      }
      if (!found) bestY = startY;
    }

    if (!slots.has(source)) slots.set(source, []);
    slots.get(source).push({
      lane,
      x: rectMeta && Number.isFinite(rectMeta.x) ? rectMeta.x : 0,
      y: bestY,
      w: rectMeta && Number.isFinite(rectMeta.w) ? rectMeta.w : 0,
      h
    });
    return bestY;
  }

  function claimRect(source, desiredX, desiredY, w, h, minY, maxY, gap = 6) {
    const lo = Number.isFinite(minY) ? minY : 8;
    const hi = Math.max(lo, (Number.isFinite(maxY) ? maxY : 600) - h);
    const startY = clamp(desiredY, lo, hi);
    const blockers = collect(() => true);

    const isFree = (candY) => !blockers.some((s) => overlapsRect(desiredX, candY, w, h, s, gap));
    let bestY = startY;
    if (!isFree(startY)) {
      const maxSpan = Math.max(hi - startY, startY - lo);
      for (let step = 4; step <= maxSpan + 4; step += 4) {
        const up = startY - step;
        if (up >= lo && isFree(up)) {
          bestY = up;
          break;
        }
        const down = startY + step;
        if (down <= hi && isFree(down)) {
          bestY = down;
          break;
        }
      }
    }

    if (!slots.has(source)) slots.set(source, []);
    slots.get(source).push({
      lane: 'float',
      x: desiredX,
      y: bestY,
      w,
      h
    });
    return bestY;
  }

  window.__THS_LANES__ = {
    clear,
    hasSource,
    levels: {},
    profileSpace,
    getRightOffset,
    useLeftLane,
    claimY,
    claimRect
  };
})();
