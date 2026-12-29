"""Weekly plan as a CP-SAT problem, solved week by week for longer plans.

Hard: allergens, diet, exclusions, locks, calorie band, protein minimum, time, repeats, and budget only if "strict".
Soft: taste, exact calories and protein, fibre, sodium, saturated fat, calcium, iron, soft budget, pantry use.
Every plan, whatever produced it, must pass verify(), which recomputes everything without the solver.
"""
from __future__ import annotations

import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from ortools.sat.python import cp_model

from app.catalogue import Catalogue, Dish, diet_allows

log = logging.getLogger("diet.planner")
SLOTS = ("breakfast", "lunch", "dinner", "snack")
QTY = {"staple": (1, 6), "main": (2, 3), "veg": (2, 3), "side": (2, 2), "onepot": (2, 4), "breakfast": (2, 4),
       "snack": (2, 4)}  # half servings
ANY_STAPLE = {"roti", "ghee_roti", "rice_plain", "jeera_rice"}
UNLIMITED_NOUN = {"staple", "side"}
KCAL_BAND = (0.90, 1.12)
SHARE = {"breakfast": 0.16, "lunch": 0.37, "dinner": 0.37, "snack": 0.10}  # usual part of a day's calories, measured on our own plans
SLOT_HOUR = {"breakfast": 8, "lunch": 13, "snack": 17, "dinner": 20}  # about when each meal is eaten
LONG_AGO = -1e9
KEEP = {"staple": 7, "main": 22, "veg": 14, "side": 6, "onepot": 14, "breakfast": 14, "snack": 14}
WORKERS = int(os.getenv("SOLVER_WORKERS", "6"))
LABEL = {
    "budget": "your daily budget", "time": "your cooking-time limits", "variety": "the variety setting",
    "protein": "the minimum protein", "locks": "the meals you locked", "exclusions": "ingredients or dishes you excluded",
    "spice": "your spice limit", "no_onion_garlic": "no onion or garlic", "no_root": "no root vegetables",
}


LOOSEN = {
    "locks": "Unlock some of the meals you locked.", "exclusions": "Take some foods off the list you left out.",
    "spice": "Allow spicier food in your profile.", "no_onion_garlic": "Allow onion and garlic in your profile.",
    "no_root": "Allow root vegetables in your profile.",
}


@dataclass
class Request:
    targets: dict
    diet: str = "vegetarian"
    allergies: list[str] = field(default_factory=list)
    exclude_ingredients: set[str] = field(default_factory=set)
    exclude_dishes: set[str] = field(default_factory=set)
    no_onion_garlic: bool = False
    no_root: bool = False
    max_spice: int = 3
    regions: list[str] = field(default_factory=list)
    days: int = 7
    budget_per_day: float | None = None
    strict_budget: bool = False
    max_minutes: int = 60
    max_active: int = 50
    variety: int = 2
    snacks: bool = True
    taste: dict[str, float] = field(default_factory=dict)
    taste_weight: float = 1.0
    prices: dict[str, float] = field(default_factory=dict)
    pantry: dict[str, float | None] = field(default_factory=dict)
    locks: dict[tuple[int, str], list[dict]] = field(default_factory=dict)
    previous: dict[tuple[int, str], list[dict]] = field(default_factory=dict)
    recent: dict[str, int] = field(default_factory=dict)
    eaten: dict[tuple[int, str], list[dict]] = field(default_factory=dict)  # eaten or on a past day: a new allergy can't change it
    # Meals this request leaves as they are and nobody has to cook towards a new goal: eaten, on a past day, or on a day the edit does
    # not touch. New calorie and protein needs apply to the other meals only. Meals the user locked do not belong here.
    settled: dict[tuple[int, str], list[dict]] = field(default_factory=dict)
    clock: float = LONG_AGO  # the time now, in hours since the first day began. Negative when the plan starts later.


@dataclass
class Result:
    status: str  # ok | conflict | failed
    meals: dict[tuple[int, str], list[dict]] = field(default_factory=dict)
    quality: str = ""
    conflict: dict | None = None
    seconds: float = 0.0
    message: str = ""


def is_safe(d: Dish, r: Request) -> bool:
    """Never relaxed. Unknown allergen data counts as unsafe for anyone with an allergy."""
    return diet_allows(r.diet, d.diet) and all(d.allergen_status(a) == "no_known_source" for a in r.allergies)


def passes(d: Dish, r: Request, skip: frozenset = frozenset()) -> bool:
    if not is_safe(d, r):
        return False
    if "exclusions" not in skip and (d.id in r.exclude_dishes or r.exclude_ingredients & d.grams.keys()):
        return False
    if "spice" not in skip and d.spice > r.max_spice:
        return False
    if "no_onion_garlic" not in skip and r.no_onion_garlic and "onion_garlic" in d.tags:
        return False
    if "no_root" not in skip and r.no_root and "root" in d.tags:
        return False
    return "time" in skip or (d.minutes <= r.max_minutes and d.active <= r.max_active)


