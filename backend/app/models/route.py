from pydantic import BaseModel, Field

from app.models.common import APIModel


class RouteIn(APIModel):
    order: list[str] | None = Field(default=None, max_length=8)  # place ids in the wanted order; default is the current order
    locked: list[str] = Field(default_factory=list, max_length=8)  # place ids that must keep their position
    optimize: bool = False
    apply: bool = False


class RouteLeg(BaseModel):
    from_place_id: str
    to_place_id: str
    distance_km: float | None
    duration_min: int | None
    reachable: bool


class RouteStop(BaseModel):
    place_id: str
    name: str
    lat: float
    lng: float
    locked: bool = False


class RouteOut(BaseModel):
    order: list[str]
    stops: list[RouteStop]
    legs: list[RouteLeg]
    total_km: float
    total_min: int
    geometry: list[list[float]]  # [lat, lng] points to draw
    geometry_source: str  # osrm (follows roads) or straight (stop to stop, not roads)
    source: str  # osrm (road estimate) or estimate (straight-line based, not road data)
    fetched_at: str
    algorithm: str | None = None
    unreachable: list[str] = []
    current_total_min: int | None = None  # the same measure for the order the trip has now
    changed: bool = False
    applied: bool = False
    note: str
