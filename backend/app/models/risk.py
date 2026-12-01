from datetime import date

from pydantic import BaseModel, Field

from app.models.common import APIModel


class RiskFactor(BaseModel):
    key: str  # weather, help, notices, reports
    label: str
    weight: float
    status: str  # ok, watch, warning, missing
    risk: int | None = None  # 0 (low) to 100 (high); None when there is no usable data
    detail: str
    source: str | None = None
    fetched_at: str | None = None
    stale: bool = False


class RiskSuggestion(BaseModel):
    type: str  # swap_days or indoor
    text: str
    with_day: int | None = None
    places: list[dict] = []


class RiskDay(BaseModel):
    day: int
    date: str
    status: str  # ok, watch, warning, insufficient
    headline: str
    score: int | None = None
    coverage: int  # share of the configured weight that had usable data, in percent
    factors: list[RiskFactor]
    suggestion: RiskSuggestion | None = None


class RiskReport(BaseModel):
    trip_id: str
    generated_at: str
    status: str  # worst day status
    days: list[RiskDay]
    weights: dict[str, float]
    disclaimer: str


class NoticeIn(APIModel):
    destination: str = Field(min_length=1, max_length=80)
    title: str = Field(min_length=1, max_length=80)
    detail: str = Field(min_length=1, max_length=300)
    severity: str = Field(pattern="^(info|caution|warning)$")
    source: str = Field(min_length=2, max_length=120)
    starts_on: date | None = None
    ends_on: date | None = None


class SwapDaysIn(APIModel):
    day_a: int = Field(ge=1, le=7)
    day_b: int = Field(ge=1, le=7)
