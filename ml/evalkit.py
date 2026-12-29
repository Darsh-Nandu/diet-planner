"""Time-split cold-start evaluation shared by every recommender, with user-level bootstrap intervals."""
import numpy as np
import pandas as pd

REVEAL = 10
KS = (0, 1, 3, 5, 10)
P = "data/raw/foodcom/prepared/"


def load():
    return pd.read_pickle(P + "inter.pkl"), pd.read_pickle(P + "items.pkl"), np.load(P + "emb.npy")


def cold_users(it: pd.DataFrame, split: str, limit: int = 3000, seed: int = 0):
    """People whose first rating falls after the training period. Their first 10 ratings are revealed in
    time order; the target is everything they liked later. Targets are the same for every k."""
    d = it[it.user_split == split]
    if split == "val":
        d = d[d.split == "val"]  # nothing after the validation period may influence model choice
    out = []
    for _, g in d.groupby("user_id", sort=True):
        if len(g) <= REVEAL:
            continue
        items, r = g.item.to_numpy(), g.rating.to_numpy()
        later, lr = items[REVEAL:], r[REVEAL:]
        if (lr >= 4).any():
            out.append((items[:REVEAL], r[:REVEAL], later[lr >= 4], later[lr <= 3]))
    rng = np.random.default_rng(seed)
    return [out[i] for i in sorted(rng.permutation(len(out))[:limit])]


def user_metrics(score: np.ndarray, seen: np.ndarray, liked: np.ndarray, bad: np.ndarray, k: int = 20):
    s = score.astype(np.float64).copy()
    s[seen] = -np.inf
    top = np.argpartition(-s, k)[:k]
    top = top[np.argsort(-s[top], kind="stable")]
    hit = np.isin(top, liked)
    disc = 1 / np.log2(np.arange(2, k + 2))
    ndcg = (hit * disc).sum() / disc[: min(k, len(liked))].sum()
    recall = hit.sum() / min(k, len(liked))
    ok = np.isfinite(s)
    pos = s[liked]
    order = np.sort(s[ok])
    lo, hi = np.searchsorted(order, pos, "left"), np.searchsorted(order, pos, "right")
    auc = float(np.mean((lo + hi) / 2 / len(order)))
    vs = np.nan
    if len(bad):
        d = pos[:, None] - s[bad][None, :]
        vs = float(((d > 0) + 0.5 * (d == 0)).mean())
    return ndcg, recall, auc, vs


NAMES = ("ndcg20", "recall20", "auc_vs_catalogue", "auc_liked_vs_disliked")


def boot(x: np.ndarray, n: int = 1000, seed: int = 0):
    x = x[np.isfinite(x)]
    if not len(x):
        return None
    m = x[np.random.default_rng(seed).integers(0, len(x), (n, len(x)))].mean(1)
    return [round(float(v), 4) for v in (x.mean(), *np.percentile(m, [2.5, 97.5]))]


def summarise(m: np.ndarray):
    return {n: boot(m[:, i]) for i, n in enumerate(NAMES)}
