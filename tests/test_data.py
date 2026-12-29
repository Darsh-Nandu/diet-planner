import json
import shutil
from datetime import date

import numpy as np
import pytest

from app import prices
from app.catalogue import Catalogue, CatalogueError, diet_allows
from app.taste import TasteModel, popularity_scores


def seed_copy(tmp_path):
    shutil.copytree("data/seed", tmp_path / "seed")
    return tmp_path / "seed"


def test_all_seed_rows_load(cat):
    assert cat.quarantined == [] and len(cat.dishes) >= 170


def test_everything_with_wheat_also_lists_gluten(cat):
    for i in cat.ingredients.values():
        assert "wheat" not in i.contains or "gluten" in i.contains, i.key
        assert "wheat" not in i.may or "gluten" in i.contains | i.may, i.key


def test_diet_class_and_allergens_come_from_ingredients(cat):
    assert cat.dishes["chicken_curry"].diet == "nonveg" and cat.dishes["egg_curry"].diet == "eggetarian"
    assert cat.dishes["palak_paneer"].allergen_status("milk") == "contains"
    assert cat.dishes["fish_curry_mustard"].allergen_status("mustard") == "contains"
    # Shop-bought spice mixes can hide anything: unknown, never "no known source".
    assert cat.dishes["rajma_masala"].allergen_status("sesame") == "unknown"
    assert not diet_allows("vegan", "vegetarian") and diet_allows("nonveg", "vegan")


def test_every_ingredient_with_a_telling_name_has_its_allergen(cat):
    want = {"milk": ["milk", "curd", "paneer", "ghee", "butter", "cream"], "wheat": ["atta", "maida", "suji", "dalia", "vermicelli", "bread_wheat", "pav"],
            "chickpea": ["besan", "chana_dal", "chickpeas", "kala_chana"], "tree_nut": ["cashew", "almond", "walnut"], "peanut": ["peanuts"],
            "soy": ["soya_chunks", "tofu"], "egg": ["egg"], "fish": ["fish", "mackerel"], "crustacean": ["prawns"], "sesame": ["sesame"],
            "mustard": ["mustard_seed", "mustard_oil", "sarson_leaves"], "buckwheat": ["kuttu"]}
    for a, ks in want.items():
        for k in ks:
            assert a in cat.ingredients[k].contains, (a, k)
    assert "wheat" in cat.ingredients["hing"].may


def test_bad_rows_are_quarantined_not_guessed(tmp_path):
    s = seed_copy(tmp_path)
    t = (s / "dishes.txt").read_text()
    t += "bad1|Bad|main|all|1|5|10|0|unobtainium:50|x\nbad2|Bad|main|all|1|5|10|0|rice:-5|x\nbad3|short\nroti|Dup|staple|all|1|5|9|0|atta:60|x\nbad4|Bad|main|all|1|50|10|0|rice:50|x\n"
    (s / "dishes.txt").write_text(t)
    c = Catalogue(s)
    assert {q["key"] for q in c.quarantined} == {"bad1", "bad2", "bad3", "roti", "bad4"} and c.dishes["roti"].name == "Roti"


def test_corrupt_nutrients_quarantine_ingredient_and_its_dishes(tmp_path):
    s = seed_copy(tmp_path)
    u = json.loads((s / "usda_subset.json").read_text())
    u["169761"]["kcal"] = 36400  # unit mistake: maida
    u["169717"]["kcal"] = None  # missing: sabudana
    (s / "usda_subset.json").write_text(json.dumps(u))
    c = Catalogue(s)
    assert {"maida", "sabudana", "sabudana_khichdi"} <= {q["key"] for q in c.quarantined} and "sabudana_khichdi" not in c.dishes


def test_truncated_catalogue_refuses_to_start(tmp_path):
    s = seed_copy(tmp_path)
    (s / "dishes.txt").write_text("\n".join((s / "dishes.txt").read_text().splitlines()[:20]))
    with pytest.raises(CatalogueError):
        Catalogue(s)


def test_missing_nutrient_is_unknown_and_missing_price_is_reported(cat):
    cat.ingredients["rice"].per100["iron_mg"] = None
    d = cat.dishes["rice_plain"]
    cat._derive(d)
    assert d.nut["iron_mg"] is None
    cat.ingredients["rice"].price = None
    assert cat.dish_cost(d)[3] == ["rice"]


def test_price_feed_checks(cat, tmp_path):
    f, out = tmp_path / "p.csv", tmp_path / "prices.json"
    day = date(2026, 12, 28)
    f.write_text("key,price_kg,date,source\nonion,42,2026-12-27,test\ntomato,3500,2026-12-27,test\npotato,x,2026-12-27,test\nrice,48,2027-05-01,t\n")
    r = prices.update(str(f), cat, day, out)
    assert not r["applied"] and not out.exists()  # mostly bad: old prices stay
    f.write_text("key,price_kg,date,source\nonion,42,2026-12-27,t\ntomato,30,2026-12-27,t\nrice,48,2026-10-01,t\npepper,88,2026-12-27,per 100 g\n")
    r = prices.update(str(f), cat, day, out)
    assert r["applied"] and r["accepted"] == 3 and "pepper" in r["rejected"][0]
    info = prices.apply_snapshot(cat, out, day)
    assert cat.ingredients["onion"].price == 42 and "rice" in info["stale"]
    f.write_text("")
    assert not prices.update(str(f), cat, day, out)["applied"] and json.loads(out.read_text())["onion"]
    out.write_text("{broken")
    assert "error" in prices.apply_snapshot(cat, out, day)


