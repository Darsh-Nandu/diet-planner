"""Collaborative-filtering benchmark (EASE, item-kNN) on the same cold-start users. Not shippable: these models can
only score Food.com recipes, so this shows what the app could gain once it has its own ratings."""
import json
import time
from pathlib import Path

import numpy as np
import scipy.linalg as sl
import scipy.sparse as sp

from ml import evalkit as ev


def main():
    t0 = time.time()
    it, items, _ = ev.load()
    n = len(items)
    tr = it[(it.user_split == "train") & (it.split == "train") & (it.rating >= 4)]
    u = tr.user_id.astype("category").cat.codes.to_numpy()
    m = sp.csr_matrix((np.ones(len(tr), np.float32), (u, tr.item)), shape=(u.max() + 1, n))
    g = (m.T @ m).toarray().astype(np.float32)
    dg = np.diag(g).copy()
    val, test = ev.cold_users(it, "val", 600), ev.cold_users(it, "test", 1500)

    def score(w, users, k):
        out = []
        for seen, r, liked, bad in users:
            pos = seen[:k][r[:k] >= 4]
            out.append(ev.user_metrics(w[pos].sum(0) if len(pos) else np.zeros(n), seen, liked, bad))
        return np.array(out)

    res = {}
    knn = g / np.sqrt(np.outer(dg, dg) + 1e-9) * (g / (g + 20))
    np.fill_diagonal(knn, 0)
    res["item_knn"] = {k: ev.summarise(score(knn, test, k)) for k in ev.KS[1:]}
    del knn
    best = None
    for lam in (100.0, 600.0):
        a = g.copy()
        a[np.diag_indices(n)] += lam
        c = sl.cho_factor(a, overwrite_a=True, check_finite=False)
        p = sl.cho_solve(c, np.eye(n, dtype=np.float32), overwrite_b=True, check_finite=False)
        b = p / -np.diag(p)
        np.fill_diagonal(b, 0)
        v = score(b, val, 10)[:, 0].mean()
        print("EASE", lam, round(float(v), 4), f"[{time.time() - t0:.0f}s]", flush=True)
        if best is None or v > best[0]:
            best = (v, lam, {k: ev.summarise(score(b, test, k)) for k in ev.KS[1:]})
    res["ease"], res["ease_lambda"] = best[2], best[1]
    Path("data/models/cf_metrics.json").write_text(json.dumps(res, indent=1))
    for name in ("item_knn", "ease"):
        for k, r in res[name].items():
            print(f"{name:9s} k={k:<2d}", {a: b and b[0] for a, b in r.items()})


if __name__ == "__main__":
    main()
