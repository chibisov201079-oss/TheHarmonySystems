"""Reduce a single Hyperliquid response. The archive lives on the argus-data branch."""
import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path

WINDOWS = ((1, 12), (4, 18), (24, 22))


def snapshot(payload, now):
    meta, contexts = payload
    if len(meta['universe']) != len(contexts):
        raise ValueError("Misaligned contexts")
    rows = {}
    for spec, ctx in zip(meta['universe'], contexts):
        name = spec['name']
        if spec.get('isDelisted') or not re.fullmatch('[a-zA-Z0-9]{1,20}', name):
            continue
        try:
            px, oi, rate, volume, prev = map(float, (ctx[k] for k in
                ['markPx', 'openInterest', 'funding', 'dayNtlVlm', 'prevDayPx']))
            if min(px, oi, volume, prev) <= 0 or not all(map(math.isfinite, (px,oi,rate,volume,prev))):
                continue
        except (TypeError, ValueError, KeyError):
            continue
        if name in rows:
            raise ValueError("Duplicate symbol")
        rows[name] = [px, oi, round(rate*100, 9), volume, prev]
    if len(rows)<100 or not {'BTC','ETH'} <= rows.keys():
        raise ValueError('Incomplete ARGUS snapshot')
    return {'time': int(now.timestamp()), 'rows': rows}


def summarize(current, history):
    result = {'time': current['time'], 'rows': {}, 'minutes': {}}
    top = sorted(current['rows'], key=lambda k:-current['rows'][k][3])[:100]
    for symbol in top:
        result['rows'][symbol] = {'now':current['rows'][symbol], 'changes':{}}
    for hours, tolerance in WINDOWS:
        target = current['time']-hours*3600
        past = min(history, key=lambda h: abs(h['time']-target), default=None)
        if not past or abs(past['time']-target)>60*tolerance:
            continue
        result['minutes'][str(hours)] = round((current['time']-past['time'])/60)
        for symbol,row in result['rows'].items():
            old=past['rows'].get(symbol)
            if old and min(old[0],old[1],old[3])>0:
                new=row['now']
                row['changes'][str(hours)]=[round(100*(new[i]/old[i]-1),6) for i in (0,1,3)]+[round(new[2]-old[2],9)]
    return result


def save(current, folder):
    root=Path(folder)
    root.mkdir(exist_ok=True)
    history=[]
    for f in root.glob('sample-*.json'):
        t=int(f.stem.split('-')[1])
        if t<current['time']-30*86400:
            f.unlink()
        elif current['time']-25*3600 <= t < current['time']:
            history.append(json.loads(f.read_text()))
        elif t>=current['time']:
            raise ValueError('Out-of-order sample')
    public=summarize(current,history)
    public['samples']=sorted(h['time'] for h in history)
    keep={k:v for k,v in current['rows'].items() if k in public['rows']}
    for name,record in [('sample-%d.json'%current['time'],dict(time=current['time'],rows=keep)),('latest.json',public)]:
        (root/name).write_text(json.dumps(record,allow_nan=False,separators=(',',':'))+'\n')
    print('ARGUS',len(keep),public['minutes'])


if __name__=='__main__':
    import sys
    save(snapshot(json.loads(Path(sys.argv[1]).read_text()),datetime.fromisoformat(json.loads(Path('data/derivatives.json').read_text())['collected_at'])),sys.argv[2])
