import base64
import logging
import secrets
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

import pytest
from conftest import BASE

from app.schemas import Profile

PLAN = {"days": 2, "budget_per_day": 130}


def make(client, prof=None, **k):
    assert client.put("/profile", json={**BASE, **(prof or {})}).status_code == 200
    r = client.post("/plans", json={**PLAN, **k})
    assert r.status_code == 201, r.text
    return r.json()


def edit(client, p, *ops, **kw):
    return client.post(f"/plans/{p['id']}/edits", json={"version": p["version"], "edits": list(ops)}, **kw)


def meal(p, day, slot):
    return next(m for m in p["days"][day]["meals"] if m["slot"] == slot)


def test_full_journey(client):
    p = make(client)
    assert p["targets"]["kcal"] > 1500 and all(i["why"] for d in p["days"] for m in d["meals"] for i in m["items"])
    first = meal(p, 0, "dinner")
    p2 = edit(client, p, {"op": "lock", "day": 0, "slot": "dinner"}, {"op": "regenerate"}).json()
    assert [i["dish"] for i in meal(p2, 0, "dinner")["items"]] == [i["dish"] for i in first["items"]] and p2["version"] == 2
    dish = meal(p2, 1, "lunch")["items"][0]
    opts = client.get(f"/plans/{p['id']}/swaps", params={"day": 1, "slot": "lunch", "dish": dish["dish"]}).json()
    assert opts and dish["dish"] not in [o["dish"] for o in opts]
    p3 = edit(client, p2, {"op": "swap", "day": 1, "slot": "lunch", "dish": dish["dish"], "new_dish": opts[0]["dish"]}).json()
    assert opts[0]["dish"] in [i["dish"] for i in meal(p3, 1, "lunch")["items"]]
    p4 = edit(client, p3, {"op": "swap", "day": 1, "slot": "breakfast"}).json()
    assert meal(p4, 1, "breakfast")["items"][0]["dish"] != meal(p3, 1, "breakfast")["items"][0]["dish"]
    back = edit(client, p4, {"op": "undo"}).json()
    assert back["days"][1]["meals"] == p3["days"][1]["meals"]
    lst = client.get(f"/plans/{p['id']}/shopping-list").json()
    assert lst["cost"]["low"] < lst["cost"]["mid"] < lst["cost"]["high"]
    assert client.get("/recommendations", params={"role": "main", "max_cost": 20}).json()["dishes"]
    assert client.get(f"/dishes/{dish['dish']}").json()["method"]


def test_chat_proposes_then_edit_applies(client):
    p = make(client)
    c = client.post("/chat", json={"plan_id": p["id"], "message": "no brinjal and budget 150"}).json()
    assert not c["applied"] and len(c["edits"]) == 2 and client.get(f"/plans/{p['id']}").json()["version"] == 1
    q = edit(client, p, *c["edits"]).json()
    assert q["settings"]["budget_per_day"] == 150 and "brinjal" in q["settings"]["exclude_ingredients"]


def test_chat_gives_back_what_it_could_not_use(client):
    p = make(client)
    a, b = (date.fromisoformat(d["date"]).strftime("%A") for d in p["days"])  # the plan starts today, whatever day that is
    c = client.post("/chat", json={"plan_id": p["id"], "message": f"lock {a} and {b} dinner, no brinjal or Zucchini, budget 150"}).json()
    assert len(c["edits"]) == len(c["summary"]) == 4 and c["missed"] == ["Zucchini"] and "Zucchini" not in c["reply"]  # the window shows the missed parts, once
    q = edit(client, p, *c["edits"]).json()
    assert q["settings"]["budget_per_day"] == 150 and "brinjal" in q["settings"]["exclude_ingredients"]
    c = client.post("/chat", json={"plan_id": p["id"], "message": "budget 90000"})
    assert c.status_code == 200 and c.json()["edits"] == [] and c.json()["missed"] == ["budget 90000"]


def test_new_allergy_blocks_old_plan_and_beats_locks(client):
    p = make(client, dict(diet="vegetarian"))
    p = edit(client, p, *[{"op": "lock", "day": d, "slot": s} for d in (0, 1) for s in ("breakfast", "lunch", "dinner", "snack")]).json()
    client.put("/profile", json={**BASE, "allergies": ["wheat", "milk"]})
    v = client.get(f"/plans/{p['id']}").json()
    assert v["warnings"] and any(i.get("blocked") for d in v["days"] for m in d["meals"] for i in m["items"])
    r = edit(client, v, {"op": "regenerate"})
    assert r.status_code == 200 and not r.json()["warnings"], r.text