def test_taste_learns_generalises_and_never_returns_nan(cat):
    t = TasteModel(cat)
    assert t.degraded is None
    e = [dict(dish_id=d, kind=k, reason=None, age_days=1) for d, k in (("palak_paneer", "like"), ("matar_paneer", "like"), ("fish_tawa", "dislike"))]
    s = t.scores(e)
    assert s["shahi_paneer"] > s["fish_curry_mustard"] and s["fish_tawa"] < -2 and np.isfinite(list(s.values())).all()
    assert t.learned(e)[0]["topic"] == "paneer dishes"
    assert set(t.scores([]).values()) == {0.0}
    # "too costly" is not a taste signal, unknown dishes are ignored, a changed mind wins
    assert t.scores([dict(dish_id="palak_paneer", kind="swap_out", reason="too_costly", age_days=0)])["palak_paneer"] == 0
    assert t.scores([dict(dish_id="gone", kind="like", reason=None, age_days=0)])["roti"] == 0
    assert t.scores([dict(dish_id="chole", kind="dislike", reason=None, age_days=9), dict(dish_id="chole", kind="like", reason=None, age_days=1)])["chole"] > 0


def test_taste_model_file_missing_or_mismatched_falls_back(cat, tmp_path):
    assert TasteModel(cat, tmp_path / "none.npz").degraded
    cat.dishes["roti"].name = "Changed"
    t = TasteModel(cat)
    assert "do not match" in t.degraded
    assert t.scores([dict(dish_id="palak_paneer", kind="like", reason=None, age_days=1)])["matar_paneer"] > 0


def test_popularity_needs_enough_people():
    assert popularity_scores([("roti", 5, 0)]) == {}
    s = popularity_scores([("a", 90, 10), ("b", 40, 60), ("c", 3, 0)])
    assert s["a"] > 0 > s["b"] and "c" not in s


def test_dishes_for_people_who_eat_no_roots(cat):
    bare = cat.rootless()
    assert set(bare.dishes) == set(cat.dishes)
    changed = [k for k in cat.dishes if set(cat.dishes[k].grams) != set(bare.dishes[k].grams)]
    assert changed
    for k in changed:
        assert set(cat.dishes[k].grams) - set(bare.dishes[k].grams) <= {"ginger", "carrot"} and "root" not in bare.dishes[k].tags
    for k, d in bare.dishes.items():  # a dish made with potato, onion or garlic is still one, and is never quietly altered
        if {"potato", "onion", "garlic", "radish", "beetroot", "sweet_potato"} & set(cat.dishes[k].grams):
            assert "root" in d.tags and d.grams == cat.dishes[k].grams
    assert "ginger" in cat.dishes["moong_dal_plain"].grams or any("ginger" in cat.dishes[k].grams for k in changed)  # the shared list is untouched


def test_every_dish_that_says_soak_or_ferment_has_a_time(cat):
    for d in cat.dishes.values():
        said = d.method.lower()
        if any(w in said for w in ("overnight", "ferment", "soaked", "soak ")) and "soya_chunks" not in d.grams:  # those soak for minutes, inside the cooking time
            assert d.ahead, f"{d.id}: {d.method}"


def test_a_dish_marked_no_chilli_has_none(cat, tmp_path):
    mild = [d for d in cat.dishes.values() if d.spice == 0]
    assert len(mild) > 50 and not [d.id for d in mild if "chilli" in " ".join(d.grams) + d.method.lower() or d.unknown_allergens]
    f = seed_copy(tmp_path) / "dishes.txt"
    f.write_text(f.read_text(encoding="utf-8").replace("|0|rice:45,moong_dal:35,ghee:6,carrot:25,peas:20,@J0|", "|0|rice:45,moong_dal:35,ghee:6,carrot:25,peas:20,@J|"), encoding="utf-8")
    assert "khichdi" not in Catalogue(f.parent).dishes  # a wrong label keeps the dish out instead of misleading someone


def test_no_chilli_cooks_mild_dishes_without_it(cat):
    before = {k: (d.spice, dict(d.grams), d.method) for k, d in cat.dishes.items()}
    for base in (cat, cat.rootless()):
        soft = base.mild()
        assert set(soft.dishes) == set(cat.dishes)
        for k, d in soft.dishes.items():
            old = base.dishes[k]
            if d.spice == 0:
                assert not {"green_chilli", "chilli_powder"} & d.grams.keys() and not d.unknown_allergens
                assert set(old.grams) - set(d.grams) <= {"green_chilli", "chilli_powder"} and old.spice <= 1
                assert "chilli" not in d.method.lower() or d.method.endswith("Leave out the chilli.")
            else:  # medium, hot, or with a ready mix that can hide chilli: never quietly altered
                assert d is old and (d.spice > 1 or d.unknown_allergens)
        assert soft.dishes["dal_tadka"].spice == 0 and soft.dishes["rajma_masala"].spice == 1
        assert soft.dish_cost(soft.dishes["dal_tadka"])[1] < base.dish_cost(base.dishes["dal_tadka"])[1]
    assert before == {k: (d.spice, dict(d.grams), d.method) for k, d in cat.dishes.items()}  # the shared list is untouched
