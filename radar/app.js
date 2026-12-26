'use strict';
const $=id=>document.getElementById(id);
const coins='BTC ETH SOL HYPE XRP BNB DOGE ADA AVAX LINK LTC BCH DOT SUI AAVE NEAR ATOM UNI INJ TRX'.split(' ');
const periods={'15m':900,'1h':3600,'4h':14400,'1d':86400};
const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:8});
const stamp=t=>new Date(t).toISOString().slice(5,16).replace('T',' ')+' UTC';
const buttons=[...$('periods').children];
coins.forEach(c=>$('coin').add(new Option(c+' / USD',c)));
let [coin,tf]=location.hash.slice(1).split('/');

if(!coins.includes(coin)&&/^[a-zA-Z0-9]{1,20}$/.test(coin||'')){
 coins.push(coin);$('coin').add(new Option(coin+' / USD',coin));
}
if(!coins.includes(coin))coin='BTC';
if(!Object.hasOwn(periods,tf))tf='1h';
$('coin').value=coin;
const L=LightweightCharts;
const chart=L.createChart($('chart'),{
 autoSize:true,localization:{locale:'ru-RU'},layout:{background:{color:'#14171c'},textColor:'#b9bec7',fontSize:11},
 grid:{vertLines:{color:'#21252b'},horzLines:{color:'#252930'}},
 timeScale:{rightOffset:4,timeVisible:true,secondsVisible:false},
 rightPriceScale:{borderVisible:false},handleScroll:{vertTouchDrag:true}
});
const series=chart.addSeries(L.CandlestickSeries,{upColor:'#57d6ae',wickUpColor:'#57d6ae',downColor:'#ef777b',wickDownColor:'#ef777b',borderVisible:false});
let lines=[],bars=[],data,deriv,topic=0,job,dayLevels;
const overlays={};
const palette={ema20:'#f8c767',ema50:'#73baff',ema200:'#f795cf',vwap:'#64e4ce',upper:'#b49be8',lower:'#b49be8',mid:'#8776a8'};
for(const [key,color] of Object.entries(palette)){
 overlays[key]=chart.addSeries(L.LineSeries,{color,lineWidth:1,lineStyle:key==='mid'?2:0,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false});
}
const volumes=chart.addSeries(L.HistogramSeries,{priceScaleId:'volume',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false});
volumes.priceScale().applyOptions({scaleMargins:{top:.83,bottom:0}});
const markers=L.createSeriesMarkers(series,[]);
const switches=[...document.querySelectorAll('.layers input')];
const savedKey='ths-radar-layers-1';
try{
 const saved=JSON.parse(localStorage.getItem(savedKey));
 switches.forEach(b=>{if(typeof saved?.[b.id]==='boolean')b.checked=saved[b.id]});
}catch{}
function eventAt(b,low,high){
 if(b.close>high)return 'Пробой вверх';
 if(b.close<low)return 'Пробой вниз';
 if(b.close>low&&b.close<high){
  if(b.low<low&&b.high>high)return 'Возврат с обеих сторон';
  if(b.low<low)return 'Возврат снизу';
  if(b.high>high)return 'Возврат сверху';
 }
 return 'В диапазоне';
}
// Causal pivots: five-bar swing becomes usable after two bars on the right.
function structure(closed){
 const pools=[],marks=[];
 let bias=0,high=null,low=null;
 for(let i=4;i<closed.length;i++){
  const window=closed.slice(i-4,i+1),center=window[2],bar=closed[i];
  for(const side of [1,-1]){
   const key=side>0?'high':'low';
   if(!window.every((b,j)=>j===2||side*(center[key]-b[key])>0))continue;
   const pivot={side,price:center[key],time:bar.time};
   if(side>0)high=pivot;else low=pivot;
   pools.push(pivot);
  }
  const hits=new Set();
  for(let j=pools.length-1;j>=0;j--){
   const {price,side}=pools[j];
   if(side>0?bar.high<=price:bar.low>=price)continue;
   if((bar.close-price)*side<0)hits.add(side);
   pools.splice(j,1);
  }
  const dir=high&&closed[i-1].close<=high.price&&bar.close>high.price?1:low&&closed[i-1].close>=low.price&&bar.close<low.price?-1:0;
  if(dir){
   if(bias)marks.push({time:bar.time,side:dir,kind:bias===dir?'BOS':'CHoCH'});
   bias=dir;
   if(dir===1)high=null;else low=null;
  }
  for(const side of hits)marks.push({time:bar.time,side:-side,kind:side>0?'SW BSL':'SW SSL'});
 }
 const nearest=[1,-1].map(side=>pools.filter(x=>x.side===side).sort((a,b)=>side*(a.price-b.price))[0]).filter(Boolean);
 return {marks,nearest,bias};
}
let zones=[];
series.attachPrimitive({
 paneViews:()=>[{zOrder:()=>'bottom',renderer:()=>({draw:target=>target.useMediaCoordinateSpace(({context:ctx,mediaSize})=>{
  for(const {side,price,time,width} of zones){
   const y=series.priceToCoordinate(price),edge=series.priceToCoordinate(price+side*width);
   const x=chart.timeScale().timeToCoordinate(time);
   if(x==null||y==null||edge==null||x>mediaSize.width)continue;
   ctx.save();ctx.fillStyle=side>0?'#e4a8fc30':'#51dce130';
   ctx.fillRect(Math.max(0,x),y,mediaSize.width,edge-y);
   ctx.fillStyle=side>0?'#e4a8fc':'#51dce1';ctx.font='bold 11px system-ui';ctx.textAlign='right';
   ctx.fillText((side>0?'BSL ':'SSL ')+fmt(price),mediaSize.width-5,y+(side>0?-3:11));ctx.restore();
  }
 })})}]
});
function structureLayers(closed,events,legend){
 const enabled=$('bos').checked||$('liq').checked||$('sweep').checked;
 const {marks,nearest}=enabled?structure(closed):{marks:[],nearest:[]};
 zones=$('liq').checked&&data?nearest.map(p=>({...p,width:data.atr*.15})):[];
 if(data&&$('liq').checked)legend.push(' · '+(zones.map(p=>(p.side>0?'BSL ':'SSL ')+fmt(p.price)).join(' · ')||'Нет открытых зон')+' · ');
 const selected=marks.filter(m=>$(m.kind.startsWith('SW')?'sweep':'bos').checked);
 const busy=new Set(selected.map(m=>m.time));
 const merged=$('events').checked?events.filter(m=>!busy.has(m.time)):[];
 for(const {time,side,kind} of selected){
  const sweep=kind.startsWith('SW');
  merged.push({time,position:side>0?'belowBar':'aboveBar',color:sweep?'#efcd87':side>0?'#57d6ae':'#ff9191',
   shape:sweep?'circle':side>0?'arrowUp':'arrowDown',size:.65});
 }
 // Space text labels apart; keep the most recent events legible on small displays.
 let last=Infinity;
 for(const m of selected.slice().reverse()){
  if(last-m.time<periods[tf]*9)continue;
  const marker=merged.find(x=>x.time===m.time&&x.position===(m.side>0?'belowBar':'aboveBar'));
  if(marker)marker.text=m.kind;
  last=m.time;
 }
 markers.setMarkers(merged.sort((a,b)=>a.time-b.time));
 if(data&&selected.length){const m=selected.at(-1);legend.push(m.kind+' · '+stamp((m.time+periods[tf])*1000))}
}
const flowStyle={priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false};
const deltaBars=chart.addSeries(L.HistogramSeries,{...flowStyle,priceScaleId:'left'},1);
const cvdLine=chart.addSeries(L.LineSeries,{...flowStyle,color:'#f4ca7b',lineWidth:2,priceScaleId:'right'},1);
const panel=chart.panes()[1];
panel.setStretchFactor(.36);panel.setVisible(false);
let activeExtras='',extraJob;
function flowPoints(raw,closed,interval){
 const points=new Map();
 for(const row of raw){
  if(!Array.isArray(row)||!Number.isSafeInteger(row[0])||row[6]-row[0]+1!==periods[interval]*1000||
     row[0]%(periods[interval]*1000)!==0||points.has(row[0]/1000))throw Error();
  const t=row[0]/1000,total=Number(row[5]),buy=Number(row[9]);
  if(!Number.isFinite(total+buy)||buy<0||total<buy||row[5]==null||row[9]==null)throw Error();
  points.set(t,2*buy-total);
 }
 const delta=[],cvd=[];
 let sum=0;
 for(const b of closed){
  if(!points.has(b.time)){if(delta.length)throw Error();continue}
  const value=points.get(b.time);
  sum+=value;
  delta.push({time:b.time,value,color:value>=0?'#57d6ae85':'#ef777b85'});
  cvd.push({time:b.time,value:sum});
 }
 if(!delta.length)throw Error();
 return {delta,cvd};
}
async function extras(closed){
 const flow=$('flow').checked,mtf=$('mtf').checked;
 const id=[coin,tf,closed.at(-1)?.time,flow,mtf].join('/');
 if(id===activeExtras)return;
 extraJob?.abort();
 activeExtras=id;
 const task=extraJob=new AbortController(),symbol=coin,interval=tf;
 const timeout=setTimeout(()=>task.abort(),14000);
 const valid=()=>extraJob===task;
 $('mtfBox').replaceChildren();$('flowInfo').textContent='';
 panel.setVisible(false);deltaBars.setData([]);cvdLine.setData([]);
 if(!closed.length||(!mtf&&!flow)){clearTimeout(timeout);return}
 const jobs=[];
 if(flow)jobs.push((async()=>{
  $('flowInfo').textContent='Binance · загрузка Δ и CVD…';
  try{
   if(!/^[A-Z0-9]+$/.test(symbol))throw Error();
   const res=await fetch('https://fapi.binance.com/fapi/v1/klines?symbol='+symbol+'USDT&interval='+interval+'&limit=500',
    {signal:task.signal,cache:'no-store',credentials:'omit',redirect:'error'});
   if(!res.ok)throw Error();
   const {delta,cvd}=flowPoints(await res.json(),closed,interval);
   if(!valid())return;
   deltaBars.setData(delta);cvdLine.setData(cvd);panel.setVisible(true);
   $('flowInfo').textContent='Binance '+symbol+'USDT · Δ '+fmt(+delta.at(-1).value.toPrecision(5))+
    ' · CVD '+fmt(+cvd.at(-1).value.toPrecision(5))+' · '+delta.length+' св.';
  }catch{
   if(valid()){$('flowInfo').textContent='Binance · нет данных Δ/CVD для этого контракта';activeExtras=''}
  }
 })());
 if(mtf){
  const now=Date.now();
  for(const [period,sec] of Object.entries(periods)){
   const el=document.createElement('span');$('mtfBox').append(el);el.textContent=period+' …';
   jobs.push((async()=>{
    try{
     let list=closed;
     if(period!==interval){
      const raw=await request({type:'candleSnapshot',req:{coin:symbol,interval:period,startTime:now-499000*sec,endTime:now}},task.signal);
      list=readCandles(raw,symbol,period,now).slice(0,-1);
     }
     if(!valid())return;
     const regime=analyze(list).regime;
     const trend=['BULL','BEAR'].includes(regime);
     el.textContent=period+' '+(trend?regime:regime==='Баланс'?'≈':'Флэт');
     el.className=trend?(regime==='BULL'?'up':'down'):'';
    }catch{if(valid()){el.textContent=period+' —';activeExtras=''}}
   })());
  }
 }
 await Promise.allSettled(jobs);clearTimeout(timeout);
}