def test_shopping_list_leaves_out_dishes_that_no_longer_fit(client, svc):
    url = lambda q: f"/plans/{q['id']}/shopping-list"  # noqa: E731
    keys = lambda r: {g["key"] for x in r["groups"].values() for g in x}  # noqa: E731
    p = make(client, dict(diet="vegetarian"))
    before = client.get(url(p)).json()
    assert before["blocked"] == [] and any("milk" in svc.cat.ingredients[k].contains for k in keys(before))
    client.put("/profile", json={**BASE, "diet": "vegetarian", "allergies": ["wheat", "milk"]})
    v, after = client.get(f"/plans/{p['id']}").json(), client.get(url(p)).json()
    items = [i for d in v["days"] for m in d["meals"] for i in m["items"]]
    assert {b["dish"] for b in after["blocked"]} == {i["dish"] for i in items if i.get("blocked")} and all(b["name"] for b in after["blocked"])
    assert len(after["blocked"]) == len({b["dish"] for b in after["blocked"]})
    # Only what the dishes that still fit need, and nothing that lists or may contain what is avoided.
    fine = {g for i in items if not i.get("blocked") for g in svc.cat.dishes[i["dish"]].grams}
    assert keys(after) == fine and after["cost"]["mid"] < before["cost"]["mid"]
    assert not any({"wheat", "milk"} & set(svc.cat.ingredients[k].contains) for k in keys(after))
    # New meals bring the list back in full.
    q = edit(client, v, {"op": "regenerate"}).json()
    done = client.get(url(q)).json()
    assert done["blocked"] == [] and keys(done)
    # A blocked dish in a meal already eaten needs no shopping, so it is not reported either.
    v = edit(client, q, {"op": "undo"}).json()
    at = next((d["day"], m["slot"]) for d in v["days"] for m in d["meals"] if any(i.get("blocked") for i in m["items"]))
    others = {i["dish"] for d in v["days"] for m in d["meals"] if (d["day"], m["slot"]) != at for i in m["items"] if i.get("blocked")}
    assert edit(client, v, {"op": "eaten", "day": at[0], "slot": at[1]}).status_code == 200
    assert {b["dish"] for b in client.get(url(p)).json()["blocked"]} == others


def test_an_eaten_meal_that_is_now_blocked_does_not_stop_new_meals(client):
    find = lambda q, bad: [(d["day"], m["slot"]) for d in q["days"] for m in d["meals"] if any(bool(i.get("blocked")) for i in m["items"]) == bad]  # noqa: E731
    ids = lambda q, k: [i["dish"] for i in meal(q, *k)["items"]]  # noqa: E731
    p = make(client, dict(diet="vegetarian"))
    client.put("/profile", json={**BASE, "diet": "vegetarian", "allergies": ["milk"]})
    v = client.get(f"/plans/{p['id']}").json()
    ate = find(v, True)[0]
    old = ids(v, ate)
    v = edit(client, v, {"op": "eaten", "day": ate[0], "slot": ate[1]}).json()
    # New meals: everything still to cook is fine, and the eaten meal stays as history.
    r = edit(client, v, {"op": "regenerate"})
    assert r.status_code == 200, r.text
    q = r.json()
    assert find(q, True) == [ate] and sorted(ids(q, ate)) == sorted(old) and meal(q, *ate)["eaten"]
    assert [(w["day"], w["slot"]) for w in q["warnings"]] == [ate] * len(q["warnings"]) and all("already ate" in w["message"] for w in q["warnings"])
    assert client.get(f"/plans/{p['id']}/shopping-list").json()["blocked"] == []
    # The other ways to change a plan work too: a whole meal, one dish, a setting.
    k = next(x for x in find(q, False) if x[0] != ate[0])
    for e in ({"op": "swap", "day": k[0], "slot": k[1]}, {"op": "exclude", "ingredient": "brinjal"}, {"op": "set", "setting": "variety", "value": 1}):
        r = edit(client, q, e)
        assert r.status_code == 200, (e, r.text)
        q = r.json()
        assert find(q, True) == [ate] and sorted(ids(q, ate)) == sorted(old)
    one = next((d["day"], m["slot"], i["dish"], o[0]["dish"]) for d in q["days"] for m in d["meals"] if (d["day"], m["slot"]) != ate for i in m["items"]
               if (o := client.get(f"/plans/{p['id']}/swaps", params={"day": d["day"], "slot": m["slot"], "dish": i["dish"]}).json()))
    r = edit(client, q, {"op": "swap", "day": one[0], "slot": one[1], "dish": one[2], "new_dish": one[3]})
    assert r.status_code == 200 and find(r.json(), True) == [ate], r.text
    # It is history, not permission: the same dish can't be put anywhere else.
    bad = next(i["dish"] for i in meal(q, *ate)["items"] if i.get("blocked"))
    r = edit(client, r.json(), {"op": "swap", "day": one[0], "slot": one[1], "dish": one[3], "new_dish": bad})
    assert r.status_code == 422 and r.json()["error"]["code"] == "unsafe_dish"


@pytest.mark.parametrize("passed", [False, True])
def test_higher_calorie_needs_after_a_full_day_do_not_stop_new_meals(client, svc, monkeypatch, passed):
    p = make(client, days=4)
    day = lambda q, n: [sorted((i["dish"], i["servings"]) for i in m["items"]) for m in q["days"][n]["meals"]]  # noqa: E731
    if passed:  # nobody ticked "eaten", but the day is over
        monkeypatch.setattr(svc, "today_index", lambda doc: 1)
    else:
        p = edit(client, p, *[{"op": "eaten", "day": 0, "slot": m["slot"]} for m in p["days"][0]["meals"]]).json()
    client.put("/profile", json={**BASE, "activity": "heavy"})
    # One meal, then one dish, then everything. The days still planned for the old needs must not get in the way.
    r = edit(client, p, {"op": "swap", "day": 2, "slot": "dinner"})
    assert r.status_code == 200, r.text
    q = r.json()
    assert all(day(q, n) == day(p, n) for n in (0, 1, 3))
    r = edit(client, q, {"op": "regenerate"})
    assert r.status_code == 200, r.text
    q = r.json()
    assert day(q, 0) == day(p, 0) and q["targets"]["kcal"] > p["targets"]["kcal"] + 500
    assert all(d["nutrition"]["kcal"] >= 0.89 * q["targets"]["kcal"] for d in q["days"][1:])


