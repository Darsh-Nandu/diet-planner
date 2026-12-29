"""Dish text and feature building, shared by training and serving so the two can never drift apart."""
from __future__ import annotations

import hashlib
import re

import numpy as np

EMBED_MODEL = "BAAI/bge-small-en-v1.5"
EMBED_DIM = 384
MAX_INGREDIENTS = 12
FEATURE_VERSION = 1


def dish_text(name: str, ingredients: list[str]) -> str:
    name = re.sub(r"\s+", " ", str(name)).strip().lower()
    items = ", ".join(str(i).replace("_", " ").strip().lower() for i in ingredients[:MAX_INGREDIENTS])
    return f"{name}. ingredients: {items}"


def embed(texts: list[str], cache_dir: str, threads: int = 4) -> np.ndarray:
    from fastembed import TextEmbedding

    model = TextEmbedding(EMBED_MODEL, cache_dir=cache_dir, threads=threads)
    out = np.asarray(list(model.embed(texts, batch_size=64)), dtype=np.float32)
    if out.shape != (len(texts), EMBED_DIM) or not np.isfinite(out).all():
        raise ValueError(f"embedding model returned bad output: shape={out.shape}")
    return out


def design_matrix(emb: np.ndarray, minutes: np.ndarray, mean: np.ndarray, comps: np.ndarray,
                  scale: np.ndarray) -> np.ndarray:
    """PCA-reduced embedding + standardised log cooking time + intercept."""
    z = (emb - mean) @ comps.T
    t = np.log1p(np.clip(np.nan_to_num(minutes, nan=30.0), 1, 600))[:, None]
    x = np.hstack([z, t])
    x = (x - scale[0]) / scale[1]
    return np.hstack([x, np.ones((len(x), 1))]).astype(np.float64)


def text_hash(texts: list[str]) -> str:
    return hashlib.sha256("\n".join(texts).encode()).hexdigest()[:16]
