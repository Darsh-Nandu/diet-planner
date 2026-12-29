"""Learns one person's taste from a handful of signals, and says how sure it is.

Bayesian linear regression over dish features (reduced text embedding + readable tags). It starts neutral: pre-training on
Food.com was tested and rejected (see docs/MODELS.md). Popularity comes only from this app's own users, once enough exist.
"""
from __future__ import annotations

import logging
from pathlib import Path

import numpy as np

from app.catalogue import Catalogue
from app.features import FEATURE_VERSION, dish_text, text_hash

log = logging.getLogger("diet.taste")
SIGNAL = {"favourite": (1.5, 1.5), "like": (1.0, 1.0), "cooked": (0.6, 0.5), "dislike": (-1.2, 1.2), "swap_out": (-0.6, 0.4)}
NOT_TASTE = {"too_costly", "too_slow", "no_ingredients"}  # says nothing about liking the dish
HALF_LIFE_DAYS = 180
PRIOR_VAR, NOISE_W, BACKGROUND = 0.1, 1.0, 5.0
TAGS = {
    "paneer dishes": {"paneer"}, "chicken dishes": {"chicken", "chicken_breast"}, "egg dishes": {"egg"},
    "fish and seafood": {"fish", "mackerel", "prawns"}, "mutton dishes": {"mutton"}, "soya and tofu": {"soya_chunks", "tofu"},
    "rajma, chole and beans": {"rajma", "chickpeas", "kala_chana", "lobia"},
    "dal dishes": {"toor_dal", "moong_dal", "masoor_dal", "chana_dal", "urad_dal", "moong_whole"}, "potato dishes": {"potato"},
    "leafy greens": {"spinach", "methi_leaves", "sarson_leaves"}, "coconut dishes": {"coconut_fresh", "coconut_milk"},
    "curd dishes": {"curd"}, "millet dishes": {"ragi", "bajra", "jowar"}, "rice dishes": {"rice", "poha"},
    "wheat dishes": {"atta", "dalia", "suji"}, "fruit": {"banana", "apple", "papaya", "guava", "orange", "pomegranate"},
    "mushroom dishes": {"mushroom"}, "besan dishes": {"besan"},
}


class TasteModel:
    def __init__(self, cat: Catalogue, path: str | Path = "data/models/dish_model.npz"):
        self.cat, self.ids = cat, list(cat.dishes)
        self.index = {d: i for i, d in enumerate(self.ids)}
        tags = np.array([[float(sum(d.grams.get(i, 0) for i in ings) >= (10 if len(ings) > 0 else 0)) for ings in TAGS.values()]
                         for d in cat.dishes.values()])
        extra = np.array([[*(float(d.region == r) for r in ("north", "south", "east", "west")), d.spice / 3 - 0.33]
                          for d in cat.dishes.values()])
        self.names = [*TAGS, "North Indian dishes", "South Indian dishes", "East Indian dishes", "West Indian dishes", "spicier dishes"]
        self.tags = np.hstack([tags, extra])
        self.degraded = None
        try:
            z = np.load(path, allow_pickle=False)
            texts = [dish_text(d.name, list(d.grams)) for d in cat.dishes.values()]
            if int(z["feature_version"]) != FEATURE_VERSION or str(z["text_hash"]) != text_hash(texts):
                raise ValueError("saved dish features do not match this catalogue; run python -m ml.build_dish_model")
            emb = z["reduced"].astype(float)
            if emb.shape[0] != len(self.ids) or not np.isfinite(emb).all():
                raise ValueError("saved dish features are corrupt")
        except Exception as e:  # tags alone still give a working model
            self.degraded = str(e)
            log.warning("taste model running on tags only: %s", e)
            emb = np.zeros((len(self.ids), 0))
        x = np.hstack([self.tags - self.tags.mean(0), emb])
        self.x = x
        self.g = x.T @ x / len(x)

    def fit(self, events: list[dict]):
        """events: dish_id, kind, reason, age_days. Later events on the same dish replace earlier ones of that kind."""
        latest: dict[tuple, dict] = {}
        for e in events:
            if e["dish_id"] in self.index and e["kind"] in SIGNAL and e.get("reason") not in NOT_TASTE:
                group = "opinion" if e["kind"] in ("like", "dislike", "favourite") else e["kind"]
                k = (e["dish_id"], group)
                if k not in latest or e["age_days"] <= latest[k]["age_days"]:
                    latest[k] = e
        p = np.eye(self.x.shape[1]) / PRIOR_VAR + BACKGROUND * self.g
        b = np.zeros(self.x.shape[1])
        for e in latest.values():
            y, w = SIGNAL[e["kind"]]
            w *= NOISE_W * 0.5 ** (max(e["age_days"], 0) / HALF_LIFE_DAYS)
            xi = self.x[self.index[e["dish_id"]]]
            p += w * np.outer(xi, xi)
            b += w * y * xi
        cov = np.linalg.inv(p)
        return cov @ b, cov, latest

    def scores(self, events: list[dict], popularity: dict[str, float] | None = None, explore_seed: int | None = None) -> dict[str, float]:
        """About -3 (avoid) to 3 (loves). On any numerical failure returns neutral scores, never NaN."""
        try:
            w, cov, latest = self.fit(events)
            s = 2.5 * self.x @ w
            if explore_seed is not None:  # a little variety where the model is unsure
                sd = np.sqrt(np.einsum("ij,jk,ik->i", self.x, cov, self.x))
                s = s + 0.35 * sd * np.random.default_rng(explore_seed).standard_normal(len(s))
            for (d, group), e in latest.items():
                if group == "opinion":
                    s[self.index[d]] += {"favourite": 1.5, "like": 0.8, "dislike": -2.5}[e["kind"]]
            for d, v in (popularity or {}).items():
                if d in self.index:
                    s[self.index[d]] += v
            if not np.isfinite(s).all():
                raise FloatingPointError("non-finite taste scores")
            return {d: float(np.clip(v, -3, 3)) for d, v in zip(self.ids, s)}
        except Exception:
            log.exception("taste model failed; using neutral scores")
            return dict.fromkeys(self.ids, 0.0)

    def learned(self, events: list[dict], top: int = 6) -> list[dict]:
        """Plain-language beliefs the user can see and correct."""
        w, cov, latest = self.fit(events)
        out = []
        for j, name in enumerate(self.names):
            seen = [e["kind"] for (d, g), e in latest.items() if g == "opinion" and self.tags[self.index[d], j] > 0.5]
            conf = abs(w[j]) / np.sqrt(cov[j, j])
            if seen and abs(w[j]) > 0.03:
                out.append({"topic": name, "direction": "likes" if w[j] > 0 else "avoids", "strength": round(float(w[j]), 2),
                            "liked": sum(k != "dislike" for k in seen), "rated": len(seen), "confidence": round(float(conf), 2)})
        return sorted(out, key=lambda r: -abs(r["strength"]))[:top]


def popularity_scores(rows: list[tuple[str, int, int]], min_people: int = 20) -> dict[str, float]:
    """rows: (dish, people who liked, people who disliked) across this app. Quiet until enough people have rated a dish."""
    tot_l, tot = sum(r[1] for r in rows), sum(r[1] + r[2] for r in rows)
    if tot < 200:
        return {}
    base = tot_l / tot
    return {d: float(np.clip(4 * ((l + 20 * base) / (l + n + 20) - base), -1, 1)) for d, l, n in rows if l + n >= min_people}
