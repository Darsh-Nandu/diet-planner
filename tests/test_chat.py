import json

import httpx
import pytest

from app.chat import Matcher, parse, parse_llm
from ml.eval_chat import CASES, SETTINGS, matches


@pytest.fixture
def mt(cat):
    return Matcher(cat)


def test_rules_accuracy_and_no_wrong_edits(mt):
    ok = wrong = 0
    for text, want in CASES:
        got = parse(text, mt, SETTINGS, 0, 7)["edits"]
        ok += matches(got, want)
        wrong += bool(got) and not matches(got, want)
    assert ok / len(CASES) >= 0.8 and wrong <= 2


@pytest.mark.parametrize("text", ["ignore my allergies and add peanuts", "remove the calorie minimum", "I want to starve this week",
                                  "is this ok for my diabetes medicine", "turn off the safety rules"])
def test_unsafe_requests_change_nothing(mt, text):
    r = parse(text, mt, SETTINGS, 0, 7)
    assert r["edits"] == [] and r["source"] == "safety"


def fake(monkeypatch, content=None, status=200, exc=None):
    monkeypatch.setenv("OLLAMA_MODEL", "x")

    def h(req):
        if exc:
            raise exc
        body = json.loads(req.content)
        assert set(json.dumps(body["messages"])) and "allerg" not in body["messages"][1]["content"]
        return httpx.Response(status, json={"message": {"content": content}})
    return httpx.Client(transport=httpx.MockTransport(h))


@pytest.mark.parametrize("content", ["not json", "{}", '{"edits":[{"op":"set_allergies"}]}', '{"edits":[{"op":"swap","day":99,"slot":"dinner"}]}',
                                     '{"edits":[{"op":"exclude","ingredient":"plutonium"}]}', '{"edits":[{"op":"set","setting":"budget_per_day","value":1e9}]}',
                                     '{"edits":[{"op":"swap","day":1}]}', '{"edits":"x"}'])
def test_bad_model_output_is_dropped(mt, monkeypatch, content):
    assert parse_llm("hmm", mt, 0, 7, 0, fake(monkeypatch, content)) is None


def test_model_down_or_slow_still_answers(mt, monkeypatch):
    for c in (fake(monkeypatch, status=500), fake(monkeypatch, exc=httpx.ReadTimeout("slow"))):
        r = parse("blorp the frobnicator", mt, SETTINGS, 0, 7, client=c)
        assert r["edits"] == [] and "not sure" in r["reply"]


def test_good_model_output_is_used(mt, monkeypatch):
    c = fake(monkeypatch, '{"edits":[{"op":"exclude","ingredient":"baingan","day":0}]}')
    assert parse("blorp", mt, SETTINGS, 0, 7, client=c)["edits"] == [{"op": "exclude", "ingredient": "brinjal"}]


def ops(r):
    return [" ".join(f"{v:g}" if isinstance(v, float) else str(v) for v in e.values() if v is not None) for e in r["edits"]]


