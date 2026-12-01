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
