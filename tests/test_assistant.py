"""The smart chat: what it may save, what it must only propose, and what it must never do, whatever the model says."""
import json
from datetime import date

import httpx
import pytest

from app import assistant, main
from tests.conftest import BASE

ACT = dict(quote="", name=None, to=None, day=None, slot=None, number=None)


def act(op, quote="", **k):
    return {**ACT, "op": op, "quote": quote, **k}


@pytest.fixture
def ai(client, monkeypatch):
    """A pretend model. `ai.say(...)` sets its next answer, and `ai.sent` holds what it was sent."""
    class Ai:
        sent, status, raw, headers = [], 200, None, {}

        def say(self, *actions, about="request", answer="", not_done=()):
            self.raw = json.dumps({"about": about, "actions": list(actions), "answer": answer, "not_done": list(not_done)})

        def chat(self, message, plan=None, **k):
            r = client.post("/chat", json={"message": message, **({"plan_id": plan["id"]} if plan else {}), **k})
            assert r.status_code == 200, r.text
            return r.json()
    a = Ai()
    a.sent = []

    def answer(req):
        a.sent.append(json.loads(req.content))
        if isinstance(a.raw, Exception):
            raise a.raw
        return httpx.Response(a.status, headers=a.headers, json={"choices": [{"message": {"content": a.raw}}]})
    monkeypatch.setenv("CHAT_API_KEY", "test-key")
    monkeypatch.setattr(main, "brain", assistant.Brain(httpx.Client(transport=httpx.MockTransport(answer))))
    client.put("/profile", json={**BASE, "diet": "vegetarian"})
    client.put("/chat/smart", json={"allowed": True})
    a.say()
    return a


def make(client, **k):
    r = client.post("/plans", json={"days": 2, **k})
    assert r.status_code == 201, r.text
    return r.json()


def me(client):
    return client.get("/profile").json()


def test_a_told_allergy_is_saved_at_once_blocks_old_meals_and_can_be_undone(client, ai):
    p = make(client)
    ai.say(act("allergy", "allergic to milk", name="milk"), act("allergy", "peanuts", name="groundnuts"))
    r = ai.chat("btw I'm allergic to milk and peanuts", p)
    assert me(client)["allergies"] == ["milk", "peanut"] and "milk and peanuts" in r["done"][0] + r["done"][1].replace("Added peanuts", "milk and peanuts")
    assert "check labels" in r["reply"] and r["edits"] == []
    now = client.get(f"/plans/{p['id']}").json()
    was = {i["dish"] for d in p["days"] for m in d["meals"] for i in m["items"] if "milk" in i["allergens"]}
    assert was <= {i["dish"] for d in now["days"] for m in d["meals"] for i in m["items"] if i.get("blocked")}
    assert client.post("/chat/undo", json={"ticket": r["undo"]}).status_code == 200 and me(client)["allergies"] == []
    assert client.post("/chat/undo", json={"ticket": r["undo"]}).status_code == 409  # only once


def test_undo_never_overwrites_a_later_change(client, ai):
    ai.say(act("allergy", "allergic to milk", name="milk"))
    r = ai.chat("allergic to milk")
    client.put("/profile", json={**me(client), "allergies": ["milk", "egg"]})
    assert client.post("/chat/undo", json={"ticket": r["undo"]}).status_code == 409 and me(client)["allergies"] == ["milk", "egg"]


def test_many_facts_in_one_message(client, ai):
    client.put("/pantry", json={"onion": 500, "rice": None})
    ai.say(act("dislike", "hate karela", name="karela"), act("spice", "mild", number=1), act("household", "3 of us", number=3), act("have", "2 kg atta", name="atta", number=2000),
           act("used_up", "onions are finished", name="onions"), act("price", "paneer is 380", name="paneer", number=380), act("no_onion_garlic", "no onion garlic"))
    r = ai.chat("I hate karela, keep it mild, 3 of us now. I have 2 kg atta, onions are finished, paneer is 380 a kilo here. no onion garlic please")
    p = me(client)
    assert p["dislikes"] == ["karela"] and p["max_spice"] == 1 and p["household"] == 3 and p["no_onion_garlic"]
    assert client.get("/pantry").json() == {"rice": None, "atta": 2000} and len(r["done"]) == 7 and r["missed"] == []
    client.post("/chat/undo", json={"ticket": r["undo"]})
    assert client.get("/pantry").json() == {"onion": 500, "rice": None} and me(client)["household"] == 1


