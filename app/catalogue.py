"""Turns the seed files into validated dishes with nutrition, cost range, diet class and allergen status.

Rules that matter: a missing nutrient stays unknown (never 0), a missing price stays unknown (never Rs 0), and an
allergen is one of contains / may_contain / unknown / no_known_source. Bad rows are quarantined, not guessed.
"""
from __future__ import annotations

import copy
import csv
import glob
import json
import logging
import math
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

log = logging.getLogger("diet.catalogue")

NUTRIENTS = {  # our key -> USDA nutrient id
    "kcal": 1008, "protein_g": 1003, "fat_g": 1004, "carb_g": 1005, "fibre_g": 1079, "sugar_g": 2000,
    "satfat_g": 1258, "sodium_mg": 1093, "calcium_mg": 1087, "iron_mg": 1089, "zinc_mg": 1095,
    "potassium_mg": 1092, "magnesium_mg": 1090, "folate_ug": 1177, "b12_ug": 1178, "vitc_mg": 1162, "vita_ug": 1106,
}
# Not in USDA SR Legacy. Typical values for full-fat paneer (label-style estimate, low confidence); rest unknown.
MANUAL = {"paneer": {"kcal": 296, "protein_g": 18.3, "fat_g": 22.5, "carb_g": 4.5, "fibre_g": 0.0, "satfat_g": 14.0,
                     "sodium_mg": 20, "calcium_mg": 480}}
NEGLIGIBLE = {"hing", "tea_leaves"}  # used in trace amounts or strained out: counted as zero on purpose
ALLERGENS = ["milk", "egg", "wheat", "gluten", "peanut", "tree_nut", "soy", "fish", "crustacean", "sesame", "mustard",
             "chickpea", "legume", "buckwheat", "coconut", "sulphite"]
DIETS = ["vegan", "vegetarian", "eggetarian", "nonveg"]
_RANK = {"vegan": 0, "vegetarian": 1, "egg": 2, "eggetarian": 2, "nonveg": 3}
ROLES = {"staple", "main", "veg", "side", "onepot", "breakfast", "snack"}
PRICE_SPREAD = {"staple": .20, "pulse": .20, "dairy": .20, "fat": .20, "sweet": .20, "spice": .35, "nut": .30,
                "meat": .30, "veg": .40, "aromatic": .40, "fruit": .40}
PRICE_BOUNDS = (5.0, 6000.0)  # Rs/kg; anything outside is treated as a unit mistake
# For someone who eats no roots: up to this many grams a serving are simply not added. The dish is still the same dish without them.
ROOT_OPTIONAL = {"ginger": 5, "carrot": 35}
MACROS = {
    "@B": "onion:40,tomato:40,ginger:3,garlic:3,green_chilli:2,turmeric:0.5,chilli_powder:0.7,coriander_powder:1.5,cumin:1,salt:0.9",
    "@J": "cumin:1,turmeric:0.5,chilli_powder:0.6,coriander_powder:1.2,green_chilli:2,ginger:3,salt:0.8",
    "@S": "mustard_seed:1,curry_leaves:1,green_chilli:2,turmeric:0.3,salt:0.8",
    "@J0": "cumin:1,turmeric:0.5,coriander_powder:1.2,ginger:3,salt:0.8",  # @J and @S without chilli, for spice level 0
    "@S0": "mustard_seed:1,curry_leaves:1,turmeric:0.3,salt:0.8",
}
CHILLI = {"green_chilli", "chilli_powder"}


class CatalogueError(RuntimeError):
    pass


@dataclass
class Ingredient:
    key: str
    name: str
    cls: str
    diet: str
    edible: float
    proxy: str
    tags: set[str]
    contains: set[str]
    may: set[str]
    aliases: list[str]
    price: float | None
    per100: dict[str, float | None]


@dataclass
class Dish:
    id: str
    name: str
    roles: set[str]
    region: str
    serving: str
    active: int
    minutes: int
    spice: int
    grams: dict[str, float]
    method: str
    ahead: int = 0  # hours of soaking or fermenting before `minutes` start
    ahead_kind: str = ""
    diet: str = "vegan"
    tags: set[str] = field(default_factory=set)
    contains: set[str] = field(default_factory=set)
    may: set[str] = field(default_factory=set)
    unknown_allergens: bool = False
    nut: dict[str, float | None] = field(default_factory=dict)
    coverage: dict[str, float] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    def allergen_status(self, a: str) -> str:
        if a in self.contains:
            return "contains"
        if a in self.may:
            return "may_contain"
        return "unknown" if self.unknown_allergens else "no_known_source"


def load_usda(folder: str | Path) -> dict[int, dict[str, float]]:
    """Slim cache of the USDA rows we use; built once from the raw download."""
    import pandas as pd

    hits = glob.glob(str(folder) + "/**/food_nutrient.csv", recursive=True)
    if not hits:
        raise CatalogueError("USDA nutrient table not found")
    df = pd.read_csv(hits[0], usecols=["fdc_id", "nutrient_id", "amount"])
    inv = {v: k for k, v in NUTRIENTS.items()}
    df = df[df.nutrient_id.isin(inv)]
    out: dict[int, dict[str, float]] = {}
    for f, n, a in df.itertuples(index=False):
        out.setdefault(int(f), {})[inv[n]] = float(a)
    return out


