"""Tries OpenRouter models against the real trip plan schema and prints which ones work.

Run: python -m scripts.check_openrouter [model ...]
Reads OPENROUTER_API_KEY from the environment or backend/.env. With no arguments it tests the current
free models that OpenRouter lists as supporting structured output. Each model costs nothing to try, but free
models have daily limits, so a 429 below means the limit was reached, not that the model is bad.
"""

import asyncio
import json
import sys
import time

import httpx
from openai import AsyncOpenAI, OpenAIError

from app.core.config import Settings
from app.services.ai import PLAN_SCHEMA, SYSTEM_PLAN

PAYLOAD = {
    "request": {"destination": "Lahore", "days": 1, "interests": ["heritage", "food"], "pace": "balanced", "budget_level": "mid"},
    "rules": {"max_stops_per_day": 4},
    "places": [
        {"id": "lahore-fort", "name": "Lahore Fort", "lat": 31.588, "lng": 74.315},
        {"id": "badshahi-mosque", "name": "Badshahi Mosque", "lat": 31.588, "lng": 74.31},
        {"id": "fort-road-food-street", "name": "Fort Road Food Street", "lat": 31.589, "lng": 74.312},
        {"id": "anarkali-bazaar", "name": "Anarkali Bazaar", "lat": 31.569, "lng": 74.318},
    ],
}


def free_structured_models() -> list[str]:
    rows = httpx.get("https://openrouter.ai/api/v1/models", timeout=30).json()["data"]
    out = []
    for m in rows:
        free = str(m["pricing"].get("prompt")) == "0" and str(m["pricing"].get("completion")) == "0"
        params = m.get("supported_parameters", [])
        if free and "structured_outputs" in params and "text" in m.get("architecture", {}).get("output_modalities", ["text"]):
            out.append(m["id"])
    return ["openrouter/free", *[m for m in out if m != "openrouter/free"]]


async def try_model(client: AsyncOpenAI, model: str, known: set[str]) -> str:
    started = time.perf_counter()
    try:
        r = await client.chat.completions.create(
            model=model,
            messages=[{"role": "system", "content": SYSTEM_PLAN}, {"role": "user", "content": json.dumps(PAYLOAD)}],
            response_format={"type": "json_schema", "json_schema": PLAN_SCHEMA},
            max_completion_tokens=1500,
        )
        data = json.loads(r.choices[0].message.content or "")
        ids = {s["place_id"] for d in data["days"] for s in d["stops"]}
        bad = ids - known
        took = time.perf_counter() - started
        if bad:
            return f"JSON ok but invented place ids {sorted(bad)} ({took:.1f}s)"
        return f"OK  {len(ids)} stops, answered by {r.model} in {took:.1f}s"
    except json.JSONDecodeError:
        return "FAILED: the answer was not valid JSON"
    except (KeyError, TypeError):
        return "FAILED: JSON did not follow the plan schema"
    except OpenAIError as exc:
        return f"FAILED: {type(exc).__name__}: {str(exc)[:120]}"


async def main() -> None:
    s = Settings(jwt_secret="check-script-only-not-a-real-secret-000000")
    if not s.openrouter_api_key:
        print("OPENROUTER_API_KEY is empty. Set it in the environment or in backend/.env.")
        sys.exit(1)
    models = sys.argv[1:] or free_structured_models()
    client = AsyncOpenAI(api_key=s.openrouter_api_key, base_url=s.openrouter_base_url, timeout=60, max_retries=0)
    known = {p["id"] for p in PAYLOAD["places"]}
    for model in models:
        print(f"{model:55} {await try_model(client, model, known)}")
        await asyncio.sleep(2)


if __name__ == "__main__":
    asyncio.run(main())