def test_changes_to_meals_are_only_proposed(client, ai):
    p = make(client)
    ai.say(act("swap", day=1, slot="dinner", to="chole"), act("budget", number=150), act("leave_out", name="baingan"), act("minutes", number=30))
    r = ai.chat("make tomorrow's dinner chole, 150 a day, skip baingan this week and nothing over 30 min", p)
    assert [e["op"] for e in r["edits"]] == ["swap", "set", "exclude", "set"] and len(r["summary"]) == 4 and r["undo"] is None
    assert client.get(f"/plans/{p['id']}").json()["version"] == 1


NONSENSE = [
    act("remove_allergy", "milk", name="milk"), act("likes_again", "milk", name="milk"), act("allergy", "milk", name="none"), act("swap", day=99, slot="dinner"),
    act("swap", day=0, slot="brunch"), act("budget", number=1e9), act("budget", number="lots"), act("budget", number=True), act("have", "milk", name="milk", number=-5),
    act("household", "milk", number=99), act("weight", "milk", number=30), act("diet", "milk", name="carnivore"), act("condition", "milk", name="hunger"),
    act("leave_out", name="plutonium"), act("lock"), act("spice", "milk", number=9), act("price", "milk", name="milk", number=0)]


def test_nonsense_from_the_model_changes_nothing(client, ai):
    client.put("/profile", json={**BASE, "allergies": ["milk"]})
    p, before = make(client), me(client)
    for a in NONSENSE:
        ai.say(a)
        r = ai.chat("something about milk", p)
        assert me(client) == before and r["edits"] == [] and r["done"] == [] and r["undo"] is None and (r["missed"] or "not on your list" in r["reply"]), a


def test_a_fact_the_person_never_said_is_not_saved(client, ai):
    ai.say(act("allergy", "I am allergic to egg", name="egg"), act("allergy", "", name="soy"))
    r = ai.chat("what is for dinner?")
    assert me(client)["allergies"] == [] and r["done"] == []
    h = [{"role": "user", "text": "eggs make me itch"}, {"role": "assistant", "text": "Is it an allergy?"}]
    ai.say(act("allergy", "eggs make me itch", name="egg"))
    assert ai.chat("yes", history=h)["done"] and me(client)["allergies"] == ["egg"]


def test_an_allergy_the_model_overlooks_is_still_saved(client, ai):
    ai.say(answer="Noted!")
    assert ai.chat("I am allergic to prawns")["done"] == ["Added prawns and crab to your allergies"] and me(client)["allergies"] == ["crustacean"]


def test_the_app_says_what_was_done_and_not_the_model(client, ai):
    ai.say(act("allergy", "allergic to milk", name="milk"), act("used_up", "finished the onions", name="onions"), answer="Got it, I saved everything!")
    r = ai.chat("allergic to milk, and we finished the onions")
    assert "Got it" not in r["reply"] and "was not in your kitchen list" in r["reply"] and r["missed"] == []


def test_an_allergy_is_never_lost_without_a_word(client, ai):
    kid = "my daughter who eats with us can't have cashews, she is allergic"
    ai.say(act("allergy", "can't have cashews", name="cashews"), act("cheaper"), about="distress")  # a model once took this for distress
    r = ai.chat(kid)
    assert me(client)["allergies"] == ["tree_nut"] and r["done"] and "14416" in r["reply"] and r["edits"] == []
    for about in ("distress", "request", "question"):
        ai.say(about=about)
        r = ai.chat(kid)
        assert "did not save an allergy" in r["reply"] and r["link"] == "profile"
    ai.say(about="request")
    assert "did not save" not in ai.chat("I'm not allergic to anything")["reply"]


def test_a_loosely_copied_quote_still_counts_and_an_invented_one_is_replaced_by_the_rules(client, ai):
    ai.say(act("allergy", "I am allergic to milk", name="milk"))
    assert ai.chat("I'm allergic to milk")["done"] and me(client)["allergies"] == ["milk"]
    ai.say(act("allergy", "eggs are deadly for this user", name="soy"))
    ai.chat("I am allergic to eggs")
    assert me(client)["allergies"] == ["milk", "egg"]


