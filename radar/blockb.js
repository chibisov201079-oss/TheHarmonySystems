'use strict';
(() => {
  const api = window.__THS_RADAR__;
  const aside = document.querySelector('#terminal aside');
  if (!api || !aside) return;

  const { getState, fmt } = api;

  const el = (tag, attrs = {}, children = []) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (v != null) n.setAttribute(k, String(v));
    }
    for (const c of children) if (c != null) n.append(typeof c === 'string' ? document.createTextNode(c) : c);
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

  const fmtVol = (v) => {
    const a = Math.abs(Number(v) || 0);
    if (a >= 1e9) return `$${(a / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `$${(a / 1e6).toFixed(0)}M`;
    if (a >= 1e3) return `$${(a / 1e3).toFixed(0)}K`;
    return `$${a.toFixed(0)}`;
  };

  // =========================================================
  // 1. ASIDE CARD: IMPULSE THRESHOLDS + 20-BAR RHYTHM + ALIVE STATS
  // =========================================================
  const impBody = el('div', { class: 'ths-bb-body' });
  const impSub = el('small', { text: 'пороги · ритм · поглощение' });
  const impCard = el('section', { class: 'ths-p4-card ths-bb-card' }, [
    el('h2', {}, ['Импульсы и ритм', impSub]),
    impBody
  ]);
  aside.append(impCard);

  function computeImpulseStats(bars, data) {
    if (!bars || bars.length < 30) return null;
    const closed = bars.slice(0, -1);
    const live = bars.at(-1);
    const curPx = live.close;

    // Local ATR(14) fallback if data.atr missing
    let atr = Number(data?.atr);
    if (!Number.isFinite(atr) || atr <= 0) {
      let sum = 0, cnt = 0;
      for (let i = Math.max(1, closed.length - 14); i < closed.length; i++) {
        const b = closed[i], p = closed[i - 1];
        sum += Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
        cnt++;
      }
      atr = cnt ? sum / cnt : curPx * 0.01;
    }

    // Current candle impulse thresholds (1.85 * ATR from live high/low)
    const impThr = atr * 1.85;
    const upTrig = live.low + impThr;
    const dnTrig = Math.max(curPx * 0.01, live.high - impThr);
    const upDistPct = ((upTrig - curPx) / curPx) * 100;
    const dnDistPct = ((dnTrig - curPx) / curPx) * 100; // negative when below curPx
    const upProg = Math.max(4, Math.min(100, ((curPx - live.low) / Math.max(impThr, 1e-9)) * 100));
    const dnProg = Math.max(4, Math.min(100, ((live.high - curPx) / Math.max(impThr, 1e-9)) * 100));

    // Rolling ATR & impulse detection across all closed bars
    const impulses = []; // { idx, dir: 1|-1, open, close, high, low, absorbed }
    const isImpAt = new Int8Array(closed.length);
    let rAtr = atr;
    for (let i = 1; i < closed.length; i++) {
      const b = closed[i], p = closed[i - 1];
      const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
      rAtr = i < 15 ? ((rAtr * (i - 1) + tr) / i) : (rAtr * 13 + tr) / 14;
      const rng = b.high - b.low;
      const body = Math.abs(b.close - b.open);
      if (rng >= rAtr * 1.75 && rng > 0 && body / rng >= 0.45) {
        const dir = b.close >= b.open ? 1 : -1;
        isImpAt[i] = dir;
        impulses.push({ idx: i, dir, origin: dir > 0 ? b.low : b.high });
      }
    }

    // Check which historical impulses were absorbed (price closed beyond origin later)
    let absTotal = 0, upTotal = 0, upAlive = 0, dnTotal = 0, dnAlive = 0;
    for (const imp of impulses) {
      let absorbed = false;
      for (let j = imp.idx + 1; j < closed.length; j++) {
        if (imp.dir > 0 && closed[j].close < imp.origin) { absorbed = true; break; }
        if (imp.dir < 0 && closed[j].close > imp.origin) { absorbed = true; break; }
      }
      imp.absorbed = absorbed;
      if (absorbed) absTotal++;
      if (imp.dir > 0) { upTotal++; if (!absorbed) upAlive++; }
      else { dnTotal++; if (!absorbed) dnAlive++; }
    }

    // Last 19 closed bars + 1 live bar = 20-bar rhythm
    const last19 = [];
    const start19 = Math.max(0, closed.length - 19);
    let rUp = 0, rDn = 0;
    for (let i = start19; i < closed.length; i++) {
      const v = isImpAt[i];
      if (v > 0) rUp++;
      else if (v < 0) rDn++;
      last19.push(v);
    }

    const totalImp = impulses.length;
    const absPct = totalImp ? (absTotal / totalImp) * 100 : 0;
    const upAbsPct = upTotal ? ((upTotal - upAlive) / upTotal) * 100 : 0;
    const dnAbsPct = dnTotal ? ((dnTotal - dnAlive) / dnTotal) * 100 : 0;

    return {
      upTrig, dnTrig, upDistPct, dnDistPct, upProg, dnProg,
      last19, rUp, rDn, rTotal: rUp + rDn,
      totalImp, absTotal, aliveTotal: totalImp - absTotal, absPct,
      upTotal, upAlive, upAbsPct, dnTotal, dnAlive, dnAbsPct
    };
  }

  function renderImpulseCard() {
    const { bars, data } = getState();
    const st = computeImpulseStats(bars, data);
    if (!st) {
      impBody.replaceChildren(el('div', { class: 'ths-bb-empty', text: 'Недостаточно свечей для расчёта импульсов.' }));
      return;
    }

    const mkThrBox = (isUp, trig, distPct, prog) => {
      const near = Math.abs(distPct) <= 0.45;
      const distTxt = isUp
        ? (distPct <= 0 ? 'уже выше порога' : `ещё +${distPct.toFixed(2)}%${near ? ' — почти' : ''}`)
        : (distPct >= 0 ? 'уже ниже порога' : `ещё −${Math.abs(distPct).toFixed(2)}%${near ? ' — почти' : ''}`);
      return el('div', { class: `ths-bb-thr ${isUp ? 'is-up' : 'is-down'}` }, [
        el('div', { class: 'ths-bb-thr-lbl', text: isUp ? '▲ импульс вверх выше' : '▼ импульс вниз ниже' }),
        el('div', { class: 'ths-bb-thr-px', text: fmtPx(trig) }),
        el('div', { class: 'ths-bb-thr-sub', text: distTxt }),
        el('div', { class: 'ths-bb-bar' }, [
          el('div', { class: 'ths-bb-bar-fill', style: `width:${Math.round(prog)}%` })
        ])
      ]);
    };

    const pace = st.rTotal >= 7 ? 'активно' : st.rTotal <= 2 ? 'тихо' : 'как обычно';
    const pills = st.last19.map((v) =>
      el('span', { class: `ths-bb-rpill ${v > 0 ? 'is-up' : v < 0 ? 'is-down' : ''}` })
    );
    pills.push(el('span', { class: 'ths-bb-rpill is-live', title: 'Текущая свеча' }));

    let verdict = 'Баланс: обе стороны держатся ровно';
    if (st.upAbsPct - st.dnAbsPct >= 14) verdict = 'Восходящие поглощаются, нисходящие держатся';
    else if (st.dnAbsPct - st.upAbsPct >= 14) verdict = 'Нисходящие поглощаются, восходящие держатся';

    impBody.replaceChildren(
      el('div', { class: 'ths-bb-thr-grid' }, [
        mkThrBox(true, st.upTrig, st.upDistPct, st.upProg),
        mkThrBox(false, st.dnTrig, st.dnDistPct, st.dnProg)
      ]),
      el('div', { class: 'ths-bb-rhythm' }, [
        el('div', { class: 'ths-bb-rhead' }, [
          el('strong', { text: `Ритм: ${st.rTotal} из 20` }),
          el('span', { class: 'ths-bb-rcnt' }, [
            el('span', { class: 'up', text: `▲ ${st.rUp}` }),
            ' · ',
            el('span', { class: 'down', text: `▼ ${st.rDn}` }),
            ` · ${pace}`
          ])
        ]),
        el('div', { class: 'ths-bb-rpills' }, pills)
      ]),
      el('div', { class: 'ths-bb-abs' }, [
        el('div', { class: 'ths-bb-abs-top' }, [
          el('span', { class: 'ths-bb-abs-pct', text: `${st.absPct.toFixed(1)}%` }),
          el('span', { class: 'ths-bb-abs-txt', text: `поглощено (${st.absTotal} из ${st.totalImp}) · живых: ${st.aliveTotal}` })
        ]),
        el('div', { class: 'ths-bb-abs-split' }, [
          el('span', { class: 'up', text: `▲ ${st.upAlive} живых из ${st.upTotal}` }),
          el('span', { class: 'down', text: `▼ ${st.dnAlive} живых из ${st.dnTotal}` })
        ]),
        el('div', { class: 'ths-bb-verdict', text: verdict })
      ])
    );
  }

  // =========================================================
  // 2. ASIDE CARD: COMPACT ARGUS TOP-5 WIDGET (1-CLICK SWITCH)
  // =========================================================
  let argusRows = [];
  let argusMode = 'movers'; // 'movers' | 'vol'
  const argList = el('div', { class: 'ths-bb-arg-list' });
  const btnMovers = el('button', { type: 'button', class: 'ths-bb-mini-tab is-active', text: '🔥 Движения' });
  const btnVol = el('button', { type: 'button', class: 'ths-bb-mini-tab', text: '💰 Оборот' });

  const argCard = el('section', { class: 'ths-p4-card ths-bb-card' }, [
    el('h2', {}, ['Топ-5 ARGUS', el('small', { text: 'клик — открыть график' })]),
    el('div', { class: 'ths-bb-mini-tabs' }, [btnMovers, btnVol]),
    argList
  ]);
  aside.append(argCard);

  function selectCoin(sym) {
    const sel = document.getElementById('coin');
    if (!sel) return;
    const exists = Array.from(sel.options).some((o) => o.value === sym);
    if (!exists) return;
    sel.value = sym;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderArgusTop5() {
    if (!argusRows.length) {
      argList.replaceChildren(el('div', { class: 'ths-bb-empty', text: 'Загрузка Топ-5 ARGUS…' }));
      return;
    }
    const sorted = [...argusRows];
    if (argusMode === 'movers') {
      sorted.sort((a, b) => Math.abs(Number(b.change_pct) || 0) - Math.abs(Number(a.change_pct) || 0));
    } else {
      sorted.sort((a, b) => (Number(b.volume_usd) || 0) - (Number(a.volume_usd) || 0));
    }
    const cur = getState()?.coin || '';
    const rows = sorted.slice(0, 5).map((r) => {
      const chg = Number(r.change_pct) || 0;
      const isUp = chg >= 0;
      const btn = el('button', {
        type: 'button',
        class: `ths-bb-arg-row${r.symbol === cur ? ' is-cur' : ''}`
      }, [
        el('span', { class: 'ths-bb-arg-sym', text: r.symbol }),
        el('span', { class: 'ths-bb-arg-vol', text: fmtVol(r.volume_usd) }),
        el('span', { class: `ths-bb-arg-chg ${isUp ? 'up' : 'down'}`, text: `${isUp ? '+' : ''}${chg.toFixed(1)}%` })
      ]);
      btn.addEventListener('click', () => selectCoin(r.symbol));
      return btn;
    });
    argList.replaceChildren(...rows);
  }

  btnMovers.addEventListener('click', () => {
    argusMode = 'movers';
    btnMovers.classList.add('is-active');
    btnVol.classList.remove('is-active');
    renderArgusTop5();
  });
  btnVol.addEventListener('click', () => {
    argusMode = 'vol';
    btnVol.classList.add('is-active');
    btnMovers.classList.remove('is-active');
    renderArgusTop5();
  });

  async function loadArgusTop5() {
    try {
      const r = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      const meta = data?.[0];
      const ctxs = data?.[1];
      if (!Array.isArray(meta?.universe) || !Array.isArray(ctxs)) return;
      const rows = [];
      meta.universe.forEach((u, i) => {
        const c = ctxs[i];
        if (!u || u.isDelisted || !c) return;
        const mark = Number(c.markPx);
        const prev = Number(c.prevDayPx);
        const vlm = Number(c.dayNtlVlm);
        if (!Number.isFinite(mark) || !Number.isFinite(vlm) || vlm < 500000) return;
        const chg = Number.isFinite(prev) && prev > 0 ? ((mark - prev) / prev) * 100 : 0;
        rows.push({ symbol: u.name, mark_usd: mark, change_pct: chg, volume_usd: vlm });
      });
      if (rows.length) {
        argusRows = rows;
        renderArgusTop5();
      }
    } catch {
      if (!argusRows.length) {
        argList.replaceChildren(el('div', { class: 'ths-bb-empty', text: 'Не удалось загрузить Топ-5' }));
      }
    }
  }

  // =========================================================
  // 3. CONNOR-STYLE QUICK FUTURES CALCULATOR BAR IN .ths-panel
  // =========================================================
  function upgradeRiskCalculator() {
    const panel = document.querySelector('.ths-panel');
    if (!panel || panel.dataset.connorUpgraded === '1') return;
    const grid = panel.querySelector('.ths-risk-grid');
    if (!grid) return;
    panel.dataset.connorUpgraded = '1';

    let calcMode = 'risk'; // 'risk' ("Готов потерять") | 'margin' ("Ставлю маржу")
    let leverage = 10;
    const feeRate = 0.0009; // 0.045% * 2 round-trip taker
    const mmRate = 0.005;   // 0.5% maintenance margin

    const mRisk = el('button', { type: 'button', class: 'ths-cn-mode is-active', text: 'Готов потерять ($)' });
    const mMargin = el('button', { type: 'button', class: 'ths-cn-mode', text: 'Ставлю маржу ($)' });
    const amtInp = el('input', { type: 'number', class: 'ths-cn-amt', value: '100', min: '1', step: '10', title: 'Сумма в USD' });

    const levBtns = [2, 5, 10, 20, 50, 100].map((lv) => {
      const b = el('button', { type: 'button', class: `ths-cn-lev${lv === leverage ? ' is-active' : ''}`, text: `${lv}×` });
      b.addEventListener('click', () => {
        leverage = lv;
        levBtns.forEach((x, i) => x.classList.toggle('is-active', [2, 5, 10, 20, 50, 100][i] === leverage));
        recalcConnor();
      });
      return b;
    });

    const outTp = el('b', { class: 'up', text: '—' });
    const outSl = el('b', { class: 'down', text: '—' });
    const outMargin = el('b', { text: '—' });
    const outPos = el('b', { text: '—' });
    const outLiq = el('b', { class: 'warn', text: '—' });
    const outFoot = el('div', { class: 'ths-cn-foot', text: 'Укажи Вход, Стоп и Тейк ниже — расчёт обновится сразу' });

    const box = el('div', { class: 'ths-cn-box' }, [
      el('div', { class: 'ths-cn-top' }, [
        el('div', { class: 'ths-cn-modes' }, [mRisk, mMargin]),
        el('div', { class: 'ths-cn-amt-wrap' }, [el('span', { text: '$' }), amtInp]),
        el('div', { class: 'ths-cn-levs' }, levBtns)
      ]),
      el('div', { class: 'ths-cn-cards' }, [
        el('div', { class: 'ths-cn-card' }, [el('span', { text: 'На тейке' }), outTp]),
        el('div', { class: 'ths-cn-card' }, [el('span', { text: 'На стопе' }), outSl]),
        el('div', { class: 'ths-cn-card' }, [el('span', { text: 'Маржа' }), outMargin]),
        el('div', { class: 'ths-cn-card' }, [el('span', { text: 'Позиция' }), outPos]),
        el('div', { class: 'ths-cn-card' }, [el('span', { text: 'Ликвидация ~' }), outLiq])
      ]),
      outFoot
    ]);

    grid.before(box);

    mRisk.addEventListener('click', () => {
      calcMode = 'risk';
      mRisk.classList.add('is-active');
      mMargin.classList.remove('is-active');
      recalcConnor();
    });
    mMargin.addEventListener('click', () => {
      calcMode = 'margin';
      mMargin.classList.add('is-active');
      mRisk.classList.remove('is-active');
      recalcConnor();
    });
    amtInp.addEventListener('input', recalcConnor);

    function recalcConnor() {
      const inputs = panel.querySelectorAll('.ths-risk-grid input[type="number"]');
      // Order in extras.js: 0:deposit, 1:riskPct, 2:entry, 3:stop, 4:tp1, 5:tp2
      const entry = Number(inputs[2]?.value);
      const stop = Number(inputs[3]?.value);
      const tp1 = Number(inputs[4]?.value);
      const amt = Math.max(0, Number(amtInp.value) || 0);
      const isShort = panel.querySelector('button[data-side="short"]')?.getAttribute('aria-pressed') === 'true';

      if (!(entry > 0) || !(amt > 0)) {
        outTp.textContent = outSl.textContent = outMargin.textContent = outPos.textContent = outLiq.textContent = '—';
        return;
      }

      const stopDist = stop > 0 ? Math.abs(entry - stop) / entry : 0;
      const tpDist = tp1 > 0 ? Math.abs(tp1 - entry) / entry : 0;

      let posUsd = 0;
      let marginUsd = 0;
      if (calcMode === 'risk') {
        if (stopDist > 0.0001) {
          posUsd = amt / (stopDist + feeRate);
          marginUsd = posUsd / leverage;
        } else {
          marginUsd = amt;
          posUsd = amt * leverage;
        }
      } else {
        marginUsd = amt;
        posUsd = amt * leverage;
      }

      const qty = posUsd / entry;
      const feesUsd = posUsd * feeRate;
      const slLoss = stopDist > 0 ? (posUsd * stopDist + feesUsd) : 0;
      const tpProfit = tpDist > 0 ? (posUsd * tpDist - feesUsd) : 0;
      const rr = (slLoss > 0 && tpProfit > 0) ? (tpProfit / slLoss) : 0;

      // Approximate isolated liquidation price
      const liqMove = Math.max(0.002, (1 / leverage) - mmRate);
      const liqPx = isShort ? entry * (1 + liqMove) : Math.max(0, entry * (1 - liqMove));

      outTp.textContent = tpDist > 0 ? `+$${tpProfit.toFixed(1)}` : '—';
      outSl.textContent = stopDist > 0 ? `−$${slLoss.toFixed(1)}` : '—';
      outMargin.textContent = `$${marginUsd.toFixed(1)}`;
      outPos.textContent = `$${Math.round(posUsd).toLocaleString('ru-RU')}`;
      outLiq.textContent = fmtPx(liqPx);

      const coin = getState()?.coin || '';
      const qtyStr = qty >= 100 ? qty.toFixed(1) : qty >= 1 ? qty.toFixed(3) : qty.toFixed(5);
      outFoot.textContent = `Объём: ${qtyStr} ${coin} · Комиссии (0.09%): ~$${feesUsd.toFixed(2)}${rr > 0 ? ` · R:R = 1 : ${rr.toFixed(2)}` : ''} · Плечо ${leverage}×`;
    }

    panel.addEventListener('input', recalcConnor);
    panel.addEventListener('click', () => setTimeout(recalcConnor, 30));
    setTimeout(recalcConnor, 150);
  }

  // Sync with chart updates
  window.addEventListener('ths:painted', () => {
    renderImpulseCard();
    renderArgusTop5();
  });

  renderImpulseCard();
  loadArgusTop5();
  setInterval(loadArgusTop5, 300000);
  setTimeout(() => {
    renderImpulseCard();
    upgradeRiskCalculator();
  }, 350);
})();
