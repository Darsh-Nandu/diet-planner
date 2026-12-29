"""Clean Food.com ratings, make a time split, embed the catalogue. Offline research use only (licence unclear)."""
import ast
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd

from app.features import dish_text, embed

RAW, OUT = Path("data/raw/foodcom"), Path("data/raw/foodcom/prepared")
N_ITEMS = 10_000


def main() -> None:
    t0 = time.time()
    OUT.mkdir(exist_ok=True)
    it = pd.read_csv(RAW / "RAW_interactions.csv", usecols=["user_id", "recipe_id", "date", "rating"], parse_dates=["date"])
    stats = {"raw_interactions": len(it), "rating_zero_dropped": int((it.rating == 0).sum())}
    it = it[it.rating.between(1, 5)].drop_duplicates(["user_id", "recipe_id"], keep="last")
    # Cut by when *active* people joined. Cutting by rating date leaves under 30 testable newcomers, because
    # activity collapsed after 2013. Train still ends before any validation or test person appears.
    first = it.groupby("user_id").date.transform("min")
    active = it.groupby("user_id").agg(first=("date", "min"), n=("date", "size")).query("n > 15")["first"]
    q80, q90 = active.quantile([0.7, 0.85], interpolation="nearest")
    it["split"] = np.where(it.date <= q80, "train", np.where(it.date <= q90, "val", "test"))
    it["user_split"] = np.where(first <= q80, "train", np.where(first <= q90, "val", "test"))
    counts = it[it.split == "train"].recipe_id.value_counts()
    keep = counts.head(N_ITEMS).index

    rc = pd.read_csv(RAW / "RAW_recipes.csv", usecols=["name", "id", "minutes", "tags", "ingredients"])
    rc = rc[rc.id.isin(keep) & rc.name.notna()].copy()
    rc["ingredients"] = rc.ingredients.map(ast.literal_eval)
    rc["indian"] = rc.tags.str.contains("'indian'", regex=False)
    bad_time = (rc.minutes <= 0) | (rc.minutes > 24 * 60)
    stats["implausible_minutes_blanked"] = int(bad_time.sum())
    rc.loc[bad_time, "minutes"] = np.nan
    rc = rc.sort_values("id").reset_index(drop=True)
    idx = pd.Series(rc.index, index=rc.id)
    full = len(it)
    it = it[it.recipe_id.isin(idx.index)].copy()
    it["item"] = it.recipe_id.map(idx).astype(int)
    stats |= {"items": len(rc), "indian_items": int(rc.indian.sum()), "share_of_ratings_covered": round(len(it) / full, 3),
              "train_end": str(q80.date()), "val_end": str(q90.date()),
              "new_users": it.groupby("user_split").user_id.nunique().to_dict(),
              "liked_share": round(float((it.rating >= 4).mean()), 3)}
    cols = ["user_id", "item", "date", "rating", "split", "user_split"]
    it.sort_values(["user_id", "date"])[cols].to_pickle(OUT / "inter.pkl")
    rc[["id", "name", "minutes", "indian"]].to_pickle(OUT / "items.pkl")
    (OUT / "stats.json").write_text(json.dumps(stats, indent=1))
    print(json.dumps(stats, indent=1), f"cleaned in {time.time() - t0:.0f}s", flush=True)
    emb = embed([dish_text(n, i) for n, i in zip(rc.name, rc.ingredients)], "data/hf", threads=5)
    np.save(OUT / "emb.npy", emb)
    print("embedded", emb.shape, f"total {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
