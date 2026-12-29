import pytest
from conftest import profile, request_for

from app import planner as pl
from app.safety import assess
from app.targets import energy, targets


def ok(cat, r, sec=2.5):
    res = pl.make_plan(cat, r, sec)
    assert res.status == "ok", (res.conflict, res.message)
    assert pl.verify(cat, r, res.meals) == []
    return res


def test_week_hits_targets(cat):
    r = request_for()
    res = ok(cat, r)
    for day in range(7):
        n = pl.totals(cat, [i for s in pl.SLOTS for i in res.meals[day, s]])["nutrition"]
        assert 0.89 * r.targets["kcal"] <= n["kcal"] <= 1.13 * r.targets["kcal"]
    for day in range(7):
        ids = [i["dish"] for s in pl.SLOTS for i in res.meals[day, s] if i["role"] != "staple"]
        assert len(ids) == len(set(ids))


def test_strict_budget_uses_the_cautious_price(cat):
    r = request_for(budget_per_day=75, strict_budget=True)
    res = ok(cat, r)
    assert sum(pl.totals(cat, i)["cost"]["high"] for i in res.meals.values()) <= 75 * 7 * 1.01


def test_locks_survive_and_month_is_built(cat):
    lock = {(2, "dinner"): [{"dish": "chole", "role": "main", "q": 3}, {"dish": "roti", "role": "staple", "q": 3}]}
    r = request_for(days=28, locks=lock)
    res = ok(cat, r, 1.5)
    assert len({k[0] for k in res.meals}) == 28 and res.meals[2, "dinner"] == lock[2, "dinner"]


@pytest.mark.parametrize("k,core", [
    (dict(budget_per_day=25, strict_budget=True), "budget"), (dict(max_minutes=6, max_active=5), "time")])
def test_conflicts_name_the_cause_and_the_fix_works(cat, k, core):
    r = request_for(**k)
    c = pl.make_plan(cat, r, 2.5).conflict
    assert core in c["requirements"] and c["suggestions"]
    tip = c["suggestions"][0]
    fix = {"budget_per_day": tip["value"] * 1.05} if tip["change"] == "budget_per_day" else {"max_minutes": tip["value"], "max_active": tip["active"]}
    ok(cat, pl.Request(**{**r.__dict__, **fix}), 6)


def test_impossible_diet_is_a_safety_conflict_never_relaxed(cat):
    r = request_for(diet="vegan", allergies=["wheat", "gluten", "legume", "mustard", "coconut", "peanut"])
    res = pl.make_plan(cat, r, 2.5)
    assert res.status == "conflict" and res.conflict["requirements"] == ["safety"]


@pytest.mark.parametrize("mode", ["crash", "unknown"])
def test_solver_failure_falls_back_to_safe_greedy_plan(cat, monkeypatch, mode):
    def broken(self, *a, **k):
        if mode == "crash":
            raise RuntimeError("solver died")
        return None, pl.cp_model.UNKNOWN
    monkeypatch.setattr(pl._Model, "solve", broken)
    for k in (dict(), dict(allergies=["milk"], diet="vegetarian"), dict(diet="nonveg")):
        res = pl.make_plan(cat, request_for(**k))
        assert res.status == "ok" and res.quality == "basic" and pl.verify(cat, request_for(**k), res.meals) == []


def test_final_check_catches_a_bad_plan(cat):
    r = request_for(allergies=["peanut"])
    res = ok(cat, r)
    res.meals[0, "snack"] = [{"dish": "roasted_peanuts", "role": "snack", "q": 2}]
    assert any("allergy" in e for e in pl.verify(cat, r, res.meals))
    res.meals[1, "lunch"] = []
    assert any("empty" in e for e in pl.verify(cat, r, res.meals))


def test_unpriced_dish_never_claims_to_fit_a_strict_budget(cat):
    cat.ingredients["paneer"].price = None
    res = ok(cat, request_for(budget_per_day=120, strict_budget=True, taste={d.id: 3.0 for d in cat.dishes.values() if "paneer" in d.grams}))
    assert not any("paneer" in cat.dishes[i["dish"]].grams for it in res.meals.values() for i in it)


