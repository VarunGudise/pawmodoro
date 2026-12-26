"""Tests use an in-memory database and a scripted checker, so they are fast, free and offline."""

import os

# A separate name on purpose: these tests erase the database they run against.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "sqlite://")
os.environ["CHECKER"] = "keyword"

import pytest
from fastapi.testclient import TestClient

from app.checker import CheckerUnavailable, Verdict, get_checker
from app.db import Base, engine
from app.limits import limiter
from app.main import app


class ScriptedChecker:
    def __init__(self):
        self.calls = 0
        self.available = True
        self.relevant = False

    def check(self, goal, domain, title):
        self.calls += 1
        if not self.available:
            raise CheckerUnavailable("down")
        return Verdict(relevant=self.relevant, reason="Because.")


@pytest.fixture
def checker():
    return ScriptedChecker()


@pytest.fixture
def client(checker):
    Base.metadata.drop_all(engine)
    limiter.reset()
    app.dependency_overrides[get_checker] = lambda: checker
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def new_token(client):
    return lambda: client.post("/v1/devices").json()["token"]


@pytest.fixture
def auth(new_token):
    return {"Authorization": f"Bearer {new_token()}"}