function updateLayers(){
 const closed=bars.slice(0,-1);
 const values=Object.fromEntries(Object.keys(palette).map(k=>[k,[]]));
 const events=[];
 closed.forEach((b,i)=>{
  const time=b.time;
  for(const n of [20,50,200]){
   if(i<n-1)continue;
   const out=values['ema'+n],prev=out.at(-1)?.value;
   out.push({time,value:prev===undefined?closed.slice(0,n).reduce((s,x)=>s+x.close,0)/n:prev+2*(b.close-prev)/(n+1)});
  }
  if(i<19)return;
  const w=closed.slice(i-19,i+1);
  const mean=w.reduce((s,x)=>s+x.close,0)/20;
  const width=2*Math.sqrt(w.reduce((s,x)=>s+(x.close-mean)**2,0)/20);
  values.mid.push({time,value:mean});
  values.upper.push({time,value:mean+width});
  values.lower.push({time,value:mean-width});
  const qty=w.reduce((s,x)=>s+x.volume,0);
  values.vwap.push(qty?{time,value:w.reduce((s,x)=>s+(x.high+x.low+x.close)/3*x.volume,0)/qty}:{time});
  if(i<20) return;
  const base=closed.slice(i-20,i),lo=Math.min(...base.map(x=>x.low)),hi=Math.max(...base.map(x=>x.high));
  const ev=eventAt(b,lo,hi);
  if(ev==='В диапазоне')return;
  const down=ev==='Пробой вниз'||ev==='Возврат сверху',br=ev.startsWith('Пробой');
  events.push({time,position:down?'aboveBar':'belowBar',color:br?(down?'#ff9191':'#57d6ae'):'#f8c767',shape:br?(down?'arrowDown':'arrowUp'):'circle',size:.7});
 });
 const legend=[];
 for(const [k,line] of Object.entries(overlays)){
  const active=$(k==='upper'||k==='lower'||k==='mid'?'bb':k).checked;
  line.setData(active?values[k]:[]);
  if(active&&values[k].at(-1)?.value!=null){
   const label=document.createElement('span');
   label.style.color=palette[k];
   label.textContent=({upper:'BB↑',lower:'BB↓',mid:'BB'}[k]||k.toUpperCase())+' '+fmt(+values[k].at(-1).value.toPrecision(6));
   legend.push(label);
  }
 }
 const vol=$('vol').checked;
 volumes.setData(vol?closed.map(x=>({time:x.time,value:x.volume,color:x.close>=x.open?'#57d6ae88':'#ef777b88'})):[]);
 series.priceScale().applyOptions({scaleMargins:{top:.08,bottom:vol ? 0.23 : 0.1}});
 structureLayers(closed,events,legend);extras(closed);
 if(data&&$('events').checked&&!$('sweep').checked&&!$('bos').checked)legend.push('↑↓ пробой · ● возврат');
 $('legend').replaceChildren(...legend);
 updateLayerCount();
}
$('options').addEventListener('change',updateLayerCount);
function updateLayerCount(){
 $('layersCount').textContent='Слои · '+$('options').querySelectorAll('input[type=checkbox]:checked:enabled').length;
}
switches.forEach(b=>b.onchange=()=>{
 try{localStorage.setItem(savedKey,JSON.stringify(Object.fromEntries(switches.map(x=>[x.id,x.checked]))))}catch{}
 draw();updateLayers();
});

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
 const mObj=window.__THS_MATH__.adx(closed,14);
 const {adx,plusDI:p,minusDI:m,atr}=mObj;
 const last=closed.at(-1),base=closed.slice(-21,-1);
 const low=Math.min(...base.map(b=>b.low)),high=Math.max(...base.map(b=>b.high));
 const inside=last.close>low&&last.close<high;
 const back=inside&&last.low<low&&last.high>high?'С обеих сторон':inside&&last.low<low?'Снизу':inside&&last.high>high?'Сверху':'Нет';
 const regime=adx<20?'Возможен флэт':p===m?'Баланс':p>m?'BULL':'BEAR';
 return {low,high,back,regime,adx,atr,p,m,last};
}
function draw(){
 lines.forEach(l=>series.removePriceLine(l));lines=[];
 function add(price,title,color){lines.push(series.createPriceLine({price,title,color,lineWidth:1,lineStyle:2,axisLabelVisible:true}))}
 if(data&&$('sr').checked){add(data.high,data.last.close>data.high?'R↑':'R','#eab96b');add(data.low,data.last.close<data.low?'S↓':'S','#6bb9fc')}
 if(dayLevels&&$('day').checked){add(dayLevels.high,'YH','#c4a8fd');add(dayLevels.low,'YL','#90cecb')}
}
function explain(){
 [...$('topics').children].forEach((b,i)=>b.setAttribute('aria-pressed',i===topic));
 const a=data;
 $('answer').textContent=topic===2?(deriv?
 coin+' • '+deriv.rate+' за час. '+(deriv.f>0?'При положительной ставке лонги платят шортам.':deriv.f<0?'При отрицательной ставке шорты платят лонгам.':'Ставка равна нулю.')+' По одной ставке нельзя определить направление цены.':'Нет свежей ставки.'):
 !a?'Для разбора нужны свежие свечи.':topic===0?
 coin+' • '+tf+' • Низ диапазона '+fmt(a.low)+', верх '+fmt(a.high)+'. Последнее закрытие '+fmt(a.last.close)+(a.last.close>a.high?' выше диапазона.':a.last.close<a.low?' ниже диапазона.':' в пределах диапазона.')+' Возврат после выхода за уровень — '+a.back.toLowerCase()+'.':
 a.regime+' • ADX '+a.adx.toFixed(1)+(a.adx<20?' ниже порога 20. Выраженного тренда по этому критерию нет.':' достиг порога 20. +DI '+a.p.toFixed(1)+', −DI '+a.m.toFixed(1)+'. Более сильное направление определяет режим.')+' Оценка по закрытой свече '+tf+'.';
}
function ohlc(b){
 $('ohlc').textContent=b?stamp(b.time*1000)+'  О '+fmt(b.open)+'  В '+fmt(b.high)+'  Н '+fmt(b.low)+'  З '+fmt(b.close):'Hyperliquid • Бессрочные контракты';
}
chart.subscribeCrosshairMove(e=>ohlc(e.seriesData.get(series)||bars.at(-1)));
// Let the chart library drag its price scale only after vertical intent.
let dragOrigin=null;
const touchOpts={capture:true,passive:true};
$('chart').addEventListener('touchstart',e=>{
 const t=e.touches[0],rect=$('chart').getBoundingClientRect();
 dragOrigin=e.touches.length===1&&t.clientX<rect.right-series.priceScale().width()&&
  t.clientY<rect.bottom-chart.timeScale().height()?{x:t.clientX,y:t.clientY}:null;
},touchOpts);
$('chart').addEventListener('touchmove',e=>{
 if(!dragOrigin||e.touches.length!==1||!bars.length)return;
 const dx=Math.abs(e.touches[0].clientX-dragOrigin.x),dy=Math.abs(e.touches[0].clientY-dragOrigin.y);
 if(Math.max(dx,dy)<3)return;
 if(dy>dx)series.priceScale().setAutoScale(false);
 dragOrigin=null;
},touchOpts);
function reset(){
 series.priceScale().setAutoScale(true);
 const n=$('chart').clientWidth<500?38:85;
 if(bars.length)chart.timeScale().setVisibleLogicalRange({from:Math.max(0,bars.length-n),to:bars.length+3});
}
function readCandles(raw,symbol,period,now){
 const step=periods[period],bucket=Math.floor(now/1000/step)*step;
 const arr=raw.map(b=>({time:b.t/1000,volume:+b.v,open:+b.o,high:+b.h,low:+b.l,close:+b.c}));
 if(arr.length<55||arr.at(-1).time!==bucket||arr.some((b,i)=>raw[i].T!==raw[i].t+step*1000-1||raw[i].s!==symbol||raw[i].i!==period||
 b.time%step!==0||(i&&b.time-arr[i-1].time!==step)||!Object.values(b).every(Number.isFinite)||b.volume<0||b.low<=0||
 b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)))throw Error('bars');
 return arr;
}
function paint(raw,first){
 const step=periods[tf],now=Date.now(),bucket=Math.floor(now/1000/step)*step;
 const arr=readCandles(raw,coin,tf,now);
 bars=arr;
 const last=arr.at(-1),closed=arr.slice(0,-1);
 data=analyze(closed);
 const today=Math.floor(now/86400000)*86400;
 const yesterday=closed.filter(b=>b.time>=today-86400&&b.time<today);
 dayLevels=yesterday.length===86400/step?{high:Math.max(...yesterday.map(b=>b.high)),low:Math.min(...yesterday.map(b=>b.low))}:null;
 $('day').disabled=!dayLevels;
 const precision=Math.max(0,Math.min(8,5-Math.floor(Math.log10(last.close))));
 series.applyOptions({priceFormat:{type:'price',precision,minMove:1/(10**precision)}});
 series.setData(arr);draw();updateLayers();if(first)reset();ohlc(last);
 $('price').textContent='$'+fmt(last.close);
 const pct=(last.close/last.open-1)*100;
 $('change').textContent=(pct>0?'+':'')+pct.toFixed(2)+'% за свечу';
 $('change').className=pct>=0?'up':'down';
 $('stamp').textContent='Закрытие '+stamp(bucket*1000);
 table('metrics',[['Режим',data.regime],['ADX (14)',data.adx.toFixed(1)],['ATR (14)',fmt(+data.atr.toPrecision(4))],[data.last.close>data.high?'Пробито вверх':'Сопротивление',fmt(data.high)],[data.last.close<data.low?'Пробито вниз':'Поддержка',fmt(data.low)],['Событие',eventAt(data.last,data.low,data.high)],['Объём, '+coin,fmt(+data.last.volume.toPrecision(5))]]);
 window.dispatchEvent(new CustomEvent('ths:painted'));
}
function clearBars(){
 data=dayLevels=null;bars=[];draw();series.setData([]);updateLayers();ohlc();
 $('price').textContent='—';$('timer').textContent=$('change').textContent=$('stamp').textContent='';table('metrics',[]);
}
function market(raw){
 const idx=raw[0].universe.findIndex(x=>x.name===coin),u=raw[0].universe[idx],v=raw[1][idx];
 const f=Number(v.funding),oiBase=Number(v.openInterest),markPx=Number(v.markPx),oiUsd=oiBase*markPx;
 const prevDayPx=Number(v.prevDayPx),dayNtlVlm=Number(v.dayNtlVlm);
 const maxLeverage=Number(u?.maxLeverage);
 if(!Number.isFinite(f)||!Number.isFinite(oiUsd)||oiUsd<0)throw Error('stats');
 deriv={
  f,
  funding:f,
  rate:(100*f).toFixed(5)+'%',
  oi:oiUsd,
  oiUsd,
  oiBase:Number.isFinite(oiBase)?oiBase:0,
  markPx:Number.isFinite(markPx)?markPx:0,
  prevDayPx:Number.isFinite(prevDayPx)?prevDayPx:0,
  dayNtlVlm:Number.isFinite(dayNtlVlm)?dayNtlVlm:0,
  maxLeverage:Number.isFinite(maxLeverage)&&maxLeverage>0?maxLeverage:null
 };
 table('stats',[['OI, млн $',fmt(+(oiUsd/1e6).toFixed(2))],['Фандинг / час',deriv.rate]]);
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
 if(change){resetCompare();historyNote();clearBars();deriv=null;table('stats',[]);$('ds').textContent='';explain();window.dispatchEvent(new CustomEvent('ths:pair-changing',{detail:{coin,tf}}))}
 $('refresh').disabled=true;$('status').className='';$('status').textContent='Получаем данные…';
 const [c,d]=await Promise.allSettled([
  request({type:'candleSnapshot',req:{coin,interval:tf,startTime:endTime-499*periods[tf]*1000,endTime}},controller.signal),
  request({type:'metaAndAssetCtxs'},controller.signal)
 ]);
 clearTimeout(timeout);if(job!==controller)return;
 if($('argus').hidden&&d.value){try{acceptLive(d.value)}catch{liveFailed=true}}
 try{market(d.value)}catch{deriv=null;table('stats',[]);$('ds').textContent='Нет свежих данных'}
 try{paint(c.value,!bars.length)}catch{clearBars()}
 $('status').textContent=data?'Hyperliquid • получено '+stamp(Date.now()):'Нет свежих свечей. Повторите позже.';
 $('status').className=data?'':'warn';$('refresh').disabled=false;tick();explain();
}
function session(zone){
 const t=new Intl.DateTimeFormat('en-GB',{timeZone:zone,weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const val=k=>t.find(x=>x.type===k).value;
 return !['Sat','Sun'].includes(val('weekday'))&&+val('hour')>=8&&+val('hour')<17;
}
const TF_SECONDS={'1m':60,'3m':180,'5m':300,'15m':900,'30m':1800,'1h':3600,'2h':7200,'4h':14400,'6h':21600,'12h':43200,'1d':86400,'1w':604800};
const MONDAY_OFFSET=345600;
function getCandleCountdown(t){
 const sec=TF_SECONDS[t];
 if(!sec)return{text:'',isUrgent:false};
 const now=Math.floor(Date.now()/1000);
 const elapsed=t==='1w'?((now-MONDAY_OFFSET)%sec+sec)%sec:now%sec;
 const left=sec-elapsed;
 const d=Math.floor(left/86400),h=Math.floor((left%86400)/3600),m=Math.floor((left%3600)/60),s=left%60;
 const pad=n=>String(n).padStart(2,'0');
 const text=d>0?`${d}д ${pad(h)}:${pad(m)}:${pad(s)}`:h>0?`${pad(h)}:${pad(m)}:${pad(s)}`:`${pad(m)}:${pad(s)}`;
 return{text,isUrgent:left<=60};
}
function tick(){
 const now=new Date(),s=[session('Europe/London')&&'Лондон',session('America/New_York')&&'Нью-Йорк'].filter(Boolean);
 $('clock').textContent=now.toISOString().slice(11,19)+' UTC • '+(s.join(' + ')||'Вне сессий Лондона и Нью-Йорка');
 const cd=getCandleCountdown(tf);
 const timerEl=$('timer');
 if(!timerEl)return;
 timerEl.textContent=cd.text?('Закрытие '+cd.text):'';
 const pill=timerEl.closest('.u2-timer-pill');
 if(pill)pill.classList.toggle('is-urgent',cd.isUrgent);
}
$('coin').onchange=()=>{coin=$('coin').value;refresh(true)};
buttons.forEach(b=>b.onclick=()=>{tf=b.dataset.t;refresh(true)});
[...$('topics').children].forEach((b,i)=>b.onclick=()=>{topic=i;explain()});
$('layersCount').onclick=()=>{const x=$('options');x.hidden=!x.hidden;$('layersCount').setAttribute('aria-expanded',!x.hidden)};
function alignChart(){
 if(!bars.length)return;
 const lanes=window.__THS_LANES__;
 const ts=chart.timeScale(), width=ts.width();
 if(!width)return;
 const space=lanes.profileSpace();
 const vector=$('thsP7Vector')?.checked;
 const reserve=Math.min(width*0.76,space+(vector?Math.min(158,Math.max(44,width*0.17)):18));
 const count=Math.min(bars.length,width<500?Math.max(18,Math.round((width-reserve)/5)):85);
 const padding=Math.max(4,count*reserve/(width-reserve));
 const levels=Object.values(lanes.levels).flat().filter(p=>Number.isFinite(p)&&p>0);
 const magnet=window.__THS_P6_MAGNET__;
 const model=space && magnet?.getModel();
 if(model)for(const z of magnet.profile.peaks(model))if(Number.isFinite(z.price))levels.push(z.price);
 const lastTime=bars.at(-1).time, pair=coin, period=tf;
 series.applyOptions({autoscaleInfoProvider:original=>{
   const info=original();
   if(!info?.priceRange||coin!==pair||tf!==period||bars.at(-1)?.time!==lastTime)return info;
   const range=ts.getVisibleLogicalRange();
   if(!range||range.to<bars.length-1||range.from>bars.length-1)return info;
   const {minValue,maxValue}=info.priceRange;
   return {...info,priceRange:{minValue:Math.min(minValue,...levels),maxValue:Math.max(maxValue,...levels)}};
 }});
 series.priceScale().setAutoScale(true);
 ts.setVisibleLogicalRange({from:bars.length-count,to:bars.length-1+padding});
 requestAnimationFrame(()=>window.dispatchEvent(new Event('ths:lanes-sync')));
}
const alignButton=document.createElement('button');
alignButton.id='alignChart';
alignButton.type='button';
alignButton.title='Выровнять график';
alignButton.setAttribute('aria-label',alignButton.title);
alignButton.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10a8 8 0 1 1-3-5L20 8M20 3v5h-5"/></svg>';
$('chart').append(alignButton);
alignButton.onclick=$('reset').onclick=alignChart;
$('refresh').onclick=()=>refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$("terminal").hidden)refresh(true)});

