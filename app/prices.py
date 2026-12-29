"""Safe price updates. A bad feed can never replace good prices: rows are checked, and the old snapshot stays live.

Usage: python -m app.prices prices.csv      (columns: key,price_kg,date,source)
"""
from __future__ import annotations

import csv
import json
import os
import sys
from datetime import date
from pathlib import Path

from app.catalogue import PRICE_BOUNDS, Catalogue

SNAPSHOT = Path("data/seed/prices.json")
STALE_DAYS = {"veg": 14, "aromatic": 14, "fruit": 14}
MAX_JUMP = 3.0


def check(rows: list[dict], cat: Catalogue, today: date) -> tuple[dict, list[str]]:
    good, bad = {}, []
    for r in rows:
        k = (r.get("key") or "").strip()
        try:
            p, d = float(r["price_kg"]), date.fromisoformat(r["date"])
            if k not in cat.ingredients:
                raise ValueError("unknown ingredient")
            if not PRICE_BOUNDS[0] <= p <= PRICE_BOUNDS[1]:
                raise ValueError(f"Rs {p}/kg is not plausible; check the unit")
            if d > today:
                raise ValueError("date in the future")
            old = cat.ingredients[k].price
            if old and not 1 / MAX_JUMP < p / old < MAX_JUMP:
                raise ValueError(f"jumped from Rs {old} to Rs {p}; needs a manual check")
            if k in good and good[k]["date"] >= r["date"]:
                continue
            good[k] = {"price_kg": p, "date": r["date"], "source": (r.get("source") or "unknown")[:80]}
        except (KeyError, TypeError, ValueError) as e:
            bad.append(f"{k or '?'}: {e}")
    return good, bad


def update(path: str, cat: Catalogue, today: date | None = None, out: Path = SNAPSHOT) -> dict:
    with open(path, newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    good, bad = check(rows, cat, today or date.today())
    if not good or len(bad) > max(2, 0.3 * len(rows)):
        return {"applied": False, "accepted": 0, "rejected": bad, "message": "Feed looks wrong; previous prices kept."}
    merged = (json.loads(out.read_text()) if out.exists() else {}) | good
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(merged, indent=1))
    os.replace(tmp, out)
    return {"applied": True, "accepted": len(good), "rejected": bad}


def apply_snapshot(cat: Catalogue, path: Path = SNAPSHOT, today: date | None = None) -> dict:
    """Overlay the latest snapshot. Old prices stay in use but are flagged, because a dated price beats none."""
    today = today or date.today()
    info = {"seed_date": str(cat.price_date), "updated": 0, "stale": []}
    try:
        snap = json.loads(path.read_text()) if path.exists() else {}
    except ValueError:
        return info | {"error": "price snapshot unreadable; seed prices in use"}
    for k, i in cat.ingredients.items():
        d = cat.price_date
        if k in snap and PRICE_BOUNDS[0] <= snap[k]["price_kg"] <= PRICE_BOUNDS[1]:
            i.price, d = snap[k]["price_kg"], date.fromisoformat(snap[k]["date"])
            info["updated"] += 1
        if (today - d).days > STALE_DAYS.get(i.cls, 60):
            info["stale"].append(k)
    return info


if __name__ == "__main__":
    print(json.dumps(update(sys.argv[1], Catalogue()), indent=1))