def start_by(d: Dish, slot: str) -> float:
    """The latest hour to start soaking or fermenting, counted from midnight of the day it is eaten. Nobody has to get up for it: if that
    is before 7 in the morning it means the evening before, by 10 at the latest."""
    h = SLOT_HOUR[slot] - d.minutes / 60 - d.ahead
    return h if h >= 7 else min(h, -2.0)


def in_time(d: Dish, r: Request, day: int, slot: str) -> bool:
    return not d.ahead or r.clock - 24 * day <= start_by(d, slot)


def same_meal(a: list[dict] | None, b: list[dict] | None) -> bool:
    """The same dishes and portions. The solver may list them in another order."""
    return a is not None and b is not None and sorted((i["dish"], i["role"], i["q"]) for i in a) == sorted((i["dish"], i["role"], i["q"]) for i in b)


def settled_slots(r: Request, meals: dict, day: int) -> set[str]:
    """Slots whose meal is exactly the settled one. A changed meal is open again."""
    return {s for s in SLOTS if same_meal(r.settled.get((day, s)), meals.get((day, s)))}


def _open_share(r: Request, settled: set[str]) -> float:
    use = {s: v for s, v in SHARE.items() if s != "snack" or r.snacks}
    return sum(v for s, v in use.items() if s not in settled) / sum(use.values())


def _reach(goal: float, had: float, share: float, most: float = 1.4) -> float:
    """The part of a day's goal that is asked of the open meals: all that is missing, but at most 1.4 times their usual share."""
    return had + min(goal - had, most * share * goal)


def day_range(r: Request, had: float, settled: set[str], low: float = KCAL_BAND[0], high: float = KCAL_BAND[1]) -> tuple[float, float]:
    """Calories allowed for a whole day of which `had` is settled. With nothing settled this is the plain range."""
    t, share = r.targets, _open_share(r, settled)
    lo, hi = max(t["kcal_floor"], low * t["kcal"]), max(high * t["kcal"], t["kcal_floor"] + 100)
    return _reach(lo, had, share), had + max(hi - had, 0.9 * share * hi)