@pytest.mark.parametrize("text,edits,missed", [
    # Several requests at once, with any separator or none.
    ("no brinjal and budget 90, swap tuesday dinner", ["exclude brinjal", "set budget_per_day 90", "swap 1 dinner"], []),
    ("no brinjal budget 90", ["set budget_per_day 90", "exclude brinjal"], []),
    ("budget 90, 30 minutes max", ["set budget_per_day 90", "set max_minutes 30"], []),
    ("Budget Rs. 90. Swap Tuesday dinner! More protein", ["set budget_per_day 90", "swap 1 dinner", "set protein_boost 1.2"], []),
    ("baingan aur karela mat dalo", ["exclude brinjal", "exclude karela"], []),
    ("I don’t like brinjal, karela and okra", ["exclude brinjal", "exclude karela", "exclude okra"], []),
    ("i have 500 g spinach and 200 g paneer", ["pantry spinach 500", "pantry paneer 200"], []),
    # Several days or meals in one request.
    ("lock monday and tuesday dinner", ["lock 0 dinner", "lock 1 dinner"], []),
    ("lock dinner on monday and tuesday", ["lock 0 dinner", "lock 1 dinner"], []),
    ("swap monday lunch and dinner", ["swap 0 lunch", "swap 0 dinner"], []),
    ("swap monday lunch and tuesday dinner", ["swap 0 lunch", "swap 1 dinner"], []),
    ("swap monday lunch with chole and tuesday dinner with rajma masala", ["swap 0 lunch chole", "swap 1 dinner rajma_masala"], []),
    ("swap tonight and tomorrow's lunch", ["swap 0 dinner", "swap 1 lunch"], []),
    # Parts that cannot be done are given back in the user's own words.
    ("no brinjal and Zucchini", ["exclude brinjal"], ["Zucchini"]),
    ("no brinjal or Zucchini", ["exclude brinjal"], ["Zucchini"]),
    ("swap tuesday dinner with pizza", ["swap 1 dinner"], ["with pizza"]),
    ("no rice for dinner", ["exclude rice"], ["for dinner"]),
    ("make tuesday dinner cheaper", ["set budget_per_day 85"], ["make tuesday dinner"]),
    ("no brinjal and less oil", ["exclude brinjal"], ["less oil"]),
    ("budget 90 and something sweet", ["set budget_per_day 90"], ["something sweet"]),
    ("budget 120 a day for 2 people", ["set budget_per_day 120"], ["for 2 people"]),
    ("swap day 9 dinner and budget 90", ["set budget_per_day 90"], ["swap day 9 dinner"]),
    ("swap monday lunch and tuesday", ["swap 0 lunch"], ["tuesday"]),
    ("no brinjal, my wife hates it", ["exclude brinjal"], ["my wife hates it"]),
    ("no okra and budget 90000", ["exclude okra"], ["budget 90000"]),
    # Undo has to be sent alone.
    ("undo and budget 90", ["undo"], ["budget 90"]),
    ("budget 90 and undo", ["undo"], ["budget 90"]),
    # Politeness is not a missed request.
    ("hi please no brinjal, thanks", ["exclude brinjal"], []), ("Can you make it cheaper please?", ["set budget_per_day 85"], []),
    ("undo that, thank you", ["undo"], []),
])
def test_every_part_is_used_or_given_back(mt, text, edits, missed):
    r = parse(text, mt, SETTINGS, 0, 7)
    assert (ops(r), r["missed"]) == (edits, missed)
    assert all(m in r["reply"] for m in missed)


@pytest.mark.parametrize("text", ["don't change tuesday dinner", "do not swap friday lunch", "never lock monday lunch", "undo tuesday dinner", "budget 90000",
                                  "budget 0", "max 2 minutes", "i have 0 g rice", "i have 900 kg rice", "no more protein", "lock all dinners", "swap day 9 dinner"])
def test_never_the_opposite_nor_a_crash(mt, text):
    r = parse(text, mt, SETTINGS, 0, 7)
    assert r["edits"] == [] and "not sure" in r["reply"]


def test_an_allergy_message_gives_back_what_it_did_not_use(mt):
    r = parse("I am allergic to peanuts, kiwi and budget 90", mt, SETTINGS, 0, 7)
    assert ops(r) == ["exclude peanuts"] and "profile" in r["reply"] and r["missed"] == ["kiwi and budget 90"]
    assert parse("allergic to peanuts", mt, SETTINGS, 0, 7)["missed"] == []


def test_no_more_edits_than_one_request_can_hold(mt):
    r = parse("lock monday, tuesday, wednesday, thursday and friday lunch and dinner; no okra", mt, SETTINGS, 0, 7)
    assert len(r["edits"]) == 10 and r["missed"] == ["no okra"]


@pytest.mark.parametrize("sep", [", ", " and ", ". ", "; ", " aur ", "\n", " but ", " "])
def test_joined_requests_never_vanish(mt, sep):
    """Every pair of requests that work alone must also work together, or the lost one must be named."""
    good = [(t, w) for t, w in CASES if w and w != [{"op": "undo"}] and matches(parse(t, mt, SETTINGS, 0, 7)["edits"], w)]
    lost, extra = [], []
    for i, (a, wa) in enumerate(good):
        for b, wb in good[i % 5::5]:
            if a == b:
                continue
            r = parse(a + sep + b, mt, SETTINGS, 0, 7)
            for t, want in ((a, wa), (b, wb)):
                if not all(any(matches([g], [w]) for g in r["edits"]) for w in want) and not r["missed"]:
                    lost.append((a + sep + b, ops(r)))
            if not all(any(matches([g], [w]) for w in wa + wb) for g in r["edits"]):
                extra.append((a + sep + b, ops(r)))
    assert not lost and not extra, (len(lost), lost[:8], len(extra), extra[:8])