def test_shopping_list_skips_days_that_have_passed(client, svc, monkeypatch):
    p = make(client, dict(diet="vegetarian"), days=3)
    get = lambda: client.get(f"/plans/{p['id']}/shopping-list").json()  # noqa: E731
    need = lambda q, first: {g for d in q["days"][first:] for m in d["meals"] if not m["eaten"] for i in m["items"] for g in svc.cat.dishes[i["dish"]].grams}  # noqa: E731
    keys = lambda r: {g["key"] for x in r["groups"].values() for g in x}  # noqa: E731
    dates = [d["date"] for d in p["days"]]
    full = get()
    assert keys(full) == need(p, 0) and (full["from"], full["to"]) == (dates[0], dates[2])
    monkeypatch.setattr(svc, "today_index", lambda doc: 1)
    # Nobody marked day 1 as eaten, but it is over. Today still counts in full.
    left = get()
    assert keys(left) == need(p, 1) and left["cost"]["mid"] < full["cost"]["mid"] and (left["from"], left["to"]) == (dates[1], dates[2])
    # Eaten meals later on are still skipped as well.
    q = edit(client, p, *[{"op": "eaten", "day": 1, "slot": m["slot"]} for m in p["days"][1]["meals"]]).json()
    assert keys(get()) == need(q, 2)
    # A blocked dish on a day that is over is not worth a warning.
    client.put("/profile", json={**BASE, "diet": "vegetarian", "allergies": ["wheat", "milk"]})
    v = client.get(f"/plans/{p['id']}").json()
    assert {b["dish"] for b in get()["blocked"]} == {i["dish"] for m in v["days"][2]["meals"] for i in m["items"] if i.get("blocked")}
    # The whole plan is over.
    monkeypatch.setattr(svc, "today_index", lambda doc: 3)
    done = get()
    assert done["groups"] == {} and done["blocked"] == [] and done["from"] is None and done["to"] == dates[2] and done["cost"]["high"] == 0


def test_blocked_meals_on_past_days_stay_as_they_were(client, svc, monkeypatch):
    day = lambda q, n: [sorted(i["dish"] for i in m["items"]) for m in q["days"][n]["meals"]]  # noqa: E731
    bad = lambda q, n: [m["slot"] for m in q["days"][n]["meals"] if any(i.get("blocked") for i in m["items"])]  # noqa: E731
    p = make(client, dict(diet="vegetarian"), days=3)
    client.put("/profile", json={**BASE, "diet": "vegetarian", "allergies": ["wheat", "milk"]})
    monkeypatch.setattr(svc, "today_index", lambda doc: 1)
    v = client.get(f"/plans/{p['id']}").json()
    assert bad(v, 0) and bad(v, 1) + bad(v, 2)
    said = {w["day"]: w["message"] for w in v["warnings"]}
    assert "has passed" in said[0] and "has passed" not in said.get(1, said.get(2))
    # Replacing the blocked meals from today on, or making everything new, leaves yesterday alone and nothing else blocked.
    fix = [{"op": "swap", "day": n, "slot": s} for n in (1, 2) for s in bad(v, n)]
    lock = {"op": "lock", "day": 1, "slot": "breakfast"}
    for edits in (fix, [{"op": "regenerate"}], [lock, {"op": "regenerate"}]):
        r = edit(client, v, *edits)
        assert r.status_code == 200, (edits, r.text)
        q = r.json()
        assert day(q, 0) == day(p, 0) and bad(q, 0) == bad(v, 0) and not bad(q, 1) and not bad(q, 2)
        v = edit(client, q, {"op": "undo"}).json()
    # Today still counts, locked or not: a meal that broke the new allergy is replaced.
    monkeypatch.setattr(svc, "today_index", lambda doc: 0)
    q = edit(client, client.get(f"/plans/{p['id']}").json(), {"op": "regenerate"}).json()
    assert not any(bad(q, n) for n in range(3))


def test_disliked_food_in_an_old_plan_is_marked_and_can_be_replaced(client, svc):
    client.put("/profile", json=BASE)
    p = client.post("/plans", json={"days": 3, "budget_per_day": 120}).json()
    marked = lambda q: {(d["day"], m["slot"]) for d in q["days"] for m in d["meals"] if any(i.get("unwanted") for i in m["items"])}  # noqa: E731
    assert marked(p) == set()
    slots = [(d["day"], m["slot"], m["items"][0]["dish"]) for d in p["days"] for m in d["meals"] if m["slot"] in ("lunch", "dinner")]
    # Dislike something from two different meals, after the plan was made.
    has = lambda k: {(d["day"], m["slot"]) for d in p["days"] for m in d["meals"] if any(k in svc.cat.dishes[i["dish"]].grams for i in m["items"])}  # noqa: E731
    foods = sorted((k for k in svc.cat.ingredients if 1 <= len(has(k)) <= 2), key=lambda k: -len(has(k)))
    a = foods[0]
    b = next(k for k in foods if has(k).isdisjoint(has(a)))
    client.put("/profile", json={**BASE, "dislikes": [a, b]})
    q = client.get(f"/plans/{p['id']}").json()
    assert marked(q) == has(a) | has(b) and slots
    named = {n for d in q["days"] for m in d["meals"] for i in m["items"] for n in i["unwanted"]}
    assert named == {svc.cat.ingredients[a].name, svc.cat.ingredients[b].name}
    # A meal you locked may stay. The others are replaced, and nothing else changes.
    keep, *rest = sorted(marked(q))
    q = client.post(f"/plans/{p['id']}/edits", json={"version": q["version"], "edits": [{"op": "lock", "day": keep[0], "slot": keep[1]}]}).json()
    r = client.post(f"/plans/{p['id']}/edits", json={"version": q["version"], "edits": [{"op": "swap", "day": d, "slot": s} for d, s in rest]})
    assert r.status_code == 200, r.text
    assert marked(r.json()) == {keep}


