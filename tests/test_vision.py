import io

import numpy as np
import pytest
from PIL import Image

from app import main, vision


def photo(size=(200, 100), fmt="JPEG"):
    b = io.BytesIO()
    Image.new("RGB", size, (200, 80, 40)).save(b, fmt)
    return b.getvalue()


class Fake:
    ready = True

    def __init__(self):
        self.seen = 0

    def find(self, data):
        vision.open_photo(data)
        self.seen += 1
        return [{"ingredients": ["onion"], "sure": True, "box": [0, 0, 1, 1]}]


@pytest.fixture
def eyes(monkeypatch):
    f = Fake()
    monkeypatch.setattr(main, "finder", f)
    monkeypatch.setattr(main, "photo_limit", main.Throttle(3, 600))
    return f


def test_photo_only_suggests(client, eyes):
    client.put("/pantry", json={"rice": 500})
    r = client.post("/pantry/photo", content=photo())
    assert r.status_code == 200 and r.json()["found"][0]["ingredients"] == ["onion"]
    assert client.get("/pantry").json() == {"rice": 500}


def test_photo_needs_sign_in(client, eyes):
    assert client.post("/pantry/photo", content=photo(), headers={"Authorization": ""}).status_code == 401 and eyes.seen == 0


@pytest.mark.parametrize("data", [b"", b"hello", photo()[:300], b"GIF89a" + b"0" * 50, photo((20, 20))])
def test_bad_photos_get_a_clear_answer(client, eyes, data):
    r = client.post("/pantry/photo", content=data)
    assert r.status_code == 422 and r.json()["error"]["code"] == "bad_photo"


def test_large_photo_is_refused_with_or_without_a_length(client, eyes):
    big = b"0" * (main.MAX_PHOTO + 1)
    assert client.post("/pantry/photo", content=big).status_code == 413
    assert client.post("/pantry/photo", content=iter([big[:4_000_000], big[4_000_000:]])).status_code == 413 and eyes.seen == 0
    assert client.put("/pantry", content=b"0" * (main.MAX_BODY + 1)).status_code == 413  # other requests keep the small limit


def test_photo_limits_and_states(client, eyes, monkeypatch):
    assert [client.post("/pantry/photo", content=photo()).status_code for _ in range(4)] == [200, 200, 200, 429]
    monkeypatch.setattr(main, "photo_limit", main.Throttle(3, 600))

    def busy(_):
        raise vision.Busy
    eyes.find = busy
    assert client.post("/pantry/photo", content=photo()).json()["error"]["code"] == "photo_busy"
    eyes.ready = False
    assert client.post("/pantry/photo", content=photo()).json()["error"]["code"] == "photo_off"
    assert client.get("/ready").json()["photo_model"].startswith("off")


KEYS = ["onion", "onion", "garlic", "moong_dal|toor_dal", ""]


def pick(*rows):
    return [(f["ingredients"], f["sure"]) for f in vision.decide(np.array(rows, float), np.tile([0, 0, 1, 1.0], (len(rows), 1)), KEYS)]


def test_sure_needs_a_clear_lead():
    assert pick([.6, .5, .2, 0, .1]) == [(["onion"], True)]  # two words for the same thing do not compete
    assert pick([.6, .1, .55, 0, .1]) == [(["onion"], False)]
    assert pick([.3, 0, 0, 0, 0]) == [] == pick([.5, 0, 0, 0, .6])  # too weak, or more like something else
    assert pick([.6, 0, .55, 0, 0], [.5, 0, 0, 0, 0]) == [(["onion"], True)]  # one clear look is enough
    assert pick([0, 0, 0, .9, 0]) == [(["moong_dal", "toor_dal"], False)]  # look-alikes are never sure


def test_words_match_the_catalogue(cat):
    keys = {k for x in np.load(vision.WORDS)["keys"].tolist() for k in x.split("|") if k}
    assert len(keys) > 80 and keys <= set(cat.ingredients)


@pytest.mark.skipif(not vision.MODEL.exists(), reason="photo model not downloaded")
def test_real_model_finds_nothing_in_a_plain_picture():
    assert vision.Finder().find(photo((640, 480), "PNG")) == []
