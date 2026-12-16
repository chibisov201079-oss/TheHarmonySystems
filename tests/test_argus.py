from scripts.argus import summarize, snapshot
from datetime import datetime,timezone
names=['ETH','BTC']+['T'+str(i) for i in range(102)]
ctx=dict(markPx='100',openInterest='10',funding='-0.0001',dayNtlVlm='5000',prevDayPx='110')
snap=snapshot([{'universe':[dict(name=k) for k in names]},[ctx]*len(names)],datetime.now(timezone.utc))
old=dict(time=snap['time']-3600,rows={'BTC':[80,10,0,4000,100]})
result=summarize(snap,[old])
assert len(result['rows'])==100
assert result['rows']['BTC']['changes']=={'1':[25,0,25,-.01]}
assert not result['rows']['ETH']['changes']
old['time']-=1800
assert not summarize(snap,[old])['minutes']
print("ARGUS checks passed")
