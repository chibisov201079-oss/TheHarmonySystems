const lbData=[
  {src:'assets/img-009.webp',cap:'Apex Zenith Pro v10.1 - Flagship · BTCUSDT'},
  {src:'assets/img-032.webp',cap:'Harmony Engine v10.2.0 - MAX ALPHA · AI Score'},
  {src:'assets/img-011.webp',cap:'Radar Harmony v9.2 - SHORT 84% · ETH/USDT'},
  {src:'assets/img-012.webp',cap:'ANP v4.4 CRYPTO - BOS · SWEEP · AUTO TP/SL'},
  {src:'assets/img-013.webp',cap:'ASM v3.3 PRO - Adaptive Scalp Master'},
  {src:'assets/img-014.webp',cap:'Apex Orca v2.3 - Whale Tracker · Cluster · ETH/USDT'},
  {src:'assets/img-015.webp',cap:'ORB Ultimate v2.5 - Opening Range Breakout · ETH/USDT'},
  {src:'assets/img-016.webp',cap:'AZP v5.2 Full - LONG Signal · TP1/TP2/TP3 · ETH/USDT'},
  {src:'assets/img-017.webp',cap:'LCE ATA v2.4.4 - SMC: CHoCH · BOS · Auto-Analysis'},
  {src:'assets/img-019.webp',cap:'Stoch Ultimate - BEARISH · Hidden Divergence · MTF'},
  {src:'assets/img-020.webp',cap:'Apex Zenith TrendFlow Pro v7.3 - Order Flow · LONG MED 63%'},
  {src:'assets/img-021.webp',cap:'Oracle Goyaline v7.0 - CRYPTO · BTC/USDT · Daily'},
  {src:'assets/img-022.webp',cap:'Octopus Scanner v25.1 - Multi-Asset · IMPULSE UP · FET/NEAR'},
  {src:'assets/img-023.webp',cap:'BTC DCA v3.7 - STRONG DCA · Score 11/23 · Weekly'},
  {src:'assets/img-026.webp',cap:'Turtle X Terminal v7.0 - SCORE 70 · H4 · READY'},
  {src:'assets/img-027.webp',cap:'Apex Execution Framework v1.2 - STAGE A · ACTIVE LONG'},
  {src:'assets/img-028.webp',cap:'EMA v2 Cloud Squeeze - BEAR SWEEP · Cloud · BTC/USDT'},
];
let lbIdx=0;
function openLb(i){lbIdx=i||0;lbLastFocus=document.activeElement;document.getElementById('lb-img').src=lbData[lbIdx].src;document.getElementById('lb-cap').textContent=lbData[lbIdx].cap;renderGuide();document.getElementById('lb').classList.add('open');document.body.style.overflow='hidden';var c=document.querySelector('.lb-close');if(c)c.focus();}
function navLb(dir){lbIdx=(lbIdx+dir+lbData.length)%lbData.length;document.getElementById('lb-img').src=lbData[lbIdx].src;document.getElementById('lb-cap').textContent=lbData[lbIdx].cap;renderGuide();}
function closeLb(e){if(e&&e.target!==document.getElementById('lb')&&!e.target.classList.contains('lb-close'))return;document.getElementById('lb').classList.remove('open');document.body.style.overflow='';if(lbLastFocus&&lbLastFocus.focus)lbLastFocus.focus();}
var lbLastFocus=null;
document.addEventListener('keydown',e=>{
  var lb=document.getElementById('lb');
  if(!lb||!lb.classList.contains('open'))return;
  if(e.key==='Escape'){closeLb({target:lb});return;}
  if(e.key==='ArrowRight'){navLb(1);return;}
  if(e.key==='ArrowLeft'){navLb(-1);return;}
  if(e.key==='Tab'){
    var focusables=lb.querySelectorAll('button,a[href]');
    if(!focusables.length)return;
    var first=focusables[0],last=focusables[focusables.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  }
});
function filterInds(cat,btn){
  document.querySelectorAll('.filter-btn').forEach(b=>{b.classList.remove('on');b.setAttribute('aria-pressed','false');});
  btn.classList.add('on');btn.setAttribute('aria-pressed','true');

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var allCards = document.querySelectorAll('.ind-card');
  var firstRects = new Map();
  if (!reduceMotion){
    allCards.forEach(function(c){
      if (c.style.display !== 'none') firstRects.set(c, c.getBoundingClientRect());
    });
  }

  ['flagship','execution','analytics','utilities'].forEach(g=>{
    const lbl=document.querySelector('.group-label[data-group="'+g+'"]');
    const grid=document.getElementById('grp-'+g);
    if(!grid)return;
    const cards=grid.querySelectorAll('.ind-card');
    let any=false;
    cards.forEach(c=>{
      const cats=(c.dataset.cat||'').split(' ').filter(Boolean);
      // show if 'all' selected, OR the card's categories include the selected filter
      const show = cat==='all' || cats.includes(cat);
      const wasHidden = c.style.display === 'none';
      if (show){
        any=true;
        c.classList.remove('filter-hiding');
        c.style.display = '';
        if (!reduceMotion && wasHidden) c.classList.add('filter-entering');
      } else if (!wasHidden){
        // была видна - сначала плавно уходим, потом уже display:none
        if (reduceMotion){
          c.style.display = 'none';
        } else {
          c.classList.add('filter-hiding');
          setTimeout(function(){
            if (c.classList.contains('filter-hiding')) c.style.display = 'none';
          }, 300);
        }
      }
    });
    // Hide empty group labels and grids
    if(lbl) lbl.style.display = any ? '' : 'none';
    grid.style.display = any ? '' : 'none';
  });

  if (reduceMotion) return;

  // FLIP: карточки, которые остаются видимыми и просто меняют позицию
  // в сетке, плавно "доезжают" до нового места, а не прыгают мгновенно.
  requestAnimationFrame(function(){
    allCards.forEach(function(c){
      if (c.style.display === 'none' || c.classList.contains('filter-hiding')) return;
      var first = firstRects.get(c);
      if (!first) return; // была скрыта - за неё отвечает filter-entering
      var last = c.getBoundingClientRect();
      var dx = first.left - last.left;
      var dy = first.top - last.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      c.style.transition = 'none';
      c.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      requestAnimationFrame(function(){
        c.style.transition = 'transform .4s cubic-bezier(.4,0,.2,1)';
        c.style.transform = '';
        c.addEventListener('transitionend', function te(){
          c.style.transition = '';
          c.removeEventListener('transitionend', te);
        });
      });
    });
    document.querySelectorAll('.filter-entering').forEach(function(c){
      setTimeout(function(){ c.classList.remove('filter-entering'); }, 380);
    });
  });
}
function toggleFaq(btn){btn.parentElement.classList.toggle('open');btn.setAttribute('aria-expanded',btn.parentElement.classList.contains('open'));}

function toggleCatalog(){
  var box = document.getElementById('catalogCollapse');
  var btn = document.getElementById('catalogToggleBtn');
  var text = document.getElementById('catalogToggleText');
  var isOpen = box.classList.contains('open');

  if (isOpen){
    // закрываем: сначала фиксируем текущую высоту, потом анимируем к 0
    box.style.maxHeight = box.scrollHeight + 'px';
    // форсируем reflow, чтобы браузер применил стартовое значение до перехода
    void box.offsetHeight;
    requestAnimationFrame(function(){
      box.classList.remove('open');
      box.style.maxHeight = '0px';
    });
    btn.setAttribute('aria-expanded', 'false');
    text.textContent = 'Показать каталог индикаторов';
  } else {
    box.classList.add('open');
    box.style.maxHeight = box.scrollHeight + 'px';
    btn.setAttribute('aria-expanded', 'true');
    text.textContent = 'Свернуть каталог';
    box.addEventListener('transitionend', function te(e){
      if (e.propertyName === 'max-height' && box.classList.contains('open')){
        box.style.maxHeight = 'none'; // чтобы смена фильтра не обрезалась по старой высоте
      }
      box.removeEventListener('transitionend', te);
    });
  }
}
document.body.classList.add('ready');












// ══ SCROLL ANIMATIONS ══
document.body.classList.add('ready');

// ══ PARALLAX (hero layers) - очень лёгкий, уважает prefers-reduced-motion ══
(function(){
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var aurora = document.querySelector('.hero-aurora');
  var bg = document.querySelector('.hero-bg');
  var planet = document.querySelector('.planet-wrap');
  var tierRow = document.querySelector('.tier-row');
  var hero = document.querySelector('.hero');
  if (reduceMotion || !hero || (!aurora && !bg && !planet && !tierRow)) return;

  var ticking = false;
  function updateParallax(){
    var rect = hero.getBoundingClientRect();
    // работаем только пока hero виден на экране - экономим на расчётах ниже
    if (rect.bottom < 0 || rect.top > window.innerHeight){ ticking = false; return; }
    var scrolled = Math.max(0, Math.min(400, -rect.top)); // 0 в начале, растёт по мере скролла вниз
    if (aurora) aurora.style.transform = 'translateY(' + (scrolled * 0.12) + 'px)';
    if (bg) bg.style.transform = 'translateY(' + (scrolled * 0.06) + 'px)';
    if (planet) planet.style.transform = 'translateY(' + (scrolled * 0.18) + 'px)';
    if (tierRow) tierRow.style.transform = 'translateY(' + (scrolled * 0.04) + 'px)';
    ticking = false;
  }
  window.addEventListener('scroll', function(){
    if (!ticking){
      requestAnimationFrame(updateParallax);
      ticking = true;
    }
  }, {passive:true});
})();

const thsReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const thsCanObserve = 'IntersectionObserver' in window && !thsReducedMotion;
const obs = thsCanObserve ? new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); obs.unobserve(e.target); }
  });
}, { threshold: 0 }) : null;
document.querySelectorAll('.fade-up').forEach(el => {
  if (obs) obs.observe(el); else el.classList.add('in');
});
setTimeout(() => {
  document.querySelectorAll('.fade-up').forEach(el => {
    if (el.getBoundingClientRect().top < window.innerHeight + 50) el.classList.add('in');
  });
}, 80);

