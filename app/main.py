"""HTTP API. Run: uv run uvicorn app.main:app --port 8000   (interactive docs at /docs)"""
from __future__ import annotations

import hashlib
import ipaddress
import json
import logging
import os
import threading
import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import Field, ValidationError

from app import assistant, vision
from app.schemas import FeedbackIn, PlanSettings, Profile, Slot, Slug, Strict, WeightIn
from app.service import Problem, Service
from app.store import Conflict, Locked, Store

log = logging.getLogger("diet.api")
CONSENT_VERSION = "2026-12-28"
MAX_BODY, MAX_PHOTO = 200_000, 6_000_000


class Register(Strict):
    email: str = Field(min_length=5, max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=10, max_length=200)
    consent_health_data: bool
    over_18: bool


class Login(Strict):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class EditsIn(Strict):
    version: int = Field(ge=1)
    edits: list[dict] = Field(min_length=1, max_length=10)


class Said(Strict):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=700)


class ChatIn(Strict):
    message: str = Field(min_length=1, max_length=500)
    plan_id: Annotated[str, Field(max_length=64)] | None = None
    history: list[Said] = Field(default=[], max_length=6)


class SmartIn(Strict):
    allowed: bool


class TicketIn(Strict):
    ticket: str = Field(min_length=8, max_length=64)


class DeleteIn(Strict):
    confirm: str = Field(pattern="^DELETE$")


class Throttle:
    """Per-process attempt limit. Behind several workers, put a shared limiter in the proxy as well."""

    def __init__(self, limit: int, window: float):
        self.limit, self.window, self.hits, self.lock = limit, window, {}, threading.Lock()

    def check(self, key: str):
        now = time.monotonic()
        with self.lock:
            if len(self.hits) > 10_000:
                self.hits = {k: v for k, v in self.hits.items() if v and v[-1] > now - self.window}
            h = [t for t in self.hits.get(key, []) if t > now - self.window]
            if len(h) >= self.limit:
                raise Problem(429, "too_many", "Too many attempts. Please wait a few minutes.")
            self.hits[key] = [*h, now]

    def give_back(self, key: str):
        """The last try did not work and was not their fault, so it does not count."""
        with self.lock:
            self.hits[key] = self.hits.get(key, [])[:-1]


def visitor(req: Request) -> str:
    """Who is asking, by address. One home with IPv6 has a whole /64, so that counts as one. Behind a proxy, uvicorn must be told to trust
    it (--proxy-headers), or everyone looks like the proxy."""
    host = req.client.host if req.client else "?"
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return host
    return str(ipaddress.ip_network((ip, 64), strict=False)) if ip.version == 6 else str(ip)


