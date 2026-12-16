"""Build a public read-only snapshot for the THS web assistant and future consumers."""
import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

COINS = "BTC ETH SOL HYPE XRP BNB DOGE ADA AVAX LINK LTC BCH DOT SUI AAVE NEAR ATOM UNI INJ TRX".split()
DEST = Path('data/derivatives.json')


def build(payload, now):
    meta, contexts = payload
    assets = meta["universe"]
    if not assets or len(assets) != len(contexts):
        raise ValueError("Universe and contexts are misaligned")
    rows = {}
    for spec, ctx in zip(assets, contexts):
        symbol = spec["name"]
        if symbol not in COINS or spec.get('isDelisted'):
            continue
        if symbol in rows:
            raise ValueError('Duplicate symbol')
        try:
            px, prev, oi, volume, rate = (float(ctx[key]) for key in
                ('markPx', 'prevDayPx', 'openInterest', 'dayNtlVlm', 'funding'))
            change = 100 * (px / prev - 1)
            if not all(map(math.isfinite, (px, prev, oi, volume, rate, change, oi*px))):
                continue
            if min(px, prev, volume) <= 0 or oi < 0 or abs(rate) > .005:
                continue
        except (KeyError, TypeError, ValueError, ZeroDivisionError):
            continue
        rows[symbol] = dict(symbol=symbol, mark_usd=px, change_pct=round(change, 6),
                            volume_usd=round(volume, 2), oi_usd=round(oi*px, 2),
                            funding_hourly_pct=round(100*rate, 8))
    if not {'BTC','ETH'} <= rows.keys() or len(rows) < 10:
        raise ValueError("Insufficient coverage; retain previous snapshot")
    return dict(schema=1, venue='Hyperliquid', collected_at=now.isoformat(),
                watchlist=COINS, rows=sorted(rows.values(),key=lambda r:-r['volume_usd']))


def main():
    req = Request('https://api.hyperliquid.xyz/info', data=b'{"type":"metaAndAssetCtxs"}',
                  headers={'Content-Type':'application/json', 'User-Agent':'THS-Market/2.4'})
    for attempt in range(3):
        try:
            with urlopen(req, timeout=18) as response:
                payload = json.load(response)
                result = build(payload,datetime.now(timezone.utc))
                import os
                if os.environ.get('ARGUS_INPUT'):
                    Path(os.environ['ARGUS_INPUT']).write_text(json.dumps(payload))
            break
        except (OSError, ValueError, KeyError, TypeError):
            if attempt == 2:
                raise
            time.sleep(3*(attempt+1))
    DEST.parent.mkdir(exist_ok=True)
    temp = DEST.with_suffix('.tmp')
    temp.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n', encoding='utf-8')
    temp.replace(DEST)
    print("THS snapshot:",result['collected_at'],len(result['rows']),"contracts")


if __name__ == '__main__':
    main()
