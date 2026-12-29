"""Everything between the API and the models: build requests, edit plans, explain choices, make the shopping list."""
from __future__ import annotations

import logging
import threading
import uuid
from datetime import date, datetime, time, timedelta
from statistics import median

from app import planner as pl
from app.catalogue import PRICE_SPREAD, Catalogue
from app.chat import EDITS, Matcher, parse
from app.prices import apply_snapshot
from app.safety import Decision, assess, avoided_allergens, bmi
from app.schemas import PlanSettings, Profile
from app.store import Store
from app.targets import adapt, energy, forecast, targets
from app.taste import TasteModel, popularity_scores

log = logging.getLogger("diet.service")


class Problem(Exception):
    def __init__(self, status: int, code: str, message: str, **extra):
        super().__init__(message)
        self.status, self.code, self.message, self.extra = status, code, message, extra


class Service:
    def __init__(self, store: Store, cat: Catalogue | None = None, solver_seconds: float = 6.0, max_jobs: int = 2):
        self.store, self.cat = store, cat or Catalogue()
        self.price_info = apply_snapshot(self.cat)
        bare = self.cat.rootless()  # after the prices are in
        self.cats = {(False, False): self.cat, (True, False): bare, (False, True): self.cat.mild(), (True, True): bare.mild()}
        self.taste = TasteModel(self.cat)
        self.match = Matcher(self.cat)
        self.seconds = solver_seconds
        self.jobs = threading.BoundedSemaphore(max_jobs)
        self.counters: dict[str, int] = {}

    def count(self, name: str):
        self.counters[name] = self.counters.get(name, 0) + 1

    # --- profile and targets ---
    def profile(self, uid: str) -> Profile:
        got = self.store.get(uid, "profile")
        if not got:
            raise Problem(409, "no_profile", "Please fill in your profile first.")
        return Profile(**got[0])

    def cat_for(self, p: Profile) -> Catalogue:
        """The dishes as this person would cook them. Use this, never self.cat, for what a dish is made of."""
        return self.cats[p.no_root_vegetables, p.max_spice == 0]

    def save_profile(self, uid: str, p: Profile):
        old, today = self.store.get(uid, "profile"), str(date.today())
        if not old or old[0]["weight_kg"] != p.weight_kg:  # a new weight, not an old one sent along with another answer
            if rows := self.weights(uid):
                self.store.put(uid, "weights", [r | {"weight_kg": p.weight_kg} if r["day"] == today else r for r in rows])
            self.store.put(uid, "weight_said", {"day": today})
        self.store.put(uid, "profile", p.model_dump(mode="json"))

    def current(self, uid: str, p: Profile) -> Profile:
        """The profile with the newest weight we know, from the profile or the weight log. Safety and calories must use this one."""
        if not (rows := self.weights(uid)):
            return p
        last = max(rows, key=lambda r: r["day"])
        if self.kv(uid, "weight_said").get("day", "") > last["day"] or (p.pregnant == "yes" and last["weight_kg"] > p.weight_kg):
            return p  # weight gained in pregnancy does not change what the equations start from
        return p.model_copy(update={"weight_kg": last["weight_kg"]})

    @staticmethod
    def now() -> datetime:
        return datetime.now()

    def clock(self, start: str | date) -> float:
        day = date.fromisoformat(start) if isinstance(start, str) else start
        return (self.now() - datetime.combine(day, time())).total_seconds() / 3600

    def weights(self, uid: str) -> list[dict]:
        got = self.store.get(uid, "weights")
        return got[0] if got else []

    def nutrition(self, uid: str, p: Profile, s: PlanSettings | None = None) -> tuple[Decision, dict, object, dict]:
        p = self.current(uid, p)
        dec = assess(p)
        e0 = energy(p)
        rows = [(date.fromisoformat(w["day"]).toordinal(), w["weight_kg"], w.get("intake_kcal")) for w in self.weights(uid)]
        # Pregnancy changes weight for good reasons, so weight-based adaptation is switched off.
        e, info = (e0, {"used": False}) if "yes" in (p.pregnant, p.breastfeeding) else adapt(e0, rows)
        return dec, targets(p, dec, e, s.calorie_adjust if s else 0, s.protein_boost if s else 1.0), e, info

    def gate(self, dec: Decision):
        if not dec.can_plan:
            raise Problem(422, "safety_block", dec.blocks[0].message, blocks=[b.__dict__ for b in dec.blocks])

    def kv(self, uid: str, kind: str) -> dict:
        got = self.store.get(uid, kind)
        return got[0] if got else {}

    def scores(self, uid: str, seed: int | None = None) -> dict[str, float]:
        return self.taste.scores(self.store.events(uid), popularity_scores(self.store.popularity()), seed)

    def request(self, uid: str, p: Profile, s: PlanSettings, t: dict, seed: int | None = None, **extra) -> pl.Request:
        return pl.Request(targets=t, diet=p.diet, allergies=avoided_allergens(p), exclude_ingredients={*p.dislikes, *s.exclude_ingredients},
                          exclude_dishes=set(s.exclude_dishes), no_onion_garlic=p.no_onion_garlic, no_root=p.no_root_vegetables,
                          max_spice=p.max_spice, regions=list(p.regions), days=s.days, budget_per_day=s.budget_per_day,
                          strict_budget=s.strict_budget, max_minutes=s.max_minutes, max_active=s.max_active_minutes_per_meal,
                          variety=s.variety, snacks=s.snacks, taste=self.scores(uid, seed), taste_weight=s.taste_weight,
                          prices=self.kv(uid, "prices"), pantry=self.pantry(uid, p.household), **extra)

    def pantry(self, uid: str, household: int = 1) -> dict:
        return {k: (None if v is None else v / household) for k, v in self.kv(uid, "pantry").items()}

    def ingredients_used(self, items: list[dict], household: int, cat: Catalogue | None = None) -> dict[str, float]:
        """Grams bought for these dishes, for everyone at the table, with peel and trimmings."""
        out: dict[str, float] = {}
        cat = cat or self.cat
        for i in items:
            if d := cat.dishes.get(i["dish"]):
                for g, amt in d.grams.items():
                    out[g] = out.get(g, 0) + amt * i["q"] / 2 * household / cat.ingredients[g].edible
        return out

    @staticmethod
    def take(pantry: dict, need: dict[str, float]) -> tuple[dict, dict]:
        """The pantry after cooking, and what came out of it. Something without an amount ("some") cannot be counted down, so it stays."""
        left, used = dict(pantry), {}
        for k, g in need.items():
            if (have := left.get(k)) is None:
                continue
            used[k] = round(min(have, g), 1)
            if have - g < 1:
                del left[k]
            else:
                left[k] = round(have - g, 1)
        return left, used

    def solve(self, r: pl.Request) -> pl.Result:
        if not self.jobs.acquire(timeout=20):
            self.count("busy")
            raise Problem(503, "busy", "Many plans are being made right now. Please try again in a minute.")
        try:
            cat = self.cats[r.no_root, r.max_spice == 0]
            res = pl.make_plan(cat, r, self.seconds if r.days <= 7 else self.seconds * 0.6)
        finally:
            self.jobs.release()
        self.count(f"plan_{res.status}_{res.quality or 'none'}")
        if res.status == "conflict":
            c = res.conflict
            raise Problem(422, "conflict", c["message"], conflict=c)
        if res.status != "ok":
            raise Problem(503, "planner_failed", res.message)
        if errs := pl.verify(cat, r, res.meals):  # last line of defence, whoever made the plan
            log.error("plan rejected by final check: %d problem(s)", len(errs))
            self.count("verify_rejected")
            raise Problem(503, "planner_failed", "We could not make a safe plan just now. Please try again.")
        return res

    # --- plans ---
    def create(self, uid: str, s: PlanSettings) -> dict:
        p = self.profile(uid)
        dec, t, _, _ = self.nutrition(uid, p, s)
        self.gate(dec)
        start = s.start or date.today()
        res = self.solve(self.request(uid, p, s, t, seed=start.toordinal(), clock=self.clock(start)))
        doc = {"id": uuid.uuid4().hex, "start": str(start), "settings": s.model_dump(mode="json") | {"start": str(start)}, "quality": res.quality,
               "meals": self._dump(res.meals), "locked": [], "eaten": [], "goal": dec.goal}
        v = self.store.put(uid, "plan", doc, doc["id"], expect=0)
        return self.view(uid, doc, v)

    @staticmethod
    def _dump(m):
        return [{"day": d, "slot": s, "items": it} for (d, s), it in sorted(m.items(), key=lambda x: (x[0][0], pl.SLOTS.index(x[0][1])))]

    @staticmethod
    def _load(doc):
        return {(m["day"], m["slot"]): m["items"] for m in doc["meals"]}

    def plan(self, uid: str, pid: str) -> tuple[dict, int]:
        got = self.store.get(uid, "plan", pid)
        if not got:
            raise Problem(404, "not_found", "Plan not found.")
        return got

    def today_index(self, doc) -> int:
        return max(0, (date.today() - date.fromisoformat(doc["start"])).days)

    def edit(self, uid: str, pid: str, version: int, edits: list[dict]) -> dict:
        """Apply typed edits together. If any step fails nothing is saved."""
        doc, v = self.plan(uid, pid)
        if v != version:
            raise Problem(409, "stale", "This plan changed somewhere else. Reload it and try again.", current_version=v)
        ops = EDITS.validate_python(edits)
        if any(o.op == "undo" for o in ops):
            if len(ops) > 1:
                raise Problem(422, "undo_alone", "Undo must be sent on its own.")
            try:
                self.store.undo(uid, pid, v)
            except LookupError as e:
                raise Problem(409, "nothing_to_undo", "There is nothing to undo.") from e
            before, added, (doc, v) = doc.get("used", {}), doc.get("added", {}), self.plan(uid, pid)
            back = [u for k, u in before.items() if k not in doc.get("used", {})]  # not eaten after all, so the food is at home again
            wrong = [x for k, a in added.items() if k not in doc.get("added", {}) for x in a]  # food this edit put on the shelves
            if back or wrong:
                pantry = self.kv(uid, "pantry")
                for u in back:
                    for k, g in u.items():
                        if k not in pantry or pantry[k] is not None:
                            pantry[k] = round(pantry.get(k, 0) + g, 1)
                for x in wrong:
                    have, set_to = pantry.get(x["key"], 0), x["now"]
                    if have is None if set_to is None else have is not None and abs(have - set_to) < 1.5:  # nobody corrected it since
                        pantry.pop(x["key"], None)
                        if x["had"]:
                            pantry[x["key"]] = x["was"]
                self.store.put(uid, "pantry", pantry)
            return self.view(uid, doc, v)
        p = self.profile(uid)
        cat, s = self.cat_for(p), PlanSettings(**doc["settings"])
        meals = self._load(doc)
        locked, eaten = {tuple(x) for x in doc["locked"]}, {tuple(x) for x in doc["eaten"]}
        redo: set[tuple] = set()
        change = pantry_new = None
        added: dict[str, float | None] = {}
        swaps = []
        upd: dict = {}
        for o in ops:
            if hasattr(o, "day") and ((o.day, o.slot) not in meals):
                raise Problem(422, "no_such_meal", f"There is no {o.slot} on day {o.day + 1} in this plan.")
            if o.op == "lock":
                locked.add((o.day, o.slot))
            elif o.op == "unlock":
                locked.discard((o.day, o.slot))
            elif o.op == "eaten":
                eaten.add((o.day, o.slot))
            elif o.op == "swap":
                if (o.day, o.slot) in locked | eaten:
                    raise Problem(409, "locked", "That meal is locked or already eaten. Unlock it first.")
                swaps.append(o)
            elif o.op == "exclude":
                if o.ingredient not in self.cat.ingredients:
                    raise Problem(422, "unknown_ingredient", "We don't know that ingredient.")
                upd["exclude_ingredients"] = sorted({*upd.get("exclude_ingredients", s.exclude_ingredients), o.ingredient})
                redo |= {k for k, it in meals.items() if any(o.ingredient in cat.dishes[i["dish"]].grams for i in it if i["dish"] in cat.dishes)}
            elif o.op == "pantry":
                if o.ingredient not in self.cat.ingredients:
                    raise Problem(422, "unknown_ingredient", "We don't know that ingredient.")
                added[o.ingredient] = o.grams
                change = "keep"
            elif o.op == "set":
                upd[o.setting] = int(o.value) if o.setting in ("max_minutes", "variety", "calorie_adjust") else o.value
                change = "keep"
            elif o.op == "regenerate":
                change = "fresh"
        s = PlanSettings(**(s.model_dump() | upd))
        used, log_added = dict(doc.get("used", {})), dict(doc.get("added", {}))
        if added:
            had = self.kv(uid, "pantry")
            pantry_new = had | added
            log_added[str(v + 1)] = [{"key": k, "had": k in had, "was": had.get(k), "now": g} for k, g in added.items()]
        if new := sorted(eaten - {tuple(x) for x in doc["eaten"]}):
            pantry_new = pantry_new if pantry_new is not None else self.kv(uid, "pantry")
            for k in new:
                pantry_new, used[f"{k[0]}|{k[1]}"] = self.take(pantry_new, self.ingredients_used(meals[k], p.household, cat))
        history = {k for k in meals if k in eaten or k[0] < self.today_index(doc)}  # it happened, so no edit rewrites it unasked
        fixed = locked | history
        if blocked := [k for k in redo if k in fixed]:
            if len(blocked) == len(redo):
                redo = set()
        redo -= fixed
        dec, t, _, _ = self.nutrition(uid, p, s)
        self.gate(dec)
        need_solve = bool(redo or change or swaps)
        if need_solve:
            r = self.request(uid, p, s, t, clock=self.clock(doc["start"]))
            r.eaten = {k: [dict(i) for i in meals[k]] for k in history}
            if pantry_new is not None:
                r.pantry = {k: (None if x is None else x / p.household) for k, x in pantry_new.items()}
            for k in fixed:  # safety outranks locks: a locked meal that breaks a new allergy is replaced
                if any(i["dish"] not in cat.dishes or not pl.is_safe(cat.dishes[i["dish"]], r) for i in meals[k]):
                    if k not in history:
                        redo.add(k)
            fixed -= redo
            # New calorie needs must not be asked of days that are over, or of days this edit does not touch.
            touched = {k[0] for k in redo} | {o.day for o in swaps}
            r.settled = {k: [dict(i) for i in m] for k, m in meals.items() if k in history or
                         not (change or k[0] in touched)}
            if swaps and not change and not redo and all(o.dish or o.new_dish for o in swaps):
                for o in swaps:
                    self._swap_one(r, meals, o, t)
            else:
                for o in swaps:
                    redo.add((o.day, o.slot))
                    r.exclude_dishes |= {i["dish"] for i in meals[o.day, o.slot] if i["role"] in ("main", "onepot", "breakfast", "snack")}
                keep = fixed if change else set(meals) - redo
                r.locks = {k: meals[k] for k in keep}
                if change == "keep":
                    r.previous = {k: m for k, m in meals.items() if k not in keep}
                elif change == "fresh":
                    r.recent = {i["dish"]: 1 for k, m in meals.items() if k not in keep for i in m}
                try:
                    res = self.solve(r)
                except Problem as e:
                    if e.code != "conflict" or change:
                        raise
                    # Only a small gap was open. Free the rest of those days (never locked or eaten meals) and retry once.
                    days = {k[0] for k in redo}
                    r.locks = {k: m for k, m in r.locks.items() if k in fixed or k[0] not in days}
                    r.previous = {k: m for k, m in meals.items() if k not in r.locks and k not in redo}
                    res = self.solve(r)
                meals, doc["quality"] = res.meals, res.quality
                if change:
                    doc["goal"] = dec.goal
        # Settings such as excluded dishes from a swap are temporary and are not saved.
        doc |= {"meals": self._dump(meals), "settings": s.model_dump(mode="json"), "locked": sorted(map(list, locked & set(meals))),
                "eaten": sorted(map(list, eaten & set(meals))), "used": used, "added": log_added}
        nv = self.store.put(uid, "plan", doc, pid, expect=v, keep_history=True)
        if pantry_new is not None:
            self.store.put(uid, "pantry", pantry_new)
        return self.view(uid, doc, nv)

    def _options(self, r: pl.Request, meals: dict, day: int, slot: str, item: dict, t: dict) -> list[dict]:
        cat = self.cats[r.no_root, r.max_spice == 0]
        today = {i["dish"] for (d, _), it in meals.items() if d == day for i in it}
        rest = [i for (d, s), it in meals.items() if d == day for i in it if not (s == slot and i is item)]
        base = pl.totals(cat, rest, r.prices)["nutrition"]["kcal"]
        kept = pl.settled_slots(r, meals, day) - {slot}
        lo_k, hi_k = pl.day_range(r, pl.totals(cat, [i for x in kept for i in meals[day, x]])["nutrition"]["kcal"], kept, 0.85, 1.18)
        used: dict[str, int] = {}
        for it in meals.values():
            for i in it:
                used[i["dish"]] = used.get(i["dish"], 0) + 1
        old_cost = cat.dish_cost(cat.dishes[item["dish"]], r.prices)[1] * item["q"] / 2 if item["dish"] in cat.dishes else 0
        cost_now = sum(pl.totals(cat, it, r.prices)["cost"]["high"] for it in meals.values()) if r.strict_budget and r.budget_per_day else 0
        other_active = sum(cat.dishes[i["dish"]].active for i in meals[day, slot] if i is not item and i["dish"] in cat.dishes)
        staple = next((cat.dishes.get(i["dish"]) for i in meals[day, slot] if i["role"] == "staple"), None)
        out = []
        for d in cat.dishes.values():
            if item["role"] not in d.roles or d.id in today or not pl.passes(d, r) or not pl.in_time(d, r, day, slot):
                continue
            if slot in ("lunch", "dinner") and other_active + d.active > r.max_active:
                continue
            if item["role"] == "main" and staple and staple.id not in pl.ANY_STAPLE and d.region not in (staple.region, "all"):
                continue
            lo, hi = pl.QTY[item["role"]]
            q = min(range(lo, hi + 1), key=lambda q: abs(base + d.nut["kcal"] * q / 2 - t["kcal"]))
            day_kcal = base + d.nut["kcal"] * q / 2
            if not lo_k <= day_kcal <= hi_k:
                continue
            lo_c, mid, hi_c, missing = cat.dish_cost(d, r.prices)
            if r.strict_budget and r.budget_per_day and (missing or cost_now + hi_c * q / 2 - old_cost > r.budget_per_day * r.days):
                continue
            score = r.taste.get(d.id, 0) - abs(day_kcal - t["kcal"]) / 150 - 0.7 * used.get(d.id, 0) - 0.01 * mid
            out.append({"dish": d.id, "name": d.name, "q": q, "servings": q / 2, "score": round(score, 2), "minutes": d.minutes, "ahead": self.ahead(d),
                        "extra_cost": round(mid * q / 2 - old_cost, 1), "day_kcal": round(day_kcal), "protein_g": round(d.nut["protein_g"] * q / 2, 1)})
        return sorted(out, key=lambda o: -o["score"])

    def _swap_one(self, r, meals, o, t):
        cat = self.cats[r.no_root, r.max_spice == 0]
        items = [dict(i) for i in meals[o.day, o.slot]]
        meals[o.day, o.slot] = items
        new = cat.dishes.get(o.new_dish) if o.new_dish else None
        if o.new_dish and not new:
            raise Problem(422, "unknown_dish", "We don't have that dish.")
        item = next((i for i in items if i["dish"] == o.dish), None) if o.dish else \
            next((i for i in items if new and i["role"] in new.roles), None)
        if item is None:
            raise Problem(422, "no_such_dish", "That dish cannot replace anything in this meal. Try swapping the whole meal.")
        if new and not pl.is_safe(new, r):
            raise Problem(422, "unsafe_dish", f"{new.name} does not fit your diet or allergies.")
        if new and not pl.in_time(new, r, o.day, o.slot):
            raise Problem(422, "no_swap", f"{new.name} needs {new.ahead} hours of {'soaking' if new.ahead_kind == 'soak' else 'soaking and fermenting'} first, "
                          "so there is not enough time before that meal.")
        opts = self._options(r, meals, o.day, o.slot, item, t)
        pick = next((x for x in opts if x["dish"] == o.new_dish), None) if o.new_dish else (opts[0] if opts else None)
        if not pick:
            raise Problem(422, "no_swap", (f"{new.name} does not fit that day's calories, time, budget or other settings."
                                           if new else "No other dish fits there. Try swapping the whole meal."))
        item |= {"dish": pick["dish"], "q": pick["q"]}
        if errs := pl.verify(cat, r, meals):
            raise Problem(422, "no_swap", "That swap would break a safety rule: " + errs[0])

    def swap_options(self, uid: str, pid: str, day: int, slot: str, dish: str, limit: int = 6) -> list[dict]:
        doc, _ = self.plan(uid, pid)
        p, s, meals = self.profile(uid), PlanSettings(**doc["settings"]), self._load(doc)
        dec, t, _, _ = self.nutrition(uid, p, s)
        self.gate(dec)
        item = next((i for i in meals.get((day, slot), []) if i["dish"] == dish), None)
        if not item:
            raise Problem(404, "not_found", "That dish is not in this meal.")
        r, over = self.request(uid, p, s, t, clock=self.clock(doc["start"])), {tuple(x) for x in doc["eaten"]}
        r.settled = {k: m for k, m in meals.items() if k in over or k[0] < self.today_index(doc)}
        out = self._options(r, meals, day, slot, item, t)[:limit]
        return [{k: v for k, v in o.items() if k not in (("day_kcal",) if dec.hide_numbers else ())} for o in out]

    @staticmethod
    def ahead(d, day: int | None = None, slot: str | None = None) -> dict | None:
        """Soaking or fermenting that comes before the cooking time, and for a planned meal the latest day and hour to start it."""
        if not d.ahead:
            return None
        out = {"kind": d.ahead_kind, "hours": d.ahead}
        if slot is not None:
            h = int(pl.start_by(d, slot) // 1)
            out |= {"day": day + h // 24, "hour": h % 24}
        return out

    # --- explain ---
    def reasons(self, d, role: str, ev: list[dict], beliefs: list[dict], pantry: dict, hide: bool) -> list[str]:
        out = []
        mine = {e["kind"] for e in ev if e["dish_id"] == d.id}
        if "favourite" in mine:
            out.append("One of your favourites")
        elif "like" in mine:
            out.append("You liked this before")
        elif b := next((b for b in beliefs if b["direction"] == "likes" and self.taste.tags[self.taste.index[d.id], self.taste.names.index(b["topic"])] > .5), None):
            out.append(f"You liked {b['liked']} of {b['rated']} {b['topic']} you rated")
        if have := [self.cat.ingredients[k].name.lower() for k, g in d.grams.items() if k in pantry and g >= 10]:
            out.append("Uses " + " and ".join(have[:2]) + " you have at home")
        peers = [x for x in self.cat.dishes.values() if role in x.roles]
        c, dens = self.cat.dish_cost(d), d.nut["protein_g"] / d.nut["kcal"]
        if not c[3] and c[1] <= 0.75 * median(self.cat.dish_cost(x)[1] for x in peers):
            out.append("Low cost for this kind of dish")
        if d.nut["protein_g"] >= 8 and dens >= 1.25 * median(x.nut["protein_g"] / x.nut["kcal"] for x in peers):
            out.append("High in protein" if hide else f"High in protein ({d.nut['protein_g']:.0f} g a serving)")
        if d.nut["fibre_g"] and d.nut["fibre_g"] >= 8:
            out.append("High in fibre")
        if d.minutes <= 15:
            out.append("No cooking needed" if d.minutes <= 2 else f"Ready in {d.minutes} minutes")
        return out[:3] or ["Helps balance the day and adds variety"]

    def still_fits(self, dish: str, p: Profile, targets: dict) -> bool:
        """False when the profile or catalogue changed after the plan was made. Meals and shopping list must both ask this."""
        d = self.cat_for(p).dishes.get(dish)
        return d is not None and pl.is_safe(d, pl.Request(targets=targets, diet=p.diet, allergies=avoided_allergens(p)))

    def unwanted(self, d, p: Profile) -> list[str]:
        """What someone asked to leave out but this dish has, because the profile changed after the plan was made. New meals never have it."""
        out = [self.cat.ingredients[k].name for k in p.dislikes if k in d.grams]
        if p.no_onion_garlic and "onion_garlic" in d.tags:
            out.append("onion or garlic")
        if p.no_root_vegetables and "root" in d.tags:
            out.append("root vegetables")
        if d.spice > p.max_spice:
            out.append("more spice than you like")
        return out

    def at_home_value(self, items: list[dict], pantry: dict, prices: dict, household: int, cat: Catalogue) -> float:
        """What the pantry saves one person on these dishes, in rupees at the middle price. Never more than the dishes need."""
        need: dict[str, float] = {}
        for i in items:
            for g, amt in cat.dishes[i["dish"]].grams.items():
                if g in pantry:
                    need[g] = need.get(g, 0) + amt * i["q"] / 2 / cat.ingredients[g].edible
        return sum(min(n, n if pantry[g] is None else pantry[g] / household) / 1000 * (prices.get(g, cat.ingredients[g].price) or 0)
                   for g, n in need.items())

    def view(self, uid: str, doc: dict, version: int) -> dict:
        p, s = self.profile(uid), PlanSettings(**doc["settings"])
        dec, t, _, _ = self.nutrition(uid, p, s)
        cat = self.cat_for(p)
        ev = self.store.events(uid)
        beliefs, pantry, prices = self.taste.learned(ev), self.kv(uid, "pantry"), self.kv(uid, "prices")
        start, meals = date.fromisoformat(doc["start"]), self._load(doc)
        locked, eaten = {tuple(x) for x in doc["locked"]}, {tuple(x) for x in doc["eaten"]}
        shown: list[dict] = []
        days, warn, costs, gaps = [], [], {"low": 0.0, "mid": 0.0, "high": 0.0}, {}
        cache: dict = {}
        for n in range(s.days):
            today, ms = [], []
            for slot in pl.SLOTS:
                if (n, slot) not in meals:
                    continue
                its = []
                for i in meals[n, slot]:
                    d = cat.dishes.get(i["dish"])
                    if not self.still_fits(i["dish"], p, t):  # never show it as fine
                        warn.append({"day": n, "slot": slot, "message": "A dish here no longer fits your diet or allergies. " + (
                            "You already ate this meal, so it stays in your plan. Do not cook it again." if (n, slot) in eaten else
                            "That day has passed, so the meal stays in your plan. Do not cook it again." if n < self.today_index(doc) else
                            "Do not cook it; regenerate this meal.")})
                        its.append({"dish": i["dish"], "name": d.name if d else "Removed dish", "blocked": True})
                        continue
                    today.append(i)
                    if (d.id, i["role"]) not in cache:
                        cache[d.id, i["role"]] = self.reasons(d, i["role"], ev, beliefs, pantry, dec.hide_numbers)
                    one = pl.totals(cat, [i], prices)
                    its.append({"dish": d.id, "name": d.name, "role": i["role"], "servings": i["q"] / 2, "serving": d.serving, "minutes": d.minutes,
                                "active_minutes": d.active, "ahead": self.ahead(d, n, slot), "unwanted": self.unwanted(d, p), "why": cache[d.id, i["role"]], "cost": one["cost"], "cost_incomplete": one["unpriced"],
                                "may_contain": sorted(d.may), "allergens": sorted(d.contains), "mixes_need_label_check": d.unknown_allergens,
                                "nutrition": None if dec.hide_numbers else {k: one["nutrition"][k] for k in ("kcal", "protein_g", "carb_g", "fat_g", "fibre_g")}})
                ms.append({"slot": slot, "items": its, "locked": (n, slot) in locked, "eaten": (n, slot) in eaten,
                           "from_pantry": [{"key": k, "name": cat.ingredients[k].name, "grams": g}
                                           for k, g in doc.get("used", {}).get(f"{n}|{slot}", {}).items() if k in cat.ingredients]})
            shown += today
            tot = pl.totals(cat, today, prices)
            for k in costs:
                costs[k] += tot["cost"][k]
            for k, c in tot["unknown_for_dishes"].items():
                gaps[k] = gaps.get(k, 0) + c
            days.append({"day": n, "date": str(start + timedelta(days=n)), "meals": ms, "cost": tot["cost"], "unpriced": tot["unpriced"],
                         "nutrition": None if dec.hide_numbers else tot["nutrition"]})
        notes = [x.message for x in dec.notices] + t["notes"]
        if s.budget_per_day and costs["mid"] > s.budget_per_day * s.days * 1.01:
            # The day costs count every ingredient. The budget is about what still has to be bought, so food at home comes off first.
            buy = costs["mid"] - self.at_home_value(shown, pantry, prices, p.household, cat)
            limit = f"your Rs {s.budget_per_day:.0f} budget"
            if buy <= s.budget_per_day * s.days * 1.01:
                notes.append(f"Counting food you have at home, this plan costs about Rs {costs['mid'] / s.days:.0f} a day. What you have to "
                             f"buy is about Rs {buy / s.days:.0f} a day, within {limit}.")
            elif s.strict_budget:
                notes.append(f"What you have to buy now costs about Rs {buy / s.days:.0f} a day, over {limit}. Prices or the food you have at "
                             "home changed after these meals were made. New meals will fit your budget again.")
            else:
                notes.append(f"What you have to buy costs about Rs {buy / s.days:.0f} a day, over {limit}. Turn on strict budget to see what "
                             "would have to change.")
        if doc["quality"] == "basic":
            notes.append("Made with our simple backup planner, so it may be less varied or less balanced. Try again later for a better one.")
        out = {"id": doc["id"], "version": version, "start": doc["start"], "settings": doc["settings"], "quality": doc["quality"], "days": days,
               "cost": {k: round(v, 1) for k, v in costs.items()} | {"per": "person", "prices_as_of": self.price_info["seed_date"],
                        "note": "Prices are rough estimates. Enter your own for a better figure."},
               "household": p.household, "warnings": warn, "notes": notes, "numbers_hidden": dec.hide_numbers, "can_plan": dec.can_plan,
               "nutrition_note": "Estimates from ingredient tables. Calories and macronutrients are the most reliable; vitamins and minerals "
                                 "are rough, and cooking losses are not subtracted.", "unknown_nutrients": gaps}
        if doc.get("goal") == "lose" != dec.goal and self.today_index(doc) < s.days:
            why = next((x.message for x in dec.notices if x.code.startswith(("loss_", "goal_"))), "")
            out["outdated"] = f"These meals were made for weight loss, which has stopped. {why}".strip()
        if not dec.hide_numbers:
            out["targets"] = t
            fed = [d["nutrition"] for d in days if d["nutrition"]["kcal"] > 0]
            if fed:
                out["micronutrients"] = {k: {"average": round(sum(f[k] for f in fed) / len(fed), 1), **v, "status":
                                             ("not known" if gaps.get(k) and sum(f[k] for f in fed) / len(fed) < v["minimum"] else
                                              "low" if sum(f[k] for f in fed) / len(fed) < v["minimum"] else
                                              "ok" if sum(f[k] for f in fed) / len(fed) >= v["goal"] else "close")}
                                         for k, v in t["micronutrients"].items() if k in fed[0]}
        return out

    def shopping(self, uid: str, pid: str) -> dict:
        doc, _ = self.plan(uid, pid)
        p = self.profile(uid)
        cat = self.cat_for(p)
        prices, pantry = self.kv(uid, "prices"), self.kv(uid, "pantry")
        need: dict[str, float] = {}
        blocked: dict[str, str] = {}
        done, now = {tuple(x) for x in doc["eaten"]}, self.today_index(doc)
        for k, items in self._load(doc).items():
            if k in done or k[0] < now:  # eaten, or on a day that is over
                continue
            for i in items:
                d = cat.dishes.get(i["dish"])
                if not self.still_fits(i["dish"], p, {}):  # do not buy food for a dish that must not be cooked
                    blocked[i["dish"]] = d.name if d else "Removed dish"
                    continue
                for g, amt in self.ingredients_used([i], p.household, cat).items():
                    need[g] = need.get(g, 0) + amt
        groups: dict[str, list] = {}
        tot = [0.0, 0.0, 0.0]
        unpriced, at_home = [], []
        for k, g in sorted(need.items()):
            ing = cat.ingredients[k]
            if k in pantry:
                if pantry[k] is None or pantry[k] >= g:
                    at_home.append(ing.name)
                    continue
                g -= pantry[k]
            step = 5 if g < 100 else 50 if g < 1000 else 100
            g = max(step, -(-g // step) * step)
            price, sp = (prices[k], 0.05) if k in prices else (ing.price, PRICE_SPREAD.get(ing.cls, .4))
            c = None if price is None else g / 1000 * price
            if c is None:
                unpriced.append(ing.name)
            else:
                tot = [tot[0] + c * (1 - sp), tot[1] + c, tot[2] + c * (1 + sp)]
            groups.setdefault(ing.cls, []).append({"key": k, "name": ing.name, "grams": int(g), "cost": None if c is None else round(c, 1),
                                                   "price_from": "you" if k in prices else "estimate"})
        start, last = date.fromisoformat(doc["start"]), doc["settings"]["days"] - 1
        return {"household": p.household, "from": str(start + timedelta(days=now)) if now <= last else None, "to": str(start + timedelta(days=last)),
                "groups": groups, "already_at_home": at_home, "no_price": unpriced,
                "blocked": [{"dish": k, "name": n} for k, n in blocked.items()],
                "cost": {"low": round(tot[0]), "mid": round(tot[1]), "high": round(tot[2])},
                "note": "Amounts include peel and trimmings. Shops sell whole packs, so the bill can be higher."}

    def progress(self, uid: str) -> dict:
        p = self.profile(uid)
        dec, t, e, info = self.nutrition(uid, p)
        if dec.hide_numbers:
            return {"numbers_hidden": True, "message": "Weight and calorie numbers are hidden for you."}
        rows = sorted(self.weights(uid), key=lambda r: r["day"])
        cur = self.current(uid, p)
        out = {"weights": rows, "adaptation": info, "targets": t, "forecast": forecast(cur, e, t["kcal"]) if dec.can_plan else [], "alerts": []}
        if len(rows) >= 2:
            a, b = rows[0], rows[-1]
            span = [r for r in rows if (date.fromisoformat(b["day"]) - date.fromisoformat(r["day"])).days <= 28]
            days = (date.fromisoformat(b["day"]) - date.fromisoformat(span[0]["day"])).days
            if days >= 14 and (span[0]["weight_kg"] - b["weight_kg"]) / days * 7 > 1.0:
                out["alerts"].append("You are losing weight faster than 1 kg a week. Please eat a little more and speak to a doctor.")
        if any(n.code == "goal_reached" for n in dec.notices):
            out["alerts"].append("You reached your goal weight. New plans keep your weight steady.")
        if bmi(cur) < 18.5:
            out["alerts"].append("Your weight is under the healthy range, so we do not plan weight loss. Please consider seeing a doctor.")
        return out

    def chat(self, uid: str, pid: str, text: str) -> dict:
        doc, v = self.plan(uid, pid)
        got = parse(text, self.match, doc["settings"], date.fromisoformat(doc["start"]).weekday(), doc["settings"]["days"], self.today_index(doc))
        self.count(f"chat_{got['source']}_{'ok' if got['edits'] else 'none'}")
        return got | {"plan_version": v, "applied": False, "summary": [self.describe(e, doc) for e in got["edits"]]}

    def describe(self, e: dict, doc: dict) -> str:
        nm = lambda k: self.cat.ingredients[k].name if k in self.cat.ingredients else k  # noqa: E731
        when = f"{(date.fromisoformat(doc['start']) + timedelta(days=e['day'])).strftime('%A')} {e['slot']}" if "day" in e else ""
        label = {"budget_per_day": "Set the budget to Rs {} per person per day", "max_minutes": "Limit cooking time to {} minutes",
                 "variety": "Set variety to {} of 3", "protein_boost": "Multiply the protein goal by {}", "calorie_adjust": "Change calories by {}"}
        return {"swap": f"Swap {when}" + (f" for {self.cat.dishes[e['new_dish']].name}" if e.get("new_dish") in self.cat.dishes else ""),
                "lock": f"Lock {when}", "unlock": f"Unlock {when}", "eaten": f"Mark {when} as eaten",
                "exclude": f"Leave out {nm(e.get('ingredient', ''))}",
                "pantry": f"Use {nm(e.get('ingredient', ''))} from home" + (f" ({e['grams']:g} g)" if e.get("grams") else ""),
                "set": label.get(e.get("setting", ""), "").format(f"{e.get('value', 0):g}"),
                "regenerate": "Make new meals for everything not locked", "undo": "Undo the last change"}[e["op"]]
