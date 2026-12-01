"""Road routing for the stops of one day.

Route computation lives here, away from map drawing. Road distance and time come from an OSRM
compatible service (the public demo server by default). If it cannot answer, results fall back to a
straight-line estimate that is labelled as such and never presented as road data.
Ordering uses nearest neighbour followed by 2-opt. It is a heuristic: good, not guaranteed optimal.
"""

import hashlib
import logging

import httpx

from app.core.cache import cache_get, cache_set
from app.core.config import Settings
from app.core.geo import haversine_km, travel_minutes
from app.core.timeutil import utcnow

log = logging.getLogger("app.routing")
BIG = 10_000_000.0  # seconds, stands in for "no road found" while ordering
ALGORITHM = "Nearest neighbour then 2-opt (a heuristic: a good order, not guaranteed to be the best possible)"


def _coords(pts: list[tuple[float, float]]) -> str:
    return ";".join(f"{lng:.5f},{lat:.5f}" for lat, lng in pts)


async def road_matrix(http: httpx.AsyncClient, db, settings: Settings, pts: list[tuple[float, float]]) -> dict:
    """durations (seconds) and distances (metres) between all points, or a labelled estimate."""
    key = "route:" + hashlib.sha1(_coords(pts).encode()).hexdigest()
    hit = await cache_get(db, key)
    if hit and hit.fresh:
        return hit.value
    try:
        resp = await http.get(
            f"{settings.routing_url}/table/v1/driving/{_coords(pts)}", params={"annotations": "duration,distance"}, timeout=10
        )
        resp.raise_for_status()
        body = resp.json()
        if body.get("code") != "Ok":
            raise ValueError(body.get("code"))
        out = {"durations": body["durations"], "distances": body["distances"], "source": "osrm", "fetched_at": utcnow().isoformat()}
        await cache_set(db, key, out, settings.routing_fresh_hours * 3600, settings.cache_stale_grace_hours * 3600)
        return out
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
        log.warning("routing table failed: %s", exc)
        if hit:
            return {**hit.value, "source": "osrm", "stale": True}
    n = len(pts)
    dist = [[haversine_km(*pts[i], *pts[j]) * 1000 * settings.detour_factor for j in range(n)] for i in range(n)]
    dur = [[0 if i == j else travel_minutes(dist[i][j] / 1000, settings.drive_speed_kmh, 1.0, 0) * 60 for j in range(n)] for i in range(n)]
    return {"durations": dur, "distances": dist, "source": "estimate", "fetched_at": utcnow().isoformat()}


