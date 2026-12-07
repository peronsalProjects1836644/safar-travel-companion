"""Application settings, read from environment variables or a .env file."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # General
    app_name: str = "Smart Tour Companion"
    environment: str = "development"
    timezone: str = "Asia/Karachi"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    # Set true on Vercel style hosts that sit behind one trusted proxy.
    trust_proxy: bool = False

    # Database
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "smart_tour"

    # Auth
    jwt_secret: str = Field(min_length=32)
    access_token_minutes: int = 120
    refresh_token_days: int = 14
    admin_email: str = ""
    admin_password: str = ""

    # OpenAI. A small, cheap model: gpt-6-luna is OpenAI's most efficient model ($0.10 in, $0.50 out per 1M tokens).
    openai_api_key: str = ""
    openai_model: str = "gpt-6-luna"
    openai_timeout_seconds: float = 65.0
    openrouter_api_key: str = ""
    openrouter_model: str = "openrouter/free"
    openrouter_fallback_models: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    ai_plan_max_tokens: int = 4000
    ai_chat_max_tokens: int = 1000
    # Free OpenRouter models allow about 50 requests a day, so the defaults stay below that. Raise them for a paid key.
    ai_daily_limit_per_user: int = 10
    ai_daily_limit_global: int = 45
    ai_rate_limit_pause_minutes: int = 15
    # Which provider answers which feature, in order. A provider with no API key is skipped.
    ai_planner_providers: str = "openrouter,openai"
    ai_chat_providers: str = "openai,openrouter"
    # Time limits per provider attempt, so the next provider still gets a turn inside the function limit.
    ai_planner_first_timeout_seconds: float = 40.0
    ai_planner_next_timeout_seconds: float = 60.0
    ai_chat_first_token_timeout_seconds: float = 30.0
    plan_cache_days: int = 7

    # Free external services
    nominatim_contact_email: str = ""
    geocode_country_codes: str = "pk"
    weather_fresh_minutes: int = 30
    geocode_fresh_days: int = 30
    safety_fresh_days: int = 7
    # Risk planner: illustrative weights from the Safar 2.0 brief. They are settings, not validated science.
    risk_weight_weather: float = 40
    risk_weight_help: float = 25
    risk_weight_notices: float = 20
    risk_weight_reports: float = 15
    risk_notice_stale_days: int = 90
    # Road routing. The public OSRM demo server is for light use only; point this at your own OSRM or a compatible service for more.
    routing_url: str = "https://router.project-osrm.org"
    routing_fresh_hours: int = 24
    cache_stale_grace_hours: int = 24

    # Live companion
    arrival_radius_m: float = 150.0
    min_ping_seconds: float = 5.0
    delay_threshold_min: int = 15
    shift_apply_min_change: int = 10
    drive_speed_kmh: float = 30.0
    detour_factor: float = 1.3
    live_session_hours: int = 12
    share_default_hours: int = 6
    share_max_hours: int = 24

    @property
    def openrouter_models(self) -> list[str]:
        """The primary model plus fallbacks, trimmed, de-duplicated and capped at 3 (OpenRouter rejects more)."""
        models: list[str] = []
        for m in [self.openrouter_model, *self.openrouter_fallback_models.split(",")]:
            m = m.strip()
            if m and m not in models:
                models.append(m)
        return models[:3]

    @property
    def openrouter_models_trimmed(self) -> int:
        """How many distinct models were dropped because of the cap of 3."""
        seen: list[str] = []
        for m in [self.openrouter_model, *self.openrouter_fallback_models.split(",")]:
            m = m.strip()
            if m and m not in seen:
                seen.append(m)
        return max(0, len(seen) - 3)

    def providers_for(self, feature: str) -> list[str]:
        """Provider names for "planner" or "chat" in the configured order, known names only, no repeats."""
        raw = self.ai_planner_providers if feature == "planner" else self.ai_chat_providers
        out: list[str] = []
        for name in (x.strip().lower() for x in raw.split(",")):
            if name in ("openai", "openrouter") and name not in out:
                out.append(name)
        return out

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def user_agent(self) -> str:
        contact = self.nominatim_contact_email or "no-contact-configured"
        return f"SmartTourCompanion/1.0 (university project; contact: {contact})"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