def test_pantry_and_taste_change_the_plan(cat):
    has = lambda res, g: sum(g in cat.dishes[i["dish"]].grams for it in res.meals.values() for i in it)  # noqa: E731
    base = ok(cat, request_for())
    assert has(ok(cat, request_for(pantry={"spinach": 1000.0})), "spinach") >= has(base, "spinach")
    liked = {d.id: (3.0 if "rajma" in d.grams else -1.0) for d in cat.dishes.values()}
    assert has(ok(cat, request_for(taste=liked)), "rajma") > has(base, "rajma")


def test_bigger_and_smaller_people(cat):
    for p, diet in ((profile(weight_kg=95, height_cm=185, activity="heavy"), "nonveg"), (profile(sex="female", weight_kg=62, height_cm=150, goal="lose"), "vegetarian")):
        ok(cat, pl.Request(targets=targets(p, assess(p), energy(p)), diet=diet))


def test_only_the_exact_meal_that_was_eaten_may_break_a_new_allergy(cat):
    ate = {(8, "dinner"): [{"dish": "chole", "role": "main", "q": 3}, {"dish": "roti", "role": "staple", "q": 3}]}  # in the second week
    r = request_for(days=14, allergies=["wheat"], locks=ate, eaten=ate)
    res = ok(cat, r, 1.5)
    assert pl.same_meal(res.meals[8, "dinner"], ate[8, "dinner"])
    assert all(pl.is_safe(cat.dishes[i["dish"]], r) for k, it in res.meals.items() if k not in ate for i in it)
    allergy = lambda req, meals: any("allergy" in e for e in pl.verify(cat, req, meals))  # noqa: E731
    base = {**r.__dict__, "locks": {}}
    turned = {**res.meals, (8, "dinner"): res.meals[8, "dinner"][::-1]}  # the solver may list the same dishes in another order
    assert not allergy(pl.Request(**base), res.meals) and not allergy(pl.Request(**base), turned)
    assert allergy(pl.Request(**{**base, "eaten": {}}), res.meals)  # locked or planned, but not eaten
    roti = {"dish": "roti", "role": "staple", "q": 2}
    assert allergy(pl.Request(**base), {**res.meals, (8, "dinner"): [ate[8, "dinner"][0], roti]})  # not what was eaten
    assert allergy(pl.Request(**base), {**res.meals, (8, "lunch"): [*res.meals[8, "lunch"], roti]})  # the same dish in another meal


def kcal(cat, meals, day, slots=pl.SLOTS):
    return pl.totals(cat, [i for s in slots for i in meals.get((day, s), [])])["nutrition"]["kcal"]


@pytest.mark.parametrize("new", [dict(goal="gain"), dict(activity="heavy"), dict(goal="lose", activity="sedentary", weight_kg=95)])
def test_new_calorie_needs_do_not_judge_what_was_already_eaten(cat, new):
    old = ok(cat, request_for(profile(activity="light"), days=3), 1.5).meals
    ate = {k: m for k, m in old.items() if k[0] == 0 or (k[0] == 1 and k[1] != "dinner")}  # one full day, and the next up to dinner
    r = request_for(profile(**new), days=3, locks=ate, settled=ate)
    res = ok(cat, r, 1.5)
    assert all(pl.same_meal(res.meals[k], m) for k, m in ate.items())
    assert 0.89 * r.targets["kcal"] <= kcal(cat, res.meals, 2) <= max(1.13 * r.targets["kcal"], r.targets["kcal_floor"] + 101)
    dinner, total = kcal(cat, res.meals, 1, ["dinner"]), kcal(cat, res.meals, 1)
    lo, hi = pl.day_range(r, total - dinner, {"breakfast", "lunch", "snack"})
    assert lo - 1 <= total <= hi + 1 and dinner > 250


def test_day_range_only_gives_way_for_settled_meals(cat):
    r = request_for()
    lo, hi = pl.day_range(r, 0, set())
    t = r.targets
    assert lo == max(t["kcal_floor"], 0.9 * t["kcal"]) and hi == max(1.12 * t["kcal"], t["kcal_floor"] + 100)
    for share in (0.45, 0.6, 0.7):  # an ordinary day before dinner keeps the full range
        assert pl.day_range(r, share * t["kcal"], {"breakfast", "lunch", "snack"})[0] == lo
    assert pl.day_range(r, 100, {"breakfast", "lunch", "snack"})[0] < lo  # hardly ate: dinner need not hold a whole day


