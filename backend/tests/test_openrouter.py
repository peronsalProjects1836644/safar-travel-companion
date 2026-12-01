from app.services.ai import AIService
from tests.conftest import make_settings


def test_openai_is_used_without_an_openrouter_key():
    s = make_settings(openai_api_key="a", openai_model="m1", openrouter_api_key="")
    assert s.ai_key == "a"
    assert s.ai_model == "m1"
    assert s.ai_fallback_models == []


def test_openrouter_wins_when_its_key_is_set():
    s = make_settings(
        openai_api_key="a", openrouter_api_key="b", openrouter_model="x/y:free", openrouter_fallback_models="p:free, q:free,"
    )
    assert s.ai_key == "b"
    assert s.ai_model == "x/y:free"
    assert s.ai_fallback_models == ["p:free", "q:free"]


def test_fallback_order_is_sent_only_for_openrouter():
    s = make_settings(openrouter_api_key="b", openrouter_model="x/y:free", openrouter_fallback_models="p:free")
    assert AIService(object(), s)._extra() == {"extra_body": {"models": ["x/y:free", "p:free"]}}
    assert AIService(object(), make_settings(openrouter_api_key=""))._extra() == {}


def test_a_rate_limit_pauses_calls_and_chat_says_so():
    import asyncio

    import httpx
    from openai import RateLimitError

    from app.services.ai import AIRateLimited

    class Limited:
        def __init__(self):
            self.calls = 0
            self.chat = type("C", (), {"completions": type("P", (), {"create": self.create})()})()

        async def create(self, **kw):
            self.calls += 1
            resp = httpx.Response(429, request=httpx.Request("POST", "https://x"))
            raise RateLimitError("limit", response=resp, body=None)

    client = Limited()
    ai = AIService(client, make_settings(openrouter_api_key="b"))

    async def run():
        async def drain():
            async for _ in ai.chat_stream("ctx", [{"role": "user", "content": "hi"}], "t"):
                pass

        for _ in range(3):
            try:
                await drain()
            except AIRateLimited:
                pass

    asyncio.run(run())
    assert client.calls == 1  # the next calls were refused without asking the provider again


def test_default_daily_limits_stay_under_the_free_model_cap():
    s = make_settings()
    assert s.ai_daily_limit_global <= 50
    assert s.ai_daily_limit_per_user <= s.ai_daily_limit_global