class BodyLimit:
    """Refuses a request that is too large, also when it does not say its size: then it is read here first, up to the limit."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        photo = scope["path"].endswith("/pantry/photo")  # that one counts for itself while it reads
        said = dict(scope["headers"]).get(b"content-length")
        too_large = fail(413, "too_large", "That request is too large.")
        if said is not None:
            if not said.isdigit() or int(said) > (MAX_PHOTO if photo else MAX_BODY):
                return await too_large(scope, receive, send)
        elif not photo:
            parts, size, more = [], 0, True
            while more:
                m = await receive()
                parts.append(m)
                size += len(m.get("body", b""))
                more = m["type"] == "http.request" and m.get("more_body", False)
                if size > MAX_BODY:
                    return await too_large(scope, receive, send)
            rest = iter(parts)
            later = receive

            async def receive():
                return next(rest, None) or await later()
        await self.app(scope, receive, send)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not getattr(app.state, "svc", None):
        app.state.svc = Service(Store(), solver_seconds=float(os.getenv("SOLVER_SECONDS", "6")))
    finder.match = app.state.svc.match.ingredient
    yield


app = FastAPI(title="Diet planner", version="0.1.0", lifespan=lifespan)
login_limit, plan_limit = Throttle(10, 900), Throttle(int(os.getenv("PLANS_PER_10_MIN", "40")), 600)
visitor_limit, join_limit = Throttle(60, 900), Throttle(20, 3600)  # for one address, whatever emails it tries. A campus can share one.
photo_limit, photo_day = Throttle(20, 600), Throttle(15, 86400)  # the daily one is for the online reader, whose free photos everyone shares
finder = vision.Online() if os.getenv("PHOTO_MODEL") else vision.Finder()
chat_limit, smart_limit, brain = Throttle(30, 600), Throttle(40, 86400), assistant.Brain()  # one person must not use up everyone's free messages


def fail(status: int, code: str, message: str, **extra):
    return JSONResponse({"error": {"code": code, "message": message, **extra}}, status)


@app.exception_handler(Problem)
async def _problem(_, e: Problem):
    return fail(e.status, e.code, e.message, **e.extra)


def _fields(errs):
    # Never echo the submitted value: it may be health data.
    return [{"field": ".".join(str(x) for x in e["loc"] if x != "body"), "problem": e["msg"].removeprefix("Value error, ")} for e in errs]


@app.exception_handler(RequestValidationError)
async def _invalid(_, e: RequestValidationError):
    return fail(422, "invalid", "Please check the highlighted fields.", fields=_fields(e.errors()))


@app.exception_handler(ValidationError)
async def _invalid2(_, e: ValidationError):
    return fail(422, "invalid", "Please check the highlighted fields.", fields=_fields(e.errors()))


@app.exception_handler(Conflict)
async def _conflict(_, e: Conflict):
    return fail(409, "stale", "This changed somewhere else. Reload and try again.")


@app.exception_handler(Locked)
async def _locked(_, e: Locked):
    log.critical("decryption failure: check DIET_KEY")
    return fail(503, "data_locked", "Your saved data cannot be opened right now, so we will not make a plan from partial information.")


@app.exception_handler(Exception)
async def _any(req: Request, e: Exception):
    log.error("unhandled %s on %s", type(e).__name__, req.scope.get("route").path if req.scope.get("route") else "?")
    return fail(500, "internal", "Something went wrong on our side. Nothing was changed.")


@app.middleware("http")
async def _guard(req: Request, call_next):
    r: Response = await call_next(req)
    r.headers.update({"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"})
    return r


app.add_middleware(BodyLimit)


def svc(req: Request) -> Service:
    return req.app.state.svc


S = Annotated[Service, Depends(svc)]


def user(s: S, authorization: Annotated[str, Header()] = "") -> str:
    uid = s.store.user_for(authorization.removeprefix("Bearer ")) if authorization.startswith("Bearer ") else None
    if not uid:
        raise Problem(401, "signed_out", "Please sign in.")
    return uid


U = Annotated[str, Depends(user)]


# --- status ---
@app.get("/health")
def health():
    return {"ok": True}


@app.get("/ready")
def ready(s: S):
    """Shows degraded parts. The app still works with any of these missing except the catalogue and the database."""
    s.store.popularity()
    return {"ready": True, "dishes": len(s.cat.dishes), "quarantined": len(s.cat.quarantined), "taste_model": s.taste.degraded or "ok",
            "prices": {k: v if k != "stale" else len(v) for k, v in s.price_info.items()},
            "chat_model": ", ".join(brain.models) if brain.on else "off (pattern rules only)",
            "photo_model": (finder.model if finder.by else "ok") if finder.ready else "off (run ml.build_photo_model)", "counters": s.counters}


# --- account and privacy ---
@app.post("/auth/register", status_code=201)
def register(b: Register, s: S, req: Request):
    visitor_limit.check(visitor(req))
    if not b.over_18:
        raise Problem(422, "under_18", "This planner is for adults aged 18 and over.")
    if not b.consent_health_data:
        raise Problem(422, "consent", "We need your consent to store health details before you can use the planner.")
    login_limit.check("reg:" + b.email.lower())
    join_limit.check(visitor(req))
    try:
        uid = s.store.register(b.email, b.password, {"health_data": True, "version": CONSENT_VERSION, "at": time.time()})
    except Conflict:
        raise Problem(409, "account_exists", "We could not create that account. Try signing in instead.") from None
    return {"token": s.store.new_session(uid)}


@app.post("/auth/login")
def login(b: Login, s: S, req: Request):
    visitor_limit.check(visitor(req))
    login_limit.check(b.email.lower())
    uid = s.store.login(b.email, b.password)
    if not uid:
        raise Problem(401, "bad_login", "The email or password is wrong.")
    return {"token": s.store.new_session(uid)}


@app.post("/auth/logout", status_code=204)
def logout(s: S, _: U, authorization: Annotated[str, Header()] = ""):
    s.store.logout(authorization.removeprefix("Bearer "))


@app.get("/me/export")
def export(s: S, uid: U):
    return s.store.export(uid)


@app.delete("/me", status_code=204)
def delete_me(b: DeleteIn, s: S, uid: U):
    s.store.delete_user(uid)


# --- profile, targets, pantry, prices ---
@app.put("/profile")
def put_profile(p: Profile, s: S, uid: U):
    bad = [d for d in p.dislikes if d not in s.cat.ingredients]
    if bad:
        raise Problem(422, "unknown_ingredient", "We don't know: " + ", ".join(bad))
    s.save_profile(uid, p)
    return targets_view(s, uid)


@app.get("/profile")
def get_profile(s: S, uid: U):
    return s.profile(uid)


@app.get("/targets")
def targets_view(s: S, uid: U):
    dec, t, _, info = s.nutrition(uid, s.profile(uid))
    return {"safety": dec.as_dict(), "targets": None if dec.hide_numbers or not dec.can_plan else t,
            "adaptation": None if dec.hide_numbers else info}


def _known(s: Service, d: dict):
    if bad := [k for k in d if k not in s.cat.ingredients]:
        raise Problem(422, "unknown_ingredient", "We don't know: " + ", ".join(bad[:5]))


@app.put("/pantry")
def put_pantry(b: dict[Slug, Annotated[float, Field(gt=0, le=100_000)] | None], s: S, uid: U):
    _known(s, b)
    s.store.put(uid, "pantry", b)
    return b


@app.get("/pantry")
def get_pantry(s: S, uid: U):
    return s.kv(uid, "pantry")


@app.post("/pantry/photo")
async def pantry_photo(req: Request, s: S, uid: U):
    """Guesses what is in a photo (JPEG, PNG or WebP as the request body). The photo is not saved, and nothing is added to the pantry."""
    if not finder.ready:
        raise Problem(503, "photo_off", "Reading photos is not set up here. You can still tap what you have.")
    if finder.by and _said_yes(s, uid, "photo_online", finder.by) is not True:  # no photo leaves before that
        raise Problem(403, "photo_ask", f"Reading a photo here sends it to {finder.by}. Please allow that first.")
    photo_limit.check(uid)
    data = bytearray()
    async for part in req.stream():
        data += part
        if len(data) > MAX_PHOTO:
            raise Problem(413, "too_large", "That photo is too large.")
    if finder.by:
        try:
            photo_day.check(uid)
        except Problem:
            raise Problem(429, "photo_day", "You have used your photos for today. You can still tap what you have.") from None
    try:
        return {"found": await run_in_threadpool(finder.find, bytes(data))}
    except vision.BadPhoto:
        photo_day.give_back(uid)
        raise Problem(422, "bad_photo", "We can't open that photo. Please try a JPG or PNG.") from None
    except vision.Busy:
        photo_day.give_back(uid)
        raise Problem(503, "photo_busy", "Many photos are being read right now. Please try again in a minute.") from None
    except vision.Resting:
        photo_day.give_back(uid)
        raise Problem(503, "photo_resting", "The free photo reader is resting. Please try again in a minute. If it still rests, its free photos for today are used up, so tap what you have.") from None


@app.get("/pantry/photo")
def photo_state(s: S, uid: U):
    """Whether photos can be read here, who reads them (null: this server itself), and whether this person allowed that."""
    return {"available": finder.ready, "provider": finder.by, "allowed": _said_yes(s, uid, "photo_online", finder.by) if finder.by else True}


@app.put("/pantry/photo")
def photo_choice(b: SmartIn, s: S, uid: U):
    s.store.put(uid, "photo_online", {"allowed": b.allowed, "provider": finder.by, "at": time.time()})
    return photo_state(s, uid)


@app.put("/prices")
def put_prices(b: dict[Slug, Annotated[float, Field(ge=5, le=6000)]], s: S, uid: U):
    """The user's own prices in rupees per kilogram or litre."""
    _known(s, b)
    s.store.put(uid, "prices", b)
    return b