@pytest.mark.parametrize("change,word", [({"no_onion_garlic": True}, "onion or garlic"), ({"no_root_vegetables": True}, "root vegetables")])
def test_other_food_wishes_mark_old_meals_too(client, svc, change, word):
    client.put("/profile", json={**BASE, "max_spice": 3})
    p = client.post("/plans", json={"days": 3}).json()
    client.put("/profile", json={**BASE, "max_spice": 3, **change})
    q = client.get(f"/plans/{p['id']}").json()
    assert word in {n for d in q["days"] for m in d["meals"] for i in m["items"] for n in i["unwanted"]}


def test_turning_to_no_chilli_marks_only_dishes_that_need_it(client, svc):
    client.put("/profile", json={**BASE, "max_spice": 3})
    p = client.post("/plans", json={"days": 3}).json()
    client.put("/profile", json={**BASE, "max_spice": 0})
    soft = svc.cats[False, True].dishes
    items = [i for d in client.get(f"/plans/{p['id']}").json()["days"] for m in d["meals"] for i in m["items"]]
    for i in items:  # a mild dish stays, and its recipe loses the chilli
        assert ("more spice than you like" in i["unwanted"]) == (soft[i["dish"]].spice > 0), i["dish"]
    me = Profile(**BASE | {"max_spice": 0})
    assert svc.unwanted(soft["chole"], me) == ["more spice than you like"] and svc.unwanted(soft["dal_tadka"], me) == []


def test_budget_note_tells_food_at_home_from_food_to_buy(client, svc):
    note = lambda q: next((n for n in q["notes"] if "budget" in n), "")  # noqa: E731
    keep = {k: None for k in ("rice", "atta", "toor_dal", "moong_dal", "oil", "onion", "potato", "tomato")}
    assert set(keep) <= set(svc.cat.ingredients), set(keep) - set(svc.cat.ingredients)
    client.put("/profile", json={**BASE, "household": 2})
    client.put("/pantry", json=keep)
    r = client.post("/plans", json={"days": 2, "budget_per_day": 45, "strict_budget": True})
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["cost"]["mid"] / 2 > 45 * 1.01  # the day costs count food at home, which a strict budget does not
    assert "at home" in note(p) and "within your Rs 45 budget" in note(p) and "Turn on" not in note(p)
    # With an empty kitchen the same meals really are over the budget, although it is strict.
    client.put("/pantry", json={})
    v = client.get(f"/plans/{p['id']}").json()
    assert "over your Rs 45 budget" in note(v) and "changed" in note(v) and "Turn on" not in note(v)
    # Without a strict budget the advice to turn it on still makes sense.
    q = client.post("/plans", json={"days": 2, "budget_per_day": 30}).json()
    assert "Turn on strict budget" in note(q)