class _Model:
    def __init__(self, cat: Catalogue, r: Request, skip: frozenset = frozenset(), prune: bool = False):
        self.cat, self.r, self.m = cat, r, cp_model.CpModel()
        self.x: dict[tuple, cp_model.IntVar] = {}
        self.q: dict[tuple, cp_model.IntVar] = {}
        self.empty: list[str] = []
        m = self.m
        locks = {} if "locks" in skip else r.locks
        pool = [d for d in cat.dishes.values() if passes(d, r, skip)]
        by_role = {role: [d for d in pool if role in d.roles] for role in QTY}
        self.cost_missing = {d.id for d in cat.dishes.values() if cat.dish_cost(d, r.prices, set(r.pantry))[3]}
        if r.budget_per_day and r.strict_budget:  # an unpriced dish can never be claimed to fit a strict budget
            by_role = {k: [d for d in v if d.id not in self.cost_missing] for k, v in by_role.items()}
        self.scale = 1000 if r.pantry else 100  # small numbers solve faster; pantry grams need the finer unit
        self.pool = {k: len(v) for k, v in by_role.items()}
        if prune:
            by_role = {k: self._shortlist(k, v) for k, v in by_role.items()}
        slots = [s for s in SLOTS if s != "snack" or r.snacks]
        for day in range(r.days):
            for s in slots:
                roles = {"breakfast": ["breakfast"], "snack": ["snack"]}.get(s, ["main", "onepot", "staple", "veg", "side"])
                lock = {(i["dish"], i["role"]): i["q"] for i in locks.get((day, s), [])}
                for role in roles:
                    lo, hi = QTY[role]
                    had = {i["dish"] for i in r.previous.get((day, s), [])}  # already planned here, so it may be soaking by now
                    cands = {d.id: d for d in by_role[role] if d.id in had or in_time(d, r, day, s)} or \
                        {d.id: d for d in pool if role in d.roles and in_time(d, r, day, s)} or {d.id: d for d in by_role[role]}
                    for did, ro in lock:
                        if ro == role:
                            cands[did] = cat.dishes[did]
                    for did in cands:
                        k = (day, s, role, did)
                        self.x[k] = x = m.new_bool_var("")
                        self.q[k] = q = m.new_int_var(0, hi, "")
                        m.add(q <= hi * x)
                        m.add(q >= lo * x)
                        if lock:
                            m.add(x == int((did, role) in lock))
                            if (did, role) in lock:
                                m.add(q == lock[did, role])
                if not lock:
                    self._structure(day, s, by_role)
        self._limits(locks, skip)

    def _shortlist(self, role, ds):
        """Best-liked dishes plus the cheapest, the most protein-dense and those using food at home."""
        n = KEEP[role]
        if len(ds) <= n:
            return ds
        r, cat = self.r, self.cat
        cost = {d.id: cat.dish_cost(d, r.prices, set(r.pantry))[1] for d in ds}
        want = sorted(ds, key=lambda d: (-r.taste.get(d.id, 0) + 0.5 * r.recent.get(d.id, 0) +
                                         (0.8 if r.regions and d.region not in (*r.regions, "all") else 0), cost[d.id]))
        keep = {d.id: d for d in want[: n // 2]}
        ranked = (sorted(ds, key=lambda d: cost[d.id] / d.nut["kcal"]), sorted(ds, key=lambda d: -d.nut["protein_g"] / d.nut["kcal"]),
                  sorted(ds, key=lambda d: -sum(g for k, g in d.grams.items() if k in r.pantry)) if r.pantry else want)
        for i in range(len(ds)):
            for lst in ranked:
                if len(keep) < n:
                    keep.setdefault(lst[i].id, lst[i])
        for it in r.previous.values():
            keep |= {i["dish"]: cat.dishes[i["dish"]] for i in it if i["role"] == role and any(d.id == i["dish"] for d in ds)}
        return list(keep.values())

    def sel(self, day, s, role):
        return [v for (a, b, c, _), v in self.x.items() if (a, b, c) == (day, s, role)]

    def _structure(self, day, s, by_role):
        m = self.m
        if s in ("breakfast", "snack"):
            xs = self.sel(day, s, s)
            if not xs:
                self.empty.append(s)
                m.add_bool_or([])
                return
            m.add(sum(xs) >= 1)
            m.add(sum(xs) <= (1 if s == "breakfast" else 2))
            return
        main, one, st, veg, side = (self.sel(day, s, x) for x in ("main", "onepot", "staple", "veg", "side"))
        if not one and not (main and st):
            self.empty.append(s)
        m.add(sum(main) + sum(one) == 1)
        m.add(sum(st) == sum(main))
        m.add(sum(veg) <= sum(main))
        m.add(sum(side) <= 1)
        mains = [(self.cat.dishes[k[3]].region, v) for k, v in self.x.items() if k[:3] == (day, s, "main")]
        for d in by_role["staple"]:  # keep regional breads and rice with matching or neutral dishes
            if d.id not in ANY_STAPLE:
                clash = [v for region, v in mains if region not in (d.region, "all")]
                if clash:
                    m.add(sum(clash) + self.x[day, s, "staple", d.id] <= 1)

    def _limits(self, locks, skip):
        m, r, cat, t = self.m, self.r, self.cat, self.r.targets
        half = lambda d, n, scale: round((cat.dishes[d].nut[n] or 0) * scale / 2)  # noqa: E731
        self.day_kcal, self.day_prot, self.day_set = [], [], []
        had_prot = open_days = 0.0
        for day in range(r.days):
            settled = settled_slots(r, locks, day)
            had = totals(cat, [i for s in settled for i in locks[day, s]])["nutrition"]
            self.day_set.append((had["kcal"], settled))
            had_prot += had["protein_g"]
            open_days += _open_share(r, settled)
            lo, hi = day_range(r, had["kcal"], settled)
            mine = [(k, q) for k, q in self.q.items() if k[0] == day]
            kcal = sum(half(k[3], "kcal", 10) * q for k, q in mine)
            prot = sum(half(k[3], "protein_g", 10) * q for k, q in mine)
            self.day_kcal.append(kcal)
            self.day_prot.append(prot)
            m.add(kcal >= round(10 * lo) - 10 * bool(settled))  # 1 kcal of room: settled meals are summed before rounding
            m.add(kcal <= round(10 * hi) + 10 * bool(settled))
            seen: dict[str, list] = {}
            for (a, _, role, did), v in self.x.items():
                if a == day and role != "staple":
                    seen.setdefault(did, []).append(v)
            for did, vs in seen.items():
                n_locked = sum(i["dish"] == did for (a, _), it in locks.items() if a == day for i in it)
                if len(vs) > 1:
                    m.add(sum(vs) <= max(1, n_locked))
            if "time" not in skip:
                for s in ("lunch", "dinner"):
                    if (day, s) not in locks:
                        act = [cat.dishes[k[3]].active * v for k, v in self.x.items() if k[:2] == (day, s)]
                        if act:
                            m.add(sum(act) <= r.max_active)
        if "protein" not in skip:
            goal = t["protein_floor_g"] * r.days
            m.add(sum(self.day_prot) >= round(10 * (_reach(goal, had_prot, open_days / r.days, 1.1) if had_prot else goal)) - 10 * bool(had_prot))
        if "variety" not in skip:
            cap = {1: 4, 2: 2, 3: 1}[r.variety]
            count: dict[str, list] = {}
            for (_, _, role, did), v in self.x.items():
                if role not in UNLIMITED_NOUN:
                    count.setdefault(did, []).append(v)
            meals_of = {"breakfast": 1, "snack": 1, "veg": 1}
            tight = {}  # when few dishes suit someone, repeats are allowed rather than refusing to plan
            for role, per_day in meals_of.items():
                n = self.pool.get(role, 0)
                if n and n * cap < per_day * r.days + 2:
                    tight[role] = -(-(per_day * r.days) // n) + 1
            both = self.pool.get("main", 0) + self.pool.get("onepot", 0)
            if both and both * cap < 2 * r.days + 2:
                tight["main"] = tight["onepot"] = -(-(2 * r.days) // both) + 1
            self.tight = bool(tight)
            for did, vs in count.items():
                cap_d = max([cap, *(tight.get(x, 0) for x in cat.dishes[did].roles)])
                extra = 1 if "snack" in cat.dishes[did].roles else 0
                n_locked = sum(i["dish"] == did for it in locks.values() for i in it)
                m.add(sum(vs) <= max(cap_d + extra, n_locked))
        # Cost in thousandths of a rupee; pantry use is subtracted up to what is actually there.
        strict = bool(r.budget_per_day and r.strict_budget)
        mode = 2 if strict else 1
        gross = sum(round(cat.dish_cost(cat.dishes[k[3]], r.prices)[mode] * self.scale / 2) * q for k, q in self.q.items())
        saved = []
        for ing, grams in r.pantry.items():
            i = cat.ingredients.get(ing)
            price = r.prices.get(ing, i.price if i else None)
            if not i or not price:
                continue
            spread = 1 if mode == 1 or ing in r.prices else 1.2
            need = [(round(cat.dishes[k[3]].grams.get(ing, 0) * 5), q) for k, q in self.q.items() if ing in cat.dishes[k[3]].grams]
            if need:
                u = m.new_int_var(0, round(min(grams * i.edible if grams is not None else 1e5, 1e5) * 10), "")
                m.add(u <= sum(c * q for c, q in need))
                saved.append(max(1, int(price / i.edible / 10 * (0.8 if spread == 1 else 1))) * u)
        self.saved = sum(saved) if saved else 0
        self.cost = gross - self.saved
        if strict and "budget" not in skip:
            m.add(self.cost <= round(self.scale * r.budget_per_day * r.days))

    def objective(self):
        m, r, cat, t = self.m, self.r, self.cat, self.r.targets
        terms = []

        def over(expr, limit, weight, ub):
            v = m.new_int_var(0, ub, "")
            m.add(v >= expr - limit)
            terms.append(weight * v)

        for day in range(r.days):
            k = self.day_kcal[day]
            over(k, round(10 * t["kcal"] * 1.03), 8, 100_000)
            had, settled = self.day_set[day]
            over(-k, -round(10 * _reach(t["kcal"] * 0.97, had, _open_share(r, settled))), 8, 100_000)
            over(-self.day_prot[day], -round(10 * t["protein_g"]), 40, 10_000)
            mine = [(key, q) for key, q in self.q.items() if key[0] == day]
            day_sum = lambda n, sc: sum(round((cat.dishes[k[3]].nut[n] or 0) * sc / 2) * q for k, q in mine)  # noqa: E731
            over(-day_sum("fibre_g", 10), -10 * t["fibre_g"], 15, 10_000)
            over(day_sum("sodium_mg", 1), t["sodium_mg_max"], 1, 50_000)
            over(day_sum("satfat_g", 10), round(10 * t["satfat_g_max"]), 20, 10_000)
            for s in ("lunch", "dinner"):
                if (day, s) not in r.locks:
                    terms.append(1200 * (sum(self.sel(day, s, "main")) - sum(self.sel(day, s, "veg"))))
        week = lambda n, sc: sum(round((cat.dishes[k[3]].nut[n] or 0) * sc / 2) * q for k, q in self.q.items())  # noqa: E731
        mi = t["micronutrients"]
        over(-week("calcium_mg", 1), -mi["calcium_mg"]["goal"] * r.days, 1, 100_000)
        over(-week("iron_mg", 10), -10 * mi["iron_mg"]["goal"] * r.days, 10, 100_000)
        if r.budget_per_day:
            v = m.new_int_var(0, 10 ** 8, "")
            m.add(v >= self.cost - round(self.scale * r.budget_per_day * r.days))
            terms.append(1000 // self.scale * v)  # 1000 points per rupee over budget
        c = m.new_int_var(-(10 ** 7), 10 ** 7, "")
        m.add(c * (self.scale // 10) >= self.cost)
        terms.append(c)  # mild preference for cheaper plans: 10 points per rupee
        prev = {(d, s, i["role"], i["dish"]) for (d, s), it in r.previous.items() for i in it}
        for key, x in self.x.items():
            did = key[3]
            z = max(-3.0, min(3.0, r.taste.get(did, 0.0)))
            w = 1500 if key[2] in ("main", "onepot", "breakfast") else 700
            w = -round(w * r.taste_weight * z)
            if r.regions and cat.dishes[did].region not in (*r.regions, "all"):
                w += 900
            if key[2] not in UNLIMITED_NOUN:
                w += 700 * r.recent.get(did, 0)
            if did in self.cost_missing:
                w += 1500
            if key in prev:
                w -= 1200
            if w:
                terms.append(w * x)
        if r.pantry:
            p = m.new_int_var(0, 10 ** 8, "")
            m.add(p * 50 <= self.saved)
            terms.append(-p)  # 20 points per rupee saved by using food at home
        m.minimize(sum(terms))
        for key, x in self.x.items():
            if prev:
                m.add_hint(x, key in prev)

    def cheapest(self, limit: int, seconds: float):
        """Search for the cheapest week, stopping once `limit` is met or proven out of reach.
        Returns (fits: True, False or None if unproven, cost, solver)."""
        self.m.minimize(self.cost)
        sv = cp_model.CpSolver()
        sv.parameters.max_time_in_seconds = seconds
        sv.parameters.num_workers = WORKERS
        sv.parameters.random_seed = 7

        class Found(cp_model.CpSolverSolutionCallback):
            def on_solution_callback(self):
                if self.objective_value <= limit:
                    self.stop_search()

        sv.best_bound_callback = lambda b: sv.stop_search() if limit and b > limit else None
        st = sv.solve(self.m, Found())
        if st == cp_model.INFEASIBLE:
            return False, None, sv
        cost = sv.objective_value if st in (cp_model.OPTIMAL, cp_model.FEASIBLE) else None
        if cost is not None and cost <= limit:
            return True, cost, sv
        return (False if st == cp_model.OPTIMAL or sv.best_objective_bound > limit else None), cost, sv

    def solve(self, seconds: float, gap: float = 0.0, workers: int = WORKERS):
        sv = cp_model.CpSolver()
        sv.parameters.max_time_in_seconds = seconds
        sv.parameters.num_workers = workers
        sv.parameters.random_seed = 7
        sv.parameters.relative_gap_limit = gap
        return sv, sv.solve(self.m)

    def read(self, sv):
        out: dict[tuple[int, str], list[dict]] = {}
        for k, x in self.x.items():
            if sv.boolean_value(x):
                out.setdefault(k[:2], []).append({"dish": k[3], "role": k[2], "q": sv.value(self.q[k])})
        return out


def _limit(md: _Model, r: Request) -> int:
    return round(md.scale * r.budget_per_day * r.days)


def _feasible(cat, r, skip, seconds=4.0, workers=WORKERS) -> bool | None:
    """True, False (proven), or None when time ran out."""
    strict = bool(r.budget_per_day and r.strict_budget and "budget" not in skip)
    md = _Model(cat, r, frozenset(skip) | ({"budget"} if strict else frozenset()))
    if md.empty:
        return False
    if strict:
        return md.cheapest(_limit(md, r), seconds)[0]
    st = md.solve(seconds, workers=workers)[1]
    return True if st in (cp_model.OPTIMAL, cp_model.FEASIBLE) else False if st == cp_model.INFEASIBLE else None


def diagnose(cat: Catalogue, r: Request, proven: bool = True) -> dict:
    """Name a smallest set of clashing requirements by removing one at a time and re-solving, then price the fix.

    We do not use OR-Tools' own conflict list: release 9.15 can name a requirement that is not involved.
    """
    groups = [g for g, on in {
        "budget": r.budget_per_day and r.strict_budget, "time": True, "variety": True, "protein": True, "locks": r.locks,
        "exclusions": r.exclude_ingredients or r.exclude_dishes, "spice": r.max_spice < 3,
        "no_onion_garlic": r.no_onion_garlic, "no_root": r.no_root}.items() if on]
    if _feasible(cat, r, groups) is not True:
        return {"requirements": ["safety"], "message": "Your diet, allergies and calorie needs leave too few suitable dishes "
                "in our catalogue. We never relax these, so we cannot make a plan yet.", "suggestions": []}
    # First: which single change is enough on its own? Those are proven causes, and the most useful answer.
    strict = bool(r.budget_per_day and r.strict_budget)
    with ThreadPoolExecutor(1 if strict else 3) as ex:  # cost searches need every core; plain ones can share
        alone = list(ex.map(lambda g: _feasible(cat, r, {g}, 3.0, WORKERS if strict else max(1, WORKERS // 3)), groups))
    core = [g for g, f in zip(groups, alone) if f is True]
    single, sure = bool(core), True
    if not core:  # several must change together: remove one at a time, within a time budget
        skip: set[str] = set()
        end = time.monotonic() + 15
        for g in groups:
            f = _feasible(cat, r, skip | {g}, 2.0) if time.monotonic() < end else None
            if f is False:
                skip.add(g)
            elif f is None:
                sure = False
        core = [g for g in groups if g not in skip]
    tips = []
    if "budget" in core:
        md = _Model(cat, r, frozenset({"budget"}))
        if not md.empty:
            cost = md.cheapest(0, 4.0)[1]
            if cost is not None:
                need = max(int(-(-cost // (md.scale * r.days))) + 1, int(r.budget_per_day) + 1)
                tips.append({"change": "budget_per_day", "value": need,
                             "text": f"Raise the budget to about Rs {need} per person per day."})
    if "time" in core:
        for t in (30, 45, 60, 90, 120):
            if t > min(r.max_minutes, r.max_active):
                r2 = Request(**{**r.__dict__, "max_minutes": max(t, r.max_minutes), "max_active": max(min(t, 60), r.max_active)})
                if _feasible(cat, r2, (), 2.0) is True:
                    tips.append({"change": "max_minutes", "value": r2.max_minutes, "active": r2.max_active,
                                 "text": f"Allow dishes up to {r2.max_minutes} minutes, with up to {r2.max_active} minutes of "
                                         "hands-on work per meal."})
                    break
    if "variety" in core:
        for v in range(r.variety - 1, 0, -1):
            if _feasible(cat, Request(**{**r.__dict__, "variety": v}), (), 2.0) is True:
                tips.append({"change": "variety", "value": v, "text": "Allow dishes to repeat more often in the week."})
                break
    label = dict(LABEL)
    if r.locks and r.locks.keys() <= r.settled.keys():  # nobody locked these, so there is nothing to loosen
        label["locks"] = "the meals already eaten or staying as they are"
    for g in core if single else ():
        if g == "locks" and label[g] != LABEL[g]:
            continue
        if g in ("locks", "exclusions", "spice", "no_onion_garlic", "no_root"):
            tips.append({"change": g, "value": None, "text": LOOSEN[g]})
    names = [label[g] for g in core] or ["your settings"]
    joined = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    msg = f"We could not {'fit' if proven else 'find a plan that fits'} {joined} " + ("together " if len(names) > 1 else "") + "with your nutrition needs."
    if single and len(core) > 1:
        msg += " Changing any one of them is enough."
    elif not single and len(core) > 1:
        msg += " More than one of them has to change."
    if not sure:
        msg += " We ran out of time checking, so some of these may not be involved."
    return {"requirements": core, "message": msg, "suggestions": tips, "one_change_is_enough": single, "proven": proven and sure}


def totals(cat: Catalogue, items: list[dict], prices: dict[str, float] | None = None) -> dict:
    """Independent recomputation used for display and for verify(). Unknown nutrients are listed, not zeroed."""
    keys = ["kcal", "protein_g", "fat_g", "carb_g", "fibre_g", "satfat_g", "sodium_mg", "calcium_mg", "iron_mg", "zinc_mg",
            "potassium_mg", "folate_ug", "b12_ug", "vitc_mg", "vita_ug"]
    out: dict = {k: 0.0 for k in keys}
    gaps: dict[str, int] = {}
    lo = mid = hi = 0.0
    unpriced = set()
    sugar = 0.0
    for it in items:
        d, f = cat.dishes[it["dish"]], it["q"] / 2
        for k in keys:
            if d.nut[k] is None:
                gaps[k] = gaps.get(k, 0) + 1
            else:
                out[k] += d.nut[k] * f
        a, b, c, miss = cat.dish_cost(d, prices)
        lo, mid, hi = lo + a * f, mid + b * f, hi + c * f
        unpriced |= set(miss)
        sugar += f * sum(d.grams.get(s, 0) for s in ("sugar", "jaggery", "honey"))
    out = {k: round(v, 1) for k, v in out.items()} | {"added_sugar_g": round(sugar, 1)}
    return {"nutrition": out, "unknown_for_dishes": gaps, "cost": {"low": round(lo, 1), "mid": round(mid, 1), "high": round(hi, 1)},
            "unpriced": sorted(unpriced)}


def verify(cat: Catalogue, r: Request, meals: dict, check_soft_limits: bool = True) -> list[str]:
    """Every rule, recomputed. Only a meal that was already eaten, or is on a past day, and is unchanged may break the diet or an allergy."""
    bad = []
    slots = [s for s in SLOTS if s != "snack" or r.snacks]
    for day in range(r.days):
        items = [i for s in SLOTS for i in meals.get((day, s), [])]
        for s in slots:
            if not meals.get((day, s)):
                bad.append(f"day {day + 1}: {s} is empty")
        past = {s for s in SLOTS if same_meal(r.eaten.get((day, s)), meals.get((day, s)))}
        for s, i in ((s, i) for s in SLOTS for i in meals.get((day, s), [])):
            d = cat.dishes.get(i["dish"])
            if d is None:
                bad.append(f"day {day + 1}: dish {i['dish']} no longer exists")
            elif s not in past and not is_safe(d, r):
                bad.append(f"day {day + 1}: {d.name} breaks an allergy or diet rule")
            elif not 1 <= i["q"] <= 6:
                bad.append(f"day {day + 1}: bad portion for {d.name}")
        if not bad:
            k, kept = totals(cat, items)["nutrition"]["kcal"], settled_slots(r, meals, day)
            had = totals(cat, [i for s in kept for i in meals[day, s]])["nutrition"]["kcal"]
            if k < _reach(r.targets["kcal_floor"], had, _open_share(r, kept)) - 0.015 * r.targets["kcal_floor"]:
                bad.append(f"day {day + 1}: {k:.0f} kcal is under the safe minimum")
    for key, it in r.locks.items():
        if key[0] < r.days and sorted((i["dish"], i["q"]) for i in it) != sorted((i["dish"], i["q"]) for i in meals.get(key, [])):
            bad.append(f"a locked meal changed on day {key[0] + 1}")
    return bad


def greedy(cat: Catalogue, r: Request) -> dict:
    """No-solver backup: best-liked allowed dishes, fewest repeats, then portions scaled towards the calorie target."""
    pool = [d for d in cat.dishes.values() if passes(d, r)]
    used: dict[str, int] = {}
    meals: dict = {}

    def pick(role, today, limit=None):
        c = [d for d in pool if role in d.roles and d.id not in today and (limit is None or d.active <= limit)]
        c = [d for d in c if in_time(d, r, day, s)] or c
        if not c:
            return None
        d = min(c, key=lambda d: (used.get(d.id, 0) * 2 - r.taste.get(d.id, 0) * r.taste_weight +
                                  0.02 * cat.dish_cost(d, r.prices)[1] - 0.04 * d.nut["protein_g"], d.id))
        used[d.id] = used.get(d.id, 0) + 1
        today.add(d.id)
        return {"dish": d.id, "role": role, "q": 2}

    for day in range(r.days):
        today: set[str] = set()
        for s in SLOTS:
            if s == "snack" and not r.snacks:
                continue
            if (day, s) in r.locks:
                meals[day, s] = [dict(i) for i in r.locks[day, s]]
                today |= {i["dish"] for i in meals[day, s]}
                continue
            if s in ("breakfast", "snack"):
                it = [pick(s, today)]
            else:
                staples = [d for d in pool if d.id in ANY_STAPLE and d.active <= r.max_active]
                st = min(staples, key=lambda d: d.active) if staples else None
                left = r.max_active - (st.active if st else 0)
                mn = pick("main", today, left) if st and left > 0 else None
                if mn:
                    it = [mn, {"dish": st.id, "role": "staple", "q": 2}]
                    left -= cat.dishes[mn["dish"]].active
                    it.append(pick("veg", today, left) if left > 0 else None)
                else:
                    it = [pick("onepot", today, r.max_active)]
            meals[day, s] = [i for i in it if i]
        free = [i for s in SLOTS if (day, s) not in r.locks for i in meals.get((day, s), [])]
        for _ in range(60):
            k = sum(cat.dishes[i["dish"]].nut["kcal"] * i["q"] / 2 for s in SLOTS for i in meals.get((day, s), []))
            up = k < r.targets["kcal"] * 0.98
            if not up and k <= r.targets["kcal"] * 1.08:
                break
            c = [i for i in free if (i["q"] < QTY[i["role"]][1] if up else i["q"] > QTY[i["role"]][0])]
            if not c:
                break
            i = min(c, key=lambda i: (i["q"] - QTY[i["role"]][0], i["role"] != "staple"))
            i["q"] += 1 if up else -1
    return meals


def make_plan(cat: Catalogue, r: Request, seconds: float = 6.0) -> Result:
    """A plan where everything that needs soaking or fermenting can still be started in time. If that leaves no plan at all, one without
    that rule, because the page also shows what has to start when."""
    if r.clock > LONG_AGO:
        res = _make(cat, r, seconds, explain=False)
        if res.status != "conflict":
            return res
        r = Request(**{**r.__dict__, "clock": LONG_AGO})
    return _make(cat, r, seconds)


def _make(cat: Catalogue, r: Request, seconds: float, explain: bool = True) -> Result:
    why = diagnose if explain else lambda *_, **__: {}
    t0 = time.monotonic()
    meals: dict = {}
    quality = "best"
    recent = dict(r.recent)
    pantry = dict(r.pantry)
    for w0 in range(0, r.days, 7):
        n = min(7, r.days - w0)
        cut = lambda d: {(a - w0, s): v for (a, s), v in d.items() if w0 <= a < w0 + n}  # noqa: E731
        wk = Request(**{**r.__dict__, "days": n, "locks": cut(r.locks), "previous": cut(r.previous), "eaten": cut(r.eaten), "settled": cut(r.settled),
                        "recent": recent, "clock": r.clock - 24 * w0,
                        "pantry": pantry})
        got = None
        try:
            md = _Model(cat, wk, prune=True)
            sv, st = None, cp_model.INFEASIBLE
            if not md.empty:
                md.objective()
                sv, st = md.solve(seconds, 0.04)
            if st in (cp_model.INFEASIBLE, cp_model.UNKNOWN):  # the shortlist may be the problem: try every dish
                md = _Model(cat, wk)
                if md.empty:
                    return Result("conflict", conflict=why(cat, wk), seconds=time.monotonic() - t0)
                if wk.budget_per_day and wk.strict_budget:
                    # Tight budgets are hard to hit blind but easy to descend to: look for the cheapest valid week instead.
                    md = _Model(cat, wk, frozenset({"budget"}))
                    fits, cost, sv = (False, None, None) if md.empty else md.cheapest(_limit(md, wk), seconds * 1.5)
                    for _ in range(3):  # unproven only means "out of time": continue from the best week found so far
                        if fits is not None:
                            break
                        best = {(*k, i["role"], i["dish"]): i["q"] for k, it in md.read(sv).items() for i in it} if cost is not None else {}
                        md = _Model(cat, wk, frozenset({"budget"}))
                        for k, x in md.x.items() if best else ():
                            md.m.add_hint(x, k in best)
                            md.m.add_hint(md.q[k], best.get(k, 0))
                        fits, cost, sv = md.cheapest(_limit(md, wk), seconds * 1.5)
                    if not fits:
                        return Result("conflict", conflict=why(cat, wk, proven=fits is False) | {"week": w0 // 7 + 1},
                                      seconds=time.monotonic() - t0)
                    st = cp_model.FEASIBLE
                else:
                    sv, st = md.solve(seconds * 1.5)
                quality = "good" if quality == "best" else quality
            if st == cp_model.INFEASIBLE:
                return Result("conflict", conflict=why(cat, wk) | {"week": w0 // 7 + 1}, seconds=time.monotonic() - t0)
            if st in (cp_model.OPTIMAL, cp_model.FEASIBLE):
                got = md.read(sv)
                if st != cp_model.OPTIMAL and quality == "best":
                    quality = "good"
            else:
                log.error("solver returned %s", sv.status_name(st))
        except Exception:
            log.exception("solver crashed; using the backup planner")
        if got is None or verify(cat, wk, got):
            got, quality = greedy(cat, wk), "basic"
            errs = verify(cat, wk, got)
            if not errs and wk.budget_per_day and wk.strict_budget:
                c = sum(totals(cat, i, r.prices)["cost"]["high"] for i in got.values())
                if c > wk.budget_per_day * n:
                    errs = ["over the strict budget"]
            if errs:
                return Result("failed", message="We could not make a safe plan just now. Your current plan is unchanged. "
                              "Please try again.", seconds=time.monotonic() - t0)
        used: dict[str, float] = {}
        for (a, s), it in got.items():
            meals[a + w0, s] = it
            for i in it:
                for g, amt in cat.dishes[i["dish"]].grams.items():
                    used[g] = used.get(g, 0) + amt * i["q"] / 2 / cat.ingredients[g].edible
        recent = {}
        for it in got.values():
            for i in it:
                recent[i["dish"]] = recent.get(i["dish"], 0) + 1
        pantry = {k: (None if v is None else max(0.0, v - used.get(k, 0))) for k, v in pantry.items()}
        pantry = {k: v for k, v in pantry.items() if v is None or v > 1}
    return Result("ok", meals, quality, seconds=round(time.monotonic() - t0, 2))
