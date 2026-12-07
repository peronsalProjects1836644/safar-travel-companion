import asyncio
import json
import logging

import httpx
import pytest
from openai import APIStatusError, RateLimitError

from app.core.config import Settings
from app.services.ai import AIInvalid, AIRateLimited, AIService, AIUnavailable
from tests.conftest import build_ctx, make_settings, register
from tests.test_planner import GOOD, plan_body

PLAN = json.dumps({"title": "t", "summary": "s", "tips": [], "days": []})


def status_error(code: int):
    resp = httpx.Response(code, request=httpx.Request("POST", "https://x"))
    cls = RateLimitError if code == 429 else APIStatusError
    return cls("failed", response=resp, body=None)


class Fake:
    """A client whose answers are scripted. Items: JSON text, an Exception, 'hang', or ('stream', [chunks])."""

    def __init__(self, *script):
        self.script = list(script)
        self.calls = []
        self.chat = type("Chat", (), {"completions": type("Comp", (), {"create": self.create})()})()

    async def create(self, **kw):
        self.calls.append(kw)
        item = self.script.pop(0) if self.script else PLAN
        if item == "hang":
            await asyncio.sleep(5)
        if isinstance(item, Exception):
            raise item
        if kw.get("stream"):
            chunks = item[1] if isinstance(item, tuple) else [item]
            return self._stream(chunks)
        message = type("M", (), {"content": item, "refusal": None})()
        return type("R", (), {"choices": [type("C", (), {"message": message})()]})()

    async def _stream(self, chunks):
        for text in chunks:
            yield type("K", (), {"choices": [type("C", (), {"delta": type("D", (), {"content": text})()})()]})()


def svc(clients, **kw):
    return AIService(clients, make_settings(**kw))


def run(coro):
    return asyncio.run(coro)


def accept(raw):
    if not raw.get("title"):
        raise ValueError("no title")
    return raw


async def plan(ai):
    return await ai.plan({"x": 1}, lambda raw: raw, "tag")


async def chat(ai):
    return [p async for p in ai.chat_stream("ctx", [{"role": "user", "content": "hi"}], "tag")]


# ---- planner chain: openrouter, then openai -------------------------------------------------

def test_planner_uses_the_first_provider_when_it_works():
    a, b = Fake(PLAN), Fake(PLAN)
    assert run(plan(svc({"openrouter": a, "openai": b}))) == json.loads(PLAN)
    assert len(a.calls) == 1 and len(b.calls) == 0


def test_planner_moves_to_the_second_provider_when_the_first_fails():
    a, b = Fake(status_error(500)), Fake(PLAN)
    run(plan(svc({"openrouter": a, "openai": b})))
    assert len(a.calls) == 1 and len(b.calls) == 1


@pytest.mark.parametrize("bad", ["not json", "", "{}"])
def test_planner_moves_on_for_bad_json_or_empty_output(bad):
    a, b = Fake(bad), Fake(PLAN)
    ai = svc({"openrouter": a, "openai": b})

    async def go():
        return await ai.plan({"x": 1}, accept, "tag")

    run(go())
    assert len(a.calls) == 1 and len(b.calls) == 1


def test_planner_moves_on_for_a_4xx_and_for_a_timeout():
    for first in (status_error(400), "hang"):
        a, b = Fake(first), Fake(PLAN)
        run(plan(svc({"openrouter": a, "openai": b}, ai_planner_first_timeout_seconds=0.05)))
        assert len(b.calls) == 1


def test_planner_fails_clearly_when_every_provider_fails():
    a, b = Fake(status_error(500)), Fake(status_error(503))
    with pytest.raises(AIUnavailable):
        run(plan(svc({"openrouter": a, "openai": b})))


def test_planner_reports_invalid_when_every_provider_gives_unusable_plans():
    a, b = Fake("nope"), Fake("nope", "nope")
    ai = svc({"openrouter": a, "openai": b})
    with pytest.raises(AIInvalid):
        run(plan(ai))
    assert len(a.calls) == 1 and len(b.calls) == 2  # the last provider may retry once with the reason