setInterval(()=>{if(!document.hidden&&!$("terminal").hidden)refresh()},60000);

// Public data only. Keep comparison points in memory for this tab.
const samples=new Map(),windowsOI={1:12,4:18,24:22};
let archiveTimes=[],lastArchive=0,liveFailed=false;
const nowSec=()=>Math.floor(Date.now()/1000);
function validRow(sym,a){
 return /^[a-zA-Z0-9]{1,20}$/.test(sym)&&Array.isArray(a)&&a.length===5&&a.every(Number.isFinite)&&a[0]>0&&a[1]>0&&a[3]>0&&a[4]>0;
}
function liveTop([meta,contexts]){
 if(!Array.isArray(contexts)||meta.universe.length!==contexts.length)throw Error('alignment');
 const rows=new Map();
 meta.universe.forEach(({name,isDelisted},i)=>{
  const ctx=contexts[i];
  if(isDelisted||typeof name!=='string'||!ctx)return;
  const a=['markPx','openInterest','funding','dayNtlVlm','prevDayPx'].map(k=>{
   const v=ctx[k];
   return typeof v==='number'||(typeof v==='string'&&v.trim())?Number(v):NaN;
  });
  a[2]=Number((a[2]*100).toFixed(9));
  if(!validRow(name,a))return;
  if(rows.has(name))throw Error('duplicate');
  rows.set(name,{now:a,changes:{}});
 });
 if(rows.size<100||!rows.has('BTC')||!rows.has('ETH'))throw Error('incomplete');
 return {time:nowSec(),live:true,minutes:{},rows:Object.fromEntries([...rows].sort((a,b)=>b[1].now[3]-a[1].now[3]).slice(0,100))};
}
function remember(s){
 for(const t of samples.keys())if(t<nowSec()-90000)samples.delete(t);
 if(s.time>=nowSec()-90000)samples.set(s.time,Object.fromEntries(Object.entries(s.rows).map(([k,r])=>[k,r.now])));
}
function closest(times,target,tolerance){
 let best;
 for(const t of times)if(Math.abs(t-target)<=tolerance*60&&(best===undefined||Math.abs(t-target)<Math.abs(best-target)))best=t;
 return best;
}
function compareSamples(s){
 for(const [h,tol] of Object.entries(windowsOI)){
  const t=closest(samples.keys(),s.time-h*3600,tol);
  if(t===undefined)continue;
  s.minutes[h]=Math.round((s.time-t)/60);
  for(const [sym,r] of Object.entries(s.rows)){
   const old=samples.get(t)[sym];
   delete r.changes[h];
   if(!Array.isArray(old))continue;
   const delta=[0,1,3].map(i=>Number((100*(r.now[i]/old[i]-1)).toFixed(6)));
   delta.push(Number((r.now[2]-old[2]).toFixed(9)));
   if(delta.every(Number.isFinite))r.changes[h]=delta;
  }
 }
}
function acceptLive(payload){
 const s=liveTop(payload);
 if(!scan?.live||Math.floor(scan.time/300)!==Math.floor(s.time/300))remember(s);
 scan=s;liveFailed=false;compareSamples(s);showScan();
}
function showScan(){
 for(const sym of Object.keys(scan?.rows||{}))if(!coins.includes(sym)){
  coins.push(sym);$('coin').add(new Option(sym+' / USD',sym));
 }
 renderScan();
}
let scan=null,hours='1',expanded=false,compareJob,loading=false;
const rawURL='https://raw.githubusercontent.com/chibisov201079-oss/TheHarmonySystems/argus-data/latest.json';
const pctText=(n,d=2)=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(d).replace('.',',')+'%':'—';
const expired=()=>!scan||nowSec()-scan.time>4500;
const risk=(r,c)=>c&&c[1]>=3&&Math.abs(c[0])<=1&&Math.abs(r.now[2])>=.01;
function historyNote(){
 const r=scan?.rows[coin];
 $('historyNote').textContent=!r||expired()?'': 'Δ OI • '+['1','4','24'].map(h=>h+'ч '+pctText(r.changes[h]?.[1])).join(' · ')+
 ' • '+stamp(scan.time*1000)+(Object.keys(r.changes).length?'':' • Копим историю');
}
function part(label,value,cls=''){
 const el=document.createElement('span'),cap=document.createElement('small');
 cap.textContent=label;el.className=cls;el.append(cap,value);return el;
}
function renderScan(){
 historyNote();
 const mode=$('sortBy').value;
 for(const b of $('fundOrder').children)b.setAttribute('aria-pressed',b.dataset.sort===mode);
 for(const b of $('windows').children)b.setAttribute('aria-pressed',b.dataset.h===hours);
 $('list').replaceChildren();$('more').hidden=true;
 if(!scan){$('notice').textContent='';$('fresh').textContent=loading?'Получаем данные…':'Обзор недоступен. Повторите обновление.';return}
 const span=scan.minutes[hours];
 $('fresh').textContent='Hyperliquid · '+stamp(scan.time*1000)+' · '+(expired()?'Устаревший снимок': !scan.live?'Резервный снимок':liveFailed||nowSec()-scan.time>90?'Последние данные · нет обновления':'Топ-100 · обновление раз в минуту')+(span?' · Окно '+span+' мин':'');
 if(expired()){$('notice').textContent='Снимку больше 75 минут. Рейтинг скрыт до обновления.';return}
 const hints={
  rate:'Сначала самые большие ставки по модулю, независимо от знака.',
  negative:'Только отрицательные ставки, от самых низких к нулю.',
  positive:'Только положительные ставки, от самых высоких к нулю.',
  ascending:'Все ставки по возрастанию, от минимальной до максимальной.',
  signed:'Все ставки по убыванию, от максимальной до минимальной.',
  volume:'Сначала наибольший оборот за последние сутки.'
 };
 for(const option of $('sortBy').options){
  option.dataset.name??=option.textContent;
  option.textContent=option.dataset.name+(!span&&!hints[option.value]?' · ждём данные':'');
 }
 const waiting=!span&&!hints[mode];
 const metrics=Object.entries(scan.rows).map(([sym,r])=>{
  const c=r.changes[hours],rate=r.now[2];
  let score=null;
  switch(waiting?'volume':mode){
   case 'rate': score=Math.abs(rate);break;
   case 'negative': if(rate<0)score=-rate;break;
   case 'positive': if(rate>0)score=rate;break;
   case 'ascending': score=-rate;break;
   case 'signed': score=rate;break;
   case 'volume': score=r.now[3];break;
   case 'turnover': score=c?.[2];break;
   case 'oi': if(c?.[1]>0)score=c[1];break;
   case 'flush': if(c?.[1]<0)score=-c[1];break;
   case 'watch': if(risk(r,c))score=c[1];break;
  }
  return {sym,r,c,score};
 }).filter(x=>Number.isFinite(x.score)).sort((a,b)=>b.score-a.score||b.r.now[3]-a.r.now[3]||a.sym.localeCompare(b.sym));
 $('notice').textContent=waiting?
  'Нет пары снимков за '+hours+'ч. Временно сортируем по обороту за 24ч.':
  [hints[mode],metrics.length?'Контрактов '+metrics.length+'. Нажми для открытия графика.':'По этому фильтру совпадений нет.',
   !span?'Δ за '+hours+'ч пока недоступна.':''].filter(Boolean).join(' ');
 $('more').hidden=metrics.length<=10;
 $('more').textContent=expanded?'Свернуть до 10':'Показать все ('+metrics.length+')';
 for(const [i,{sym,r,c}] of metrics.slice(0,expanded?100:10).entries()){
  const [px,oi,rate,vol]=r.now;
  const b=document.createElement('button'),title=document.createElement('b');
  title.textContent=(i+1)+'. '+sym+' ↗';
  b.append(title,part('Фандинг / час',pctText(rate,5),rate<0?'down':rate>0?'up':''),
    part('Δ цены · '+hours+'ч',pctText(c?.[0])),part('Δ OI · '+hours+'ч',pctText(c?.[1])),
    part('Оборот 24ч, млн $',fmt(+(vol/1e6).toFixed(2))),part('OI, млн $',fmt(+(px*oi/1e6).toFixed(2))));
  if(c)b.append(part('Δ оборота 24ч',pctText(c[2])),part('Δ ставки, п.п.',(c[3]>0?'↑ +':c[3]<0?'↓ ':'→ ')+c[3].toFixed(5).replace('.',',')));
  if(risk(r,c)){const flag=document.createElement('em');flag.textContent='Проверить риск для '+(rate<0?'шортов':'лонгов');b.append(flag)}
  b.onclick=()=>{coin=sym;$('coin').value=coin;viewScan(false);$('tabs').scrollIntoView()};
  $('list').append(b);
 }
}
async function archiveJSON(url){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),9000);
 try{
  const res=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',signal:ctrl.signal});
  if(!res.ok)throw Error('archive');
  return await res.json();
 }finally{clearTimeout(timer)}
}
let archiveJob;
async function readArchive(){
 const s=await archiveJSON(rawURL);
 if(!Number.isInteger(s.time)||s.time>nowSec()+120||!s.minutes||Object.keys(s.rows).length!==100)throw Error('snapshot');
 for(const [sym,r] of Object.entries(s.rows)){
  if(!validRow(sym,r.now))throw Error('row');
  for(const [k,v] of Object.entries(r.changes)){
   if(!Object.hasOwn(windowsOI,k)||!Number.isFinite(s.minutes[k])||Math.abs(s.minutes[k]-k*60)>windowsOI[k]||v.length!==4||!v.every(Number.isFinite))throw Error('delta');
  }
 }
 s.live=false;remember(s);lastArchive=nowSec();
 archiveTimes=Array.isArray(s.samples)?s.samples.filter(t=>Number.isInteger(t)&&t<s.time&&t>=nowSec()-90000):[];
 if(!scan||s.time>scan.time)scan=s;
 if(scan.live)compareSamples(scan);
 showScan();
 window.dispatchEvent(new CustomEvent('ths:archive-ready'));
}
async function getArchive(){
 if(!archiveJob)archiveJob=readArchive().catch(()=>{}).finally(()=>{archiveJob=null});
 await archiveJob;
}
async function fillHistory(){
 if(!scan?.live)return;
 const s=scan;
 await Promise.allSettled(Object.entries(windowsOI).map(async ([h,tol])=>{
  const target=s.time-h*3600,t=closest([...samples.keys(),...archiveTimes],target,tol);
  if(t===undefined||samples.has(t))return;
  const old=await archiveJSON(rawURL.replace('latest.json','sample-'+t+'.json'));
  if(old.time!==t||Object.keys(old.rows).length!==100||!Object.entries(old.rows).every(([k,a])=>validRow(k,a)))return;
  samples.set(t,old.rows);
 }));
 if(scan===s){compareSamples(s);renderScan();window.dispatchEvent(new CustomEvent('ths:archive-ready'))}
}
async function loadScan(){
 if(loading)return;
 loading=true;$('sync').disabled=true;
 if(!scan)renderScan();
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
 const backup=nowSec()-lastArchive>=300?getArchive():null;
 try{
  acceptLive(await request({type:'metaAndAssetCtxs'},ctrl.signal));
 }catch{
  liveFailed=true;
  if(!backup)await getArchive();
 }finally{
  clearTimeout(timer);loading=false;$('sync').disabled=false;renderScan();
 }
 await backup;
 await fillHistory();
}
function viewScan(on){
 $('terminal').hidden=on;$('argus').hidden=!on;
 $('chartTab').setAttribute('aria-pressed',!on);$('scanTab').setAttribute('aria-pressed',on);
 if(on){renderScan();loadScan()}
 else{refresh(true);requestAnimationFrame(reset)}
}
$('chartTab').onclick=()=>viewScan(false);
$('scanTab').onclick=()=>viewScan(true);
$('sync').onclick=loadScan;
for(const b of $('fundOrder').children)b.onclick=()=>{
 $('sortBy').value=b.dataset.sort;
 expanded=false;renderScan();
};
$('sortBy').onchange=()=>{expanded=false;renderScan()};
$('more').onclick=()=>{expanded=!expanded;renderScan()};
for(const b of $('windows').children)b.onclick=()=>{hours=b.dataset.h;expanded=false;renderScan()};
function resetCompare(){
 compareJob?.abort();compareJob=null;$('venues').replaceChildren();$('compare').disabled=false;
}
$('compare').onclick=async()=>{
 resetCompare();$('compare').disabled=true;
 const ctrl=compareJob=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
 const end=Date.now(),start=end-86400000,sym=coin;
 $('venues').textContent='Загрузка начислений…';
 async function external(url){
  if(!/^[A-Z0-9]+$/.test(sym))throw Error();
  const res=await fetch(url+'?symbol='+sym+'USDT&limit=50',{credentials:'omit',redirect:'error',signal:ctrl.signal});
  if(!res.ok)throw Error();
  return (await res.json()).filter(x=>x.symbol===sym+'USDT');
 }
 const result=await Promise.allSettled([
  request({type:'fundingHistory',coin:sym,startTime:start-86400000},ctrl.signal),
  external('https://fapi.binance.com/fapi/v1/fundingRate'),
  external('https://api-contract.weex.com/capi/v3/market/fundingRate')
 ]);
 clearTimeout(timer);if(compareJob!==ctrl)return;
 const el=$('venues');el.replaceChildren();
 result.forEach(({value},i)=>{
  const rows=new Map();
  if(Array.isArray(value))for(const x of value){
   const t=Number(x.time??x.fundingTime),f=Number(x.fundingRate);
   if((i!==0||x.coin===sym)&&t>start&&t<=end&&Number.isFinite(f)&&x.fundingRate!=null)rows.set(t,f);
  }
  const line=document.createElement('p');
  line.textContent=['Hyperliquid','Binance','WEEX'][i]+' · '+(rows.size?pctText([...rows.values()].reduce((a,b)=>a+b,0)*100,5)+' ('+rows.size+')':'нет данных');
  el.append(line);
 });
 el.append('Сумма доступных ставок за последние сутки. В скобках число начислений. Возможны пропуски.');$('compare').disabled=false;
};
tick();refresh(true);setInterval(tick,1000);
getArchive();
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('argus').hidden)loadScan()});
setInterval(()=>{if(!document.hidden&&!$('argus').hidden)loadScan()},60000);
setInterval(()=>{if(scan&&(expired()||scan.live&&nowSec()-scan.time>90))renderScan()},30000);


