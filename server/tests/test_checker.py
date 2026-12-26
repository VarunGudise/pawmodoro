"""Checks how the Claude checker treats good, odd and failed replies, without calling the API."""

from types import SimpleNamespace

import anthropic
import httpx2
import pytest

from app.checker import CheckerUnavailable, ClaudeChecker, KeywordChecker, Verdict
from app.config import Settings
from app.limits import RateLimiter

REQUEST = httpx2.Request("POST", "https://example.test")


def checker_that(result):
    def parse(**kwargs):
        parse.kwargs = kwargs
        if isinstance(result, Exception):
            raise result
        return result

    checker = ClaudeChecker(SimpleNamespace(messages=SimpleNamespace(parse=parse)))
    return checker, parse


def test_returns_the_verdict_and_passes_page_as_data():
    verdict = Verdict(relevant=True, reason="Good.")
    checker, parse = checker_that(SimpleNamespace(stop_reason="end_turn", parsed_output=verdict))
    assert checker.check("Biology", "youtube.com", "Cells") == verdict
    assert "Cells" in parse.kwargs["messages"][0]["content"]
    assert "Cells" not in parse.kwargs["system"]
    assert parse.kwargs["model"] == Settings().ai_model


@pytest.mark.parametrize(
    "result",
    [
        SimpleNamespace(stop_reason="refusal", parsed_output=None),
        SimpleNamespace(stop_reason="max_tokens", parsed_output=None),
        anthropic.APIConnectionError(request=REQUEST),
        anthropic.RateLimitError(
            "slow down", response=httpx2.Response(429, request=REQUEST), body=None
        ),
        ValueError("bad json"),
    ],
)
def test_every_failure_becomes_unavailable(result):
    checker, _ = checker_that(result)
    with pytest.raises(CheckerUnavailable):
        checker.check("Biology", "youtube.com", "Cells")


def test_missing_credentials_become_unavailable(monkeypatch, tmp_path):
    for name in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_PROFILE"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "http://127.0.0.1:9")
    with pytest.raises(CheckerUnavailable):
        ClaudeChecker().check("Biology", "youtube.com", "Cells")


def test_keyword_checker():
    check = KeywordChecker().check
    assert check("Study biology", "youtube.com", "Biology: cells explained").relevant
    assert not check("Study biology", "youtube.com", "Minecraft speedrun").relevant


def test_rate_limiter_window_slides():
    now = [0.0]
    limiter = RateLimiter(clock=lambda: now[0])
    assert [limiter.allow("a", 2, 10) for _ in range(3)] == [True, True, False]
    assert limiter.allow("b", 2, 10)
    now[0] = 10
    assert limiter.allow("a", 2, 10)


def test_host_database_urls_are_understood():
    url = Settings(database_url="postgres://u:p@h/db").sqlalchemy_url
    assert url == "postgresql+psycopg://u:p@h/db"


def test_other_tools_settings_do_not_change_ours(monkeypatch):
    monkeypatch.setenv("CLAUDE_EFFORT", "max")
    monkeypatch.setenv("CLAUDE_MODEL", "something-else")
    chosen = Settings(_env_file=None)
    assert (chosen.ai_effort, chosen.ai_model) == ("low", "claude-opus-5-6")
