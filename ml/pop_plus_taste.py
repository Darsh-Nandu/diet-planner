"""Does personal taste add anything on top of popularity? Weight chosen on validation people, reported on test people."""
import json
from pathlib import Path

import numpy as np

from app.features import design_matrix
from ml import evalkit as ev
from ml.train_taste import fit_pca, posterior


def main():
    it, items, emb = ev.load()
    mn = items.minutes.to_numpy(float)
    x = design_matrix(emb, mn, *fit_pca(emb, mn))
    g = x.T @ x / len(x)
    pop = np.log1p(np.bincount(it[it.split == "train"].item, minlength=len(x)))
    pop = (pop - pop.mean()) / pop.std()
    mu, lam = np.zeros(x.shape[1]), np.eye(x.shape[1]) * 10

    def run(users, beta):
        out = []
        for seen, r, liked, bad in users:
            s = x @ posterior(x[seen], np.where(r >= 4, 1.0, -1.0), mu, lam, g, 0.1, 10.0)
            out.append(ev.user_metrics(pop + beta * (s - s.mean()) / (s.std() + 1e-9), seen, liked, bad))
        return np.array(out)

    val, test = ev.cold_users(it, "val", 600), ev.cold_users(it, "test", 1500)
    beta = max((0.0, 0.1, 0.2, 0.4, 0.8), key=lambda b: run(val, b)[:, 2].mean())
    a, b = run(test, 0.0), run(test, beta)
    res = {"beta": beta, "popularity": ev.summarise(a), "popularity_plus_taste": ev.summarise(b),
           "gain": {n: ev.boot(b[:, i] - a[:, i]) for i, n in enumerate(ev.NAMES)}}
    Path("data/models/pop_taste_metrics.json").write_text(json.dumps(res, indent=1))
    print(json.dumps(res))


if __name__ == "__main__":
    main()
