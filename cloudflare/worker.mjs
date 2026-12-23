// Private pilot, service binding only. No public routes and no user-supplied prompt.
const topics=new Map([
  ['oi','Открытый интерес — объём действующих контрактов. Его рост не указывает, какая сторона сильнее.'],
  ['funding','На Hyperliquid фандинг рассчитывается каждый час. При положительной ставке платят лонги, при отрицательной шорты.'],
  ['pulse','Оценка BTC и ETH строится по завершённым дневным свечам. Скользящий диапазон за сутки обновляется независимо.'],
  ['archive','Метка «Архив» означает, что свежесть данных не подтверждена. Архив нельзя описывать как текущую ситуацию.']
]);
const answer=(status,body={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export default {
  async fetch(req,env){
    if(env.ENABLED!=='true'||!env.AI||!env.LIMITER)return answer(503);
    const url=new URL(req.url);
    if(req.method!=='POST'||url.search||req.body!==null)return answer(400);
    const topic=url.pathname.slice(1);
    if(!topics.has(topic))return answer(404);
    try{
      const {success}=await env.LIMITER.limit({key:'ths-private-pilot'});
      if(!success)return answer(429);
      const result=await env.AI.run('@cf/openai/gpt-oss-20b',{
        messages:[{role:'system',content:'Объясни данный факт по-русски новичку двумя короткими предложениями. Без торговых советов, ссылок и дополнительных данных.'},
          {role:'user',content:topics.get(topic)}],max_tokens:300
      });
      const text=result?.response??result?.choices?.[0]?.message?.content;
      if(typeof text!=='string'||!/[а-я]/i.test(text)||text.length>500||/[<>]|https?:|www\.|@/i.test(text))return answer(502);
      return answer(200,{topic,explanation:text.trim()});
    }catch{return answer(503);}
  }
};
