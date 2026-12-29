"""Embed our own dishes with the pre-trained text model and save the reduced features the taste model uses."""
import numpy as np

from app.catalogue import Catalogue
from app.features import EMBED_MODEL, FEATURE_VERSION, dish_text, embed, text_hash

DIMS = 16


def main():
    cat = Catalogue()
    texts = [dish_text(d.name, list(d.grams)) for d in cat.dishes.values()]
    e = embed(texts, "data/hf")
    e -= e.mean(0)
    u, s, _ = np.linalg.svd(e, full_matrices=False)
    z = u[:, :DIMS] * s[:DIMS]
    z = z / z.std(0) * np.sqrt(s[:DIMS] / s[0]) * 0.4  # keep leading directions stronger; tags stay dominant
    np.savez("data/models/dish_model.npz", reduced=z.astype(np.float32), ids=np.array(list(cat.dishes)), model=EMBED_MODEL,
             text_hash=text_hash(texts), feature_version=FEATURE_VERSION)
    print("saved", z.shape, "variance kept", round(float((s[:DIMS] ** 2).sum() / (s ** 2).sum()), 2))


if __name__ == "__main__":
    main()
