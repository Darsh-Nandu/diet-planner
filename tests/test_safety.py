from datetime import date, timedelta

import numpy as np
import pytest
from conftest import ANSWERS, BASE, profile
from pydantic import ValidationError

from app.safety import assess, avoided_allergens
from app.schemas import Profile
from app.targets import FLOOR, adapt, energy, forecast, targets

TODAY = date(2026, 12, 28)
OK = {"confirmed": True, "approved_on": "2026-12-01"}


def loss(**k):
    return assess(profile(**{**dict(goal="lose", weight_kg=85), **k}), TODAY)


def test_healthy_adult_can_lose_weight():
    d = loss()
    assert d.can_plan and d.goal == "lose"


@pytest.mark.parametrize("change,code", [
    (dict(pregnant="unknown", sex="female"), "loss_unanswered"), (dict(eating_disorder_history="unknown"), "loss_unanswered"),
    (dict(weight_kg=60), "loss_healthy_bmi"), (dict(weight_kg=52), "loss_underweight"), (dict(goal_weight_kg=50), "goal_too_low"),
    (dict(age=70), "loss_older"), (dict(conditions=["hypertension"], doctor=OK), "loss_not_approved"),
    (dict(sex="female", pregnant="yes", doctor={**OK, "covers_weight_loss": True}), "loss_pregnant"),
    (dict(sex="female", breastfeeding="yes", doctor={**OK, "covers_weight_loss": True}), "loss_breastfeeding"),
    (dict(eating_disorder_history="yes", doctor={**OK, "covers_weight_loss": True}), "loss_ed")])
def test_weight_loss_is_refused(change, code):
    d = loss(**change)
    assert d.goal != "lose" and code in [n.code for n in d.notices]


@pytest.mark.parametrize("change,code", [
    (dict(age=17), "under_18"), (dict(weight_kg=47), "very_low_bmi"), (dict(conditions=["diabetes"]), "doctor_approval"),
    (dict(conditions=["kidney_disease"], doctor=OK), "unsupported_condition"), (dict(medicines=["warfarin"], doctor=OK), "unsupported_medicine"),
    (dict(sex="female", pregnant="yes"), "doctor_approval"), (dict(conditions_answered=False), "health_unanswered"),
    (dict(allergies_answered=False), "allergies_unanswered"), (dict(unlisted_allergies=["kiwi"]), "unlisted_allergy")])
def test_no_plan_at_all(change, code):
    d = assess(profile(**change), TODAY)
    assert not d.can_plan and code in [b.code for b in d.blocks]


def test_a_condition_can_rule_out_an_allergen_nobody_ticked():
    assert avoided_allergens(profile()) == []
    assert avoided_allergens(profile(conditions=["coeliac"])) == ["gluten"]
    assert avoided_allergens(profile(conditions=["coeliac"], allergies=["milk", "gluten"])) == ["gluten", "milk"]
    assert avoided_allergens(profile(conditions=["diabetes"], allergies=["milk"])) == ["milk"]
    d = assess(profile(conditions=["coeliac"], doctor=OK), TODAY)
    assert d.can_plan and "coeliac_gluten" in [n.code for n in d.notices]
    assert not assess(profile(conditions=["coeliac"]), TODAY).can_plan  # the doctor's approval is still needed


def test_approval_expires_and_cannot_be_future_dated():
    for day in (TODAY - timedelta(days=200), TODAY + timedelta(days=1)):
        assert not assess(profile(conditions=["diabetes"], doctor={"confirmed": True, "approved_on": str(day)}), TODAY).can_plan
    assert assess(profile(conditions=["diabetes"], doctor=OK), TODAY).can_plan


@pytest.mark.parametrize("bad", [dict(height_cm=5.8), dict(height_cm=170, weight_kg=299, age=30, sex="female") | {"height_cm": 150}, dict(weight_kg=float("nan")),
                                 dict(age=-1), dict(extra=1), dict(goal="lose", goal_weight_kg=90), dict(rate_kg_week=2)])
