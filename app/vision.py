"""Find ingredients in a kitchen photo. It only suggests: nothing goes into the pantry until the person says so.

The model (OWLv2, Apache-2.0) runs on this computer. Photos are read in memory, never saved and never logged.
Without the model files the rest of the app works as before. Get them with `uv run python -m ml.build_photo_model`.
"""
from __future__ import annotations

import io
import threading
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

MODEL, WORDS = Path("data/vision/finder.onnx"), Path("data/models/photo_words.npz")
_C = "/class_head/"
HEAD = [_C + "Div_output_0", _C + "elu/Elu_output_0", _C + "Add_3_output_0", _C + "Einsum_output_0", "pred_boxes"]
SEEN, CLEAR = 0.35, 0.10  # how strong a match must be, and how far ahead of the next guess to call it sure (docs/MODELS.md)
MAX_MAYBE, MAX_PIXELS = 12, 40_000_000
MEAN, SD = np.array([0.48145466, 0.4578275, 0.40821073], np.float32), np.array([0.26862954, 0.26130258, 0.27577711], np.float32)


class BadPhoto(Exception):
    pass


class Busy(Exception):
    pass


def open_photo(data: bytes) -> Image.Image:
    try:
        im = Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"])
        if im.width * im.height > MAX_PIXELS or min(im.size) < 64:
            raise BadPhoto
        return ImageOps.exif_transpose(im).convert("RGB")
    except BadPhoto:
        raise
    except Exception as e:  # a damaged file can fail in many ways inside the reader
        raise BadPhoto from e


def decide(scores: np.ndarray, boxes: np.ndarray, keys: list[str]) -> list[dict]:
    """One line per ingredient. `scores` has a row per box and a column per phrase; a phrase without a key is some other object."""
    names = sorted(set(keys) - {""})
    col = np.array(keys)
    # Each unlisted object is its own rival, so the best of them is enough.
    g = np.stack([scores[:, col == n].max(1) for n in names] + [scores[:, col == ""].max(1) if "" in keys else np.zeros(len(scores))], 1)
    top, best = g.argmax(1), g.max(1)
    lead = best - np.partition(g, -2, axis=1)[:, -2]
    out = {}
    for i in np.where((best >= SEEN) & (top < len(names)))[0]:
        k = names[top[i]]
        rank = (bool(lead[i] >= CLEAR), float(best[i]))
        if k not in out or rank > out[k][0]:
            out[k] = (rank, [round(float(x), 4) for x in boxes[i]])
    found = [{"ingredients": k.split("|"), "sure": sure and "|" not in k, "box": box} for k, ((sure, _), box) in sorted(out.items(), key=lambda x: x[1][0], reverse=True)]
    maybe = [f for f in found if not f["sure"]]
    return [f for f in found if f["sure"]] + maybe[:MAX_MAYBE]


class Finder:
    def __init__(self, model: Path = MODEL, words: Path = WORDS):
        self.model, self.words, self.session, self.lock = model, words, None, threading.Lock()

    @property
    def ready(self) -> bool:
        return self.model.exists() and self.words.exists()

    def _load(self):
        import onnxruntime as ort
        o = ort.SessionOptions()
        o.intra_op_num_threads, o.enable_cpu_mem_arena = 4, False
        w = np.load(self.words)
        self.vectors, self.keys = w["vectors"], w["keys"].tolist()
        self.session = ort.InferenceSession(str(self.model), o, providers=["CPUExecutionProvider"])

    def find(self, data: bytes) -> list[dict]:
        im = open_photo(data)
        side, (w, h) = max(im.size), im.size
        sq = Image.new("RGB", (side, side), (128, 128, 128))
        sq.paste(im)
        x = ((np.asarray(sq.resize((960, 960), Image.Resampling.BILINEAR), np.float32) / 255 - MEAN) / SD).transpose(2, 0, 1)[None]
        if not self.lock.acquire(timeout=25):  # one photo at a time: each needs most of the processor
            raise Busy
        try:
            if self.session is None:
                self._load()
            ids = np.zeros((1, 16), np.int64)
            ids[0, :3] = 49406, 500, 49407  # the model insists on some words; the real ones are already in photo_words.npz
            e, k, a, b, c = (v[0] for v in self.session.run(HEAD, {"input_ids": ids, "attention_mask": (ids > 0).astype(np.int64), "pixel_values": x}))
        finally:
            self.lock.release()
        p = 1 / (1 + np.exp(-(e @ self.vectors.T + (a - b)) * (k + 1)))
        xy = np.concatenate([c[:, :2] - c[:, 2:] / 2, c[:, :2] + c[:, 2:] / 2], 1) * side / np.array([w, h, w, h])
        return decide(p, xy.clip(0, 1), self.keys)