// ══ STAGGER CARDS ══
(function () {
  const cards = document.querySelectorAll('.ind-card');
  if (!cards.length) return;
  if (!thsCanObserve) { cards.forEach(card => card.classList.add('visible')); return; }
  const obsCards = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('visible'); obsCards.unobserve(e.target); }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
  cards.forEach((card, i) => {
    card.style.transitionDelay = (i % 3 * 0.08 + 0.03) + 's';
    obsCards.observe(card);
  });
})();

// ══ ANIMATED COUNTERS ══
(function () {
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function animateCounter(el) {
    const target = parseFloat(el.dataset.counter);
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    const decimals = parseInt(el.dataset.decimals) || 0;
    const start = performance.now();
    function step(now) {
      const progress = Math.min((now - start) / 2000, 1);
      const current = target * easeOut(progress);
      el.textContent = prefix + current.toFixed(decimals) + suffix;
      if (progress < 1) requestAnimationFrame(step);
      else el.textContent = prefix + target.toFixed(decimals) + suffix;
    }
    requestAnimationFrame(step);
  }
  const els = document.querySelectorAll('[data-counter]');
  if (!els.length) return;
  if (!thsCanObserve) {
    els.forEach(el => {
      const n = Number(el.dataset.counter);
      if (Number.isFinite(n)) el.textContent = (el.dataset.prefix || '') + n.toFixed(parseInt(el.dataset.decimals) || 0) + (el.dataset.suffix || '');
    });
    return;
  }
  const obsCounter = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) { animateCounter(e.target); obsCounter.unobserve(e.target); }
    });
  }, { threshold: 0.5 });
  els.forEach(el => obsCounter.observe(el));
})();