def test_impossible_profiles_are_rejected(bad):
    with pytest.raises(ValidationError):
        Profile(**{**BASE, **bad})


def test_energy_matches_icmr_table():
    for sex, kg, act, want in [("male", 65, "sedentary", 2110), ("male", 65, "moderate", 2710), ("male", 65, "heavy", 3470),
                               ("female", 55, "sedentary", 1660), ("female", 55, "moderate", 2130), ("female", 55, "heavy", 2720)]:
        assert abs(energy(profile(sex=sex, weight_kg=kg, activity=act, age=25)).tdee / want - 1) < 0.01


def test_targets_never_go_under_the_floor():
    rng = np.random.default_rng(0)
    for _ in range(3000):
        try:
            p = Profile(**{**ANSWERS, "age": int(rng.integers(18, 95)), "sex": str(rng.choice(["male", "female"])), "height_cm": float(rng.uniform(135, 205)),
                           "weight_kg": float(rng.uniform(35, 200)), "activity": str(rng.choice(["sedentary", "light", "moderate", "heavy"])),
                           "goal": str(rng.choice(["lose", "gain", "maintain"])), "rate_kg_week": float(rng.uniform(.1, 1))})
        except ValidationError:
            continue
        d, e = assess(p, TODAY), energy(p)
        t = targets(p, d, e, int(rng.integers(-300, 301)), float(rng.uniform(.8, 1.5)))
        if d.goal == "lose":
            assert t["kcal"] >= min(max(e.bmr, FLOOR[p.sex]), e.tdee) - 1 and e.tdee - t["kcal"] <= 501
        else:
            assert t["kcal"] >= 0.84 * e.tdee  # a maintenance plan cannot be turned into a hidden diet
        assert t["protein_g"] <= 2.0 * p.weight_kg + 1 and np.isfinite(t["kcal"])


def test_weight_log_adaptation_is_slow_and_ignores_typos():
    p = profile(weight_kg=80)
    e = energy(p)
    assert not adapt(e, [(d, 80 - d * .1, None) for d in range(20)])[1]["used"]
    true = e.tdee * 1.15
    log, w = [], 80.0
    for d in range(70):
        w += (e.tdee - true) / 7700
        log.append((d, w + (0.5 if d % 2 else -0.5), e.tdee))
    a, i = adapt(e, log)
    assert i["used"] and e.tdee < a.tdee <= 1.25 * e.tdee and abs(a.tdee / true - 1) < 0.08
    b, j = adapt(e, [*log[:40], (40, 180.0, None), *log[41:]])
    assert j["rejected"] == 1 and abs(b.tdee - a.tdee) < 60
    assert adapt(e, [])[0] == e


def test_forecast_slows_down_over_time():
    f = forecast(profile(weight_kg=85), energy(profile(weight_kg=85)), energy(profile(weight_kg=85)).tdee - 500, 52)
    assert f[0]["mid"] == 85 and f[4]["mid"] - f[0]["mid"] < f[52]["mid"] - f[48]["mid"] < 0 and f[12]["low"] <= f[12]["mid"] <= f[12]["high"]


@pytest.mark.parametrize("goal,goal_weight,weight,then", [("lose", 75, 80, "lose"), ("lose", 75, 75, "maintain"), ("lose", 75, 72, "maintain"),
                                                          ("gain", 62, 58, "gain"), ("gain", 62, 62, "maintain")])
def test_reaching_the_goal_weight_stops_the_change(goal, goal_weight, weight, then):
    p = profile(goal=goal, goal_weight_kg=goal_weight, weight_kg=90 if goal == "lose" else 55).model_copy(update={"weight_kg": weight})
    d = assess(p)
    assert d.can_plan and d.goal == then
    assert ("goal_reached" in {n.code for n in d.notices}) == (then == "maintain")


def test_an_underweight_person_never_loses_weight_whatever_goal_they_set():
    for w in (52, 50):  # BMI 18.0 and 17.3
        d = assess(profile(goal="lose", goal_weight_kg=45, weight_kg=68).model_copy(update={"weight_kg": w}))
        assert d.goal != "lose"