@app.get("/ingredients")
def ingredients(s: S, q: str = ""):
    if q:
        k = s.match.ingredient(q[:60])
        return {"match": k and {"key": k, "name": s.cat.ingredients[k].name}}
    return [{"key": i.key, "name": i.name, "group": i.cls, "price_estimate": i.price} for i in s.cat.ingredients.values()]


# --- dishes and taste ---
@app.get("/dishes/{dish_id}")
def dish(dish_id: Slug, s: S, uid: U):
    p = s.profile(uid) if s.store.get(uid, "profile") else None
    d = (s.cat_for(p) if p else s.cat).dishes.get(dish_id)
    if not d:
        raise Problem(404, "not_found", "Dish not found.")
    hide = s.nutrition(uid, p)[0].hide_numbers if p else False
    return {"id": d.id, "name": d.name, "region": d.region, "serving": d.serving, "minutes": d.minutes, "active_minutes": d.active, "ahead": s.ahead(d),
            "spice": d.spice, "diet": d.diet, "ingredients": [{"name": s.cat.ingredients[k].name, "grams": g} for k, g in d.grams.items()],
            "method": d.method, "allergens": sorted(d.contains), "may_contain": sorted(d.may), "mixes_need_label_check": d.unknown_allergens,
            "nutrition": None if hide else {k: None if v is None else round(v, 1) for k, v in d.nut.items()}, "notes": d.warnings,
            "recipe_status": "AI-drafted, not yet checked by a cook or dietitian"}


