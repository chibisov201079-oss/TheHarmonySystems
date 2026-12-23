from datetime import datetime, timezone
from scripts.update_derivatives import COINS, build

now = datetime.now(timezone.utc)
meta = {'universe':[{'name':c} for c in COINS]}
ctx = [dict(markPx='105',prevDayPx='100',openInterest='3',dayNtlVlm='910',funding='-0.0000125') for c in COINS]
ctx[2]['markPx']='NaN'
ctx[3]['prevDayPx']='0'
ctx[4]['dayNtlVlm']='999'
rows=build([meta,ctx],now)['rows']
assert len(rows)==18 and rows[0]['symbol']==COINS[4]
assert rows[0]['oi_usd']==315 and rows[0]['change_pct']==5 and rows[0]['funding_hourly_pct']==-0.00125
for broken in (ctx[:-1], [None]+ctx[1:]):
    try:
        build([meta,broken],now)
    except ValueError:
        continue
    raise AssertionError('Invalid feed accepted')
print('PASS: aligned rows, units, invalid values and minimum coverage')