// Fullscreen API where supported, viewport layout for embedded mobile browsers.
const terminal=$('terminal'),fullButton=$('fullscreen');
let previousScroll=0;
function setWide(active){
 if(active===terminal.classList.contains('wide'))return;
 if(active)previousScroll=window.scrollY;
 terminal.classList.toggle('wide',active);
 document.documentElement.classList.toggle('chart-only',active);
 fullButton.textContent=active?'⤢ Выйти':'⛶ На весь экран';
 fullButton.setAttribute('aria-pressed',String(active));
 $('options').hidden=true;
 $('layersCount').setAttribute('aria-expanded','false');
 if(!active)window.scrollTo(0,previousScroll);
}
async function exitWide(){
 if(document.fullscreenElement===terminal){
  try{await document.exitFullscreen()}catch{}
 }
 setWide(false);
}
fullButton.onclick=async()=>{
 if(terminal.classList.contains('wide'))return exitWide();
 setWide(true);
 if(document.fullscreenEnabled&&terminal.requestFullscreen){
  try{await terminal.requestFullscreen()}catch{/* CSS viewport mode stays available */}
 }
};
document.addEventListener('fullscreenchange',()=>setWide(document.fullscreenElement===terminal));
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&terminal.classList.contains('wide'))exitWide();
});