// ══ ROI CALCULATOR ══
(function () {
  if (!document.getElementById('deposit')) return;
  let currentWR = 0.64;
  let rr = 2.0;

  window.setWR = function (btn) {
    document.querySelectorAll('.calc-wr-btn[data-wr]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentWR = parseFloat(btn.dataset.wr);
    calculate();
  };

  window.setRR = function (btn) {
    document.querySelectorAll('.calc-wr-btn[data-rr]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    rr = parseFloat(btn.dataset.rr);
    calculate();
  };

  function safeVal(id, fallback) {
    const el = document.getElementById(id);
    return el ? parseFloat(el.value) : fallback;
  }
  function safeSet(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }
  function fmt(n) {
    return (n >= 0 ? '+' : '-') + '$' + Math.abs(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
  }
  function updateSlider(el) {
    if (!el) return;
    const pct = ((parseFloat(el.value) - parseFloat(el.min)) / (parseFloat(el.max) - parseFloat(el.min))) * 100;
    el.style.setProperty('--pct', pct + '%');
  }
  function calculate() {
    const deposit = safeVal('deposit', 1000);
    const riskPct = safeVal('risk', 1) / 100;
    const tradesWeek = Math.round(safeVal('trades', 5));
    const tradesMonth = tradesWeek * 4;
    const wins = tradesMonth * currentWR;
    const losses = tradesMonth - wins;
    const riskAmt = deposit * riskPct;
    const profitAmt = riskAmt * rr;
    const netProfit = (wins * profitAmt) - (losses * riskAmt);
    const netPct = (netProfit / deposit) * 100;
    const winsW = tradesMonth * 0.40;
    const netWithout = (winsW * profitAmt) - ((tradesMonth - winsW) * riskAmt);

    safeSet('dep-display', '$' + deposit.toLocaleString());
    safeSet('risk-display', (riskPct * 100).toFixed(1) + '%');
    safeSet('trades-display', tradesWeek);
    safeSet('r-trades', tradesMonth);
    safeSet('r-wins', wins.toLocaleString('ru-RU',{maximumFractionDigits:2}));
    safeSet('r-losses', losses.toLocaleString('ru-RU',{maximumFractionDigits:2}));
    safeSet('r-avg-profit', '+$' + Math.round(profitAmt));
    safeSet('r-profit-label', 'Средний профит (' + rr.toFixed(1).replace('.0','') + 'R)');
    safeSet('r-avg-loss', '-$' + Math.round(riskAmt));
    safeSet('r-pct', (netPct >= 0 ? '+' : '') + netPct.toFixed(1) + '%');
    safeSet('r-without', fmt(netWithout));
    const alt = document.getElementById('r-without'); if(alt)alt.style.color=netWithout<0?'var(--red)':'var(--green)';

    const netEl = document.getElementById('r-net');
    if (netEl) {
      netEl.textContent = fmt(netProfit);
      netEl.className = 'calc-result-main-val' + (netProfit < 0 ? ' negative' : '');
    }
  }
  ['deposit', 'risk', 'trades'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    updateSlider(el);
    el.addEventListener('input', () => { updateSlider(el); calculate(); });
  });
  calculate();
})();


// ══ NEW INDICATORS LIGHTBOX ══
const newLbData = {
  cluster_radar: {src:'assets/img-008.webp', cap:'Apex Cluster Radar v2.7 - CVD · Delta · Whales · Volume Profile · MAX ALPHA'},

  

  apex_core: {src:'assets/img-024.webp', cap:'Apex Core v3.7 [THS] - Full Execution · JSON TA Bridge · Protected Free'},
  harmony_trinity: {src:'assets/img-034.webp', cap:'Harmony Trinity HMS v2.4.1 - ТС1·ТС2·ТС3 · HTF Confluence · Free'},
  turtle_x_v14: {src:'assets/img-035.webp', cap:'Turtle X Terminal v14.6 - Adaptive Scoring · SMC v3 · MAX ALPHA'},
  smart_flow: {src:'assets/img-018.webp', cap:'Smart Flow [THS] - SCALP SNIPER · Flow/Confluence · Cluster зоны · Free'}
};
lbData.push(...Object.values(newLbData));

// The numbers match the existing chart filenames. Keep the guide tied to the image
// so the hero, picker, catalog and keyboard navigation show the same explanation.
const chartGuide = {
  8: ['Объём у уровня','Найдите зону максимального объёма. Сравните направление дельты с тем, удержалась ли цена за границей зоны.'],
  9: ['Согласованность тренда','Сопоставьте направления на панели разных таймфреймов. Класс A или B показывает согласованность условий, а не вероятность прибыли.'],
  32:['Общая оценка рынка','Сравните итоговый балл с отдельными компонентами. Обратите внимание, какие факторы противоречат общему направлению.'],
  11:['Направление на разных периодах','Сравните направление старшего таймфрейма с рабочим. Процент на панели описывает оценку системы.'],
  12:['План сделки','Сравните расстояние от предполагаемого входа до стопа и до первой цели. Проверьте, где на графике сценарий теряет смысл.'],
  13:['Короткие движения','Найдите начало сессии и ближайший локальный экстремум. Сравните размер движения со спредом и комиссиями.'],
  14:['Профиль объёма','Найдите самую длинную полосу профиля. Проверьте, где цена остановилась при возврате в эту область.'],
  15:['Диапазон открытия','Отметьте границы первой части сессии. Сравните прокол тенью с закрытием свечи за границей.'],
  16:['Волатильность внутри дня','Сопоставьте расстояние до защитного уровня с текущим ATR. Сравните его с размахом соседних свечей.'],
  17:['Смена структуры','Найдите отметку CHoCH, затем ближайшую зону FVG. Проверьте, вернулась ли цена в зону после пробоя.'],
  18:['Импульс и поглощение','Сравните объём двух соседних свечей и длину их тел. Рост объёма при замедлении цены может указывать на поглощение.'],
  19:['Дивергенции','Сопоставьте два последовательных экстремума цены с теми же точками осциллятора. Сначала определите направление тренда.'],
  20:['Активность покупателей и продавцов','Сравните преобладающую сторону потока с направлением свечи. Выделите места, где цена перестала следовать за потоком.'],
  21:['Устойчивость тренда','Посмотрите, в какой момент изменилось направление линии тренда. Сверьте это изменение с фильтром уверенности.'],
  22:['Поиск импульса','Выберите два инструмента на панели и сравните их импульс на одном периоде. Для проверки откройте отдельный график каждого.'],
  23:['Периодические покупки BTC','Найдите недельную зону DCA. Сопоставьте её границы с предыдущим диапазоном и своим графиком пополнений.'],
  24:['Пробой и возврат','Найдите пробитый уровень. Проверьте, осталась ли цена снаружи диапазона после повторного касания.'],
  26:['Пробой диапазона','Сравните закрытие свечи с границей канала и показанием ADX. Это базовая версия v7.0.'],
  27:['Режим рынка','Найдите активную стадию на панели и сравните её с направлением старшего периода. Отметьте переход между режимами.'],
  28:['Сжатие волатильности','Найдите узкий участок облака EMA. Сравните диапазон свечей до сжатия и после выхода из него.'],
  34:['Уровни прошлого дня','Сравните реакцию у вчерашнего максимума или минимума с направлением H4 и D1. Обратите внимание на возврат за уровень.'],
  35:['Адаптивная оценка','Сопоставьте балл с разметкой структуры и зонами FVG. На снимке расширенная версия v14.6.']
};
function chartNumber(item) {
  return Number(item.src.match(/img-(\d+)/)?.[1]);
}
function renderGuide(){
  const item=lbData[lbIdx], number=chartNumber(item), guide=chartGuide[number];
  const panel=document.getElementById('chart-guide');
  panel.replaceChildren();
  document.getElementById('lb-img').alt=item.cap;
  document.querySelector('.lb-inner').scrollTop=0;
  if(!guide)return;
  const title=document.createElement('h3'), text=document.createElement('p');
  title.textContent=guide[0];
  text.textContent=guide[1];
  panel.append(title,text);
  const plan=document.createElement('a');
  const access=[18,24,26,27,34,33].includes(number)?'free':[11,17,19,22,23,28].includes(number)?'start':[8,32,35].includes(number)?'max':'pro';
  plan.href='#plan-'+access;
  plan.textContent='Доступ · '+(access==='max'?'MAX ALPHA':access.toUpperCase())+' →';
  plan.addEventListener('click',()=>closeLb());
  panel.append(plan);
  const guides = {8:'apex-cluster-radar',9:'apex-zenith-pro',11:'radar-harmony',32:'harmony-engine',26:'turtle-x-terminal',35:'turtle-x-terminal'};
  if(guides[number]){
    const guideLink=document.createElement('a');
    guideLink.className='guide-link';
    guideLink.href='indicators/'+guides[number]+'.html';
    guideLink.textContent='Разбор графика →';
    panel.append(guideLink);
  }
  if(number===26 || number===35){
    const swap=document.createElement('button');
    swap.type='button';
    swap.textContent=number===26?'Смотреть v14.6 · MAX ALPHA':'Смотреть v7.0 · FREE';
    swap.onclick=()=>{
      lbIdx=lbData.findIndex(item=>chartNumber(item)===(number===26?35:26));
      navLb(0);
      panel.querySelector('button').focus();
    };
    panel.append(swap);
  }
}

(function(){
  const finder=document.getElementById('finder');
  const choices=[
    [[13,18,20],[18,24]],
    [[15,17,24],[24,18,34]],
    [[34,11,14],[34,26,27]],
    [[23,22,26],[26,27]]
  ];
  const tabs=Array.from(finder.querySelectorAll('button'));
  const free=finder.querySelector('input'),out=finder.querySelector('.pick-output');
  let selected=2;
  function show(){
    tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(selected===i)));
    out.replaceChildren();
    for(const n of choices[selected][Number(free.checked)]){
      const index=lbData.findIndex(item=>chartNumber(item)===n);
      if(index<0) continue;
      const btn=document.createElement('button'), label=document.createElement('span'),
        heading=document.createElement('strong'), note=document.createElement('span');
      btn.type='button';
      label.textContent=([18,24,26,27,34].includes(n)?'FREE':[11,17,22,23].includes(n)?'START':'PRO')+'  ·  График ↗';
      heading.textContent=lbData[index].cap.split(' - ')[0];
      note.textContent=chartGuide[n][0];
      btn.append(label,heading,note);
      btn.addEventListener('click',()=>openLb(index));
      out.append(btn);
    }
  }
  tabs.forEach((tab,i)=>tab.addEventListener('click',()=>{selected=i;show();}));
  free.addEventListener('change',show);
  show();
  finder.hidden=false;
})();

function openLbNew(key){
  const data = key==='turtle_x_v7'?lbData[14]:newLbData[key];
  if (data) openLb(lbData.indexOf(data));
}


// ══ PARTICLE BURST on CTA click ══
(function(){
  const colors = ['#26a69a', '#ead8ad', '#cba76a'];
  function burst(x, y){
    if (!Element.prototype.animate || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    const count = 7;
    for(let i = 0; i < count; i++){
      const p = document.createElement('div');
      p.className = 'particle';
      p.style.left = x + 'px';
      p.style.top = y + 'px';
      p.style.background = colors[Math.floor(Math.random()*colors.length)];
      document.body.appendChild(p);

      const angle = (Math.PI * 2 * i) / count + (Math.random()-0.5);
      const velocity = 40 + Math.random() * 60;
      const dx = Math.cos(angle) * velocity;
      const dy = Math.sin(angle) * velocity;

      const anim = p.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(0)`, opacity: 0 }
      ], {
        duration: 600 + Math.random()*300,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
      });
      anim.onfinish = () => p.remove();
    }
  }

  // Attach to all primary CTA buttons
  document.addEventListener('click', function(e){
    const btn = e.target.closest('.price-btn');
    if(btn && e.detail > 0){
      burst(e.clientX, e.clientY);
    }
  });
})();


// ══ TILT 3D CARDS ══
(function(){
  const cards = document.querySelectorAll('.ind-card');
  if(!cards.length || !window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;

  const MAX_TILT = 5; // degrees - subtle, not dizzying

  cards.forEach(card => {
    const img = card.querySelector('.ind-img');

    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const cx = rect.width / 2;
      const cy = rect.height / 2;

      const rotateY = ((x - cx) / cx) * MAX_TILT;
      const rotateX = -((y - cy) / cy) * MAX_TILT;

      card.classList.add('tilting');
      card.style.transform =
        `translateY(-8px) scale(1.015) perspective(1200px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;

      // Move shine highlight
      if(img){
        img.style.setProperty('--shine-x', (x / rect.width * 100) + '%');
        img.style.setProperty('--shine-y', (y / rect.height * 100) + '%');
      }
    });

    card.addEventListener('mouseleave', () => {
      card.classList.remove('tilting');
      card.style.transform = '';
    });
  });
})();


