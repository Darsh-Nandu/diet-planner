"""Random people. Every result must be a verified plan or an explained conflict; no allergen may ever slip through."""
import numpy as np
import pytest
from conftest import ANSWERS

from app import planner as pl
from app.catalogue import ALLERGENS
from app.safety import assess
from app.schemas import Profile
from app.targets import energy, targets


@pytest.mark.parametrize("seed", range(14))
def test_random_people(cat, seed):
    g = np.random.default_rng(seed)
    sex = str(g.choice(["male", "female"]))
    p = Profile(**ANSWERS, age=int(g.integers(18, 80)), sex=sex, height_cm=float(g.uniform(150, 185)), weight_kg=float(g.uniform(52, 100)),
                activity=str(g.choice(["sedentary", "light", "moderate", "heavy"])), goal=str(g.choice(["lose", "maintain", "gain"])),
                diet=str(g.choice(["vegan", "vegetarian", "eggetarian", "nonveg"])),
                allergies=[str(a) for a in g.choice(ALLERGENS, int(g.integers(0, 3)), replace=False)], no_onion_garlic=bool(g.random() < .15),
                max_spice=int(g.integers(1, 4)))
    d = assess(p)
    if not d.can_plan:
        assert d.blocks
        return
    r = pl.Request(targets=targets(p, d, energy(p)), diet=p.diet, allergies=list(p.allergies), no_onion_garlic=p.no_onion_garlic, max_spice=p.max_spice,
                   budget_per_day=float(g.uniform(50, 200)), strict_budget=bool(g.random() < .5), variety=int(g.integers(1, 4)))
    res = pl.make_plan(cat, r, 2)
    if res.status == "conflict":
        assert res.conflict["requirements"] and res.conflict["message"]
        return
    assert res.status == "ok", res.message
    assert pl.verify(cat, r, res.meals) == []
    for it in res.meals.values():
        for i in it:
            for a in p.allergies:
                for k in cat.dishes[i["dish"]].grams:
                    ing = cat.ingredients[k]
                    assert a not in ing.contains | ing.may and "unknown_mix" not in ing.may
