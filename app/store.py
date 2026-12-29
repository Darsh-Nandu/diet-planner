"""Storage. Everything personal is encrypted (AES-GCM) before it reaches the database; the key lives outside it."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

import sqlalchemy as sa
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

SESSION_DAYS = 30
KEEP_VERSIONS = 20
RESET_MINUTES = 30


class Locked(RuntimeError):
    """Stored data could not be decrypted. We stop rather than plan from partial health data."""


class Conflict(RuntimeError):
    pass


def load_key() -> bytes:
    raw = os.getenv("DIET_KEY")
    if raw:
        key = base64.b64decode(raw)
        if len(key) != 32:
            raise RuntimeError("DIET_KEY must be 32 bytes, base64 encoded")
        return key
    if os.getenv("DIET_ENV", "dev") == "production":
        raise RuntimeError("DIET_KEY is required in production; refusing to start without it")
    p = Path(os.getenv("DIET_KEY_FILE", "data/dev.key"))
    if not p.exists():
        fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(base64.b64encode(secrets.token_bytes(32)))
    return base64.b64decode(p.read_bytes())


meta = sa.MetaData()
users = sa.Table("users", meta, sa.Column("id", sa.String(36), primary_key=True), sa.Column("email_hash", sa.String(64), unique=True),
                 sa.Column("pw", sa.String(200)), sa.Column("created", sa.Float), sa.Column("consent", sa.Text))
sessions = sa.Table("sessions", meta, sa.Column("token_hash", sa.String(64), primary_key=True),
                    sa.Column("user_id", sa.String(36), index=True), sa.Column("expires", sa.Float))
docs = sa.Table("docs", meta, sa.Column("user_id", sa.String(36), primary_key=True), sa.Column("kind", sa.String(20), primary_key=True),
                sa.Column("key", sa.String(64), primary_key=True), sa.Column("version", sa.Integer, nullable=False),
                sa.Column("blob", sa.LargeBinary), sa.Column("updated", sa.Float))
history = sa.Table("history", meta, sa.Column("user_id", sa.String(36), primary_key=True), sa.Column("key", sa.String(64), primary_key=True),
                   sa.Column("version", sa.Integer, primary_key=True), sa.Column("blob", sa.LargeBinary))
feedback = sa.Table("feedback", meta, sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
                    sa.Column("user_id", sa.String(36), index=True), sa.Column("dish_id", sa.String(40), index=True),
                    sa.Column("kind", sa.String(12)), sa.Column("reason", sa.String(20)), sa.Column("ts", sa.Float))
idem = sa.Table("idempotency", meta, sa.Column("user_id", sa.String(36), primary_key=True), sa.Column("key", sa.String(80), primary_key=True),
                sa.Column("request_hash", sa.String(64)), sa.Column("blob", sa.LargeBinary), sa.Column("ts", sa.Float))
resets = sa.Table("resets", meta, sa.Column("token_hash", sa.String(64), primary_key=True),
                  sa.Column("user_id", sa.String(36), index=True), sa.Column("expires", sa.Float))
_HASHING = threading.BoundedSemaphore(2)  # each check takes 32 MB, so a crowd at the door must not fill the memory
OWNED = (sessions, resets, docs, history, feedback, idem)


class Store:
    def __init__(self, url: str | None = None, key: bytes | None = None):
        url = url or os.getenv("DATABASE_URL", "sqlite:///data/diet.db")
        self.engine = sa.create_engine(url, connect_args={"timeout": 15} if url.startswith("sqlite") else {})
        if url.startswith("sqlite"):
            @sa.event.listens_for(self.engine, "connect")
            def _pragma(c, _):
                c.execute("PRAGMA journal_mode=WAL")
                c.execute("PRAGMA secure_delete=ON")
        self.key = key or load_key()
        self.aes = AESGCM(self.key)
        meta.create_all(self.engine)

    # --- encryption: the owner and record type are bound in, so blobs cannot be swapped between users ---
    def seal(self, aad: str, obj) -> bytes:
        n = secrets.token_bytes(12)
        return n + self.aes.encrypt(n, json.dumps(obj, separators=(",", ":"), default=str).encode(), aad.encode())

    def open(self, aad: str, blob: bytes):
        try:
            return json.loads(self.aes.decrypt(blob[:12], blob[12:], aad.encode()))
        except (InvalidTag, ValueError) as e:
            raise Locked("stored data could not be decrypted") from e

    @contextmanager
    def tx(self):
        with self.engine.begin() as c:
            yield c

    # --- accounts ---
    def _mail(self, email: str) -> str:
        return hmac.new(self.key, email.strip().lower().encode(), hashlib.sha256).hexdigest()

    @staticmethod
    def _pw(password: str, salt: bytes) -> bytes:
        with _HASHING:
            return hashlib.scrypt(password.encode(), salt=salt, n=2 ** 15, r=8, p=1, maxmem=2 ** 26)

    def register(self, email: str, password: str, consent: dict) -> str:
        uid, salt = str(uuid.uuid4()), secrets.token_bytes(16)
        try:
            with self.tx() as c:
                c.execute(users.insert().values(id=uid, email_hash=self._mail(email), created=time.time(), consent=json.dumps(consent),
                                                pw=f"{salt.hex()}${self._pw(password, salt).hex()}"))
        except sa.exc.IntegrityError as e:
            raise Conflict("account exists") from e
        return uid

    def login(self, email: str, password: str) -> str | None:
        with self.tx() as c:
            row = c.execute(sa.select(users.c.id, users.c.pw).where(users.c.email_hash == self._mail(email))).first()
        salt, want = (row.pw.split("$") if row else ("00" * 16, "00"))
        ok = hmac.compare_digest(self._pw(password, bytes.fromhex(salt)).hex(), want)  # same work when the account is absent
        return row.id if row and ok else None

    def new_session(self, uid: str) -> str:
        tok = secrets.token_urlsafe(32)
        with self.tx() as c:
            c.execute(sessions.delete().where(sessions.c.expires < time.time()))
            c.execute(sessions.insert().values(token_hash=hashlib.sha256(tok.encode()).hexdigest(), user_id=uid,
                                               expires=time.time() + SESSION_DAYS * 86400))
        return tok

    def user_for(self, token: str) -> str | None:
        with self.tx() as c:
            r = c.execute(sa.select(sessions.c.user_id).where(sessions.c.token_hash == hashlib.sha256(token.encode()).hexdigest(),
                                                              sessions.c.expires > time.time())).first()
        return r.user_id if r else None

    def logout(self, token: str):
        with self.tx() as c:
            c.execute(sessions.delete().where(sessions.c.token_hash == hashlib.sha256(token.encode()).hexdigest()))

    # --- forgotten passwords: only a hash of the link's token is kept ---
    def start_reset(self, email: str) -> str | None:
        """A token for a reset link, or None when no account has this email."""
        tok = secrets.token_urlsafe(32)
        with self.tx() as c:
            c.execute(resets.delete().where(resets.c.expires < time.time()))
            row = c.execute(sa.select(users.c.id).where(users.c.email_hash == self._mail(email))).first()
            if not row:
                return None
            c.execute(resets.insert().values(token_hash=hashlib.sha256(tok.encode()).hexdigest(), user_id=row.id,
                                             expires=time.time() + RESET_MINUTES * 60))
        return tok

    def finish_reset(self, token: str, password: str) -> str | None:
        """Sets the new password once. Ends every other link and every sign-in of the account, in case someone else had the old password."""
        live = sa.and_(resets.c.token_hash == hashlib.sha256(token.encode()).hexdigest(), resets.c.expires > time.time())
        with self.tx() as c:
            row = c.execute(sa.select(resets.c.user_id).where(live)).first()
        if not row:
            return None
        salt = secrets.token_bytes(16)
        pw = f"{salt.hex()}${self._pw(password, salt).hex()}"
        with self.tx() as c:
            if c.execute(resets.delete().where(live)).rowcount != 1:  # two tries at once: only one wins
                return None
            c.execute(users.update().where(users.c.id == row.user_id).values(pw=pw))
            for t in (resets, sessions):
                c.execute(t.delete().where(t.c.user_id == row.user_id))
        return row.user_id

    def delete_user(self, uid: str):
        with self.tx() as c:
            for t in OWNED:
                c.execute(t.delete().where(t.c.user_id == uid))
            c.execute(users.delete().where(users.c.id == uid))

    def export(self, uid: str) -> dict:
        with self.tx() as c:
            u = c.execute(sa.select(users.c.created, users.c.consent).where(users.c.id == uid)).first()
            ds = c.execute(sa.select(docs).where(docs.c.user_id == uid)).all()
        return {"created": u.created, "consent": json.loads(u.consent), "feedback": self.events(uid),
                "documents": [{"kind": d.kind, "key": d.key, "data": self.open(f"{uid}|{d.kind}|{d.key}", d.blob)} for d in ds]}

    # --- versioned encrypted documents ---
    def get(self, uid: str, kind: str, key: str = "") -> tuple[dict | list, int] | None:
        with self.tx() as c:
            r = c.execute(sa.select(docs).where(docs.c.user_id == uid, docs.c.kind == kind, docs.c.key == key)).first()
        return (self.open(f"{uid}|{kind}|{key}", r.blob), r.version) if r else None

    def keys(self, uid: str, kind: str) -> list[tuple[str, float]]:
        with self.tx() as c:
            return [tuple(r) for r in c.execute(sa.select(docs.c.key, docs.c.updated).where(docs.c.user_id == uid, docs.c.kind == kind)
                                                .order_by(docs.c.updated.desc()))]

    def put(self, uid: str, kind: str, obj, key: str = "", expect: int | None = None, keep_history: bool = False) -> int:
        """Atomic. If expect is given and someone else saved first, nothing changes and Conflict is raised."""
        aad = f"{uid}|{kind}|{key}"
        blob, now = self.seal(aad, obj), time.time()
        where = sa.and_(docs.c.user_id == uid, docs.c.kind == kind, docs.c.key == key)
        try:
            with self.tx() as c:
                old = c.execute(sa.select(docs.c.version, docs.c.blob).where(where)).first()
                if expect is not None and (old.version if old else 0) != expect:
                    raise Conflict("changed elsewhere")
                if not old:
                    c.execute(docs.insert().values(user_id=uid, kind=kind, key=key, version=1, blob=blob, updated=now))
                    return 1
                v = old.version + 1
                if c.execute(docs.update().where(where, docs.c.version == old.version).values(version=v, blob=blob, updated=now)).rowcount != 1:
                    raise Conflict("changed elsewhere")
                if keep_history:
                    c.execute(history.insert().values(user_id=uid, key=key, version=old.version, blob=old.blob))
                    c.execute(history.delete().where(history.c.user_id == uid, history.c.key == key, history.c.version <= v - KEEP_VERSIONS))
                return v
        except sa.exc.IntegrityError as e:
            raise Conflict("changed elsewhere") from e

    def undo(self, uid: str, key: str, expect: int) -> int:
        with self.tx() as c:
            h = c.execute(sa.select(history).where(history.c.user_id == uid, history.c.key == key)
                          .order_by(history.c.version.desc()).limit(1)).first()
            if not h:
                raise LookupError("nothing to undo")
            n = c.execute(docs.update().where(docs.c.user_id == uid, docs.c.kind == "plan", docs.c.key == key, docs.c.version == expect)
                          .values(version=expect + 1, blob=h.blob, updated=time.time())).rowcount
            if n != 1:
                raise Conflict("changed elsewhere")
            c.execute(history.delete().where(history.c.user_id == uid, history.c.key == key, history.c.version == h.version))
        return expect + 1

    # --- feedback ---
    def add_event(self, uid: str, dish_id: str, kind: str, reason: str | None):
        with self.tx() as c:
            c.execute(feedback.insert().values(user_id=uid, dish_id=dish_id, kind=kind, reason=reason, ts=time.time()))

    def events(self, uid: str) -> list[dict]:
        now = time.time()
        with self.tx() as c:
            rows = c.execute(sa.select(feedback).where(feedback.c.user_id == uid).order_by(feedback.c.id.desc()).limit(2000)).all()
        return [{"dish_id": r.dish_id, "kind": r.kind, "reason": r.reason, "age_days": (now - r.ts) / 86400} for r in rows]

    def forget_taste(self, uid: str):
        with self.tx() as c:
            c.execute(feedback.delete().where(feedback.c.user_id == uid))

    def popularity(self) -> list[tuple[str, int, int]]:
        """Counts people, not clicks, so one account cannot push a dish up."""
        good = sa.case((feedback.c.kind.in_(("like", "favourite")), feedback.c.user_id))
        poor = sa.case((feedback.c.kind == "dislike", feedback.c.user_id))
        with self.tx() as c:
            return [tuple(r) for r in c.execute(sa.select(feedback.c.dish_id, sa.func.count(sa.distinct(good)),
                                                          sa.func.count(sa.distinct(poor))).group_by(feedback.c.dish_id))]

    # --- idempotency ---
    def replay(self, uid: str, key: str, request_hash: str):
        with self.tx() as c:
            c.execute(idem.delete().where(idem.c.ts < time.time() - 86400))
            r = c.execute(sa.select(idem).where(idem.c.user_id == uid, idem.c.key == key)).first()
        if r is None:
            return None
        if r.request_hash != request_hash:
            raise Conflict("this Idempotency-Key was already used for a different request")
        return self.open(f"{uid}|idem|{key}", r.blob)

    def remember(self, uid: str, key: str, request_hash: str, response: dict):
        try:
            with self.tx() as c:
                c.execute(idem.insert().values(user_id=uid, key=key, request_hash=request_hash, ts=time.time(),
                                               blob=self.seal(f"{uid}|idem|{key}", response)))
        except sa.exc.IntegrityError:
            pass
