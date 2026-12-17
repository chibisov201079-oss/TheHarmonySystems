// Run: node tests/test_metrika.cjs. No network.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(require('node:path').join(__dirname,'../metrika.js'),'utf8');
const key='ths_metrika_109840293_v2',old='ths_metrika_109840293_v1';
function fixture(saved={},radar=false,argus=false){
 const store=new Map(Object.entries(saved)),tags=[],listeners={};
 const allow={},deny={},settings={setAttribute(){},focus(){}};
 const box={setAttribute(){},querySelector(s){return s==='#ymAllow'?allow:deny}};
 const window={addEventListener(){}};
 const document={body:{dataset:radar?{analyticsPage:'radar'}:{},appendChild(){}},head:{appendChild(t){tags.push(t)}},getElementById(n){return n==='privacySettings'?settings:n==='argus'?{hidden:!argus}:null},createElement(n){return n==='aside'?box:{}},addEventListener(n,f){listeners[n]=f}};
 let reload=0;
 vm.runInNewContext(code,{window,document,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},location:{reload(){reload++}},Date});
 const sent=()=>JSON.parse(JSON.stringify(window.ym?.a?window.ym.a.map(a=>Array.from(a)):[]));
 return {window,allow,deny,box,store,tags,sent,listeners,get reload(){return reload}};
}
let x=fixture({},true);x.window.thsGoal('argus_open');assert.equal(x.tags.length,0);assert.deepEqual(x.sent(),[]);
x.allow.onclick();assert.equal(x.tags.length,1);assert.equal(x.store.get(key),'granted');assert.equal(x.sent()[0][2].webvisor,false);assert.equal(x.sent()[1][2],'radar_open');
x.window.thsGoal('radar_symbol',{symbol:'BTC',query:'secret'});assert.deepEqual(x.sent().at(-1),[109840293,'reachGoal','radar_symbol',{symbol:'BTC'}]);
x.window.thsGoal('radar_layers',{layer:'bb',enabled:false});assert.deepEqual(x.sent().at(-1)[3],{layer:'bb',state:'off'});
x.window.thsGoal('radar_timeframe',{timeframe:'4h'});assert.deepEqual(x.sent().at(-1)[3],{timeframe:'4h'});
x.window.thsGoal('vector_request',{surface:'site',text:'private'});assert.deepEqual(x.sent().at(-1)[3],{surface:'site'});
x.listeners.click({target:{closest:()=>({dataset:{goal:'catalog_free'}})}});assert.equal(x.sent().at(-1)[2],'catalog_free');
x.listeners.click({target:{closest:()=>({dataset:{goal:'ths_bot'}})}});assert.equal(x.sent().at(-1)[2],'ths_bot');
assert.equal((fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8').match(/data-goal="ths_bot" href="https:\/\/t\.me\/THS_Argus_bot"/g)||[]).length,1);
let n=x.sent().length;x.window.thsGoal('unknown',{text:'private'});assert.equal(x.sent().length,n);
x.deny.onclick();assert.equal(x.reload,1);assert.equal(x.store.get(old),'denied');n=x.sent().length;x.window.thsGoal('argus_open');assert.equal(x.sent().length,n);
x=fixture({[old]:'granted'},true);assert.equal(x.tags.length,0);assert.equal(x.box.hidden,false);
x=fixture({[old]:'denied'},true);assert.equal(x.tags.length,0);assert.equal(x.box.hidden,true);
x=fixture({[key]:'granted'},true,true);assert.deepEqual(x.sent().slice(1).map(a=>a[2]),['radar_open','argus_open']);
x=fixture({[key]:'granted'},false);assert.equal(x.sent().length,1);
console.log('THS analytics consent and goal tests PASS');