const mtfCandleCache=new Map(),mtfInFlight=new Map();
async function getCandles(targetCoin,interval,count=120){
 const sym=String(targetCoin||coin||'BTC');
 const step=periods[interval];
 if(!step)return null;
 if(sym===coin&&interval===tf&&bars.length>=Math.min(count,55))return bars;
 const key=sym+':'+interval+':'+count;
 const cached=mtfCandleCache.get(key);
 if(cached&&Date.now()-cached.ts<90000)return cached.bars;
 if(mtfInFlight.has(key))return mtfInFlight.get(key);
 const now=Date.now();
 const p=(async()=>{
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
  try{
   const raw=await request({type:'candleSnapshot',req:{coin:sym,interval,startTime:now-count*step*1000,endTime:now}},ctrl.signal);
   if(!Array.isArray(raw)||raw.length<10)return null;
   const parsed=raw.map(b=>({time:Number(b.t)/1000,open:Number(b.o),high:Number(b.h),low:Number(b.l),close:Number(b.c),volume:Number(b.v||0)}))
    .filter(b=>Number.isFinite(b.time)&&Number.isFinite(b.open)&&Number.isFinite(b.high)&&Number.isFinite(b.low)&&Number.isFinite(b.close)&&b.low>0);
   if(parsed.length>=20)mtfCandleCache.set(key,{ts:Date.now(),bars:parsed});
   return parsed.length>=10?parsed:null;
  }catch{return cached?cached.bars:null}
  finally{clearTimeout(timer);mtfInFlight.delete(key)}
 })();
 mtfInFlight.set(key,p);
 return p;
}
window.__THS_RADAR__={chart,series,L,getState:()=>({coin,tf,bars,data,deriv,periods,dayLevels,scan}),getCandles,fmt,stamp};
