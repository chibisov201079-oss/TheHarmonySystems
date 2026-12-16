import assert from 'node:assert/strict';
import pilot from './worker.mjs';
let calls=0;
const env={ENABLED:'true',LIMITER:{limit:async()=>({success:true})},AI:{run:async(model,input)=>{
  calls++;
  assert.equal(input.messages.length,2);
  return {response:'Тестовое объяснение.'};
}}};
const run=(path,settings=env,body)=>pilot.fetch(new Request('https://internal.invalid/'+path,{method:'POST',body}),settings);
assert.equal((await run('oi',{})).status,503);
assert.equal((await run('unknown')).status,404);
assert.equal((await run('oi',env,'sample question')).status,400);
assert.equal((await run('oi?message=test')).status,400);
assert.equal((await run('oi',{...env,LIMITER:{limit:async()=>({success:false})}})).status,429);
assert.equal(calls,0);
for(const topic of ['oi','funding','pulse','archive'])assert.equal((await run(topic)).status,200);
assert.equal(calls,4);
console.log('PASS: private pilot, disabled by default. Mock model only.');