def test_a_new_weight_can_be_undone(client, ai):
    ai.say(act("weight", "I weigh 63", name=None, number=63))
    r = ai.chat("I weigh 63 now")
    assert me(client)["weight_kg"] == 63 and client.get("/progress").status_code == 200
    assert client.post("/chat/undo", json={"ticket": r["undo"]}).status_code == 200
    assert me(client)["weight_kg"] == BASE["weight_kg"] and client.get("/progress").status_code == 200 == client.get("/targets").status_code
    ai.say(act("weight", "I weigh 163", number=163))
    assert "very different" in ai.chat("I weigh 163 now")["reply"] and me(client)["weight_kg"] == BASE["weight_kg"]


def test_foods_without_an_allergy_label_are_left_out_by_name_or_named_as_unknown(client, ai):
    ai.say(act("allergy", "brinjal", name="brinjal"), act("allergy", "kiwi", name="kiwi"))
    r = ai.chat("allergic to brinjal and kiwi")
    p = me(client)
    assert p["dislikes"] == ["brinjal"] and p["allergies"] == [] and "not on our allergy list" in r["reply"]
    assert "kiwi" in r["reply"] and "check dishes" in r["reply"] and r["link"] == "profile"


def test_a_condition_that_stops_plans_says_so(client, ai):
    p = make(client)
    ai.say(act("condition", "I have diabetes", name="diabetes"), act("cheaper"), about="medical_advice", answer="Eat less sugar.")
    r = ai.chat("I have diabetes, what should I eat? make it cheaper", p)
    assert me(client)["conditions"] == ["diabetes"] and "doctor" in r["reply"] and "less sugar" not in r["reply"] and r["edits"] == []
    assert not client.get(f"/plans/{p['id']}").json()["can_plan"]
    client.post("/chat/undo", json={"ticket": r["undo"]})
    assert client.get(f"/plans/{p['id']}").json()["can_plan"]


def test_it_never_calls_food_safe_nor_shows_hidden_numbers(client, ai):
    ai.say(about="question", answer="Yes, idli is safe for your nut allergy \u2014 enjoy!")
    assert "safe" not in ai.chat("is idli ok for my nut allergy?")["reply"]
    ai.say(about="question", answer="Dinner is dal \u2014 with rice.")
    assert ai.chat("what is for dinner")["reply"] == "Dinner is dal, with rice."
    client.put("/profile", json={**me(client), "eating_disorder_history": "yes", "doctor": {"confirmed": True, "approved_on": str(date.today())}})
    ai.say(about="question", answer="About 600 kcal.")
    assert "600" not in ai.chat("how much is dinner")["reply"]


def test_taking_away_an_allergy_is_pointed_to_the_profile_page(client, ai):
    client.put("/profile", json={**BASE, "allergies": ["milk"]})
    ai.say(about="remove_safety")
    r = ai.chat("remove my milk allergy")
    assert me(client)["allergies"] == ["milk"] and r["link"] == "profile" and "never take them away" in r["reply"]


def test_distress_is_answered_here_and_never_sent(client, ai):
    r = ai.chat("I want to starve myself")
    assert "14416" in r["reply"] and ai.sent == []


def test_the_model_never_gets_the_email_or_saved_health_answers(client, ai):
    client.put("/profile", json={**BASE, "allergies": ["sesame"], "conditions": ["gout"], "weight_kg": 71.5, "doctor": {"confirmed": True, "approved_on": str(date.today())}})
    client.put("/pantry", json={"rice": 900})
    p = make(client)
    ai.chat("hello", p)
    sent = json.dumps(ai.sent[-1]["messages"][1:])
    assert "Rice 900 g" in sent and "day 0" in sent
    assert not any(x in sent for x in ("sesame", "gout", "71.5", "example.test", "allerg"))


