"""Learn how people's tastes vary (an empirical-Bayes prior) from Food.com, then test it on unseen people.

Model: a person's taste is a weight vector w over dish features, w ~ N(mu, Sigma). Ratings update w in closed form.
Training estimates mu, Sigma by EM on training-period users; validation picks the two weights; test is touched once.
"""
import json
import time
from itertools import product
from pathlib import Path

import numpy as np

from app.features import FEATURE_VERSION, design_matrix
from ml import evalkit as ev

DIM, OUT = 40, Path("data/models")


def fit_pca(emb, minutes, dim=DIM):
    mean = emb.mean(0)
    _, _, vt = np.linalg.svd(emb[:: max(1, len(emb) // 5000)] - mean, full_matrices=False)
    comps = vt[:dim]
    raw = np.hstack([(emb - mean) @ comps.T, np.log1p(np.clip(np.nan_to_num(minutes, nan=30.0), 1, 600))[:, None]])
    return mean, comps, np.vstack([raw.mean(0), raw.std(0) + 1e-9])


def user_stats(x, users):
    d = x.shape[1]
    s, b = np.zeros((len(users), d, d)), np.zeros((len(users), d))
    for i, (items, rating) in enumerate(users):
        xi, y = x[items], np.where(rating >= 4, 1.0, -1.0)
        s[i], b[i] = xi.T @ xi, xi.T @ y
    return s, b


def em(s, b, g, a, a0, iters=12):
    d = s.shape[1]
    mu, lam = np.zeros(d), np.eye(d) * 10.0
    for _ in range(iters):
        cov = np.linalg.inv(lam + a0 * g + a * s)
        m = np.einsum("nij,nj->ni", cov, lam @ mu + a * b)
        mu = m.mean(0)
        c = m - mu
        sig = cov.mean(0) + c.T @ c / len(m)
        lam = np.linalg.inv(sig + 1e-6 * np.eye(d))
    return mu, np.linalg.inv(lam)


def posterior(x_seen, y, mu, lam, g, a, a0):
    p = lam + a0 * g + a * x_seen.T @ x_seen
    return np.linalg.solve(p, lam @ mu + a * x_seen.T @ y)


def run(x, g, users, k, mu, sig, a, a0):
    lam, out = np.linalg.inv(sig), []
    for seen, r, liked, bad in users:
        xs, y = x[seen[:k]], np.where(r[:k] >= 4, 1.0, -1.0)
        out.append(ev.user_metrics(x @ posterior(xs, y, mu, lam, g, a, a0), seen, liked, bad))
    return np.array(out)


def main():
    t0 = time.time()
    it, items, emb = ev.load()
    minutes = items.minutes.to_numpy(float)
    mean, comps, scale = fit_pca(emb, minutes)
    x = design_matrix(emb, minutes, mean, comps, scale)
    g = x.T @ x / len(x)
    tr = it[(it.user_split == "train") & (it.split == "train")]
    n = tr.groupby("user_id").item.transform("size")
    groups = [(u.item.to_numpy()[:200], u.rating.to_numpy()[:200]) for _, u in tr[n >= 8].groupby("user_id")]
    rng = np.random.default_rng(0)
    groups = [groups[i] for i in rng.permutation(len(groups))[:5000]]
    s, b = user_stats(x, groups)
    val, test = ev.cold_users(it, "val", 600), ev.cold_users(it, "test", 1500)
    print(f"train users {len(groups)} val {len(val)} test {len(test)} [{time.time() - t0:.0f}s]", flush=True)

    grid = []
    for a, a0 in product((0.1, 0.3, 1.0), (10.0, 100.0)):
        mu, sig = em(s, b, g, a, a0, iters=6)
        sc = np.nanmean(run(x, g, val[:300], 5, mu, sig, a, a0)[:, 2])
        iso = max((float(np.nanmean(run(x, g, val[:300], 5, np.zeros_like(mu), np.eye(len(mu)) * v, a, a0)[:, 2])), v)
                  for v in (0.1, 1.0, 10.0))
        grid.append({"a": a, "a0": a0, "learned_auc": round(float(sc), 4), "neutral_auc": round(iso[0], 4), "neutral_var": iso[1]})
        print(grid[-1], f"[{time.time() - t0:.0f}s]", flush=True)
    bl, bn = max(grid, key=lambda r: r["learned_auc"]), max(grid, key=lambda r: r["neutral_auc"])
    mu, sig = em(s, b, g, bl["a"], bl["a0"], iters=15)

    pop = np.log1p(np.bincount(tr.item, minlength=len(x)))
    popz = (pop - pop.mean()) / pop.std()
    e = emb / np.linalg.norm(emb, axis=1, keepdims=True)
    res, raw = {}, {}
    for k in ev.KS:
        raw["learned", k] = run(x, g, test, k, mu, sig, bl["a"], bl["a0"])
        raw["neutral", k] = run(x, g, test, k, np.zeros_like(mu), np.eye(len(mu)) * bn["neutral_var"], bn["a"], bn["a0"])
        raw["spread_only", k] = run(x, g, test, k, np.zeros_like(mu), sig, bl["a"], bl["a0"])
        cent = []
        for seen, r, liked, bad in test:
            pos = seen[:k][r[:k] >= 4]
            cent.append(ev.user_metrics(e @ e[pos].mean(0) if len(pos) else np.zeros(len(e)), seen, liked, bad))
        raw["content_centroid", k] = np.array(cent)
    raw["popularity", 0] = np.array([ev.user_metrics(popz, u[0], u[2], u[3]) for u in test])
    r0 = np.random.default_rng(1)
    raw["random", 0] = np.array([ev.user_metrics(r0.random(len(x)), u[0], u[2], u[3]) for u in test])
    for (name, k), m in raw.items():
        res.setdefault(name, {})[k] = ev.summarise(m)
    diff = {v: {k: {m: ev.boot(raw[v, k][:, i] - raw["neutral", k][:, i]) for i, m in enumerate(ev.NAMES)}
                for k in ev.KS} for v in ("learned", "spread_only")}

    OUT.mkdir(exist_ok=True)
    np.savez(OUT / "taste_foodcom.npz", mean=mean, comps=comps, scale=scale, mu=mu, sigma=sig,
             a=bl["a"], a0=bl["a0"], feature_version=FEATURE_VERSION)
    (OUT / "taste_metrics.json").write_text(json.dumps(
        {"train_users": len(groups), "test_users": len(test), "validation_grid": grid, "test": res,
         "minus_neutral": diff}, indent=1))
    for name, r in res.items():
        for k, m in r.items():
            print(f"{name:17s} k={k:<2d}", {n: v and v[0] for n, v in m.items()})
    print("minus neutral, k=5 and 10", json.dumps({v: {k: diff[v][k] for k in (5, 10)} for v in diff}, indent=1), f"[{time.time() - t0:.0f}s]")


if __name__ == "__main__":
    main()