@app.get("/recommendations")
def recommend(s: S, uid: U, role: str = "main", limit: Annotated[int, Field(ge=1, le=50)] = 12, max_cost: float | None = None,
              max_minutes: int = 240):
    from app import planner as pl
    if role not in pl.QTY:
        raise Problem(422, "invalid", "Unknown dish type.")
    p = s.profile(uid)
    dec, t, _, _ = s.nutrition(uid, p)
    s.gate(dec)
    r = s.request(uid, p, PlanSettings(max_minutes=max(5, min(max_minutes, 240)), max_active_minutes_per_meal=240), t)
    ev, pan = s.store.events(uid), s.kv(uid, "pantry")
    beliefs = s.taste.learned(ev)
    out = []
    for d in s.cat_for(p).dishes.values():
        c = s.cat.dish_cost(d, r.prices)
        if role in d.roles and pl.passes(d, r) and (max_cost is None or (not c[3] and c[1] <= max_cost)):
            out.append({"dish": d.id, "name": d.name, "score": round(r.taste[d.id], 2), "cost": round(c[1], 1), "minutes": d.minutes,
                        "why": s.reasons(d, role, ev, beliefs, pan, dec.hide_numbers)})
    return {"dishes": sorted(out, key=lambda x: (-x["score"], x["cost"]))[:limit], "matching": len(out),
            "personalised": bool(ev), "note": None if ev else "We are still learning your tastes."}


@app.post("/feedback", status_code=201)
def add_feedback(b: FeedbackIn, s: S, uid: U):
    if b.dish_id not in s.cat.dishes:
        raise Problem(404, "not_found", "Dish not found.")
    s.store.add_event(uid, b.dish_id, b.kind, b.reason)
    return {"learned": s.taste.learned(s.store.events(uid))}


@app.get("/taste")
def taste(s: S, uid: U):
    ev = s.store.events(uid)
    return {"signals": len(ev), "learned": s.taste.learned(ev)}


@app.delete("/taste", status_code=204)
def reset_taste(s: S, uid: U):
    s.store.forget_taste(uid)


# --- plans ---
def _once(s: Service, uid: str, key: str | None, body, make):
    """Same key, same request: return the first answer instead of doing the work twice."""
    if key is None:
        return make()
    if not 8 <= len(key) <= 80:
        raise Problem(422, "invalid", "Idempotency-Key must be 8 to 80 characters.")
    h = hashlib.sha256(json.dumps(body, sort_keys=True, default=str).encode()).hexdigest()
    try:
        if (old := s.store.replay(uid, key, h)) is not None:
            return old
    except Conflict:
        raise Problem(422, "key_reused", "That Idempotency-Key was used for a different request.") from None
    out = make()
    s.store.remember(uid, key, h, out)
    return out


Key = Annotated[str | None, Header(alias="Idempotency-Key")]


@app.post("/plans", status_code=201)
def create_plan(b: PlanSettings, s: S, uid: U, key: Key = None):
    _known(s, dict.fromkeys(b.exclude_ingredients))
    plan_limit.check(uid)
    return _once(s, uid, key, ["create", b.model_dump(mode="json")], lambda: s.create(uid, b))


@app.get("/plans")
def list_plans(s: S, uid: U):
    return [{"id": k, "updated": t} for k, t in s.store.keys(uid, "plan")]