def test_calorie_floor_still_guards_everything_left_to_cook(cat):
    r = request_for(days=2)
    m = ok(cat, r, 1.5).meals
    low = lambda req, meals: any("safe minimum" in e for e in pl.verify(cat, req, meals))  # noqa: E731
    tiny = {**m, (1, "dinner"): [{"dish": "roti", "role": "staple", "q": 1}], (1, "lunch"): [{"dish": "roti", "role": "staple", "q": 1}]}
    base = r.__dict__
    assert low(r, tiny)
    assert low(pl.Request(**{**base, "settled": {k: v for k, v in tiny.items() if k in ((1, "breakfast"), (1, "snack"), (1, "lunch"))}}), tiny)
    assert low(pl.Request(**{**base, "settled": m}), tiny)  # settled, but not the same meals
    assert not low(pl.Request(**{**base, "settled": {k: v for k, v in tiny.items() if k[0] == 1}}), tiny)  # the whole day is over


def test_meals_someone_locked_still_have_to_fit_new_needs(cat):
    old = ok(cat, request_for(days=2), 1.5).meals
    c = pl.make_plan(cat, request_for(profile(activity="heavy"), days=2, locks={k: m for k, m in old.items() if k[0] == 0}), 1.5).conflict
    assert c["requirements"] == ["locks"] and "locked" in c["message"]


def test_a_clash_does_not_blame_locks_nobody_made(cat):
    old = ok(cat, request_for(days=2), 1.5).meals
    ate = {k: m for k, m in old.items() if k[0] == 0}
    c = pl.make_plan(cat, request_for(days=2, locks=ate, settled=ate, budget_per_day=20, strict_budget=True), 1.5).conflict
    assert "locked" not in c["message"] and not any(t["change"] == "locks" for t in c["suggestions"])


def test_soaking_and_fermenting_start_in_time(cat):
    for clock in (6.0, 12.0, -10.0):  # early today, noon today, and the afternoon before the plan starts
        r = request_for(days=3, clock=clock)
        res = pl.make_plan(cat, r, 2.5)
        assert res.status == "ok"
        for (day, slot), items in res.meals.items():
            for i in items:
                assert pl.in_time(cat.dishes[i["dish"]], r, day, slot), (clock, day, slot, i["dish"])


def test_latest_time_to_start_never_needs_getting_up_at_night(cat):
    for d in cat.dishes.values():
        for slot in pl.SLOTS:
            h = pl.start_by(d, slot)
            if d.ahead:
                assert (h >= 7 or h <= -2) and h + d.ahead + d.minutes / 60 <= pl.SLOT_HOUR[slot] + 1e-6
    assert pl.start_by(cat.dishes["rajma_masala"], "lunch") == -2 and pl.start_by(cat.dishes["rajma_masala"], "dinner") > 7


@pytest.mark.parametrize("more", [{}, {"no_onion_garlic": True}])
@pytest.mark.parametrize("days", [3, 7])
def test_no_root_vegetables_gives_a_real_plan(cat, days, more):
    bare = cat.rootless()
    r = request_for(days=days, diet="vegetarian", no_root=True, **more)
    res = pl.make_plan(bare, r, 4)
    assert res.status == "ok", res.conflict or res.message
    assert pl.verify(bare, r, res.meals) == []
    assert len({i["dish"] for m in res.meals.values() for i in m}) >= 3 * days ** 0.5


@pytest.mark.parametrize("days,diet,more", [(3, "vegan", {}), (7, "vegan", {}), (3, "vegan", {"no_root": True}), (7, "vegan", {"no_root": True}),
                                            (7, "vegan", {"no_onion_garlic": True}), (7, "vegetarian", {}), (7, "nonveg", {})])
def test_no_chilli_gives_a_real_plan(cat, days, diet, more):
    soft = (cat.rootless() if more.get("no_root") else cat).mild()
    r = request_for(days=days, diet=diet, max_spice=0, **more)
    res = pl.make_plan(soft, r, 4)
    assert res.status == "ok", res.conflict or res.message
    assert pl.verify(soft, r, res.meals) == []
    used = {i["dish"] for m in res.meals.values() for i in m}
    assert not any({"green_chilli", "chilli_powder"} & soft.dishes[k].grams.keys() for k in used)
