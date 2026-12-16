(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const dialog=$('ths-chat'), log=$('chat-log'), input=$('chat-query');
  const reload=$('ds-reload'),sort=$('ds-sort'),more=$('ds-more');
  const money=n=>'$'+n.toLocaleString('ru-RU',{maximumFractionDigits:n<1?6:n<100?4:2});
  const compact=n=>n>=1e9?money(n/1e9)+' млрд':n>=1e6?money(n/1e6)+' млн':n>=1e3?money(n/1e3)+' тыс.':money(n);
  const pct=(n,d=2)=>(n>0?'+':'')+n.toLocaleString('ru-RU',{maximumFractionDigits:d,minimumFractionDigits:2})+'%';
  const stamp=d=>new Date(d.collected_at).toLocaleString('ru-RU',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})+' · Астана';
  const keys=['mark_usd','volume_usd','change_pct','oi_usd','funding_hourly_pct'];
  let data=null, loading=false, failed=false, expanded=false, lastAttempt=0;
  function valid(d){
    return d?.schema===1 && d.venue==='Hyperliquid' && Number.isFinite(Date.parse(d.collected_at)) &&
      Date.parse(d.collected_at)<=Date.now()+60000 && Array.isArray(d.watchlist) && d.watchlist.length===20 &&
      d.watchlist.every(s=>typeof s==='string'&&/^[A-Z0-9]{2,10}$/.test(s)) &&
      Array.isArray(d.rows) && d.rows.length>=10 && d.rows.length<=20 &&
      d.rows.every(r=>r && d.watchlist.includes(r.symbol) && keys.every(k=>Number.isFinite(r[k])) &&
        r.mark_usd>0 && r.volume_usd>0 && r.oi_usd>=0 && r.change_pct>=-100 && Math.abs(r.funding_hourly_pct)<=.5) &&
      new Set(d.rows.map(r=>r.symbol)).size===d.rows.length &&
      ['BTC','ETH'].every(s=>d.rows.some(r=>r.symbol===s));
  }
  function old(){return !data || failed || Date.now()-Date.parse(data.collected_at)>=3600000;}
  function breadth(){
    const rows=data.rows,n=rows.length;
    const up=rows.filter(r=>r.change_pct>0).length,down=rows.filter(r=>r.change_pct<0).length;
    return {n,up,down,flat:n-up-down,oi:rows.reduce((v,r)=>v+r.oi_usd,0),
      mood:up>n/2?'Преобладает рост':down>n/2?'Преобладает снижение':'Смешанная динамика'};
  }
  function rank(mode){
    const metric=r=>mode==='up'?r.change_pct:mode==='down'?-r.change_pct:mode==='rate'?Math.abs(r.funding_hourly_pct):r[mode];
    return data.rows.filter(r=>mode==='up'?r.change_pct>0:mode==='down'?r.change_pct<0:true)
      .sort((a,b)=>metric(b)-metric(a));
  }
  function node(tag,text,css){
    const el=document.createElement(tag);
    el.textContent=text;
    if(css)el.className=css;
    return el;
  }
  function status(){
    if(old() && data) $('ds-mood').textContent='Архив · '+breadth().mood;
    $('ds-time').dataset.old=String(old());
    $('ds-time').textContent=data?(old()?'АРХИВ · ':'Снимок · ')+stamp(data)+' · '+data.rows.length+'/20'+(failed?' · сбой обновления':''):
      loading?'Запрашиваем снимок…':'Снимок недоступен. Повторите позже.';
  }
  function render(){
    status();
    if(!data)return;
    const {up,down,flat,mood,oi,n}=breadth();
    $('ds-mood').textContent=(old()?'Архив · ':'')+mood;
    $('ds-count').textContent=up+' / '+down;
    $('ds-oi').textContent=compact(oi);
    const bar=$('ds-breadth');
    bar.hidden=false;
    [up,flat,down].forEach((v,i)=>bar.children[i].style.width=(100*v/n)+'%');
    const absent=data.watchlist.filter(s=>!data.rows.some(r=>r.symbol===s));
    $('ds-coverage').textContent='Список THS · '+data.watchlist.join(', ')+'.'+(absent.length?' Нет данных по '+absent.join(', ')+'.':'');
    const rows=rank(sort.value),board=$('ds-rows');
    board.replaceChildren();
    if(!rows.length)board.textContent='В этом снимке нет контрактов с таким изменением.';
    for(const r of rows.slice(0,expanded?20:5)){
      const btn=node('button','','ds-row');
      btn.type='button';
      btn.dataset.ask=r.symbol;
      btn.append(node('b',r.symbol+' ↗'));
      const fields=[['Маркировка',money(r.mark_usd)],['За 24 ч',pct(r.change_pct)],['Объём 24 ч',compact(r.volume_usd)],['OI',compact(r.oi_usd)],['Funding / ч',pct(r.funding_hourly_pct,6)]];
      for(const [i,[title,value]] of fields.entries()){
        const part=node('span',value,i===1?(r.change_pct>0?'ds-plus':r.change_pct<0?'ds-minus':''):'');
        part.prepend(node('small',title));
        btn.append(part);
      }
      board.append(btn);
    }
    more.hidden=rows.length<=5;
    more.setAttribute('aria-expanded',String(expanded));
    more.textContent=expanded?'Свернуть список':'Показать все ('+rows.length+')';
  }
  async function read(url){
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),9000);
    try{
      const res=await fetch(url,{signal:ctrl.signal,cache:'no-store',credentials:'omit'});
      if(!res.ok)throw Error('No snapshot');
      const d=await res.json();
      if(!valid(d))throw Error('Invalid snapshot');
      return d;
    }finally{clearTimeout(timer);}
  }
  async function refresh(){
    if(loading)return;
    loading=true;lastAttempt=Date.now();reload.disabled=true;reload.textContent='Проверяем…';
    status();
    const results=await Promise.allSettled(['data/derivatives.json','https://raw.githubusercontent.com/chibisov201079-oss/TheHarmonySystems/main/data/derivatives.json'].map(read));
    const newest=results.filter(r=>r.status==='fulfilled').map(r=>r.value).sort((a,b)=>Date.parse(b.collected_at)-Date.parse(a.collected_at))[0];
    failed=!newest;
    if(newest&&(!data||Date.parse(newest.collected_at)>=Date.parse(data.collected_at)))data=newest;
    loading=false;reload.disabled=false;reload.textContent='Обновить';
    render();
  }
  function post(text,href,label,mine=false){
    const p=node('p',text,mine?'mine':'');
    if(href){
      const link=node('a',label+' →');link.href=href;
      link.addEventListener('click',()=>dialog.close());
      p.append(link);
    }
    log.append(p);
    while(log.childElementCount>32)log.firstElementChild.remove();
    log.scrollTop=log.scrollHeight;
  }
  function ask(q){
    q=q.trim().slice(0,150);
    if(!q)return;
    // Do not echo likely secrets into chat history.
    if (/(?:^|\s)(?:sk-|ghp_|github_pat_|AKIA|eyJ[A-Za-z0-9_-]{8,}\.)|0x[a-f0-9]{64}|[a-z0-9_-]{32,}|(?:пароль|сид[- ]?фраза|api[- ]?key|код из смс)\s*[:=]/i.test(q) ||
        [12,15,18,21,24].includes(q.split(/\s+/).length) && /^[a-z ]+$/i.test(q)) {
      post('Вопрос похож на секретные данные. Не отправляйте ключи и пароли. Задайте вопрос без личных данных.');
      return;
    }
    post(q,null,null,true);
    const t=q.toLowerCase().replace(/ё/g,'е');
    const reply=(msg,href='#derivatives',label='Рейтинг')=>post(msg,href,label);
    if(/тариф|подписк|стоимость|сколько стоит pro/.test(t))return reply('FREE — 5 бесплатных индикаторов. START — 6 за $60 в месяц. PRO — 14 за $115. MAX ALPHA — все 21 за $170.','#compare','Сравнить тарифы');
    if(/перерисов/.test(t))return reply('Сохраните график после закрытия свечи и сравните ту же свечу после перезагрузки. Учитывайте закрытие старшего периода.','research/repainting.html','Пошаговая проверка');
    if(/индикатор|подобрать|скальп|свинг|бесплатн|tradingview/.test(t))return reply('Выберите стиль торговли. Фильтр «Только бесплатные» оставит варианты FREE.','#finder','Подобрать индикатор');
    if(/книг|tribute|библиотек/.test(t))return reply('В библиотеке три книги о проверке индикаторов, RSI и торговых системах. Купить можно на общей витрине Tribute.','#library','Книги THS');
    if(/блог|стать|обучен/.test(t))return reply('В блоге есть практикумы и пять разборов графиков THS.','research/blog.html','Открыть блог');
    if(/поддержк|связаться|серге|телеграм/.test(t))return reply('Автор THS — Сергей. Сообщение можно написать в Telegram.','https://t.me/SergeyTHS','Связаться с Сергеем');
    if(/риск|плечо|размер позиции|калькулятор/.test(t))return reply('В калькуляторе укажите капитал, риск, цену входа и уровень отмены.','research/risk-and-signals.html','Открыть калькулятор');
    if(/пульс|золот|eurusd|xau/.test(t))return reply('В «Пульсе» доступны BTC, ETH, золото и EUR/USD. Оценка использует закрытые дневные свечи.','#market-pulse','Открыть «Пульс»');
    if(/страх|жадност|доминац/.test(t))return reply('Индекс страха и жадности и доли BTC и ETH показаны отдельно от ширины рынка.','#market-context','Аналитика рынка');
    if(/купить|продать|лонг|шорт|сигнал|входить/.test(t))return reply('Я показываю снимки рынка и объясняю показатели. Торговых команд не даю. Напишите тикер, например BTC.');
    const words=t.toUpperCase().replace(/БИТКОИН|БИТКОЙН|БИТКУ|БИТКА|БИТКЕ/g,'BTC').replace(/ЭФИРИУМ|ЭФИР[АЕУ]?/g,'ETH').replace(/СОЛАН[АЕУЫ]/g,'SOL').split(/[^A-Z0-9]+/).map(w=>w.replace(/USDT?$|PERP$/,''));
    const coins=words.filter(w=>data?.watchlist.includes(w));
    if(!coins.length&&/что такое|объясни|значит|как читать|^(oi|funding|фандинг|открытый интерес)[? ]*$/.test(t)){
      if(/funding|фандинг/.test(t))return reply('Funding — ставка периодических платежей по бессрочному контракту. При положительной ставке платят лонги, при отрицательной — шорты. На Hyperliquid расчёт почасовой.');
      if(/\boi\b|открыт.*интерес/.test(t))return reply('OI — объём открытых контрактов. В таблице это оценка в долларах по цене маркировки. Рост OI не указывает, какая сторона сильнее.');
    }
    if(!data)return reply(loading?'Данные загружаются. Повторите запрос через несколько секунд.':'Снимок недоступен. Проверьте обновление в рейтинге.');
    if(old())return reply('Архив Hyperliquid · '+stamp(data)+'. Свежий снимок не подтверждён. Проверьте обновление в рейтинге.');
    const quote=msg=>reply(msg+'\nHyperliquid · '+stamp(data));
    if(coins.length){
      return quote([...new Set(coins)].slice(0,3).map(c=>{
        const r=data.rows.find(row=>row.symbol===c);
        return r?c+' · '+money(r.mark_usd)+' по маркировке\nЗа 24 ч '+pct(r.change_pct)+' · объём '+compact(r.volume_usd)+'\nOI '+compact(r.oi_usd)+' · Funding '+pct(r.funding_hourly_pct,6)+'/ч':c+' · нет данных в снимке';
      }).join('\n\n'));
    }
    if(/обзор|настроен|ширина|как рынок|что на рынке|^рынок$/.test(t)){
      const {n,up,down,flat,mood,oi}=breadth();
      return quote(mood+' за 24 ч. Из '+n+' контрактов выросли '+up+', снизились '+down+', без изменения '+flat+'. Суммарный OI '+compact(oi)+'.');
    }
    if(/лидер|топ|рейтинг|падени|растет|падает/.test(t)){
      const mode=/пад|слаб/.test(t)?'down':/funding|фандинг/.test(t)?'rate':/\boi\b|интерес/.test(t)?'oi_usd':/объем/.test(t)?'volume_usd':'up';
      const top=rank(mode).slice(0,3).map(r=>r.symbol+' '+(mode==='rate'?pct(r.funding_hourly_pct,6)+'/ч':mode.endsWith('_usd')?compact(r[mode]):pct(r.change_pct)));
      return quote(({up:'Рост за 24 ч',down:'Снижение за 24 ч',rate:'Funding по модулю',oi_usd:'Открытый интерес',volume_usd:'Объём за 24 ч'})[mode]+' · '+(top.join(', ')||'нет контрактов'));
    }
    reply('Я понимаю тикеры из списка THS и короткие запросы, например «BTC и ETH», «Лидеры падения», «Что такое OI?», «Тарифы», «Книги».');
  }
  function openChat(q){
    if(!dialog.open)dialog.showModal();
    if(!log.childElementCount)post('Я помощник THS. Сравню до трёх монет, объясню OI и Funding или помогу найти индикатор. Попробуйте «BTC и ETH».');
    if(q)ask(q);
    log.scrollTop=log.scrollHeight;
  }
  $('ths-chat-launch').hidden=false;
  $('ths-chat-launch').onclick=()=>openChat();
  $('chat-close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  for(const root of [$('derivatives'),dialog])root.addEventListener('click',e=>{
    const b=e.target.closest('[data-ask]');if(b)openChat(b.dataset.ask);
  });
  $('chat-form').onsubmit=e=>{e.preventDefault();const q=input.value;input.value='';ask(q);};
  more.onclick=()=>{expanded=!expanded;render();};
  sort.onchange=()=>{expanded=false;render();};
  reload.onclick=refresh;
  function tick(){status();if(!document.hidden&&Date.now()-lastAttempt>=180000)refresh();}
  document.addEventListener('visibilitychange',tick);
  setInterval(tick,30000);
  refresh();
})();
