'use strict';
const $=id=>document.getElementById(id);
const coins='BTC ETH SOL HYPE XRP BNB DOGE ADA AVAX LINK LTC BCH DOT SUI AAVE NEAR ATOM UNI INJ TRX'.split(' ');
const periods={'15m':900,'1h':3600,'4h':14400,'1d':86400};
const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:8});
const stamp=t=>new Date(t).toISOString().slice(5,16).replace('T',' ')+' UTC';
const buttons=[...$('periods').children];
coins.forEach(c=>$('coin').add(new Option(c+' / USD',c)));
let [coin,tf]=location.hash.slice(1).split('/');
if(!coins.includes(coin))coin='BTC';
if(!Object.hasOwn(periods,tf))tf='1h';
$('coin').value=coin;
const L=LightweightCharts;
const chart=L.createChart($('chart'),{
 autoSize:true,localization:{locale:'ru-RU'},layout:{background:{color:'#14171c'},textColor:'#b9bec7',fontSize:11},
 grid:{vertLines:{color:'#21252b'},horzLines:{color:'#252930'}},
 timeScale:{rightOffset:4,timeVisible:true,secondsVisible:false},
 rightPriceScale:{borderVisible:false},handleScroll:{vertTouchDrag:false}
});
const series=chart.addSeries(L.CandlestickSeries,{upColor:'#57d6ae',wickUpColor:'#57d6ae',downColor:'#ef777b',wickDownColor:'#ef777b',borderVisible:false});
let lines=[],bars=[],data,deriv,topic=0,job,dayLevels;
function table(id,rows){
 $(id).replaceChildren(...rows.map(([key,value])=>{
  const row=document.createElement('div');
  for(const [tag,val] of [['dt',key],['dd',value]]){
   const el=document.createElement(tag);el.textContent=val;row.append(el);
  }
  return row;
 }));
}
function analyze(closed){
 let tr=0,plus=0,minus=0,adx=0,p,m;
 for(let i=1;i<closed.length;i++){
  const a=closed[i-1],b=closed[i],u=b.high-a.high,d=a.low-b.low;
  const k=i<=14?1:13/14;
  tr=k*tr+Math.max(b.high,a.close)-Math.min(b.low,a.close);
  plus=k*plus+(u>d&&u>0?u:0);minus=k*minus+(d>u&&d>0?d:0);
  if(i<14)continue;
  p=tr?100*plus/tr:0;m=tr?100*minus/tr:0;
  const dx=p+m?100*Math.abs(p-m)/(p+m):0;
  adx=i<=27?adx+dx/14:(13*adx+dx)/14;
 }
 const last=closed.at(-1),base=closed.slice(-21,-1);
 const low=Math.min(...base.map(b=>b.low)),high=Math.max(...base.map(b=>b.high));
 const inside=last.close>low&&last.close<high;
 const back=inside&&last.low<low&&last.high>high?'С обеих сторон':inside&&last.low<low?'Снизу':inside&&last.high>high?'Сверху':'Нет';
 const regime=adx<20?'Возможен флэт':p===m?'Баланс':p>m?'BULL':'BEAR';
 return {low,high,back,regime,adx,atr:tr/14,p,m,last};
}
function draw(){
 lines.forEach(l=>series.removePriceLine(l));lines=[];
 function add(price,title,color){lines.push(series.createPriceLine({price,title,color,lineWidth:1,lineStyle:2,axisLabelVisible:true}))}
 if(data&&$('sr').checked){add(data.high,'R','#eab96b');add(data.low,'S','#6bb9fc')}
 if(dayLevels&&$('day').checked){add(dayLevels.high,'YH','#c4a8fd');add(dayLevels.low,'YL','#90cecb')}
}
function explain(){
 [...$('topics').children].forEach((b,i)=>b.setAttribute('aria-pressed',i===topic));
 const a=data;
 $('answer').textContent=topic===2?(deriv?
 coin+' • '+deriv.rate+' за час. '+(deriv.f>0?'При положительной ставке лонги платят шортам.':deriv.f<0?'При отрицательной ставке шорты платят лонгам.':'Ставка равна нулю.')+' По одной ставке нельзя определить направление цены.':'Нет свежей ставки.'):
 !a?'Для разбора нужны свежие свечи.':topic===0?
 coin+' • '+tf+' • Поддержка '+fmt(a.low)+', сопротивление '+fmt(a.high)+'. Последнее закрытие '+fmt(a.last.close)+(a.last.close>a.high?' выше диапазона.':a.last.close<a.low?' ниже диапазона.':' в пределах диапазона.')+' Возврат после выхода за уровень — '+a.back.toLowerCase()+'.':
 a.regime+' • ADX '+a.adx.toFixed(1)+(a.adx<20?' ниже порога 20. Выраженного тренда по этому критерию нет.':' достиг порога 20. +DI '+a.p.toFixed(1)+', −DI '+a.m.toFixed(1)+'. Более сильное направление определяет режим.')+' Оценка по закрытой свече '+tf+'.';
}
function ohlc(b){
 $('ohlc').textContent=b?stamp(b.time*1000)+'  О '+fmt(b.open)+'  В '+fmt(b.high)+'  Н '+fmt(b.low)+'  З '+fmt(b.close):'Hyperliquid • Бессрочные контракты';
}
chart.subscribeCrosshairMove(e=>ohlc(e.seriesData.get(series)||bars.at(-1)));
function reset(){
 const n=$('chart').clientWidth<500?38:85;
 if(bars.length)chart.timeScale().setVisibleLogicalRange({from:Math.max(0,bars.length-n),to:bars.length+3});
}
function paint(raw,first){
 const step=periods[tf],now=Date.now(),bucket=Math.floor(now/1000/step)*step;
 const arr=raw.map(b=>({time:b.t/1000,open:+b.o,high:+b.h,low:+b.l,close:+b.c}));
 if(arr.length<55||arr.at(-1).time!==bucket||arr.some((b,i)=>raw[i].s!==coin||raw[i].i!==tf||
 b.time%step!==0||(i&&b.time-arr[i-1].time!==step)||!Object.values(b).every(Number.isFinite)||b.low<=0||
 b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)))throw Error('bars');
 bars=arr;
 const last=arr.at(-1),closed=arr.slice(0,-1);
 data=analyze(closed);
 const today=Math.floor(now/86400000)*86400;
 const yesterday=closed.filter(b=>b.time>=today-86400&&b.time<today);
 dayLevels=yesterday.length===86400/step?{high:Math.max(...yesterday.map(b=>b.high)),low:Math.min(...yesterday.map(b=>b.low))}:null;
 $('day').disabled=!dayLevels;
 const precision=Math.max(0,Math.min(8,5-Math.floor(Math.log10(last.close))));
 series.applyOptions({priceFormat:{type:'price',precision,minMove:10**(-precision)}});
 series.setData(arr);draw();if(first)reset();ohlc(last);
 $('price').textContent='$'+fmt(last.close);
 const pct=(last.close/last.open-1)*100;
 $('change').textContent=(pct>0?'+':'')+pct.toFixed(2)+'% за свечу';
 $('change').className=pct>=0?'up':'down';
 $('stamp').textContent='Закрытие '+stamp(bucket*1000);
 table('metrics',[['Режим',data.regime],['ADX (14)',data.adx.toFixed(1)],['ATR (14)',fmt(+data.atr.toPrecision(4))],['Сопротивление',fmt(data.high)],['Поддержка',fmt(data.low)],['Возврат',data.back]]);
}
function clearBars(){
 data=dayLevels=null;bars=[];draw();series.setData([]);ohlc();
 $('price').textContent='—';$('timer').textContent=$('change').textContent=$('stamp').textContent='';table('metrics',[]);
}
function market(raw){
 const idx=raw[0].universe.findIndex(x=>x.name===coin),v=raw[1][idx];
 const f=Number(v.funding),oi=Number(v.openInterest)*Number(v.markPx);
 if(!Number.isFinite(f)||!Number.isFinite(oi)||oi<0)throw Error('stats');
 deriv={f,rate:(100*f).toFixed(5)+'%'};
 table('stats',[['OI, млн $',fmt(+(oi/1e6).toFixed(2))],['Фандинг / час',deriv.rate]]);
 $('ds').textContent='Hyperliquid • получено '+stamp(Date.now());
}
async function request(payload,signal){
 const res=await fetch('https://api.hyperliquid.xyz/info',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal,credentials:'omit',cache:'no-store',redirect:'error'});
 if(!res.ok)throw Error('http');
 return res.json();
}
async function refresh(change=false){
 job?.abort();
 const controller=job=new AbortController(),endTime=Date.now();
 const timeout=setTimeout(()=>controller.abort(),14000);
 buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===tf));
 history.replaceState(null,'','#'+coin+'/'+tf);
 if(change){clearBars();deriv=null;table('stats',[]);$('ds').textContent='';explain()}
 $('refresh').disabled=true;$('status').className='';$('status').textContent='Получаем данные…';
 const [c,d]=await Promise.allSettled([
  request({type:'candleSnapshot',req:{coin,interval:tf,startTime:endTime-499*periods[tf]*1000,endTime}},controller.signal),
  request({type:'metaAndAssetCtxs'},controller.signal)
 ]);
 clearTimeout(timeout);if(job!==controller)return;
 try{paint(c.value,!bars.length)}catch{clearBars()}
 try{market(d.value)}catch{deriv=null;table('stats',[]);$('ds').textContent='Нет свежих данных'}
 $('status').textContent=data?'Hyperliquid • получено '+stamp(Date.now()):'Нет свежих свечей. Повторите позже.';
 $('status').className=data?'':'warn';$('refresh').disabled=false;tick();explain();
}
function session(zone){
 const t=new Intl.DateTimeFormat('en-GB',{timeZone:zone,weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const val=k=>t.find(x=>x.type===k).value;
 return !['Sat','Sun'].includes(val('weekday'))&&+val('hour')>=8&&+val('hour')<17;
}
function tick(){
 const now=new Date(),s=[session('Europe/London')&&'Лондон',session('America/New_York')&&'Нью-Йорк'].filter(Boolean);
 $('clock').textContent=now.toISOString().slice(11,19)+' UTC • '+(s.join(' + ')||'Вне сессий Лондона и Нью-Йорка');
 if(!bars.length)return;
 const left=bars.at(-1).time+periods[tf]-Math.floor(now/1000);
 $('timer').textContent=left<=0?'Ожидаем новую свечу':'До закрытия '+[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(':');
}
$('coin').onchange=()=>{coin=$('coin').value;refresh(true)};
buttons.forEach(b=>b.onclick=()=>{tf=b.dataset.t;refresh(true)});
[...$('topics').children].forEach((b,i)=>b.onclick=()=>{topic=i;explain()});
$('sr').onchange=$('day').onchange=draw;
$('reset').onclick=reset;$('refresh').onclick=()=>refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true)});
tick();refresh(true);setInterval(tick,1000);
setInterval(()=>{if(!document.hidden)refresh()},60000);
