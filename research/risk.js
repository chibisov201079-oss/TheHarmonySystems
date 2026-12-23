
(function(){
  const form=document.getElementById('ths-risk-form'),output=document.getElementById('ths-risk-output');
  function calculate(v){
    const {capital,risk,entry,stop,target,leverage,side}=v;
    if(![capital,risk,entry,stop,target,leverage].every(n=>Number.isFinite(n)&&n>0)||risk>100||leverage<1) return null;
    if(side==='long' ? !(stop<entry&&target>entry) : side==='short' ? !(stop>entry&&target<entry) : true) return null;
    const loss=capital*risk/100,qty=loss/Math.abs(entry-stop),notional=qty*entry,rr=Math.abs(target-entry)/Math.abs(entry-stop),margin=notional/leverage;
    return [loss,qty,notional,rr,margin].every(Number.isFinite)?{loss,qty,notional,rr,margin}:null;
  }
  function render(){
    if(!form.checkValidity()){output.textContent='Проверьте заполнение полей.';return;}
    const d=new FormData(form),v={side:d.get('side')};
    ['capital','risk','entry','stop','target','leverage'].forEach(k=>v[k]=Number(d.get(k)));
    const n=calculate(v);
    if(!n){output.textContent='Проверьте направление: для LONG стоп ниже входа, цель выше; для SHORT - наоборот.';return;}
    const fmt=(x,max=2)=>x.toLocaleString('ru-RU',{maximumFractionDigits:max});
    const rows=[['Плановый ценовой риск',fmt(n.loss)+' USDT'],['Количество актива',fmt(n.qty,8)],['Номинал',fmt(n.notional)+' USDT'],['R/R (прибыль / риск)',fmt(n.rr,4)],['Ориентировочная маржа',fmt(n.margin)+' USDT']];
    output.replaceChildren();
    rows.forEach(([label,value])=>{const p=document.createElement('p'),b=document.createElement('strong');p.textContent=label+': ';b.textContent=value;p.append(b);output.append(p);});
    if(n.margin>=v.capital){const p=document.createElement('p');p.textContent='Расчётная маржа не оставляет достаточного запаса капитала. Учитывайте ограничения биржи и издержки.';output.append(p);}
  }
  form.addEventListener('submit',e=>{e.preventDefault();render();});render();
})();