async def road_geometry(http: httpx.AsyncClient, settings: Settings, pts: list[tuple[float, float]]) -> list[list[float]] | None:
    if len(pts) < 2:
        return None
    try:
        resp = await http.get(
            f"{settings.routing_url}/route/v1/driving/{_coords(pts)}", params={"overview": "full", "geometries": "geojson"}, timeout=10
        )
        resp.raise_for_status()
        body = resp.json()
        if body.get("code") != "Ok":
            return None
        line = body["routes"][0]["geometry"]["coordinates"]
        step = max(1, len(line) // 400)  # keep the response small
        pts_out = [[lat, lng] for lng, lat in line[::step]]
        if line and pts_out[-1] != [line[-1][1], line[-1][0]]:
            pts_out.append([line[-1][1], line[-1][0]])
        return pts_out
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
        log.warning("routing geometry failed: %s", exc)
        return None


# ---------------------------------------------------------------- ordering (pure)

def _cost(seq: list[int], cost: list[list[float | None]]) -> float:
    return sum((cost[a][b] if cost[a][b] is not None else BIG) for a, b in zip(seq, seq[1:], strict=False))


def optimize_order(cost: list[list[float | None]], locked_pos: dict[int, int]) -> list[int]:
    """Order nodes 0..n-1 as an open path. Locked nodes keep the given position; the rest are optimised."""
    n = len(cost)
    free_slots = [p for p in range(n) if p not in locked_pos.values()]
    free_nodes = [i for i in range(n) if i not in locked_pos]
    seq: list[int | None] = [None] * n
    for node, pos in locked_pos.items():
        seq[pos] = node

    def c(a, b):
        v = cost[a][b]
        return BIG if v is None else v

    # nearest neighbour over the free slots, in order
    left = set(free_nodes)
    for p in free_slots:
        prev = seq[p - 1] if p > 0 else None
        if prev is None:
            pick = min(left, key=lambda i: (sum(c(i, j) for j in range(n) if j != i), i))
        else:
            pick = min(left, key=lambda i: (c(prev, i), i))
        seq[p] = pick
        left.discard(pick)
    best = [int(x) for x in seq]  # type: ignore[arg-type]
    best_cost = _cost(best, cost)
    improved = True
    while improved:
        improved = False
        for a in range(len(free_slots)):
            for b in range(a + 1, len(free_slots)):
                slots = free_slots[a : b + 1]
                cand = list(best)
                nodes = [best[p] for p in slots][::-1]
                for p, node in zip(slots, nodes, strict=True):
                    cand[p] = node
                cc = _cost(cand, cost)
                if cc + 1e-9 < best_cost:
                    best, best_cost, improved = cand, cc, True
    return best


def unreachable_nodes(cost: list[list[float | None]]) -> list[int]:
    n = len(cost)
    return [i for i in range(n) if n > 1 and all(cost[i][j] is None and cost[j][i] is None for j in range(n) if j != i)]


# ---------------------------------------------------------------- one day of a trip

def _leg_min(seconds: float | None) -> int | None:
    return None if seconds is None else max(1, round(seconds / 60))


async def plan_day_route(http, db, settings: Settings, stops: list[dict], order: list[str] | None, locked: list[str], optimize: bool) -> dict:
    from app.core.errors import AppError

    ids = [s["place_id"] for s in stops]
    if len(ids) < 2:
        raise AppError(422, "route_needs_two_stops", "Add at least two stops to this day to plan a route.")
    wanted = order or ids
    if sorted(wanted) != sorted(ids):
        raise AppError(422, "invalid_order", "The order must list each stop of this day exactly once.")
    if any(p not in ids for p in locked):
        raise AppError(422, "invalid_lock", "You can only lock stops that are in this day.")
    by_id = {s["place_id"]: s for s in stops}
    pts = [(by_id[i]["lat"], by_id[i]["lng"]) for i in ids]  # matrix indices follow the stored order
    m = await road_matrix(http, db, settings, pts)
    idx = {pid: k for k, pid in enumerate(ids)}
    dur, dist = m["durations"], m["distances"]
    seq = [idx[p] for p in wanted]
    if optimize:
        # Work in the wanted order: node k is wanted[k]; locked stops keep their position in it.
        sub_cost = [[dur[idx[a]][idx[b]] for b in wanted] for a in wanted]
        locked_pos = {wanted.index(p): wanted.index(p) for p in locked}
        new = optimize_order(sub_cost, locked_pos)
        seq = [idx[wanted[k]] for k in new]
    final_ids = [ids[k] for k in seq]
    legs, total_s, total_m = [], 0.0, 0.0
    bad = set()
    for a, b in zip(seq, seq[1:], strict=False):
        d_s, d_m = dur[a][b], dist[a][b]
        ok = d_s is not None and d_m is not None
        if ok:
            total_s += d_s
            total_m += d_m
        else:
            bad.add(ids[b])
        legs.append({"from_place_id": ids[a], "to_place_id": ids[b], "distance_km": round(d_m / 1000, 1) if ok else None,
                     "duration_min": _leg_min(d_s) if ok else None, "reachable": ok})
    cur = [idx[p] for p in ids]
    cur_min = round(sum((dur[a][b] or 0) for a, b in zip(cur, cur[1:], strict=False)) / 60)
    line = [[by_id[p]["lat"], by_id[p]["lng"]] for p in final_ids]
    gsrc = "straight"
    if m["source"] == "osrm" and not bad:
        g = await road_geometry(http, settings, [(by_id[p]["lat"], by_id[p]["lng"]) for p in final_ids])
        if g:
            line, gsrc = g, "osrm"
    note = (
        "Road distance and time from OpenStreetMap-based routing. Estimates only: traffic, closures and weather are not included."
        if m["source"] == "osrm" else
        "Road routing did not answer, so these are straight-line estimates, not road data. Try again later."
    )
    if m.get("stale"):
        note += " The road data is older than usual."
    return {
        "order": final_ids,
        "stops": [{"place_id": p, "name": by_id[p]["name"], "lat": by_id[p]["lat"], "lng": by_id[p]["lng"], "locked": p in locked} for p in final_ids],
        "legs": legs, "total_km": round(total_m / 1000, 1), "total_min": round(total_s / 60),
        "geometry": line, "geometry_source": gsrc, "source": m["source"], "fetched_at": m["fetched_at"],
        "algorithm": ALGORITHM if optimize else None, "unreachable": sorted(bad),
        "current_total_min": cur_min, "changed": final_ids != ids, "applied": False, "note": note,
    }