def test_coeliac_disease_keeps_gluten_out_even_if_nobody_ticked_it(client, svc):
    ok = {"confirmed": True, "approved_on": str(date.today())}
    gluten = {d.id for d in svc.cat.dishes.values() if d.allergen_status("gluten") != "no_known_source"}
    old = make(client, dict(diet="vegetarian"))
    assert any(i["dish"] in gluten for d in old["days"] for m in d["meals"] for i in m["items"])
    client.put("/profile", json={**BASE, "conditions": ["coeliac"], "doctor": ok, "allergies": []})
    # The old plan: every dish that lists gluten, may contain it, or hides it in a ready mix is blocked, and only those.
    v = client.get(f"/plans/{old['id']}").json()
    assert all(bool(i.get("blocked")) == (i["dish"] in gluten) for d in v["days"] for m in d["meals"] for i in m["items"])
    # Neither a new plan, a swap list, a named swap nor a recommendation brings it back.
    r = client.post("/plans", json={"days": 7})
    assert r.status_code == 201, r.text
    p = r.json()
    assert not p["warnings"] and not any(i["dish"] in gluten for d in p["days"] for m in d["meals"] for i in m["items"])
    assert any("coeliac" in n for n in p["notes"])
    item = next(i for m in p["days"][0]["meals"] if m["slot"] == "lunch" for i in m["items"])
    q = client.get(f"/plans/{p['id']}/swaps", params={"day": 0, "slot": "lunch", "dish": item["dish"]}).json()
    assert not gluten & {o["dish"] for o in (q if isinstance(q, list) else next(iter(q.values())))}
    staple = next(({"day": d["day"], "slot": m["slot"], "dish": i["dish"]} for d in p["days"] for m in d["meals"] for i in m["items"] if i["role"] == "staple"))
    r = edit(client, p, {"op": "swap", **staple, "new_dish": "roti"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "unsafe_dish", r.text
    for role in ("staple", "main", "breakfast", "snack"):
        assert not any(g in client.get("/recommendations", params={"role": role, "limit": 50}).text for g in (f'"{x}"' for x in gluten)), role


def test_safety_blocks_and_hidden_numbers(client):
    r = client.put("/profile", json={**BASE, "conditions": ["diabetes"]}).json()
    assert not r["safety"]["can_plan"] and r["targets"] is None
    r = client.post("/plans", json=PLAN)
    assert r.status_code == 422 and r.json()["error"]["code"] == "safety_block"
    ed = dict(eating_disorder_history="yes", doctor={"confirmed": True, "approved_on": str(date.today())})
    p = make(client, ed)
    text = client.get(f"/plans/{p['id']}").text
    assert p["numbers_hidden"] and "kcal" not in text and "calorie_adjust\":0" in text.replace(" ", "")
    assert client.get("/progress").json()["numbers_hidden"]
    assert "day_kcal" not in client.get(f"/plans/{p['id']}/swaps", params={"day": 0, "slot": "snack", "dish": meal(p, 0, "snack")["items"][0]["dish"]}).text


def test_conflict_is_explained_and_nothing_saved(client):
    p = make(client)
    r = edit(client, p, {"op": "set", "setting": "max_minutes", "value": 6})
    assert r.status_code == 422 and r.json()["error"]["conflict"]["suggestions"]
    assert client.get(f"/plans/{p['id']}").json()["version"] == 1


def test_stale_edit_double_click_and_races(client):
    p = make(client)
    assert edit(client, p, {"op": "lock", "day": 0, "slot": "lunch"}).status_code == 200
    r = edit(client, p, {"op": "lock", "day": 1, "slot": "lunch"})
    assert r.status_code == 409 and r.json()["error"]["current_version"] == 2
    h = {"Idempotency-Key": "abcdefgh-1"}
    a, b = client.post("/plans", json=PLAN, headers=h).json(), client.post("/plans", json=PLAN, headers=h).json()
    assert a["id"] == b["id"]
    assert client.post("/plans", json={"days": 1}, headers=h).json()["error"]["code"] == "key_reused"
    q = client.get(f"/plans/{a['id']}").json()
    with ThreadPoolExecutor(6) as ex:
        codes = list(ex.map(lambda i: edit(client, q, {"op": "lock", "day": i % 2, "slot": "dinner"}).status_code, range(6)))
    assert codes.count(200) == 1 and codes.count(409) == 5


@pytest.mark.parametrize("path,body", [
    ("/profile", {**BASE, "height_cm": 5.6}), ("/profile", {**BASE, "dislikes": ["plutonium"]}), ("/profile", {"age": 30}),
    ("/pantry", {"rice": -5}), ("/pantry", {"nope": 5}), ("/prices", {"rice": 0}), ("/prices", {"rice": 99999})])
def test_bad_input_gives_clear_422(client, path, body):
    r = client.put(path, json=body)
    assert r.status_code == 422 and r.json()["error"]["message"]


def test_bad_values_are_not_echoed(client):
    r = client.put("/profile", json={**BASE, "weight_kg": 98765.4321})
    assert "98765" not in r.text and r.json()["error"]["fields"][0]["field"] == "weight_kg"
    assert client.post("/plans", content=b"{bad json", headers={"content-type": "application/json"}).status_code == 422
    assert client.put("/pantry", content=b"x" * 300_000).status_code == 413


def test_weight_log(client):
    client.put("/profile", json=BASE)
    t = date.today()
    for i in range(3):
        assert client.post("/weights", json={"day": str(t - timedelta(days=i)), "weight_kg": 65 + i * .1}).status_code == 201
    assert client.post("/weights", json={"day": str(t), "weight_kg": 95}).json()["error"]["code"] == "check_weight"
    assert client.post("/weights", json={"day": str(t + timedelta(days=2)), "weight_kg": 65}).status_code == 422
    g = client.get("/progress").json()
    assert len(g["weights"]) == 3 and not g["adaptation"]["used"] and g["forecast"]
    client.post("/weights", json={"day": str(t - timedelta(days=20)), "weight_kg": 70})
    assert client.get("/progress").json()["alerts"]


def test_users_cannot_see_each_other(client, svc):
    p = make(client)
    r = client.post("/auth/register", json={"email": "b@example.test", "password": "correct horse 2", "consent_health_data": True, "over_18": True})
    h = {"Authorization": "Bearer " + r.json()["token"]}
    client.put("/profile", json=BASE, headers=h)
    assert client.get(f"/plans/{p['id']}", headers=h).status_code == 404
    assert client.post(f"/plans/{p['id']}/edits", json={"version": 1, "edits": [{"op": "undo"}]}, headers=h).status_code == 404
    assert client.get("/profile", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_accounts(client):
    base = {"email": "c@example.test", "password": "correct horse 3", "consent_health_data": True, "over_18": True}
    assert client.post("/auth/register", json={**base, "over_18": False}).json()["error"]["code"] == "under_18"
    assert client.post("/auth/register", json={**base, "consent_health_data": False}).json()["error"]["code"] == "consent"
    assert client.post("/auth/register", json={**base, "email": "A@example.test"}).status_code == 409
    codes = [client.post("/auth/login", json={"email": "a@example.test", "password": "wrong"}).status_code for _ in range(11)]
    assert codes[0] == 401 and codes[-1] == 429
    client.post("/auth/logout")
    assert client.get("/profile").status_code == 401


def test_export_delete_and_nothing_readable_on_disk(client, svc):
    make(client, dict(conditions=["thyroid"], doctor={"confirmed": True, "approved_on": str(date.today())}))
    client.post("/feedback", json={"dish_id": "chole", "kind": "like"})
    x = client.get("/me/export").json()
    assert {d["kind"] for d in x["documents"]} == {"plan", "profile", "weight_said"} and x["feedback"]
    path = svc.store.engine.url.database
    con = sqlite3.connect(path)
    con.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    raw = open(path, "rb").read()
    assert b"thyroid" not in raw and b"example.test" not in raw and b"weight_kg" not in raw
    assert client.request("DELETE", "/me", json={"confirm": "no"}).status_code == 422
    assert client.request("DELETE", "/me", json={"confirm": "DELETE"}).status_code == 204
    assert client.get("/profile").status_code == 401
    for t in ("users", "docs", "history", "feedback", "sessions", "idempotency"):
        assert con.execute(f"select count(*) from {t}").fetchone()[0] == 0


def test_wrong_key_locks_instead_of_guessing(client, svc, monkeypatch):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    client.put("/profile", json=BASE)
    svc.store.aes = AESGCM(secrets.token_bytes(32))
    r = client.post("/plans", json=PLAN)
    assert r.status_code == 503 and r.json()["error"]["code"] == "data_locked"


def test_production_needs_a_key(monkeypatch):
    from app.store import load_key
    monkeypatch.setenv("DIET_ENV", "production")
    monkeypatch.delenv("DIET_KEY", raising=False)
    with pytest.raises(RuntimeError):
        load_key()
    monkeypatch.setenv("DIET_KEY", base64.b64encode(b"short").decode())
    with pytest.raises(RuntimeError):
        load_key()


def test_crashes_are_contained_and_logs_hold_no_health_data(client, svc, monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    p = make(client)
    monkeypatch.setattr(svc, "solve", lambda r: (_ for _ in ()).throw(RuntimeError("secret weight 65")))
    r = edit(client, p, {"op": "regenerate"})
    assert r.status_code == 500 and "secret" not in r.text and client.get(f"/plans/{p['id']}").json()["version"] == 1
    monkeypatch.undo()
    monkeypatch.setattr(svc.store, "add_event", lambda *a: (_ for _ in ()).throw(OSError("disk full")))
    assert client.post("/feedback", json={"dish_id": "chole", "kind": "like"}).status_code == 500
    ours = " ".join(x.getMessage() for x in caplog.records if x.name.startswith("diet"))
    assert "secret" not in ours and "a@example.test" not in ours


def test_busy_server_says_so(client, svc, monkeypatch):
    client.put("/profile", json=BASE)
    monkeypatch.setattr(svc.jobs, "acquire", lambda timeout: False)
    r = client.post("/plans", json=PLAN)
    assert r.status_code == 503 and r.json()["error"]["code"] == "busy"


def test_feedback_shapes_recommendations(client):
    client.put("/profile", json=BASE)
    before = client.get("/recommendations").json()
    assert not before["personalised"]
    for d in ("palak_paneer", "matar_paneer"):
        client.post("/feedback", json={"dish_id": d, "kind": "like"})
    client.post("/feedback", json={"dish_id": "chole", "kind": "dislike"})
    after = client.get("/recommendations", params={"limit": 8}).json()["dishes"]
    assert sum("paneer" in x["dish"] for x in after) >= 4 and "chole" not in [x["dish"] for x in after]
    assert client.get("/taste").json()["learned"][0]["topic"] == "paneer dishes"
    assert client.delete("/taste").status_code == 204 and client.get("/taste").json()["signals"] == 0
    assert client.get("/ready").json()["taste_model"] == "ok"


def test_eating_a_meal_takes_its_food_out_of_the_pantry(client, svc):
    p = make(client, dict(household=3))
    lunch = svc.ingredients_used([{"dish": i["dish"], "q": i["servings"] * 2} for i in meal(p, 0, "lunch")["items"]], 3)
    a, b, c, *_ = lunch
    start = {a: 5000, b: lunch[b] / 2, c: None, "honey": 100}  # plenty, too little, "some", and one thing
    unused = "honey" not in lunch
    client.put("/pantry", json=start)
    q = edit(client, p, {"op": "eaten", "day": 0, "slot": "lunch"}).json()
    now = client.get("/pantry").json()
    assert now[a] == pytest.approx(5000 - lunch[a], abs=.2) and b not in now and now[c] is None and (not unused or now["honey"] == 100)
    took = {x["key"]: x["grams"] for x in meal(q, 0, "lunch")["from_pantry"]}
    assert took[a] == pytest.approx(lunch[a], abs=.1) and took[b] == pytest.approx(lunch[b] / 2, abs=.1) and c not in took
    # Marking it twice, or changing something else, takes nothing more.
    q = edit(client, q, {"op": "eaten", "day": 0, "slot": "lunch"}, {"op": "lock", "day": 1, "slot": "lunch"}).json()
    assert client.get("/pantry").json() == now
    # Undoing that other change gives nothing back. Undoing the meal does, and keeps what was added meanwhile.
    q = edit(client, q, {"op": "undo"}).json()
    assert client.get("/pantry").json() == now
    client.put("/pantry", json=now | {"salt": None, a: now[a] + 100})
    q = edit(client, q, {"op": "undo"}).json()
    back = client.get("/pantry").json()
    assert back[a] == pytest.approx(5100, abs=.3) and back[b] == pytest.approx(lunch[b] / 2, abs=.1) and back[c] is None and back["salt"] is None
    assert not meal(q, 0, "lunch")["eaten"] and meal(q, 0, "lunch")["from_pantry"] == []


def test_a_failed_edit_leaves_the_pantry_alone(client):
    p = make(client)
    client.put("/pantry", json={"rice": 5000, "atta": 5000, "onion": 5000, "oil": 5000})
    eat = {"op": "eaten", "day": 0, "slot": "lunch"}
    assert edit(client, p, eat, {"op": "swap", "day": 0, "slot": "lunch"}).status_code == 409
    assert client.post(f"/plans/{p['id']}/edits", json={"version": 9, "edits": [eat]}).status_code == 409
    assert client.get("/pantry").json() == {"rice": 5000, "atta": 5000, "onion": 5000, "oil": 5000}
    # The same click sent twice counts once.
    for _ in range(2):
        assert edit(client, p, eat, headers={"Idempotency-Key": "same-click-1234"}).status_code == 200
    q = client.get(f"/plans/{p['id']}").json()
    took = {x["key"]: x["grams"] for x in meal(q, 0, "lunch")["from_pantry"]}
    assert took and all(client.get("/pantry").json()[k] == pytest.approx(5000 - g, abs=.2) for k, g in took.items())


LOSE = {**BASE, "goal": "lose", "goal_weight_kg": 60, "weight_kg": 75}


def log_weight(client, *kilos):
    t = date.today()
    for i, w in enumerate(kilos):
        r = client.post("/weights", json={"day": str(t - timedelta(days=7 * (len(kilos) - 1 - i))), "weight_kg": w})
        assert r.status_code == 201, r.text


def test_weight_loss_stops_on_the_logged_weight(client):
    client.put("/profile", json=LOSE)
    p = client.post("/plans", json={"days": 2}).json()
    assert p["targets"]["goal"] == "lose" and "outdated" not in p
    before = p["targets"]["kcal"]
    log_weight(client, 75, 72, 69, 66, 63, 60, 57, 54, 52)
    t = client.get("/targets").json()
    assert t["targets"]["goal"] != "lose" and t["targets"]["kcal"] >= t["targets"]["maintenance_kcal"] - 1
    g = client.get("/progress").json()
    assert g["targets"]["goal"] != "lose" and any("we do not plan weight loss" in a for a in g["alerts"])
    q = client.get(f"/plans/{p['id']}").json()  # the old plan says it no longer suits, and new meals settle it
    assert "weight loss, which has stopped" in q["outdated"]
    r = client.post(f"/plans/{p['id']}/edits", json={"version": q["version"], "edits": [{"op": "regenerate"}]}).json()
    assert "outdated" not in r and r["targets"]["kcal"] > before


def test_goal_weight_reached_in_the_log(client):
    client.put("/profile", json={**LOSE, "goal_weight_kg": 70, "weight_kg": 80})
    log_weight(client, 80, 77, 74, 71)
    assert client.get("/targets").json()["targets"]["goal"] == "lose"
    client.post("/weights", json={"day": str(date.today()), "weight_kg": 70})
    t = client.get("/targets").json()
    assert t["targets"]["goal"] == "maintain" and "goal_reached" in {n["code"] for n in t["safety"]["notices"]}


def test_a_new_profile_weight_beats_an_older_log_and_an_old_one_does_not(client):
    client.put("/profile", json=LOSE)
    log_weight(client, 75, 72, 70)
    client.put("/profile", json={**LOSE, "activity": "light"})  # another answer changed, the old weight only came along
    svc_weight = client.get("/targets").json()["targets"]["maintenance_kcal"]
    client.put("/profile", json={**LOSE, "activity": "light", "weight_kg": 74})
    assert client.get("/targets").json()["targets"]["maintenance_kcal"] > svc_weight
    assert client.get("/progress").json()["weights"][-1]["weight_kg"] == 74  # today's entry follows, so the two never disagree


def test_no_root_vegetables_from_profile_to_shopping(client, svc):
    client.put("/profile", json={**BASE, "diet": "vegetarian", "no_root_vegetables": True})
    r = client.post("/plans", json={"days": 3})
    assert r.status_code == 201, r.text
    p = r.json()
    items = [i for d in p["days"] for m in d["meals"] for i in m["items"]]
    assert not any(i.get("blocked") or i.get("unwanted") for i in items)
    roots = {k for k, i in svc.cat.ingredients.items() if "root" in i.tags}
    shop = client.get(f"/plans/{p['id']}/shopping-list").json()
    assert not roots & {g["key"] for v in shop["groups"].values() for g in v}
    names = {svc.cat.ingredients[k].name for k in roots}
    for d in {i["dish"] for i in items}:
        assert not names & {x["name"] for x in client.get(f"/dishes/{d}").json()["ingredients"]}


def test_soaking_is_told_and_a_late_swap_is_refused(client, svc):
    from datetime import datetime, time as clock_time
    svc.now = lambda: datetime.combine(date.today(), clock_time(9))
    client.put("/profile", json=BASE)
    d = client.get("/dishes/rajma_masala").json()
    assert d["ahead"] == {"kind": "soak", "hours": 8} and client.get("/dishes/roti").json()["ahead"] is None
    p = client.post("/plans", json={"days": 3}).json()
    for day in p["days"]:
        for m in day["meals"]:
            for i in m["items"]:
                if a := i["ahead"]:
                    assert a["day"] * 24 + a["hour"] >= 9 - 1, (day["day"], m["slot"], i["dish"])
    late = {"version": p["version"], "edits": [{"op": "swap", "day": 0, "slot": "breakfast", "new_dish": "dosa_chutney"}]}
    r = client.post(f"/plans/{p['id']}/edits", json=late)
    assert r.status_code == 422 and "not enough time" in r.json()["error"]["message"]
    late["edits"][0]["day"] = 2
    r = client.post(f"/plans/{p['id']}/edits", json=late)
    assert r.status_code == 200 or "not enough time" not in r.text


def test_undo_takes_back_food_added_in_chat(client):
    p = make(client)
    client.put("/pantry", json={"rice": 500, "oil": None})
    edit = lambda v, *e: client.post(f"/plans/{p['id']}/edits", json={"version": v, "edits": list(e)}).json()["version"]  # noqa: E731
    v = edit(p["version"], {"op": "pantry", "ingredient": "spinach", "grams": 2000}, {"op": "pantry", "ingredient": "rice", "grams": 900})
    assert client.get("/pantry").json() == {"rice": 900, "oil": None, "spinach": 2000}
    v = edit(v, {"op": "undo"})
    assert client.get("/pantry").json() == {"rice": 500, "oil": None}
    # An amount the person corrected afterwards is theirs, so Undo leaves it alone.
    v = edit(v, {"op": "pantry", "ingredient": "spinach", "grams": 2000}, {"op": "pantry", "ingredient": "paneer"})
    client.put("/pantry", json={"rice": 500, "oil": None, "spinach": 300, "paneer": None})
    edit(v, {"op": "undo"})
    assert client.get("/pantry").json() == {"rice": 500, "oil": None, "spinach": 300}


@pytest.mark.parametrize("more", [{}, {"no_root_vegetables": True}])
def test_no_chilli_from_profile_to_shopping(client, svc, more):
    client.put("/profile", json={**BASE, "diet": "vegan", "max_spice": 0, **more})
    r = client.post("/plans", json={"days": 3})
    assert r.status_code == 201, r.text
    p = r.json()
    items = [i for d in p["days"] for m in d["meals"] for i in m["items"]]
    assert not any(i.get("blocked") or i.get("unwanted") for i in items)
    shop = client.get(f"/plans/{p['id']}/shopping-list").json()
    assert not {"green_chilli", "chilli_powder"} & {g["key"] for v in shop["groups"].values() for g in v}
    for d in {i["dish"] for i in items} | {"dal_tadka"}:
        seen = client.get(f"/dishes/{d}").json()
        assert seen["spice"] == 0 and not any("chilli" in x["name"].lower() for x in seen["ingredients"])
    if not more:  # vegan with no roots and no chilli leaves one dal and one rice dish: enough for a plan, too few to swap a lunch
        o = client.post(f"/plans/{p['id']}/edits", json={"version": p["version"], "edits": [{"op": "swap", "day": 0, "slot": "lunch"}]})
        assert o.status_code == 200, o.text
        assert not any(i["unwanted"] for d in o.json()["days"] for x in d["meals"] for i in x["items"])
    client.put("/profile", json={**BASE, "diet": "vegan", "max_spice": 2, **more})
    assert any("chilli" in x["name"].lower() for x in client.get("/dishes/dal_tadka").json()["ingredients"])  # others keep theirs


def test_one_visitor_cannot_try_many_accounts(client, monkeypatch):
    from app import main
    monkeypatch.setattr(main, "visitor_limit", main.Throttle(5, 900))
    guess = lambda i, **k: client.post("/auth/login", json={"email": f"p{i}@example.test", "password": "a wrong guess"}, **k).status_code  # noqa: E731
    assert [guess(i) for i in range(6)] == [401] * 5 + [429]
    assert client.post("/auth/register", json={"email": "new@example.test", "password": "correct horse 2", "consent_health_data": True, "over_18": True}).status_code == 429
    assert guess(9, headers={"X-Forwarded-For": "203.0.113.9"}) == 429  # a header anyone can send does not make a new visitor
    assert client.get("/profile").status_code != 429  # people who are signed in are not affected


def test_one_visitor_cannot_make_many_accounts(client, monkeypatch):
    from app import main
    monkeypatch.setattr(main, "join_limit", main.Throttle(2, 3600))
    join = lambda i: client.post("/auth/register", json={"email": f"n{i}@example.test", "password": "correct horse 1", "consent_health_data": True, "over_18": True}).status_code  # noqa: E731
    assert [join(i) for i in range(3)] == [201, 201, 429]


def test_a_visitor_is_one_address_or_one_ipv6_home():
    from types import SimpleNamespace as N

    from app.main import visitor
    who = lambda h: visitor(N(client=N(host=h)))  # noqa: E731
    assert who("2001:db8:1:2::5") == who("2001:db8:1:2:ffff::9") != who("2001:db8:1:3::5") and who("192.0.2.1") != who("192.0.2.2")


def test_a_large_request_is_refused_even_when_it_hides_its_size(client):
    small = b'{"rice": 500}'
    assert client.put("/pantry", content=iter([small[:5], small[5:]]), headers={"Content-Type": "application/json"}).json() == {"rice": 500}
    sent = []

    def endless():
        for _ in range(100):
            sent.append(1)
            yield b"0" * 50_000
    assert client.put("/pantry", content=endless(), headers={"Content-Type": "application/json"}).status_code == 413
    assert client.get("/pantry").json() == {"rice": 500}


def test_an_older_database_loses_its_password_links(tmp_path):
    import sqlalchemy as sa

    from app.store import Store
    url = f"sqlite:///{tmp_path}/old.db"
    old = Store(url, key=b"k" * 32)
    uid = old.register("old@example.test", "correct horse 1", {})
    with old.tx() as c:
        c.execute(sa.text("CREATE TABLE resets (token_hash TEXT, user_id TEXT, expires FLOAT)"))
        c.execute(sa.text("INSERT INTO resets VALUES ('x', 'y', 1)"))
    new = Store(url, key=b"k" * 32)
    assert "resets" not in sa.inspect(new.engine).get_table_names() and new.login("old@example.test", "correct horse 1") == uid
