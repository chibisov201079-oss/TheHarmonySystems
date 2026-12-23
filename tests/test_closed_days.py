"""Run from the project root with Python 3 and pandas: python tests/test_closed_days.py"""
import ast
from datetime import datetime, timezone
from pathlib import Path
import pandas as pd

# Isolate the three pure functions so the test needs no market API, keys or TA library.
source = Path("scripts/calculate_market_pulse.py")
module = ast.parse(source.read_text(encoding="utf-8"))
names = {"closed_crypto_days", "status_from_score", "build_asset_payload"}
functions = [n for n in module.body if isinstance(n, ast.FunctionDef) and n.name in names]
exec(compile(ast.Module(functions, []), str(source), "exec"))

now = datetime(2026, 12, 16, 4, 30, tzinfo=timezone.utc)
days = pd.DataFrame({
    "date": pd.date_range(end=now.date(), periods=61),
    "score": range(61), "high": range(100, 161), "low": range(1, 62),
    **{"sig_" + k: "buy" for k in ("macd", "adx", "rsi", "bb", "mfi")},
})

def snapshot(frame, high=180):
    return build_asset_payload(closed_crypto_days(frame, now), high, 33, "BTCUSDT")

original = snapshot(days)
days.loc[60, ["high", "score"]] = [900, 99]
assert original == snapshot(days)
assert original["history_14d"] == list(range(46, 60))
assert original["price_context"]["prev_day_high"] == 159
changed = snapshot(days, 200)
assert changed["price_context"]["session_high"] == 200
assert changed["history_14d"] == original["history_14d"]
assert changed["score"] == original["score"]
try:
    snapshot(days.drop(20))
except ValueError:
    pass
else:
    raise AssertionError("Gap was accepted")
print("PASS: open day excluded, 24h range independent, missing day rejected")