// ══ TILT 3D PRICING CARDS ══
(function(){
  const cards = document.querySelectorAll('.price-card');
  if(!cards.length || !window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;

  const MAX_TILT = 4; // slightly gentler for bigger cards

  cards.forEach(card => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const cx = rect.width / 2;
      const cy = rect.height / 2;

      const rotateY = ((x - cx) / cx) * MAX_TILT;
      const rotateX = -((y - cy) / cy) * MAX_TILT;

      card.classList.add('tilting');
      card.style.transform =
        `translateY(-6px) perspective(1400px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;

      card.style.setProperty('--shine-x', (x / rect.width * 100) + '%');
      card.style.setProperty('--shine-y', (y / rect.height * 100) + '%');
    });

    card.addEventListener('mouseleave', () => {
      card.classList.remove('tilting');
      card.style.transform = '';
    });
  });
})();

// ══ RIPPLE - вспышка от точки клика на кнопках ══
document.querySelectorAll('.btn-outline').forEach(function(btn){
  btn.addEventListener('pointerdown', function(e){
    var rect = btn.getBoundingClientRect();
    var rx = ((e.clientX - rect.left) / rect.width * 100).toFixed(1) + '%';
    var ry = ((e.clientY - rect.top) / rect.height * 100).toFixed(1) + '%';
    btn.style.setProperty('--rx', rx);
    btn.style.setProperty('--ry', ry);
  });
});

// ══ MAGNETIC BUTTONS - только для точных указателей (мышь), не для touch ══
(function(){
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  if (reduceMotion || !finePointer) return;

  var MAX_PULL = 8; // px, максимальное притяжение к курсору
  document.querySelectorAll('.btn-outline').forEach(function(btn){
    // сохраняем базовый hover-подъём (-2px), чтобы магнит его не перекрывал
    btn.addEventListener('mousemove', function(e){
      var rect = btn.getBoundingClientRect();
      var x = e.clientX - rect.left - rect.width / 2;
      var y = e.clientY - rect.top - rect.height / 2;
      var pullX = Math.max(-MAX_PULL, Math.min(MAX_PULL, x * 0.25));
      var pullY = Math.max(-MAX_PULL, Math.min(MAX_PULL, y * 0.25));
      btn.style.transform = 'translateY(-2px) translate(' + pullX + 'px,' + pullY + 'px)';
    });
    btn.addEventListener('mouseleave', function(){
      btn.style.transform = '';
    });
  });
})();


/* ===== MARKET PULSE ===== */
(function(){
  // Фолбэк-данные на случай, если data/market-pulse.json ещё не создан
  // GitHub Actions (до первого запуска workflow) или временно недоступен.
  var MP_DATA = null;
  var mpLoadFailed = false;

  var STATUS_LABELS = {
    long: 'Восходящий контекст',
    short: 'Нисходящий контекст',
    flat: 'Флет'
  };
  var IND_KEYS = ['macd','adx','rsi','mfi','bb'];
  var DOT_IDS = {macd:'mpDotMacd',adx:'mpDotAdx',rsi:'mpDotRsi',mfi:'mpDotMfi',bb:'mpDotBb'};

  var mpCurrentAsset = 'BTC';
  var mpGaugePath = document.getElementById('mpGaugeFill');
  var mpGaugeLen = mpGaugePath ? mpGaugePath.getTotalLength() : 0;
  var mpCardRevealed = false;
  var mpPendingGauge = null; // {frac, color} - ждёт появления карточки в вьюпорте
  var mpCountdownTimer = null;

  // ── Fear & Greed gauge (тот же полукруг, отдельная карточка "Рыночный контекст") ──
  var fgGaugePath = document.getElementById('fgGaugeFill');
  var fgGaugeLen = fgGaugePath ? fgGaugePath.getTotalLength() : 0;
  var fgCardRevealed = false;
  var fgPendingGauge = null;
  var FG_LABELS_RU = {
    'Extreme Fear': 'Крайний страх',
    'Fear': 'Страх',
    'Neutral': 'Нейтрально',
    'Greed': 'Жадность',
    'Extreme Greed': 'Крайняя жадность'
  };

  function mpFmtPrice(v){
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return '—';
    if (v < 10) return v.toFixed(4);
    if (v < 1000) return v.toFixed(2);
    return v.toLocaleString('ru-RU');
  }

  function mpFmtAgo(iso){
    if (!iso || !Number.isFinite(Date.parse(iso))) return 'Время неизвестно';
    var mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime())/60000));
    if (mins < 1) return 'Обновлено только что';
    if (mins < 60) return 'Обновлено ' + mins + ' мин назад';
    return 'Обновлено ' + Math.round(mins/60) + ' ч назад';
  }

  function mpStatusFromScore(score){
    if (score >= 65) return 'long';
    if (score <= 35) return 'short';
    return 'flat';
  }

  function mpRenderTimeline(history){
    var wrap = document.getElementById('mpTimeline');
    wrap.replaceChildren();
    history.forEach(function(v){
      var bar = document.createElement('div');
      bar.className = 'mp-tl-bar ' + mpStatusFromScore(v);
      wrap.appendChild(bar);
    });
  }

  function mpRenderChecklist(indicators, fearGreed){
    IND_KEYS.forEach(function(key){
      var dot = document.getElementById(DOT_IDS[key]);
      if (!dot) return;
      var cls = indicators[key] === 'buy' ? 'buy' : indicators[key] === 'sell' ? 'sell' : 'flat';
      dot.className = 'mp-check-dot ' + cls;
    });
    var fgDot = document.getElementById('mpDotFg');
    if (fgDot && fearGreed){
      var fgCls = fearGreed.value >= 65 ? 'buy' : fearGreed.value <= 35 ? 'sell' : 'flat';
      fgDot.className = 'mp-check-dot ' + fgCls;
    }
  }

  function mctxFmtCompact(n){
    // Компактный формат для крупных долларовых чисел: $1.24T / $482.3B
    if (n === null || n === undefined || isNaN(n)) return '—';
    var abs = Math.abs(n);
    if (abs >= 1e12) return '$' + (n/1e12).toFixed(2) + 'T';
    if (abs >= 1e9)  return '$' + (n/1e9).toFixed(2) + 'B';
    if (abs >= 1e6)  return '$' + (n/1e6).toFixed(2) + 'M';
    return '$' + n.toLocaleString('ru-RU');
  }

  function mctxRenderAnalytics(an, fallbackUpdatedIso){
    var mcapEl = document.getElementById('anMcap');
    if (!mcapEl) return; // блок ещё не в разметке

    if (!an){
      // Данных ещё нет (например, бэкенд обновили, но Action с новым
      // полем market_analytics ещё не запускался) - ничего не трогаем,
      // чтобы не мешать реальные и демо-цифры в одной карточке.
      return;
    }

    var chgEl = document.getElementById('anMcapChg');
    var volEl = document.getElementById('anVol');
    var updEl = document.getElementById('anUpdated');

    mcapEl.textContent = mctxFmtCompact(an.total_market_cap_usd);
    volEl.textContent = mctxFmtCompact(an.total_volume_24h_usd);

    var chg = an.market_cap_change_24h_pct;
    if (chgEl && typeof chg === 'number'){
      chgEl.textContent = (chg >= 0 ? '+' : '') + chg.toFixed(2) + '% за 24ч';
      chgEl.className = 'an-stat-chg ' + (chg >= 0 ? 'up' : 'down');
    }

    var btcDom = an.btc_dominance_pct || 0;
    var ethDom = an.eth_dominance_pct || 0;
    var btcFill = document.getElementById('anDomBtcFill');
    var ethFill = document.getElementById('anDomEthFill');
    if (btcFill) btcFill.style.width = Math.min(100, btcDom) + '%';
    if (ethFill) ethFill.style.width = Math.min(100, ethDom) + '%';
    var btcPctEl = document.getElementById('anDomBtcPct');
    var ethPctEl = document.getElementById('anDomEthPct');
    if (btcPctEl) btcPctEl.textContent = btcDom.toFixed(1) + '%';
    if (ethPctEl) ethPctEl.textContent = ethDom.toFixed(1) + '%';

    var dist = an.top_volume_distribution || [];
    var bySym = {};
    dist.forEach(function(row){ bySym[row.symbol] = row; });
    ['btc','eth','sol'].forEach(function(sym){
      var row = bySym[sym.toUpperCase()];
      var pct = row ? row.share_pct : 0;
      var segEl = document.getElementById('anVol' + sym.charAt(0).toUpperCase() + sym.slice(1));
      var pctEl = document.getElementById('anVol' + sym.charAt(0).toUpperCase() + sym.slice(1) + 'Pct');
      if (segEl) segEl.style.width = pct + '%';
      if (pctEl) pctEl.textContent = pct.toFixed(1) + '%';
    });

    if (updEl) updEl.textContent = snapshotLabel(an.updated_at,7200000);
  }

  function mctxFmtPct(v){
    if (v === null || v === undefined || isNaN(v)) return '—';
    return (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
  }

  function mctxRenderCapitalFlows(cf, fallbackUpdatedIso){
    var card = document.getElementById('mctxCf');
    if (!card) return;
    if (!cf) return; // данных ещё нет - не мешаем реальные и демо-цифры

    var tierMap = {low: 'cfRowsLow', medium: 'cfRowsMedium', high: 'cfRowsHigh'};
    Object.keys(tierMap).forEach(function(tier){
      var container = document.getElementById(tierMap[tier]);
      if (!container) return;
      var rows = Array.isArray(cf.risk_tiers?.[tier]) ? cf.risk_tiers[tier].filter(Boolean) : [];
      if(tier === "high") {
        rows = rows.filter(r => r.symbol !== "TAO");
        if(!rows.some(r => r.symbol === "SUI")) rows = [{symbol:"SUI",tvl_usd:null,change_7d_pct:null}, ...rows];
      }
      if (!rows.length) return; // для этого тира данные не пришли - не затираем прежнее

      const fragment=document.createDocumentFragment();
      for (const r of rows) {
        if (!r || typeof r.symbol!=='string' || !/^[A-Z0-9]{1,15}$/.test(r.symbol)) continue;
        const hasTVL=Number.isFinite(r.tvl_usd) && r.tvl_usd>0;
        const chg=hasTVL && Number.isFinite(r.change_7d_pct)?r.change_7d_pct:null;
        const tone=chg>0.05?'up':chg< -0.05?'down':'flat';
        const line=document.createElement('div');
        line.className='cf-row';
        for (const [cls,value] of [['sym',r.symbol],['tvl',hasTVL?mctxFmtCompact(r.tvl_usd):'Нет данных'],['chg '+tone,mctxFmtPct(chg)]]) {
          const field=document.createElement('span');
          field.className='cf-row-'+cls;
          field.textContent=value;
          line.append(field);
        }
        fragment.append(line);
      }
      container.replaceChildren(fragment);

    });

    var dexEl = document.getElementById('cfDexVol');
    var stableEl = document.getElementById('cfStableMcap');
    if (dexEl && cf.dex_volume_24h_usd != null) dexEl.textContent = mctxFmtCompact(cf.dex_volume_24h_usd);
    if (stableEl && cf.stablecoin_mcap_usd != null) stableEl.textContent = mctxFmtCompact(cf.stablecoin_mcap_usd);

    var updEl = document.getElementById('cfUpdated');
    if (updEl) updEl.textContent = snapshotLabel(cf.updated_at,7200000);
  }

  function mctxRenderFearGreed(fearGreed, updatedIso){
    var scoreEl = document.getElementById('fgScore');
    var labelEl = document.getElementById('fgLabel');
    var updEl = document.getElementById('fgUpdated');
    if (!scoreEl || !labelEl) return;

    if (!fearGreed){
      // Аналогично market_analytics: не трогаем DOM, если данных нет -
      // лучше оставить последнее валидное состояние, чем показать разнобой.
      return;
    }

    var value = Math.min(100, Math.max(0, fearGreed.value));
    var zone = value <= 44 ? 'fear' : value >= 56 ? 'greed' : 'neutral';
    var zoneColor = zone === 'fear' ? 'var(--red)' : zone === 'greed' ? 'var(--green)' : 'var(--gold)';
    var labelRu = FG_LABELS_RU[fearGreed.label] || fearGreed.label;

    scoreEl.textContent = value;
    labelEl.textContent = labelRu;
    labelEl.className = 'fg-gauge-label ' + zone;
    if (updEl) updEl.textContent = snapshotLabel(fearGreed.updated_at,36*3600000);

    var frac = value / 100;
    if (fgGaugePath && fgGaugeLen){
      if (fgCardRevealed){
        fgGaugePath.style.stroke = zoneColor;
        fgGaugePath.style.strokeDasharray = (fgGaugeLen*frac) + ' ' + fgGaugeLen;
      } else {
        fgPendingGauge = {frac: frac, color: zoneColor};
        fgGaugePath.style.strokeDasharray = '0 ' + fgGaugeLen;
      }
    }
  }

  function mpStartCountdown(nextIso){
    if (mpCountdownTimer) clearInterval(mpCountdownTimer);
    var el = document.getElementById('mpCountdown');
    function tick(){
      var diff = Math.max(0, new Date(nextIso).getTime() - Date.now());
      if (!diff) { el.textContent='Ожидаем новый снимок'; clearInterval(mpCountdownTimer); return; }
      var h = Math.floor(diff/3600000);
      var m = Math.floor((diff%3600000)/60000);
      var s = Math.floor((diff%60000)/1000);
      var parts = h > 0 ? [h,m,s] : [m,s];
      el.textContent = 'Плановое обновление через ' + parts.map(function(p){return String(p).padStart(2,'0');}).join(':');
    }
    tick();
    mpCountdownTimer = setInterval(tick, 1000);
  }

  function mpRenderAsset(key){
    mpCurrentAsset = key;
    var data = MP_DATA && MP_DATA.assets && MP_DATA.assets[key];
    var stamp = data && data.updated_at || (MP_DATA && (key === 'XAU' || key === 'EURUSD' ? MP_DATA.forex_updated_at : MP_DATA.updated_at));
    var age = stamp ? Date.now() - Date.parse(stamp) : NaN;
    var valid = data && Number.isFinite(age) && age >= -300000 && Number.isFinite(data.score) && data.score >= 0 && data.score <= 100 && STATUS_LABELS[data.status] && data.price_context && data.indicators && Array.isArray(data.history_14d) && ['session_high','session_low','prev_day_high','prev_day_low'].every(k => Number.isFinite(data.price_context[k]) && data.price_context[k] > 0) && data.price_context.session_high >= data.price_context.session_low && data.price_context.prev_day_high >= data.price_context.prev_day_low && data.history_14d.every(v=>Number.isFinite(v)&&v>=0&&v<=100);
    var daily = data && data.data_kind === 'closed_daily';
    const crypto = key === 'BTC' || key === 'ETH';
    const yesterday = new Date(Date.now()-86400000).toISOString().slice(0,10);
    const legacy = crypto && valid && !data.data_kind && !data.candle_date && data.symbol === key+'USDT';
    if (crypto && !legacy && (!data || data.data_kind !== 'closed_crypto_daily' || !data.updated_at ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data.candle_date) || data.candle_date > yesterday)) valid = false;
    const labels = crypto ? ['Макс. 24ч','Мин. 24ч','Макс. D1','Мин. D1'] :
                            ['Макс. D1','Мин. D1','Пред. макс.','Пред. мин.'];
    document.querySelectorAll('#market-pulse .mp-pc-lbl').forEach((el,i)=>el.textContent=labels[i]);
    var stale = !valid || legacy || (crypto && data.candle_date !== yesterday) || age > (daily ? 6*3600000 : 3600000) || mpLoadFailed || (daily && (!Number.isFinite(Date.parse(data.candle_date)) || Date.now()-Date.parse(data.candle_date)>5*86400000));
    var notice = document.getElementById('ths-data-notice');
    var share = document.getElementById('mpShare');
    if (notice) notice.textContent = !valid ? 'Подтверждённые данные для этого актива недоступны.' : (stale ? 'АРХИВ · ' : 'Снимок · ') + new Date(stamp).toLocaleString('ru-RU') + ' (время устройства).' + (stale ? ' Не является актуальным сигналом.' : '');
    if (crypto && valid && notice) notice.textContent = (stale ? 'АРХИВ · ' : '') + 'Закрытая свеча D1 · ' + data.candle_date + ' UTC · Binance';
    if (legacy && notice) notice.textContent='АРХИВ · старая методика с открытой свечой. Ожидаем расчёт по закрытому дню.';
    if (daily && valid && notice) notice.textContent = (stale ? 'АРХИВ · ' : 'D1 · ') + data.candle_date + ' UTC · ' + data.source + ' · 4 фактора, MFI исключён. Не live-котировка.';
    if (share) {
      share.disabled = !valid;
      share.title = !valid ? 'Нет подтверждённых данных для отправки' : (stale ? 'Поделиться архивным снимком' : 'Поделиться оценкой Пульса рынка');
    }
    if (!valid) {
      ['mpScore','mpSessHigh','mpSessLow','mpPrevHigh','mpPrevLow','mpUpdated','mpCountdown'].forEach(id => { const el=document.getElementById(id); if(el) el.textContent='—'; });
      var status=document.getElementById('mpStatus');status.textContent='Нет подтверждённых данных';status.className='mp-status flat';
      document.getElementById('mpTimeline').replaceChildren();
      IND_KEYS.concat('fg').forEach(k=>{var dot=document.getElementById(k==='fg'?'mpDotFg':DOT_IDS[k]);if(dot)dot.className='mp-check-dot';});
      mpPendingGauge=null;if(mpGaugePath)mpGaugePath.style.strokeDasharray='0 '+mpGaugeLen;
      if(mpCountdownTimer)clearInterval(mpCountdownTimer);
      return;
    }

    document.getElementById('mpScore').textContent = data.score + '%';
    var statusEl = document.getElementById('mpStatus');
    statusEl.textContent = (stale ? 'АРХИВ · ' : daily ? 'D1 · ' : '') + STATUS_LABELS[data.status];
    statusEl.className = 'mp-status ' + (stale ? 'flat' : data.status);

    var gaugeColor = stale ? 'var(--gold)' : data.status === 'long' ? 'var(--green)' : data.status === 'short' ? 'var(--red)' : 'var(--gold)';
    if (mpGaugePath && mpGaugeLen){
      var frac = Math.min(100, Math.max(0, data.score)) / 100;
      if (mpCardRevealed){
        mpGaugePath.style.stroke = gaugeColor;
        mpGaugePath.style.strokeDasharray = (mpGaugeLen*frac) + ' ' + mpGaugeLen;
      } else {
        // Карточка ещё не в зоне видимости - держим gauge на нуле и
        // запоминаем целевое значение; заполнение анимируется, когда
        // пользователь реально доскроллит (см. IntersectionObserver ниже).
        mpPendingGauge = {frac: frac, color: gaugeColor};
        mpGaugePath.style.strokeDasharray = '0 ' + mpGaugeLen;
      }
    }

    var pc = data.price_context;
    document.getElementById('mpSessHigh').textContent = mpFmtPrice(pc.session_high);
    document.getElementById('mpSessLow').textContent = mpFmtPrice(pc.session_low);
    document.getElementById('mpPrevHigh').textContent = mpFmtPrice(pc.prev_day_high);
    document.getElementById('mpPrevLow').textContent = mpFmtPrice(pc.prev_day_low);

    mpRenderTimeline(data.history_14d);
    mpRenderChecklist(data.indicators, daily ? null : MP_DATA.fear_greed);
    if(daily){const dot=document.getElementById('mpDotMfi');if(dot){dot.className='mp-check-dot';dot.title='MFI исключён: нет сопоставимого биржевого объёма';}}
    document.getElementById('mpUpdated').textContent = snapshotLabel(stamp,daily?6*3600000:3600000);
    if(stale) document.getElementById('mpUpdated').textContent = 'АРХИВ · ' + new Date(stamp).toLocaleString('ru-RU');
    if(stale || daily || !Number.isFinite(Date.parse(MP_DATA.next_update_at)) || Date.parse(MP_DATA.next_update_at)<=Date.now()){if(mpCountdownTimer)clearInterval(mpCountdownTimer);document.getElementById('mpCountdown').textContent=daily&&!stale?'Дневные данные':'Ожидаем новый снимок';}else mpStartCountdown(MP_DATA.next_update_at);
    // Market-wide context is rendered separately after snapshot validation.

  }

  document.getElementById('mpTabs').addEventListener('click', function(e){
    var btn = e.target.closest('.mp-tab');
    if (!btn) return;
    document.querySelectorAll('.mp-tab').forEach(function(t){ t.classList.remove('on'); });
    btn.classList.add('on');
    mpRenderAsset(btn.dataset.asset);
  });

  var mpShareTimer = null;
  document.getElementById('mpShare').addEventListener('click', function(){
    if (!MP_DATA || this.disabled) return;
    var data = MP_DATA.assets && MP_DATA.assets[mpCurrentAsset];
    if (!data || !Number.isFinite(data.score) || !STATUS_LABELS[data.status]) return;
    var btn = this;
    var assetLabel = mpCurrentAsset === 'XAU' ? 'GOLD' : mpCurrentAsset;
    var isDaily = data.data_kind === 'closed_daily';
    var stamp = data.updated_at || (['XAU','EURUSD'].includes(mpCurrentAsset) ? MP_DATA.forex_updated_at : MP_DATA.updated_at);
    var age = Date.now() - Date.parse(stamp);
    var yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    var isCrypto = mpCurrentAsset === 'BTC' || mpCurrentAsset === 'ETH';
    var isStale = mpLoadFailed || !Number.isFinite(age) || age > (isDaily ? 6*3600000 : 3600000) || (isCrypto && data.candle_date && data.candle_date !== yesterday);
    var meta = [];
    if (isStale) meta.push('архив');
    else if (isDaily) meta.push('D1');
    if (data.candle_date) meta.push(data.candle_date + ' UTC');
    var metaStr = meta.length ? ' (' + meta.join(', ') + ')' : '';
    var text = 'THS Market Pulse' + metaStr + ' — ' + assetLabel + ': ' + data.score + '% (' + STATUS_LABELS[data.status] + ')';
    var shareUrl = location.origin + location.pathname + '#market-pulse';
    var fullText = text + ' — ' + shareUrl;
    var flashCopied = function(){
      if (!btn.dataset.label) btn.dataset.label = btn.textContent;
      btn.textContent = '✓ Скопировано';
      if (mpShareTimer) clearTimeout(mpShareTimer);
      mpShareTimer = setTimeout(function(){ btn.textContent = btn.dataset.label; mpShareTimer = null; }, 1800);
    };
    var fallbackCopy = function(){
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(fullText).then(flashCopied).catch(function(){
          var ta = document.createElement('textarea');
          ta.value = fullText;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); flashCopied(); } catch(e) {}
          document.body.removeChild(ta);
        });
      } else {
        var ta = document.createElement('textarea');
        ta.value = fullText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); flashCopied(); } catch(e) {}
        document.body.removeChild(ta);
      }
    };
    if (navigator.share) {
      navigator.share({ title: 'THS Market Pulse', text: text, url: shareUrl }).catch(function(err){
        if (!err || err.name !== 'AbortError') fallbackCopy();
      });
    } else {
      fallbackCopy();
    }
  });

  function clearContext(){
    ['fgScore','fgUpdated','anMcap','anMcapChg','anVol','anDomBtcPct','anDomEthPct','anVolBtcPct','anVolEthPct','anVolSolPct','anUpdated','cfDexVol','cfStableMcap','cfUpdated'].forEach(id=>{var el=document.getElementById(id);if(el)el.textContent='—';});
    ['anDomBtcFill','anDomEthFill','anVolBtc','anVolEth','anVolSol'].forEach(id=>{var el=document.getElementById(id);if(el)el.style.width='0%';});
    ['cfRowsLow','cfRowsMedium','cfRowsHigh'].forEach(id=>{var el=document.getElementById(id);if(el)el.replaceChildren();});
    var label=document.getElementById('fgLabel');if(label){label.textContent='Данные недоступны';label.className='fg-gauge-label';}
    fgPendingGauge=null;if(fgGaugePath)fgGaugePath.style.strokeDasharray='0 '+fgGaugeLen;
  }
  function snapshotLabel(stamp,limit){
    const time=Date.parse(stamp);
    if(!Number.isFinite(time)||time>Date.now()+300000)return 'Время источника неизвестно · архив';
    return ((Date.now()-time>limit||mpLoadFailed)?'АРХИВ · ':'Снимок · ')+new Date(time).toLocaleString('ru-RU');
  }
  function renderContext(){
    clearContext();
    if(!MP_DATA)return;
    const fg=MP_DATA.fear_greed,an=MP_DATA.market_analytics,cf=MP_DATA.capital_flows;
    if(fg&&Number.isFinite(fg.value)&&fg.value>=0&&fg.value<=100&&typeof fg.label==='string')mctxRenderFearGreed(fg,fg.updated_at);
    if(an&&Number.isFinite(an.total_market_cap_usd)&&Number.isFinite(an.total_volume_24h_usd)&&Number.isFinite(an.btc_dominance_pct)&&Number.isFinite(an.eth_dominance_pct))mctxRenderAnalytics(an,an.updated_at);
    if(cf&&cf.risk_tiers)mctxRenderCapitalFlows(cf,cf.updated_at);
  }
  let marketFetching=false;
  async function refreshMarket(){
    if(marketFetching)return;
    marketFetching=true;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    async function read(url){
      const response=await fetch(url,{cache:'no-store',signal:controller.signal});
      if(!response.ok)throw Error('HTTP '+response.status);
      const json=await response.json();
      if(!json||!json.assets||!Number.isFinite(Date.parse(json.updated_at))||Date.parse(json.updated_at)>Date.now()+300000)throw Error('Invalid snapshot');
      if(!MP_DATA || Date.parse(json.updated_at)>Date.parse(MP_DATA.updated_at)){
        MP_DATA=json;
        mpLoadFailed=false;
        mpRenderAsset(mpCurrentAsset);
        renderContext();
      }
      return json;
    }
    try{
      // Pages can lag the scheduled bot commit. Read the same public repository JSON independently.
      const results=await Promise.allSettled([read('data/market-pulse.json'),read('https://raw.githubusercontent.com/chibisov201079-oss/TheHarmonySystems/main/data/market-pulse.json')]);
      const snapshots=results.filter(x=>x.status==='fulfilled').map(x=>x.value);
      if(!snapshots.length)throw Error('No data sources available');
      snapshots.sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
      if(!MP_DATA||Date.parse(snapshots[0].updated_at)>=Date.parse(MP_DATA.updated_at))MP_DATA=snapshots[0];
      mpLoadFailed=false;
    }catch(e){mpLoadFailed=true;}
    finally{clearTimeout(timer);marketFetching=false;mpRenderAsset(mpCurrentAsset);renderContext();}
  }
  mpRenderAsset('BTC');
  refreshMarket();
  setInterval(refreshMarket,60000);

  // Scroll-reveal: анимированное заполнение gauge именно в момент,
  // когда пользователь доскроллил до Market Pulse, а не сразу при загрузке.
  var mpCard = document.querySelector('.mp-card');
  if (mpCard && 'IntersectionObserver' in window){
    var mpGaugeObs = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if (entry.isIntersecting){
          mpCardRevealed = true;
          mpCard.classList.add('in-view');
          if (mpPendingGauge && mpGaugePath){
            // небольшая задержка - чтобы браузер успел применить strokeDasharray:0
            // до перехода на целевое значение, иначе transition не сыграет
            requestAnimationFrame(function(){
              if (!mpPendingGauge) return;
              mpGaugePath.style.stroke = mpPendingGauge.color;
              mpGaugePath.style.strokeDasharray = (mpGaugeLen*mpPendingGauge.frac) + ' ' + mpGaugeLen;
            });
          }
          mpGaugeObs.unobserve(entry.target);
        }
      });
    }, {threshold: 0.35});
    mpGaugeObs.observe(mpCard);
  } else {
    mpCardRevealed = true; // без поддержки IntersectionObserver - просто показываем сразу
    if (mpCard) mpCard.classList.add('in-view');
  }

  // То же самое для карточки Fear & Greed в блоке "Рыночный контекст"
  var fgCard = document.getElementById('mctxFg');
  if (fgCard && 'IntersectionObserver' in window){
    var fgGaugeObs = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if (entry.isIntersecting){
          fgCardRevealed = true;
          if (fgPendingGauge && fgGaugePath){
            requestAnimationFrame(function(){
              if (!fgPendingGauge) return;
              fgGaugePath.style.stroke = fgPendingGauge.color;
              fgGaugePath.style.strokeDasharray = (fgGaugeLen*fgPendingGauge.frac) + ' ' + fgGaugeLen;
            });
          }
          fgGaugeObs.unobserve(entry.target);
        }
      });
    }, {threshold: 0.35});
    fgGaugeObs.observe(fgCard);
  } else {
    fgCardRevealed = true;
  }
})();



/* ══ Клавиатурная доступность карточек каталога индикаторов ══ */
(function(){
  function visibleCards(){
    return Array.prototype.filter.call(
      document.querySelectorAll('.ind-card'),
      function(c){ return c.offsetParent !== null; }
    );
  }
  document.querySelectorAll('.ind-card').forEach(function(card){
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');
    var nameEl = card.querySelector('.ind-name');
    card.setAttribute('aria-label', 'Открыть ' + (nameEl ? nameEl.textContent.trim() + ', ' + card.querySelector('.tier').textContent : 'индикатор'));
    card.addEventListener('keydown', function(e){
      if (e.key === 'Enter' || e.key === ' '){
        e.preventDefault();
        card.click();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft'){
        e.preventDefault();
        var cards = visibleCards();
        var idx = cards.indexOf(card);
        if (idx === -1) return;
        var next = e.key === 'ArrowRight' ? (idx + 1) % cards.length : (idx - 1 + cards.length) % cards.length;
        cards[next].focus();
      }
    });
  });
})();

/* THS WEBSITE 2.0 - stage 03: optical pointer reflection and idle motion. */
(function(){
  const hero = document.querySelector('.hero');
  const chart = document.querySelector('.hero-chart');
  const motion = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  if (chart && motion) {
    let frame = 0, x = 0, y = 0;
    function reset() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      chart.classList.remove('ths-pointer-light');
    }
    chart.addEventListener('pointermove', function(e) {
      if (!motion.matches || e.pointerType !== 'mouse') return;
      x = e.clientX; y = e.clientY;
      if (frame) return;
      frame = requestAnimationFrame(function(){
        frame = 0;
        const rect = chart.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        chart.style.setProperty('--ths-light-x', Math.max(0, Math.min(100, (x - rect.left) / rect.width * 100)) + '%');
        chart.style.setProperty('--ths-light-y', Math.max(0, Math.min(100, (y - rect.top) / rect.height * 100)) + '%');
        chart.classList.add('ths-pointer-light');
      });
    }, {passive:true});
    chart.addEventListener('pointerleave', reset);
    if (motion.addEventListener) motion.addEventListener('change', reset);
  }
  if ('IntersectionObserver' in window) {
    const idle = new IntersectionObserver(entries => {
      entries.forEach(e => e.target.classList.toggle('ths-motion-offscreen', !e.isIntersecting));
    });
    [hero, document.querySelector('.ticker')].filter(Boolean).forEach(el => idle.observe(el));
  }
  function syncVisibility(){ document.body.classList.toggle('ths-motion-hidden', document.hidden); }
  document.addEventListener('visibilitychange', syncVisibility);
  syncVisibility();
})();

/* THS WEBSITE 2.0 - stage 06: responsive navigation */
(function(){
  const menu=document.getElementById('ths-mobile-menu');
  if(!menu)return;
  const summary=menu.querySelector('summary');
  const nav=menu.querySelector('nav');
  nav.addEventListener('click',function(e){
    const link=e.target.closest('a');
    if(!link)return;
    menu.open=false;
    if(link.hash && link.getAttribute('href').startsWith('#')){
      const target=document.getElementById(link.hash.slice(1));
      if(target){
        target.setAttribute('tabindex','-1');
        target.focus({preventScroll:true});
      }
    }
  });
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'&&menu.open){menu.open=false;summary.focus();}
  });
  document.addEventListener('pointerdown',function(e){
    if(menu.open&&!menu.contains(e.target))menu.open=false;
  });
  const wide=window.matchMedia&&window.matchMedia('(min-width:1025px)');
  if(wide&&wide.addEventListener)wide.addEventListener('change',function(e){if(e.matches)menu.open=false;});
})();

/* THS touch pricing: passive finger tracking, native vertical scroll and zoom. */
(function(){
  const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)');
  if(!('ontouchstart' in window) && !(navigator.maxTouchPoints>0)) return;
  document.querySelectorAll('.price-card').forEach(card=>{
    let active=null,frame=0,x=0,y=0,rect=null;
    const clamp=v=>Math.max(-1,Math.min(1,v));
    function reset(){
      active=null;rect=null;
      if(frame)cancelAnimationFrame(frame);
      frame=0;
      if(card.classList.contains('ths-touch-tilt')){
        card.classList.remove('ths-touch-tilt');
        card.style.removeProperty('--ths-touch-rx');
        card.style.removeProperty('--ths-touch-ry');
        card.style.removeProperty('--shine-x');
        card.style.removeProperty('--shine-y');
      }
    }
    function render(){
      frame=0;
      if(active===null||!rect||!rect.width||!rect.height||(reduce&&reduce.matches)){reset();return;}
      const nx=clamp((x-rect.left)/rect.width*2-1);
      const ny=clamp((y-rect.top)/rect.height*2-1);
      card.style.setProperty('--ths-touch-rx',(-ny*6).toFixed(2)+'deg');
      card.style.setProperty('--ths-touch-ry',(nx*6).toFixed(2)+'deg');
      card.style.setProperty('--shine-x',((nx+1)*50).toFixed(1)+'%');
      card.style.setProperty('--shine-y',((ny+1)*50).toFixed(1)+'%');
      card.classList.add('ths-touch-tilt');
    }
    card.addEventListener('touchstart',e=>{
      if((reduce&&reduce.matches)||e.touches.length!==1||e.target.closest('a,button,input,select,textarea')){reset();return;}
      const t=e.changedTouches[0];active=t.identifier;
      rect=card.getBoundingClientRect();x=t.clientX;y=t.clientY;
      if(!frame)frame=requestAnimationFrame(render);
    },{passive:true});
    card.addEventListener('touchmove',e=>{
      if(active===null)return;
      if(e.touches.length!==1){reset();return;}
      const t=Array.from(e.touches).find(t=>t.identifier===active);
      if(!t){reset();return;}
      x=t.clientX;y=t.clientY;
      if(!frame)frame=requestAnimationFrame(render);
    },{passive:true});
    card.addEventListener('touchend',reset,{passive:true});
    card.addEventListener('touchcancel',reset,{passive:true});
    window.addEventListener('blur',reset);
    if(reduce&&reduce.addEventListener)reduce.addEventListener('change',reset);
  });
})();


/* Download the complete short film before playback. No streaming on loop. */
(function(){
 const v=document.getElementById('ths-universe-video'),b=document.getElementById('ths-film-toggle'),s=document.getElementById('ths-film-status'),stage=document.getElementById('ths-film-stage');
 if(!v||!b||!s||!stage)return;
 const mq=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)');
 let ready=false,loading=false,wanted=false,url=null,stallTimer=0,loadingGeneration=0,manualRetry=false,showingVideo=false;
 function state(message){s.textContent=message;}
 function fallback(message){stage.classList.remove('ths-film-playing');showingVideo=false;v.pause();b.textContent='▶ Видео';state(message);}
 function clearStall(){clearTimeout(stallTimer);stallTimer=0;}
 function pause(message){clearStall();v.pause();b.textContent='▶ Видео';if(message)state(message);}
 function play(){if(!ready||!wanted||document.hidden)return;v.muted=true;const p=v.play();if(p&&p.catch)p.catch(()=>{wanted=false;fallback('Нажмите ▶ Видео для запуска.');});}
 async function prepare(){
   if(ready||loading)return;
   loading=true;const generation=++loadingGeneration;state('Загрузка короткого ролика…');b.textContent='Ⅱ Пауза';
   const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
   const candidates=[{file:v.dataset.mp4,type:'video/mp4',codec:'video/mp4; codecs="avc1.42E01E"'},{file:v.dataset.webm,type:'video/webm',codec:'video/webm; codecs="vp9"'}];
   try{
     let downloaded=null;
     for(const item of candidates){
       if(!item.file||!v.canPlayType(item.codec))continue;
       try{
         const response=await fetch(item.file,{cache:'force-cache',signal:abort.signal});
         if(!response.ok)throw Error('HTTP '+response.status);
         const bytes=await response.arrayBuffer();
         if(bytes.byteLength<1024||bytes.byteLength>5*1024*1024)throw Error('Unexpected media size');
         const header=new Uint8Array(bytes,0,Math.min(12,bytes.byteLength));
         if(item.type==='video/mp4'&&String.fromCharCode(...header.slice(4,8))!=='ftyp')throw Error('Invalid MP4');
         if(item.type==='video/webm'&&!(header[0]===26&&header[1]===69&&header[2]===223&&header[3]===163))throw Error('Invalid WebM');
         downloaded=new Blob([bytes],{type:item.type});break;
       }catch(e){if(abort.signal.aborted)throw e;}
     }
     if(!downloaded)throw Error('No supported media');
     if(generation!==loadingGeneration)return;
     if(url)URL.revokeObjectURL(url);
     url=URL.createObjectURL(downloaded);v.src=url;v.load();ready=true;state('Видео загружено полностью');
     if(wanted)play();else pause('Видео готово. Нажмите ▶');
   }catch(e){if(generation===loadingGeneration){wanted=false;fallback('Видео не загружено. Резервная анимация.');}}
   finally{clearTimeout(timer);if(generation===loadingGeneration)loading=false;}
 }
 v.defaultMuted=true;v.muted=true;v.playsInline=true;
 v.addEventListener('playing',()=>{clearStall();if(!wanted){v.pause();return;}state('');b.textContent='Ⅱ Пауза';});
 v.addEventListener('timeupdate',()=>{if(!v.paused&&wanted){clearStall();if(!showingVideo){showingVideo=true;stage.classList.add('ths-film-playing');}state('');}});
 v.addEventListener('waiting',()=>{if(!wanted||v.paused||stallTimer)return;stallTimer=setTimeout(()=>{stallTimer=0;if(!wanted||v.paused)return;wanted=false;fallback('Воспроизведение прервано. Нажмите ▶ для повтора.');},2000);});
 v.addEventListener('error',()=>{clearStall();ready=false;wanted=false;fallback('Ошибка видео. Нажмите ▶ для повтора.');});
 b.addEventListener('click',()=>{if(wanted){wanted=false;pause(loading?'Загрузка продолжается…':'Пауза');return;}wanted=true;if(ready){play();}else if(!loading){prepare();}else{b.textContent='Ⅱ Пауза';}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearStall();v.pause();}else if(wanted&&ready)play();});
 window.addEventListener('pagehide',e=>{if(!e.persisted&&url)URL.revokeObjectURL(url);});
 if(wanted)prepare();else{b.textContent='▶ Видео';state('');}
})();

(() => {
  const chart = document.querySelector('.expand');
  const tabs = document.querySelectorAll('[data-chart]');
  const notes = {
    5: document.querySelector('.note p').textContent,
    8: 'Где изменилась структура рынка? Проверьте последние пробои и возврат цены в отмеченную зону.',
    2: 'Совпадают ли направления на разных таймфреймах? Сравните показания панели с движением цены.'
  };
  let selected = 5;
  tabs.forEach(tab => tab.addEventListener('click', () => {
    selected = Number(tab.dataset.chart);
    tabs.forEach(item => item.setAttribute('aria-pressed', String(item === tab)));
    chart.querySelector('img').src = lbData[selected].src;
    chart.querySelector('img').alt = tab.textContent + ' на графике TradingView';
    document.querySelector('.note p').textContent = notes[selected];
  }));
  chart.addEventListener('click', () => openLb(selected));
  function revealResource() {
    const target = document.getElementById(location.hash.slice(1));
    const group = target?.closest('#resources details');
    if (group) {
      group.open = true;
      target.scrollIntoView();
    }
  }
  window.addEventListener('hashchange', revealResource);
  revealResource();
  document.querySelectorAll('a[href^="#"]').forEach(link => link.addEventListener('click', () => {
    const target = document.getElementById(link.hash.slice(1));
    const group = target?.closest('#resources details');
    if (group) group.open = true;
  }));
})();

// Only the explicitly supported UI actions are executable.
for(const item of document.querySelectorAll('[data-action]')){
  item.addEventListener('click',event=>{
    const arg=item.dataset.param;
    switch(item.dataset.action){
      case 'openLb': if(lbData[Number(arg)])openLb(Number(arg)); break;
      case 'openLbNew': openLbNew(arg); break;
      case 'closeLb': event.stopPropagation(); closeLb(event); break;
      case 'navLb': event.stopPropagation(); navLb(arg==='-1'?-1:1); break;
      case 'filterInds': filterInds(arg,item); break;
      case 'toggleCatalog': toggleCatalog(); break;
      case 'toggleFaq': toggleFaq(item); break;
      case 'setWR': window.setWR(item); break;
      case 'setRR': window.setRR(item); break;
    }
  });
}