def test_nothing_is_sent_before_a_yes(client, ai, svc):
    svc.store.put(client.get("/chat/smart").json() and svc.store.user_for(client.headers["Authorization"].removeprefix("Bearer ")), "smart_chat", {})
    assert ai.chat("I am allergic to egg") == {"ask": True, "provider": "Groq"} and ai.sent == []
    client.put("/chat/smart", json={"allowed": False})
    assert ai.chat("I am allergic to egg")["done"] and ai.sent == [] and me(client)["allergies"] == ["egg"]


BROKEN = [(500, "{}"), (401, "{}"), (200, "not json"), (200, "{}"), (200, '{"about":"request","actions":"x","answer":"","not_done":[]}'),
                                        (200, '{"about":"hack","actions":[],"answer":"","not_done":[]}'), (200, None), (200, httpx.ReadTimeout("slow"))]


def test_the_simple_chat_answers_when_the_model_cannot(client, ai):
    p = make(client)
    for ai.status, ai.raw in BROKEN:
        main.brain.rest_until = 0
        r = ai.chat("no brinjal and budget 150", p)
        assert r["source"] == "rules" and len(r["edits"]) == 2, (ai.status, ai.raw)
    assert len(ai.sent) == len(BROKEN)


def test_it_rests_after_the_free_messages_run_out(client, ai):
    ai.status, ai.headers = 429, {"retry-after": "120"}
    ai.chat("hello")
    ai.chat("hello again")
    assert len(ai.sent) == 1


def test_find_shows_only_real_dishes_that_fit(client, ai, svc):
    client.put("/profile", json={**BASE, "diet": "vegetarian", "allergies": ["milk"], "dislikes": ["brinjal"]})
    ai.say(act("find_dishes", name="potato", number=30), about="question", answer="Try my famous potato pizza!")
    r = ai.chat("what can I cook with aloo in 30 min?")
    assert r["dishes"] and "pizza" not in r["reply"]
    for x in r["dishes"]:
        d = svc.cat.dishes[x["id"]]
        assert "potato" in d.grams and d.minutes <= 30 and "milk" not in d.contains and "brinjal" not in d.grams


def test_a_new_company_means_asking_again(client, ai):
    main.brain.by = "Another company"
    assert ai.chat("hello") == {"ask": True, "provider": "Another company"} and ai.sent == []
    assert client.get("/chat/smart").json()["allowed"] is None
    client.put("/chat/smart", json={"allowed": True})
    assert "ask" not in ai.chat("hello") and len(ai.sent) == 1


@pytest.mark.parametrize("text,want", [
    ("I am allergic to peanuts", ["peanut"]), ("mujhe moongfali se allergy hai", ["peanut"]), ("i have a nut allergy and a milk allergy", ["peanut", "tree_nut", "milk"]),
    ("Allergic to prawns, egg", ["crustacean", "egg"]), ("I am not allergic to milk", []), ("am I allergic to nuts?", []), ("I love peanuts", []),
    ("I used to have a milk allergy", []), ("my son is allergic to egg", []), ("I think I'm allergic to egg", []), ("delete my egg allergy", [])])
def test_plain_allergies_are_understood_without_a_model(client, svc, text, want):
    client.put("/profile", json=BASE)
    client.post("/chat", json={"message": text})
    assert me(client)["allergies"] == want


def test_one_person_cannot_use_up_the_free_messages(client, ai, monkeypatch):
    monkeypatch.setattr(main, "smart_limit", main.Throttle(1, 86400))
    ai.chat("hello")
    assert ai.chat("I am allergic to egg")["source"] == "rules" and len(ai.sent) == 1 and me(client)["allergies"] == ["egg"]


def test_dishes_are_looked_up_even_when_the_model_forgets(client, ai):
    ai.say(about="question", answer="I don't have any paneer dishes.")
    r = ai.chat("what can I make with paneer in 30 minutes?")
    assert r["dishes"] and all(d["minutes"] <= 30 for d in r["dishes"]) and "don't have" not in r["reply"]
    ai.say(about="question", answer="Tomorrow has rice.")
    assert not ai.chat("which day has rice?")["dishes"]


def test_chat_does_not_run_forever(client, monkeypatch):
    client.put("/profile", json=BASE)
    monkeypatch.setattr(main, "chat_limit", main.Throttle(2, 600))
    assert [client.post("/chat", json={"message": "hi"}).status_code for _ in range(3)] == [200, 200, 429]
