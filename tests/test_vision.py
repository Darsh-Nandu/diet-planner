import base64
import io
import json

import httpx
import numpy as np
import pytest
from PIL import Image

from app import main, vision


def photo(size=(200, 100), fmt="JPEG"):
    b = io.BytesIO()
    Image.new("RGB", size, (200, 80, 40)).save(b, fmt)
    return b.getvalue()


class Fake:
    ready, by = True, None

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


class Service:
    """Stands in for the company that reads photos."""
    def __init__(self):
        self.sent, self.status, self.raw, self.why = [], 200, None, "stop"

    def __call__(self, req):
        self.sent.append(json.loads(req.content))
        return httpx.Response(self.status, json={"choices": [{"message": {"content": self.raw}, "finish_reason": self.why}]})

    def says(self, *found):
        self.raw = "sure: " + ", ".join(found) + "\nmaybe:"


@pytest.fixture
def online(client, monkeypatch):
    s = Service()
    monkeypatch.setenv("PHOTO_MODEL", "some-model")
    monkeypatch.setenv("PHOTO_API_KEY", "k")
    f = vision.Online(httpx.Client(transport=httpx.MockTransport(s)))
    f.match = client.app.state.svc.match.ingredient
    monkeypatch.setattr(main, "finder", f)
    monkeypatch.setattr(main, "photo_limit", main.Throttle(20, 600))
    monkeypatch.setattr(main, "photo_day", main.Throttle(3, 86400))
    s.says("onion")
    return s


def send(client, data=None):
    return client.post("/pantry/photo", content=data or photo())


def test_no_photo_leaves_before_a_yes(client, online):
    assert client.get("/pantry/photo").json() == {"available": True, "provider": "Groq", "allowed": None}
    assert send(client).json()["error"]["code"] == "photo_ask" and online.sent == []
    client.put("/pantry/photo", json={"allowed": True})
    assert send(client).json()["found"] == [{"ingredients": ["onion"], "sure": True, "box": None}]
    client.put("/pantry/photo", json={"allowed": False})
    assert send(client).status_code == 403 and len(online.sent) == 1


def test_a_yes_for_one_company_is_not_a_yes_for_another(client, online):
    client.put("/pantry/photo", json={"allowed": True})
    main.finder.by = "Someone else"
    assert client.get("/pantry/photo").json()["allowed"] is None and send(client).status_code == 403


def test_the_photo_is_sent_small_and_without_its_hidden_place(client, online):
    client.put("/pantry/photo", json={"allowed": True})
    im, b, exif = Image.new("RGB", (3000, 2000), (90, 120, 60)), io.BytesIO(), Image.Exif()
    exif[0x010E] = "HOME-ADDRESS"
    exif.get_ifd(0x8825)[1] = "N"
    im.save(b, "JPEG", exif=exif)
    assert b"HOME-ADDRESS" in b.getvalue() and send(client, b.getvalue()).status_code == 200
    out = base64.b64decode(online.sent[0]["messages"][1]["content"][0]["image_url"]["url"].split(",")[1])
    got = Image.open(io.BytesIO(out))
    assert max(got.size) == 1024 and len(got.getexif()) == 0 and b"HOME-ADDRESS" not in out
    assert "darsh" not in json.dumps(online.sent[0]).lower() and "@" not in online.sent[0]["messages"][0]["content"]


def test_only_our_foods_come_back_once(client, online):
    client.put("/pantry/photo", json={"allowed": True})
    online.raw = "Sure: Pyaz, eggs, pizza, a red bicycle, egg\n**maybe**: egg, bottle gourd"
    got = [(f["ingredients"], f["sure"], f["box"]) for f in send(client).json()["found"]]
    assert got == [(["onion"], True, None), (["egg"], True, None), (["lauki"], False, None)]


@pytest.mark.parametrize("status,raw", [(429, "sure: onion"), (500, "x"), (200, "I can see an onion."), (200, ""), (200, None), (200, ["sure: onion"])])
def test_a_reader_that_fails_says_so_and_costs_nothing(client, online, status, raw):
    client.put("/pantry/photo", json={"allowed": True})
    online.status, online.raw = status, raw
    assert [send(client).json()["error"]["code"] for _ in range(4)] == ["photo_resting"] * 4  # more tries than the daily limit


def test_no_food_and_a_cut_answer_are_fine(client, online):
    client.put("/pantry/photo", json={"allowed": True})
    online.raw = "sure:\nmaybe:"
    assert send(client).json()["found"] == []
    online.raw, online.why = "sure: onion, milk, mustard", "length"
    assert [f["ingredients"][0] for f in send(client).json()["found"]] == ["onion", "milk"]


def test_one_person_cannot_use_up_everyones_photos(client, online):
    client.put("/pantry/photo", json={"allowed": True})
    assert [send(client).status_code for _ in range(4)] == [200, 200, 200, 429] and len(online.sent) == 3
    assert send(client, b"hello").status_code == 429


def test_the_local_reader_needs_no_yes(client, eyes):
    assert client.get("/pantry/photo").json() == {"available": True, "provider": None, "allowed": True}
