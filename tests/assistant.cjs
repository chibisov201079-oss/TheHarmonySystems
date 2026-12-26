// Run from the repository root with Playwright installed: node tests/assistant.cjs
// Browser requests are intercepted locally. No exchange, analytics or microphone access.
const { chromium }=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:process.env.THS_BROWSER || 'msedge',headless:true});
 try{
 const p=await browser.newPage({viewport:{width:1440,height:900}});
 p.setDefaultTimeout(4500);
 const errors=[];
 p.on('pageerror',e=>{errors.push(e.message);console.log('ERROR',e.stack?.slice(0,280))});
 await p.addInitScript(()=>{window.speechSynthesis.speak=u=>window.spoken=u.text;window.SpeechRecognition=class {start(){window.mic=this} abort(){}}});
 await p.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.host==='localhost'){
   const file=url.pathname==='/logo_hs.png' ? path.resolve('logo_hs.png') : path.resolve('radar',path.basename(url.pathname));
   if(require('node:fs').existsSync(file)) return route.fulfill({path:file});
  }
  if(route.request().method()==='POST' && url.hostname==='api.hyperliquid.xyz'){
   const {type,req}=route.request().postDataJSON();
   if(type==='candleSnapshot'){
    const {coin:s,interval:i}=req,step=({'15m':900,'1h':3600,'4h':14400,'1d':86400}[i]||60)*1000;
    const json=Array.from({length:500},(_,n)=>{
     const t=(Math.floor(Date.now()/step)-499+n)*step;
     return {s,i,t,T:t+step-1,o:'100',h:'103',l:'98',c:String(100+Math.sin(n)),v:'123',n:12};
    });
    return route.fulfill({json,headers:{'access-control-allow-origin':'*'}});
   }
  }
  return route.fulfill({json:[],headers:{'access-control-allow-origin':'*'}});
 });
 await p.goto('http://localhost/radar/index.html#PENDLE/1h');
 await p.click('#askTHS');
 const run=async q=>{await p.fill('#thsAI input',q);await p.press('#thsAI input','Enter');return p.locator('.ai-reply').last().evaluate(e=>e.firstChild.textContent)};

 const count = async () => [await p.locator('#options input:checked').count(),await p.locator('.u2-ind-card.is-on').count()];
 const context = () => p.locator('.ai-context').textContent();
 await p.waitForFunction(()=>window.__THS_RADAR__.getState().data);
 await p.click('[data-do=mic]');
 await p.evaluate(()=>window.mic.onresult({results:[[{transcript:'Импульсы и системы'}]]}));
 assert.ok(await p.isChecked('#thsP5HtfImpulse'));
 assert.equal(await p.locator('.ai-reply').last().locator('button').count(),5);
 await p.locator('.ai-reply').last().getByText('Harmony Trinity HMS').click();
 await run('Оставь только Тринити и уровни');
 assert.deepEqual(await count(),[1,1]);
 assert.ok(await p.isChecked('#sr'));
 assert.match(await run('Объясни Тринити'),/GAUSS/);
 await run('Верни как было');
 assert.ok(await p.isChecked('#thsP5HtfImpulse'));
 await run('Открой эфир на четырёх часах');
 assert.equal(await context(),'ETH · 4H');
 await p.waitForFunction(()=>window.__THS_RADAR__.getState().data);
 assert.match(await run('Что интересного сейчас?'),/ETH .*UTC.*ADX/);
 await p.locator('.ai-reply').last().locator('button').first().click();
 assert.ok(await p.isChecked('#sr'));
 await run('Чистый график');
 assert.deepEqual(await count(),[0,0]);
 await run('включи уровни и неизвестную команду');
 assert.deepEqual(await count(),[0,0]);
 await p.click('[data-do=mic]');
 await p.evaluate(()=>window.mic.onerror({error:'not-allowed'}));
 assert.match(await p.locator('.ai-status').textContent(),/микрофон/);
 await p.click('[data-do=voice]');
 assert.match(await run('Баланс MAGNET'),/Лонги .*шорты/);
 assert.match(await p.evaluate(()=>window.spoken),/MAGNET/);
 await run('Сводка каждые 5 минут');
 assert.match(await context(),/◷/);
 await p.keyboard.press('Escape');
 assert.ok(await p.isHidden('#thsAI'));
 assert.doesNotMatch(await context(),/◷/);
 await p.click('#askTHS');
 const all=await p.evaluate(()=>[...document.querySelectorAll('.u2-lt-title,.u2-ind-title')].map(e=>e.textContent));
 assert.equal(all.length,35);
 for(const x of all) assert.match(await run('Включи '+x),/Включено/);
 assert.deepEqual(await count(),[30,5]);
 await run('Чистый график');
 for(const width of [1920,1440,1280,1024,768,390,360]){
   await p.setViewportSize({width,height:850});
   const [overflow,truncated,covered]=await p.evaluate(()=>{
     const btn=document.querySelector('#askTHS');
     const box=document.querySelector('#thsAI [data-do=close]').getBoundingClientRect();
     return [document.documentElement.scrollWidth-innerWidth,btn.scrollWidth-btn.clientWidth,
       !document.elementFromPoint(box.x+10,box.y+10)?.closest('[data-do=close]')];
   });
   console.log(width,{overflow,truncated,covered});
   assert.ok(overflow<=1 && truncated<=1 && !covered,'layout '+width);
 }
 assert.deepEqual(errors,[]);
 console.log('THS AI checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
