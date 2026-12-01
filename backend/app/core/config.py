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

    # OpenAI (the only paid service)
    openai_api_key: str = ""
    openai_model: str = "gpt-6-luna"
    openai_timeout_seconds: float = 45.0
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
    def ai_key(self) -> str:
        return self.openrouter_api_key or self.openai_api_key

    @property
    def ai_model(self) -> str:
        return self.openrouter_model if self.openrouter_api_key else self.openai_model

    @property
    def ai_fallback_models(self) -> list[str]:
        if not self.openrouter_api_key:
            return []
        return [m.strip() for m in self.openrouter_fallback_models.split(",") if m.strip()]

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