def test_planner_skips_a_provider_with_no_key():
    b = Fake(PLAN)
    ai = svc({"openai": b})
    assert [p["provider"] for p in ai.describe("planner")] == ["openai"]
    run(plan(ai))
    assert len(b.calls) == 1


def test_no_provider_at_all_is_unavailable():
    ai = svc({})
    assert not ai.available and not ai.can("planner") and not ai.can("chat")
    with pytest.raises(AIUnavailable):
        run(plan(ai))


# ---- chat chain: openai, then openrouter ---------------------------------------------------------

def test_chat_uses_openai_first():
    a, b = Fake(("stream", ["Hel", "lo"])), Fake(("stream", ["other"]))
    assert run(chat(svc({"openai": a, "openrouter": b}))) == ["Hel", "lo"]
    assert len(a.calls) == 1 and len(b.calls) == 0


def test_chat_moves_to_openrouter_when_openai_fails_or_is_empty():
    for first in (status_error(500), ("stream", []), "hang"):
        a, b = Fake(first), Fake(("stream", ["ok"]))
        assert run(chat(svc({"openai": a, "openrouter": b}, ai_chat_first_token_timeout_seconds=0.05))) == ["ok"]


def test_chat_fails_clearly_when_both_fail():
    a, b = Fake(status_error(500)), Fake(status_error(502))
    with pytest.raises(AIUnavailable):
        run(chat(svc({"openai": a, "openrouter": b})))


def test_chat_with_only_one_key_uses_that_provider():
    b = Fake(("stream", ["solo"]))
    ai = svc({"openrouter": b})
    assert run(chat(ai)) == ["solo"]
    assert [p["provider"] for p in ai.describe("chat")] == ["openrouter"]


def test_a_provider_rate_limit_pauses_it_and_chat_says_so():
    a = Fake(status_error(429))
    ai = svc({"openai": a})
    for _ in range(3):
        with pytest.raises(AIUnavailable):
            run(chat(ai))
    assert len(a.calls) == 1  # later calls were refused without asking the provider again
    with pytest.raises(AIRateLimited):
        run(chat(ai))


def test_provider_orders_can_be_changed_by_settings():
    a, b = Fake(PLAN), Fake(PLAN)
    run(plan(svc({"openrouter": a, "openai": b}, ai_planner_providers="openai,openrouter")))
    assert len(b.calls) == 1 and len(a.calls) == 0


# ---- the 3 model cap -----------------------------------------------------------------------------

def test_openrouter_models_are_capped_trimmed_and_deduplicated(caplog):
    s = make_settings(openrouter_model=" a/one:free ", openrouter_fallback_models="b/two:free, a/one:free,,c/three:free,d/four:free,e/five:free")
    assert s.openrouter_models == ["a/one:free", "b/two:free", "c/three:free"]
    assert s.openrouter_models_trimmed == 2
    with caplog.at_level(logging.WARNING, logger="app.ai"):
        AIService({}, s)
    assert "at most 3 models" in caplog.text


def test_the_models_array_sent_to_openrouter_never_exceeds_three():
    a = Fake(PLAN)
    ai = svc({"openrouter": a}, openrouter_model="m1", openrouter_fallback_models="m2,m3,m4,m5")
    run(plan(ai))
    assert a.calls[0]["extra_body"]["models"] == ["m1", "m2", "m3"]
    assert a.calls[0]["model"] == "m1"


def test_a_single_openrouter_model_sends_no_models_array():
    a = Fake(PLAN)
    run(plan(svc({"openrouter": a}, openrouter_model="m1", openrouter_fallback_models="")))
    assert "extra_body" not in a.calls[0]


