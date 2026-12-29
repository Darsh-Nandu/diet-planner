import copy
import os
import secrets

os.environ.setdefault("SOLVER_WORKERS", "2")
os.environ["PLANS_PER_10_MIN"] = "1000"
os.environ.pop("CHAT_API_KEY", None)  # tests never talk to a real model

import pytest

from app.catalogue import Catalogue
from app.planner import Request
from app.safety import assess
from app.schemas import Profile
from app.targets import energy, targets

_CAT = Catalogue()
ANSWERS = dict(pregnant="no", breastfeeding="no", eating_disorder_history="no", conditions_answered=True, allergies_answered=True)
BASE = dict(age=30, sex="male", height_cm=170, weight_kg=65, activity="sedentary", **ANSWERS)


def profile(**k):
    return Profile(**{**BASE, **k})


def request_for(p=None, **k):
    p = p or profile()
    return Request(targets=targets(p, assess(p), energy(p)), **k)


@pytest.fixture
def cat():
    return copy.deepcopy(_CAT)


@pytest.fixture
def svc(tmp_path):
    from app.service import Service
    from app.store import Store
    return Service(Store(f"sqlite:///{tmp_path}/t.db", key=secrets.token_bytes(32)), copy.deepcopy(_CAT), solver_seconds=2.5)


@pytest.fixture
def client(svc):
    from fastapi.testclient import TestClient

    from app import main
    main.app.state.svc = svc
    main.login_limit.hits.clear()
    main.visitor_limit.hits.clear()
    main.join_limit.hits.clear()
    main.chat_limit.hits.clear()
    main.smart_limit.hits.clear()
    with TestClient(main.app, raise_server_exceptions=False) as c:
        r = c.post("/auth/register", json={"email": "a@example.test", "password": "correct horse 1", "consent_health_data": True, "over_18": True})
        c.headers["Authorization"] = "Bearer " + r.json()["token"]
        yield c
    main.app.state.svc = None
