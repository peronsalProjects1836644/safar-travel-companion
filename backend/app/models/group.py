from datetime import date, timedelta

from pydantic import BaseModel, Field, field_validator

from app.models.common import APIModel


class GroupCreate(APIModel):
    name: str = Field(min_length=1, max_length=60)
    destination: str = Field(min_length=1, max_length=80)
    start_date: date
    days: int = Field(ge=1, le=7)

    @field_validator("start_date")
    @classmethod
    def _soon(cls, v: date) -> date:
        if v < date.today() - timedelta(days=1) or v > date.today() + timedelta(days=730):
            raise ValueError("Start date must be within the next two years.")
        return v


class InviteIn(APIModel):
    hours: int = Field(default=72, ge=1, le=168)


class SuggestIn(APIModel):
    place_id: str = Field(min_length=1, max_length=120)


class VoteIn(APIModel):
    vote: bool = True


class ApproveIn(APIModel):
    day: int = Field(ge=1, le=7)


class Member(BaseModel):
    user_id: str
    name: str
    role: str


class SuggestionOut(BaseModel):
    id: str
    place_id: str
    name: str
    category: str
    by_name: str
    votes: int
    voted: bool
    status: str  # pending, approved, rejected
    day: int | None = None


class GroupStop(BaseModel):
    place_id: str
    name: str
    category: str


class GroupDay(BaseModel):
    day: int
    date: str
    stops: list[GroupStop]


class InviteState(BaseModel):
    active: bool
    expires_at: str | None = None


class GroupOut(BaseModel):
    id: str
    name: str
    destination: str
    start_date: str
    days: int
    me: str  # my role
    owner_name: str
    members: list[Member]
    suggestions: list[SuggestionOut]
    itinerary: list[GroupDay]
    invite: InviteState | None = None  # only the owner sees invite state
    max_members: int
    updated_at: str


class GroupSummary(BaseModel):
    id: str
    name: str
    destination: str
    start_date: str
    days: int
    me: str
    member_count: int


class InvitePreview(BaseModel):
    group_name: str
    destination: str
    owner_name: str
    member_count: int
    already_member: bool
    group_id: str | None = None