def test_defaults_are_openrouter_then_openai_for_plans_and_the_reverse_for_chat():
    s = Settings(jwt_secret="t" * 40, _env_file=None)
    assert s.providers_for("planner") == ["openrouter", "openai"]
    assert s.providers_for("chat") == ["openai", "openrouter"]
    assert s.openai_model == "gpt-6-luna" and s.openrouter_model == "openrouter/free"
    assert s.ai_daily_limit_per_user == 10 and s.ai_daily_limit_global == 45


# ---- daily limit counts only usable answers ------------------------------------------------------

def test_a_failed_plan_does_not_use_up_the_daily_limit():
    for ctx in build_ctx(make_settings(ai_daily_limit_per_user=1)):
        ctx.ai.queue.append(RuntimeError("provider down"))
        headers, _ = register(ctx.client)
        first = ctx.client.post("/api/v1/trips/plan", json=plan_body(), headers=headers).json()
        assert first["source"] == "rules"
        assert ctx.client.get("/api/v1/ai/status", headers=headers).json()["remaining_today"] == 1
        ctx.ai.queue.append(GOOD)
        second = ctx.client.post("/api/v1/trips/plan", json=plan_body(pace="packed"), headers=headers).json()
        assert second["source"] == "ai"  # the failed call did not use the one allowed call
        assert ctx.client.get("/api/v1/ai/status", headers=headers).json()["remaining_today"] == 0


def test_a_failed_chat_does_not_use_up_the_daily_limit():
    for ctx in build_ctx(make_settings(ai_daily_limit_per_user=1)):
        headers, _ = register(ctx.client)
        body = {"messages": [{"role": "user", "content": "hi"}]}
        ctx.ai.stream_chunks = []  # an empty answer is a failure
        r = ctx.client.post("/api/v1/ai/chat", json=body, headers=headers)
        assert "error" in r.text
        assert ctx.client.get("/api/v1/ai/status", headers=headers).json()["remaining_today"] == 1
        ctx.ai.stream_chunks = ["Hello"]
        assert "Hello" in ctx.client.post("/api/v1/ai/chat", json=body, headers=headers).text
        assert ctx.client.get("/api/v1/ai/status", headers=headers).json()["remaining_today"] == 0


def test_the_global_daily_limit_counts_only_usable_answers():
    for ctx in build_ctx(make_settings(ai_daily_limit_global=1)):
        ctx.ai.queue.append(RuntimeError("down"))
        h1, _ = register(ctx.client)
        h2, _ = register(ctx.client)
        assert ctx.client.post("/api/v1/trips/plan", json=plan_body(), headers=h1).json()["source"] == "rules"
        ctx.ai.queue.append(GOOD)
        assert ctx.client.post("/api/v1/trips/plan", json=plan_body(pace="packed"), headers=h2).json()["source"] == "ai"


# ---- status endpoint -----------------------------------------------------------------------------

def test_status_lists_providers_and_models_but_never_keys():
    s = make_settings(openai_api_key="sk-secret-openai-0000", openrouter_api_key="sk-or-secret-0000", openrouter_model="m1", openrouter_fallback_models="m2")
    for ctx in build_ctx(s):
        headers, _ = register(ctx.client)
        r = ctx.client.get("/api/v1/ai/status", headers=headers)
        data = r.json()
        assert data["available"] and data["planner_available"] and data["chat_available"]
        assert data["daily_limit_per_user"] == ctx.settings.ai_daily_limit_per_user and data["daily_limit_global"] == ctx.settings.ai_daily_limit_global
        assert [p["provider"] for p in data["chat"]["providers"]] == ["openai"]  # the fake is injected as openai
        assert data["planner"]["providers"][0]["models"] == [ctx.settings.openai_model]
        assert "sk-secret" not in r.text and "sk-or-secret" not in r.text


def test_status_with_no_ai_configured():
    for ctx in build_ctx(ai_enabled=False):
        headers, _ = register(ctx.client)
        data = ctx.client.get("/api/v1/ai/status", headers=headers).json()
        assert not data["available"] and data["planner"]["providers"] == [] and data["chat"]["providers"] == [] and data["model"] is None
