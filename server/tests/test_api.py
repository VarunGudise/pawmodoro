import pytest
from sqlalchemy import func, select

from app.config import settings
from app.db import CachedCheck, Device, Distraction, FocusSession, SessionLocal

PAGE = {"goal": "Study biology", "domain": "youtube.com", "title": "Minecraft speedrun"}


def session(client_id="s1", **changes):
    return {
        "client_id": client_id,
        "local_day": "2026-12-26",
        "planned_seconds": 1500,
        "focused_seconds": 1500,
        "completed": True,
        "distractions": [],
    } | changes


def count(table):
    with SessionLocal() as db:
        return db.scalar(select(func.count()).select_from(table))


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer wrong"}])
def test_private_routes_need_a_valid_token(client, headers):
    assert client.post("/v1/checks", json=PAGE, headers=headers).status_code == 401
    assert client.post("/v1/sessions", json=session(), headers=headers).status_code == 401
    assert client.post("/v1/rooms", headers=headers).status_code == 401


def test_same_page_is_only_checked_once(client, auth, checker):
    first = client.post("/v1/checks", json=PAGE, headers=auth).json()
    second = client.post("/v1/checks", json=PAGE | {"goal": " STUDY BIOLOGY "}, headers=auth).json()
    assert (first["source"], second["source"]) == ("checker", "cache")
    assert first["relevant"] is second["relevant"] is False
    assert checker.calls == 1


def test_a_new_goal_is_checked_again(client, auth, checker):
    client.post("/v1/checks", json=PAGE, headers=auth)
    client.post("/v1/checks", json=PAGE | {"goal": "Review games"}, headers=auth)
    assert checker.calls == 2


def test_cache_stores_no_readable_title_or_goal(client, auth):
    client.post("/v1/checks", json=PAGE, headers=auth)
    with SessionLocal() as db:
        row = db.scalar(select(CachedCheck))
        assert "minecraft" not in str(vars(row)).lower()


def test_checker_failure_is_a_503_and_is_not_cached(client, auth, checker):
    checker.available = False
    assert client.post("/v1/checks", json=PAGE, headers=auth).status_code == 503
    checker.available = True
    assert client.post("/v1/checks", json=PAGE, headers=auth).json()["source"] == "checker"


def test_checks_are_rate_limited(client, auth, monkeypatch):
    monkeypatch.setattr(settings, "checks_per_minute", 2)
    codes = [client.post("/v1/checks", json=PAGE, headers=auth).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_total_ai_calls_are_capped_but_cache_still_works(client, auth, monkeypatch):
    monkeypatch.setattr(settings, "ai_calls_per_day_total", 1)
    assert client.post("/v1/checks", json=PAGE, headers=auth).status_code == 200
    other = PAGE | {"title": "Something else"}
    assert client.post("/v1/checks", json=other, headers=auth).status_code == 429
    assert client.post("/v1/checks", json=PAGE, headers=auth).status_code == 200


@pytest.mark.parametrize(
    "change", [{"title": ""}, {"title": "x" * 301}, {"domain": "https://a.com/x"}, {"goal": " "}]
)
def test_bad_input_is_rejected(client, auth, change):
    assert client.post("/v1/checks", json=PAGE | change, headers=auth).status_code == 422


def test_saving_a_session_twice_stores_it_once(client, auth):
    body = session(distractions=[{"domain": "reddit.com", "local_hour": 21}])
    assert client.post("/v1/sessions", json=body, headers=auth).json() == {"saved": True}
    assert client.post("/v1/sessions", json=body, headers=auth).json() == {"saved": False}
    assert (count(FocusSession), count(Distraction)) == (1, 1)


def test_report_adds_up_and_finds_the_pattern(client, auth):
    at_nine = [{"domain": "youtube.com", "local_hour": 21}] * 4
    at_noon = [{"domain": "reddit.com", "local_hour": 12}]
    client.post("/v1/sessions", json=session("a", distractions=at_nine), headers=auth)
    client.post(
        "/v1/sessions",
        json=session(
            "b", local_day="2026-12-25", completed=False, focused_seconds=600, distractions=at_noon
        ),
        headers=auth,
    )
    client.post("/v1/sessions", json=session("old", local_day="2026-12-01"), headers=auth)

    report = client.get("/v1/report?today=2026-12-26&days=7", headers=auth).json()
    assert (report["total_minutes"], report["sessions"], report["completed"]) == (35, 2, 1)
    assert [day["minutes"] for day in report["daily"]] == [0, 0, 0, 0, 0, 10, 25]
    assert report["top_sites"][0] == {"domain": "youtube.com", "count": 4}
    assert (report["by_hour"][21], report["by_hour"][12]) == (4, 1)
    assert "9 PM" in report["insight"] and "youtube.com" in report["insight"]


def test_report_is_private_to_each_device(client, auth, new_token):
    client.post("/v1/sessions", json=session(), headers=auth)
    other = {"Authorization": f"Bearer {new_token()}"}
    report = client.get("/v1/report?today=2026-12-26", headers=other).json()
    assert report["sessions"] == 0
    assert "Not enough data" in report["insight"]


def test_deleting_my_data_removes_everything(client, auth):
    body = session(distractions=[{"domain": "reddit.com", "local_hour": 21}])
    client.post("/v1/sessions", json=body, headers=auth)
    assert client.delete("/v1/devices/me", headers=auth).status_code == 204
    assert [count(t) for t in (Device, FocusSession, Distraction)] == [0, 0, 0]
    assert client.get("/v1/report?today=2026-12-26", headers=auth).status_code == 401