@app.get("/plans/{pid}")
def get_plan(pid: str, s: S, uid: U):
    return s.view(uid, *s.plan(uid, pid))


@app.post("/plans/{pid}/edits")
def edit_plan(pid: str, b: EditsIn, s: S, uid: U, key: Key = None):
    plan_limit.check(uid)
    return _once(s, uid, key, [pid, b.model_dump()], lambda: s.edit(uid, pid, b.version, b.edits))


@app.get("/plans/{pid}/swaps")
def swaps(pid: str, day: int, slot: Slot, dish: Slug, s: S, uid: U):
    return s.swap_options(uid, pid, day, slot, dish)


# --- chat ---
def _said_yes(s: Service, uid: str, what: str, by: str) -> bool | None:
    """None: not asked yet. A yes counts only for the company it was given for, so a new one means asking again."""
    said = s.kv(uid, what)
    return None if said.get("allowed") and said.get("provider") != by else said.get("allowed")


def _allowed(s: Service, uid: str) -> bool | None:
    return _said_yes(s, uid, "smart_chat", brain.by)


@app.post("/chat")
def chat(b: ChatIn, s: S, uid: U):
    """Saves plain facts at once, with an undo. Changes to meals are only proposed: send them to /plans/{id}/edits to make them."""
    chat_limit.check(uid)
    ok = _allowed(s, uid)
    if brain.on and ok is None and not assistant.DISTRESS.search(b.message):  # nobody's words go to another company before they said yes
        return {"ask": True, "provider": brain.by}
    smart = brain.on and ok is True
    if smart:
        try:
            smart_limit.check(uid)
        except Problem:
            smart = False  # the simple chat answers for the rest of the day
    r = assistant.talk(s, brain, uid, b.message, b.plan_id, [h.model_dump() for h in b.history], smart)
    if brain.on and ok is True and r["reply"] == assistant.SAFE_TEXT["unclear"] and r["source"] != "model":  # say why, not "I'm not sure"
        r |= {"reply": assistant.TEXT["resting"], "link": "profile"}
    return r


@app.post("/chat/undo")
def chat_undo(b: TicketIn, s: S, uid: U):
    if not assistant.undo(s, uid, b.ticket):
        raise Problem(409, "changed_since", "Something was changed after that, so it can't be undone here. You can correct it on your profile or kitchen page.")
    return {"undone": True}


@app.post("/chat/confirm")
def chat_confirm(b: TicketIn, s: S, uid: U):
    """The yes to a change that takes a protection away, such as removing an allergy."""
    if not (r := assistant.confirm(s, uid, b.ticket)):
        raise Problem(409, "changed_since", "Your answers changed after that, so nothing was saved. Please ask again.")
    return r


@app.get("/chat/smart")
def smart_state(s: S, uid: U):
    return {"available": brain.on, "provider": brain.by, "allowed": _allowed(s, uid)}


@app.put("/chat/smart")
def smart_choice(b: SmartIn, s: S, uid: U):
    s.store.put(uid, "smart_chat", {"allowed": b.allowed, "provider": brain.by, "at": time.time()})
    return smart_state(s, uid)


@app.get("/plans/{pid}/shopping-list")
def shopping(pid: str, s: S, uid: U):
    return s.shopping(uid, pid)


# --- progress ---
@app.post("/weights", status_code=201)
def add_weight(b: WeightIn, s: S, uid: U):
    for _ in range(3):  # retry if two devices save at once
        got = s.store.get(uid, "weights")
        rows, v = got if got else ([], 0)
        near = sorted(rows, key=lambda r: abs((b.day - type(b.day).fromisoformat(r["day"])).days))[:1]
        if near and abs(near[0]["weight_kg"] - b.weight_kg) > max(8, 0.1 * near[0]["weight_kg"]) and \
                abs((b.day - type(b.day).fromisoformat(near[0]["day"])).days) <= 30:
            raise Problem(422, "check_weight", "That is very different from your last weight. Please check the number.")
        rows = [r for r in rows if r["day"] != str(b.day)] + [b.model_dump(mode="json")]
        try:
            s.store.put(uid, "weights", sorted(rows, key=lambda r: r["day"])[-1000:], expect=v)
            return s.progress(uid)
        except Conflict:
            continue
    raise Problem(409, "stale", "Please try again.")


@app.get("/progress")
def progress(s: S, uid: U):
    return s.progress(uid)