def _check_per100(key: str, v: dict[str, float | None]) -> str | None:
    p, f, c, k = (v.get(x) for x in ("protein_g", "fat_g", "carb_g", "kcal"))
    if None in (p, f, c, k):
        return "missing energy or macronutrients"
    if any(x < 0 for x in v.values() if x is not None) or k > 905 or p + f + c > 105:
        return "values outside physical limits"
    est = 4 * p + 9 * f + 4 * c
    if est > 40 and not 0.6 < k / est < 1.35:
        return f"energy {k} does not fit macronutrients ({est:.0f})"
    return None


def parse_grams(text: str) -> dict[str, float]:
    out: dict[str, float] = {}
    for part in (p.strip() for p in text.split(",")):
        for item in MACROS[part].split(",") if part in MACROS else [part]:
            k, _, g = item.partition(":")
            g = float(g)
            if not (0 < g <= 500) or not math.isfinite(g):
                raise ValueError(f"bad amount for {k}: {g}")
            out[k] = out.get(k, 0.0) + g
    return out


class Catalogue:
    def __init__(self, seed: str | Path = "data/seed", nutrients: dict | None = None):
        self.seed = Path(seed)
        self.quarantined: list[dict] = []
        self.price_date = date(2026, 12, 28)
        cache = self.seed / "usda_subset.json"
        self.usda = nutrients if nutrients is not None else (
            {int(k): v for k, v in json.loads(cache.read_text()).items()} if cache.exists() else load_usda("data/raw/usda"))
        self.ingredients = self._ingredients()
        self.dishes = self._dishes()
        if len(self.dishes) < 50:
            raise CatalogueError(f"only {len(self.dishes)} usable dishes; refusing to start on a truncated catalogue")

    def _bad(self, kind, key, why):
        self.quarantined.append({"kind": kind, "key": key, "reason": why})
        log.warning("quarantined %s %s: %s", kind, key, why)

    def _ingredients(self) -> dict[str, Ingredient]:
        out = {}
        with open(self.seed / "ingredients.csv", newline="", encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                key = (r.get("key") or "").strip()
                try:
                    if not key or key in out:
                        raise ValueError("empty or duplicate key")
                    if key in NEGLIGIBLE:
                        per = dict.fromkeys(NUTRIENTS, 0.0)
                    elif key in MANUAL:
                        per = {n: MANUAL[key].get(n) for n in NUTRIENTS}
                    else:
                        src = self.usda.get(int(r["fdc_id"]))
                        if not src:
                            raise ValueError(f"no nutrient record {r['fdc_id']}")
                        per = {n: src.get(n) for n in NUTRIENTS}
                    if key not in NEGLIGIBLE and (why := _check_per100(key, per)):
                        raise ValueError(why)
                    if r["veg"] not in _RANK:
                        raise ValueError(f"diet class {r['veg']!r}")
                    edible = float(r["edible"])
                    if not 0.2 <= edible <= 1:
                        raise ValueError("edible fraction out of range")
                    al = [a for a in r["allergens"].split(";") if a]
                    known = set(ALLERGENS) | {"unknown_mix"}
                    if bad := {a.rstrip("?") for a in al} - known:
                        raise ValueError(f"unknown allergen label {bad}")
                    try:
                        price = float(r["price_kg"])
                        price = price if PRICE_BOUNDS[0] <= price <= PRICE_BOUNDS[1] else None
                    except (TypeError, ValueError):
                        price = None
                    if price is None:
                        log.warning("no usable price for %s", key)
                    out[key] = Ingredient(key, r["name"], r["class"], r["veg"], edible, r["proxy"],
                                          {t for t in r["tags"].split(";") if t}, {a for a in al if not a.endswith("?")},
                                          {a[:-1] for a in al if a.endswith("?")},
                                          [a for a in r["aliases"].split("|") if a], price, per)
                except (ValueError, KeyError, TypeError, AttributeError) as e:
                    self._bad("ingredient", key, str(e))
        return out

    def _dishes(self) -> dict[str, Dish]:
        out = {}
        for ln in (self.seed / "dishes.txt").read_text(encoding="utf-8").splitlines():
            if not ln.strip() or ln.startswith("#"):
                continue
            p = ln.split("|")
            key = p[0]
            try:
                if len(p) not in (10, 11):
                    raise ValueError(f"expected 10 or 11 fields, got {len(p)}")
                if key in out:
                    raise ValueError("duplicate id")
                d = Dish(key, p[1], set(p[2].split(",")), p[3], p[4], int(p[5]), int(p[6]), int(p[7]), parse_grams(p[8]), p[9])
                if len(p) == 11:
                    d.ahead_kind, _, hours = p[10].partition(":")
                    d.ahead = int(hours)
                    if d.ahead_kind not in ("soak", "ferment") or not 0 < d.ahead <= 24:
                        raise ValueError("bad soaking or fermenting time")
                if not d.roles <= ROLES or not 0 < d.active <= d.minutes <= 240 or not 0 <= d.spice <= 3 or not d.name:
                    raise ValueError("bad role, time or spice level")
                if miss := set(d.grams) - set(self.ingredients):
                    raise ValueError(f"unknown or quarantined ingredient {sorted(miss)}")
                if d.spice == 0 and (hot := {g for g in d.grams if g in CHILLI} | set(self._mixes(d))):
                    raise ValueError(f"marked as no chilli but has {sorted(hot)}")  # a ready mix can hide chilli
                self._derive(d)
                if not 5 <= d.nut["kcal"] <= 1200:
                    raise ValueError(f"implausible energy {d.nut['kcal']:.0f} kcal per serving")
                out[key] = d
            except (ValueError, KeyError, TypeError) as e:
                self._bad("dish", key, str(e))
        return out

    def rootless(self) -> Catalogue:
        """The same catalogue for someone who eats no roots. Ginger in the spices, and a little carrot among other vegetables, are left
        out and everything is worked out again. A dish built on a root, or on onion or garlic, keeps it and stays marked as a root dish."""
        c = copy.copy(self)
        c.dishes = {}
        for k, d in self.dishes.items():
            out = [g for g in d.grams if "root" in self.ingredients[g].tags]
            if out and all(d.grams[g] <= ROOT_OPTIONAL.get(g, 0) and g not in d.name.lower() for g in out):
                d = self._without(d, out, [g for g in out if g in d.method.lower()])
            c.dishes[k] = d
        return c

    def mild(self) -> Catalogue:
        """The same catalogue for someone who wants no chilli. Mild dishes are cooked without it and become spice 0. Medium and hot dishes
        need their chilli, and a ready spice mix can hide some, so those dishes stay as they are and keep their level."""
        c = copy.copy(self)
        c.dishes = {}
        for k, d in self.dishes.items():
            if d.spice == 1 and not self._mixes(d):
                d = self._without(d, [g for g in d.grams if g in CHILLI], ["chilli"] if "chilli" in d.method.lower() else [])
                d.spice = 0
            c.dishes[k] = d
        return c

    def _mixes(self, d: Dish) -> list[str]:
        return [g for g in d.grams if "unknown_mix" in self.ingredients[g].contains | self.ingredients[g].may]

    def _without(self, d: Dish, out: list[str], named: list[str]) -> Dish:
        """A copy of the dish without these ingredients, worked out again. `named` are the ones its method talks about."""
        d = copy.deepcopy(d)
        d.grams = {g: x for g, x in d.grams.items() if g not in out}
        d.warnings = []
        if named:
            d.method += f" Leave out the {' and '.join(named)}."
        self._derive(d)
        return d

    def _derive(self, d: Dish) -> None:
        ings = [(self.ingredients[k], g) for k, g in d.grams.items()]
        total = sum(g for _, g in ings)
        for n in NUTRIENTS:
            known = [(i.per100[n], g) for i, g in ings if i.per100[n] is not None]
            cov = sum(g for _, g in known) / total
            d.coverage[n] = round(cov, 3)
            # Under 90% of the dish's weight covered: we say "unknown" rather than under-report.
            d.nut[n] = sum(v * g / 100 for v, g in known) if cov >= 0.9 else None
        if d.nut["kcal"] is None or d.nut["protein_g"] is None:
            raise ValueError("energy or protein unknown")
        d.diet = max((i.diet for i, _ in ings), key=_RANK.__getitem__).replace("egg", "eggetarian")
        d.tags = set().union(*(i.tags for i, _ in ings))
        d.contains = set().union(*(i.contains for i, _ in ings))
        may = set().union(*(i.may for i, _ in ings)) - d.contains
        d.unknown_allergens = "unknown_mix" in may
        d.may = may - {"unknown_mix"}
        if px := [i.name for i, g in ings if i.proxy and g >= 10]:
            d.warnings.append("Nutrition for " + ", ".join(px) + " uses the closest available food record.")

    def dish_cost(self, d: Dish, overrides: dict[str, float] | None = None, free: set[str] = frozenset()):
        """(low, mid, high, missing) in rupees per serving. Missing prices are reported, never counted as zero."""
        lo = mid = hi = 0.0
        missing = []
        for k, g in d.grams.items():
            i = self.ingredients[k]
            if k in free:
                continue
            p, sp = (overrides[k], 0.05) if overrides and k in overrides else (i.price, PRICE_SPREAD.get(i.cls, .4))
            if p is None:
                missing.append(k)
                continue
            c = g / i.edible / 1000 * p
            lo, mid, hi = lo + c * (1 - sp), mid + c, hi + c * (1 + sp)
        return lo, mid, hi, missing


def diet_allows(user: str, dish: str) -> bool:
    return _RANK[dish] <= _RANK[user]
