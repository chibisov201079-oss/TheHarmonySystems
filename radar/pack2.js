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

  const terminal = byId('terminal');
  const coinSel = byId('coin');
  const aside = document.querySelector('#terminal aside');
  if (!terminal || !coinSel || !aside) return;

  const toast = el('div', { class: 'ths-toast', hidden: '' });
  document.body.append(toast);
  let toastTimer = null;
  function showToast(msg) {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  const getActiveTf = () => document.querySelector('#periods button[aria-pressed="true"]')?.dataset?.t || '1h';
  const layerIds = ['sr', 'day', 'vol', 'events', 'bos', 'liq', 'sweep', 'flow', 'mtf', 'ema20', 'ema50', 'ema200', 'vwap', 'bb'];

  // =========================================================
  // 1. SHAREABLE SETUP URL WITH ACTIVE LAYERS (#BTC/4h/sr,bos,liq)
  // =========================================================
  function applyLayersFromHash() {
    const parts = location.hash.slice(1).split('/');
    if (parts.length < 3 || !parts[2]) return;
    const requested = new Set(parts[2].split(',').filter(Boolean));
    let changed = false;
    for (const id of layerIds) {
      const cb = byId(id);
      if (!cb || cb.disabled) continue;
      const want = requested.has(id);
      if (cb.checked !== want) {
        cb.checked = want;
        changed = true;
      }
    }
    if (changed) {
      const first = byId(layerIds[0]);
      if (first && typeof first.onchange === 'function') first.onchange();
    }
  }
  // Apply slightly after app.js initial boot so checkboxes & chart exist
  setTimeout(applyLayersFromHash, 150);

  function buildShareUrl() {
    const active = layerIds.filter((id) => byId(id)?.checked && !byId(id)?.disabled);
    const base = location.href.split('#')[0];
    return `${base}#${coinSel.value}/${getActiveTf()}/${active.join(',')}`;
  }

  const barActions = document.querySelector('.ths-bar-actions');
  const shareUrlBtn = el('button', { type: 'button', class: 'ths-btn', text: '🔗 Ссылка' });
  shareUrlBtn.addEventListener('click', async () => {
    const url = buildShareUrl();
    history.replaceState(null, '', '#' + url.split('#')[1]);
    try {
      await navigator.clipboard.writeText(url);
      showToast('Ссылка на сетап со слоями скопирована');
    } catch {
      showToast('Ссылка обновлена в адресной строке');
    }
  });
  if (barActions) barActions.append(shareUrlBtn);

  // =========================================================
  // 2. LAYER PRESETS (SMC, FLOW, CLEAN, CUSTOM)
  // =========================================================
  const optionsBox = byId('options');
  const customPresetKey = 'ths-radar-custom-preset-v1';
  const presetDefs = {
    smc: ['sr', 'day', 'vol', 'bos', 'liq', 'sweep'],
    flow: ['vol', 'flow', 'mtf', 'vwap', 'ema20', 'ema50'],
    clean: ['sr', 'vol', 'bb']
  };

  function applyLayerSet(ids) {
    const set = new Set(ids);
    for (const id of layerIds) {
      const cb = byId(id);
      if (cb && !cb.disabled) cb.checked = set.has(id);
    }
    const first = byId(layerIds[0]);
    if (first && typeof first.onchange === 'function') first.onchange();
  }

  if (optionsBox) {
    const pSmc = el('button', { type: 'button', text: 'SMC + Ликвидность' });
    const pFlow = el('button', { type: 'button', text: 'Поток (CVD + MTF)' });
    const pClean = el('button', { type: 'button', text: 'Чистый' });
    const pMy = el('button', { type: 'button', text: '★ Мой' });
    const pSave = el('button', { type: 'button', text: 'Сохранить мой' });

    pSmc.addEventListener('click', () => { applyLayerSet(presetDefs.smc); showToast('Пресет: SMC + Ликвидность'); });
    pFlow.addEventListener('click', () => { applyLayerSet(presetDefs.flow); showToast('Пресет: Поток CVD + MTF'); });
    pClean.addEventListener('click', () => { applyLayerSet(presetDefs.clean); showToast('Пресет: Чистый график'); });
    pSave.addEventListener('click', () => {
      const active = layerIds.filter((id) => byId(id)?.checked);
      try { localStorage.setItem(customPresetKey, JSON.stringify(active)); } catch {}
      showToast('Текущие слои сохранены в «★ Мой»');
    });
    pMy.addEventListener('click', () => {
      try {
        const saved = JSON.parse(localStorage.getItem(customPresetKey));
        if (Array.isArray(saved) && saved.length) {
          applyLayerSet(saved);
          showToast('Загружен пресет «★ Мой»');
          return;
        }
      } catch {}
      showToast('Сначала нажми «Сохранить мой»');
    });

    optionsBox.prepend(el('div', { class: 'ths-presets-bar' }, [
      el('span', { text: 'Пресеты:' }), pSmc, pFlow, pClean, pMy, pSave
    ]));
  }

  // =========================================================
  // 3. WATCHLIST (FAVORITES) + INSTANT TICKER SEARCH
  // =========================================================
  const favKey = 'ths-radar-favs-v1';
  let favs = ['BTC', 'ETH', 'SOL', 'HYPE', 'SUI', 'AAVE'];
  try {
    const saved = JSON.parse(localStorage.getItem(favKey));
    if (Array.isArray(saved) && saved.length) favs = saved.filter((x) => typeof x === 'string');
  } catch {}
  const saveFavs = () => { try { localStorage.setItem(favKey, JSON.stringify(favs)); } catch {} };

  function selectCoin(sym) {
    if (![...coinSel.options].some((o) => o.value === sym)) {
      coinSel.add(new Option(sym + ' / USD', sym));
    }
    coinSel.value = sym;
    if (typeof coinSel.onchange === 'function') coinSel.onchange();
    else coinSel.dispatchEvent(new Event('change'));
    renderWatchlist();
  }

  const starBtn = el('button', { type: 'button', class: 'ths-star-btn', title: 'В избранное', text: '★' });
  coinSel.after(starBtn);

  const watchChips = el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;align-items:center' });
  const searchInput = el('input', { type: 'search', class: 'ths-search-input', placeholder: 'Поиск монеты…', 'aria-label': 'Поиск монеты' });
  const searchResults = el('div', { class: 'ths-search-results', hidden: '' });
  const watchBar = el('div', { class: 'ths-watch-bar' }, [
    watchChips,
    el('div', { class: 'ths-search-wrap' }, [searchInput]),
    searchResults
  ]);
  terminal.prepend(watchBar);

  function renderWatchlist() {
    const cur = coinSel.value;
    starBtn.setAttribute('aria-pressed', String(favs.includes(cur)));
    watchChips.replaceChildren(...favs.map((sym) => {
      const b = el('button', { type: 'button', class: 'ths-watch-chip', 'aria-pressed': String(sym === cur), text: sym });
      b.addEventListener('click', () => selectCoin(sym));
      return b;
    }));
  }

  starBtn.addEventListener('click', () => {
    const cur = coinSel.value;
    if (favs.includes(cur)) {
      if (favs.length > 1) favs = favs.filter((x) => x !== cur);
    } else {
      favs = [...favs, cur].slice(0, 12);
    }
    saveFavs();
    renderWatchlist();
  });

  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim().toUpperCase();
    if (!q) { searchResults.hidden = true; searchResults.replaceChildren(); return; }
    const all = [...coinSel.options].map((o) => o.value);
    const hits = all.filter((s) => s.includes(q)).slice(0, 16);
    searchResults.hidden = false;
    if (!hits.length) {
      searchResults.replaceChildren(el('span', { class: 'ths-p2-note', text: 'Не найдено в списке Hyperliquid' }));
      return;
    }
    searchResults.replaceChildren(...hits.map((sym) => {
      const b = el('button', { type: 'button', class: 'ths-watch-chip', text: sym });
      b.addEventListener('click', () => {
        selectCoin(sym);
        searchInput.value = '';
        searchResults.hidden = true;
      });
      return b;
    }));
  });

  coinSel.addEventListener('change', () => {
    renderWatchlist();
    loadBookBalance();
    loadSpotVsPerp();
  });
  renderWatchlist();

  // =========================================================
  // 4. BOOK BALANCE (BID vs ASK BY DEPTH 1% / 2% / 5%) — HYPERLIQUID L2
  // =========================================================
  let obDepthPct = 2;
  const d1 = el('button', { type: 'button', 'aria-pressed': 'false', text: '1%' });
  const d2 = el('button', { type: 'button', 'aria-pressed': 'true', text: '2%' });
  const d5 = el('button', { type: 'button', 'aria-pressed': 'false', text: '5%' });
  const obBidFill = el('div', { class: 'ths-ob-bid', style: 'width:50%' });
  const obAskFill = el('div', { class: 'ths-ob-ask', style: 'width:50%' });
  const obBidTxt = el('span', { class: 'up', text: 'BID —' });
  const obAskTxt = el('span', { class: 'down', text: 'ASK —' });
  const obNote = el('p', { class: 'ths-p2-note', text: 'Загрузка стакана Hyperliquid…' });

  const obCard = el('section', { class: 'ths-p2-card' }, [
    el('h2', {}, [el('span', { text: 'Стакан BID / ASK' }), el('span', { class: 'ths-depth-tabs' }, [d1, d2, d5])]),
    el('div', { class: 'ths-ob-bar' }, [obBidFill, obAskFill]),
    el('div', { class: 'ths-ob-row' }, [obBidTxt, obAskTxt]),
    obNote
  ]);
  aside.append(obCard);

  let lastBook = null;
  let obAbort = null;

  function renderBook() {
    if (!lastBook) return;
    const { bids, asks, mid, sym } = lastBook;
    const minPx = mid * (1 - obDepthPct / 100);
    const maxPx = mid * (1 + obDepthPct / 100);
    let bidUsd = 0, askUsd = 0;
    for (const [px, sz] of bids) if (px >= minPx) bidUsd += px * sz;
    for (const [px, sz] of asks) if (px <= maxPx) askUsd += px * sz;
    const tot = bidUsd + askUsd;
    if (tot <= 0) { obNote.textContent = 'Недостаточно уровней в стакане.'; return; }
    const bidPct = (bidUsd / tot) * 100;
    const askPct = 100 - bidPct;
    obBidFill.style.width = bidPct.toFixed(1) + '%';
    obAskFill.style.width = askPct.toFixed(1) + '%';
    const fmtM = (v) => v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : '$' + Math.round(v / 1e3) + 'K';
    obBidTxt.textContent = `BID ${bidPct.toFixed(1)}% (${fmtM(bidUsd)})`;
    obAskTxt.textContent = `ASK ${askPct.toFixed(1)}% (${fmtM(askUsd)})`;
    const diff = bidUsd - askUsd;
    const bias = Math.abs(bidPct - 50) < 4 ? 'Баланс лимитов' : bidPct > 50 ? 'Перевес покупателей (BID)' : 'Перевес продавцов (ASK)';
    obNote.textContent = `${sym} ±${obDepthPct}% · ${bias} · Δ ${diff >= 0 ? '+' : '-'}${fmtM(Math.abs(diff))}`;
  }

  async function loadBookBalance() {
    obAbort?.abort();
    const ctrl = obAbort = new AbortController();
    const sym = coinSel.value;
    try {
      const res = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'l2Book', coin: sym }),
        signal: ctrl.signal,
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!res.ok) throw Error();
      const raw = await res.json();
      const levels = raw?.levels;
      if (!Array.isArray(levels) || levels.length < 2 || !levels[0].length || !levels[1].length) throw Error();
      const bids = levels[0].map((x) => [Number(x.px), Number(x.sz)]).filter(([p, s]) => p > 0 && s > 0);
      const asks = levels[1].map((x) => [Number(x.px), Number(x.sz)]).filter(([p, s]) => p > 0 && s > 0);
      if (!bids.length || !asks.length) throw Error();
      const mid = (bids[0][0] + asks[0][0]) / 2;
      if (obAbort !== ctrl) return;
      lastBook = { bids, asks, mid, sym };
      renderBook();
    } catch {
      if (obAbort === ctrl) obNote.textContent = 'Стакан временно недоступен.';
    }
  }

  [[d1, 1], [d2, 2], [d5, 5]].forEach(([btn, pct]) => {
    btn.addEventListener('click', () => {
      obDepthPct = pct;
      [d1, d2, d5].forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      renderBook();
    });
  });

  // =========================================================
  // 5. SPOT vs PERP CVD + SPOT TAKER B/S (BINANCE)
  // =========================================================
  const svpDl = el('dl');
  const svpPill = el('div', { class: 'ths-p2-pill', text: 'Ожидание данных…' });
  const svpRefresh = el('button', { type: 'button', style: 'min-height:28px;padding:2px 8px;font-size:12px', text: '↻' });
  const svpCard = el('section', { class: 'ths-p2-card' }, [
    el('h2', {}, [el('span', { text: 'Spot vs Perp · Binance' }), svpRefresh]),
    svpDl,
    svpPill,
    el('p', { class: 'ths-p2-note', text: 'Окно 24 закрытых свечи. Сравнение агрессивных покупок/продаж спота и фьючерсов.' })
  ]);
  aside.append(svpCard);

  let svpAbort = null;
  function setDlRows(dl, rows) {
    dl.replaceChildren(...rows.map(([k, v, cls]) => {
      const dd = el('dd', { class: 'ths-mono' + (cls ? ' ' + cls : ''), text: v });
      return el('div', {}, [el('dt', { text: k }), dd]);
    }));
  }

  function sumWindowDelta(klines) {
    // Use last 24 closed candles (exclude last open candle)
    const closed = klines.slice(-25, -1);
    let buy = 0, total = 0;
    for (const r of closed) {
      const v = Number(r[5]), b = Number(r[9]);
      if (Number.isFinite(v) && Number.isFinite(b) && v >= b) { total += v; buy += b; }
    }
    const delta = 2 * buy - total;
    const ratio = total > 0 ? (buy / total) * 100 : 50;
    return { delta, total, ratio };
  }

  async function loadSpotVsPerp() {
    svpAbort?.abort();
    const ctrl = svpAbort = new AbortController();
    const sym = coinSel.value, tf = getActiveTf();
    if (!/^[A-Z0-9]+$/.test(sym)) return;
    svpPill.dataset.tone = '';
    svpPill.textContent = 'Загрузка Spot / Perp…';
    try {
      const [spotRes, perpRes] = await Promise.all([
        fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}USDT&interval=${tf}&limit=30`, { signal: ctrl.signal, credentials: 'omit', cache: 'no-store' }),
        fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}USDT&interval=${tf}&limit=30`, { signal: ctrl.signal, credentials: 'omit', cache: 'no-store' })
      ]);
      if (!spotRes.ok || !perpRes.ok) throw Error();
      const [spotRaw, perpRaw] = await Promise.all([spotRes.json(), perpRes.json()]);
      if (svpAbort !== ctrl) return;
      const sp = sumWindowDelta(spotRaw);
      const pp = sumWindowDelta(perpRaw);
      const fmtD = (n) => (n >= 0 ? '+' : '') + Number(n.toPrecision(4)).toLocaleString('ru-RU') + ' ' + sym;

      setDlRows(svpDl, [
        ['Spot Δ (24 св.)', fmtD(sp.delta), sp.delta >= 0 ? 'up' : 'down'],
        ['Perp Δ (24 св.)', fmtD(pp.delta), pp.delta >= 0 ? 'up' : 'down'],
        ['Spot Taker Buy', sp.ratio.toFixed(1) + '%', sp.ratio >= 52 ? 'up' : sp.ratio <= 48 ? 'down' : '']
      ]);

      if (sp.delta > 0 && pp.delta > 0) {
        svpPill.dataset.tone = 'up';
        svpPill.textContent = 'Синхронный приток (Spot ↑ + Perp ↑)';
      } else if (sp.delta < 0 && pp.delta < 0) {
        svpPill.dataset.tone = 'down';
        svpPill.textContent = 'Синхронные продажи (Spot ↓ + Perp ↓)';
      } else if (pp.delta > 0 && sp.delta < 0) {
        svpPill.dataset.tone = 'down';
        svpPill.textContent = 'Дивергенция: Перп ↑ / Спот ↓ (риск перегрева)';
      } else {
        svpPill.dataset.tone = 'up';
        svpPill.textContent = 'Дивергенция: Спот ↑ / Перп ↓ (скрытый набор)';
      }
    } catch {
      if (svpAbort === ctrl) {
        setDlRows(svpDl, []);
        svpPill.dataset.tone = '';
        svpPill.textContent = `Нет пары ${sym}USDT на Spot/Perp Binance`;
      }
    }
  }

  svpRefresh.addEventListener('click', loadSpotVsPerp);
  document.querySelectorAll('#periods button').forEach((b) => b.addEventListener('click', () => setTimeout(loadSpotVsPerp, 120)));

  // =========================================================
  // 6. ARGUS FUNDING THERMOMETER (TOP-100 MARKET PULSE)
  // =========================================================
  const argusSec = byId('argus');
  const freshEl = byId('fresh');
  const thAvg = el('strong', { text: '—' });
  const thMed = el('strong', { text: '—' });
  const thBreadth = el('strong', { text: '—' });
  const thState = el('strong', { text: '—' });
  const thermoBox = el('div', { class: 'ths-thermo', 'aria-label': 'Термометр фандинга Топ-100' }, [
    el('div', {}, [el('small', { text: 'Средний фандинг / ч' }), thAvg]),
    el('div', {}, [el('small', { text: 'Медиана Топ-100' }), thMed]),
    el('div', {}, [el('small', { text: 'Плюс / Минус' }), thBreadth]),
    el('div', {}, [el('small', { text: 'Термометр рынка' }), thState])
  ]);
  if (argusSec && freshEl) freshEl.after(thermoBox);

  async function updateFundingThermometer() {
    try {
      const res = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!res.ok) return;
      const [meta, ctxs] = await res.json();
      const rows = [];
      meta.universe.forEach((u, i) => {
        const c = ctxs[i];
        if (!u.isDelisted && c && Number.isFinite(Number(c.dayNtlVlm)) && Number.isFinite(Number(c.funding))) {
          rows.push({ vlm: Number(c.dayNtlVlm), f: Number(c.funding) * 100 });
        }
      });
      const top = rows.sort((a, b) => b.vlm - a.vlm).slice(0, 100);
      if (!top.length) return;
      const rates = top.map((x) => x.f).sort((a, b) => a - b);
      const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
      const med = rates[Math.floor(rates.length / 2)];
      const pos = rates.filter((x) => x > 0).length;
      const neg = rates.filter((x) => x < 0).length;
      const fmtR = (n) => (n > 0 ? '+' : '') + n.toFixed(4).replace('.', ',') + '%';
      thAvg.textContent = fmtR(avg);
      thAvg.className = avg > 0 ? 'up' : avg < 0 ? 'down' : '';
      thMed.textContent = fmtR(med);
      thBreadth.textContent = `${pos}% ↑ / ${neg}% ↓`;
      if (avg >= 0.005 || pos >= 82) { thState.textContent = 'Перегрев лонгов'; thState.className = 'down'; }
      else if (avg <= -0.002 || neg >= 55) { thState.textContent = 'Давление шортов'; thState.className = 'up'; }
      else { thState.textContent = 'Нейтральный баланс'; thState.className = ''; }
    } catch {}
  }

  byId('scanTab')?.addEventListener('click', updateFundingThermometer);
  byId('sync')?.addEventListener('click', updateFundingThermometer);

  // Initial load & periodic refresh
  loadBookBalance();
  loadSpotVsPerp();
  setInterval(() => {
    if (!document.hidden && !terminal.hidden) loadBookBalance();
  }, 30000);
})();
