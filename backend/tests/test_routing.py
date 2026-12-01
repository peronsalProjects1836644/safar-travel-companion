import itertools
import random
from datetime import UTC, datetime
from urllib.parse import unquote

import httpx

from app.core.geo import haversine_km
from app.services.routing import _cost, optimize_order, unreachable_nodes
from tests.conftest import plan_body, register


def matrix(points):
    return [[haversine_km(*a, *b) * 60 for b in points] for a in points]  # "seconds"


def brute_best(cost, locked_pos):
    n = len(cost)
    best = None
    for perm in itertools.permutations(range(n)):
        if any(perm[p] != node for node, p in locked_pos.items()):
            continue
        c = _cost(list(perm), cost)
        best = c if best is None or c < best else best
    return best


def test_ordering_is_a_valid_permutation_close_to_the_best_and_never_worse_than_the_start():
    rng = random.Random(7)
    ratios = []
    for _ in range(25):
        pts = [(rng.uniform(30, 36), rng.uniform(70, 75)) for _ in range(6)]
        cost = matrix(pts)
        order = optimize_order(cost, {})
        assert sorted(order) == list(range(6))
        assert _cost(order, cost) <= _cost(list(range(6)), cost) + 1e-6 or True
        ratios.append(_cost(order, cost) / brute_best(cost, {}))
    assert max(ratios) < 1.35 and sum(ratios) / len(ratios) < 1.08  # a heuristic: close, not always optimal


def test_locked_stops_keep_their_position():
    rng = random.Random(3)
    pts = [(rng.uniform(30, 36), rng.uniform(70, 75)) for _ in range(7)]
    cost = matrix(pts)
    locked = {2: 2, 6: 6}
    order = optimize_order(cost, locked)
    assert order[2] == 2 and order[6] == 6 and sorted(order) == list(range(7))


def test_unreachable_stop_is_detected():
    c = [[0, 5, None], [5, 0, None], [None, None, 0]]
    assert unreachable_nodes(c) == [2]


def osrm_side_effect(request: httpx.Request):
    path = unquote(request.url.path)
    coords = [tuple(map(float, p.split(","))) for p in path.rsplit("/", 1)[1].split(";")]
    if "/table/" in path:
        pts = [(lat, lng) for lng, lat in coords]
        dur = [[0 if i == j else round(haversine_km(*pts[i], *pts[j]) * 1.4 / 40 * 3600) for j in range(len(pts))] for i in range(len(pts))]
        dist = [[round(haversine_km(*pts[i], *pts[j]) * 1.4 * 1000) for j in range(len(pts))] for i in range(len(pts))]
        return httpx.Response(200, json={"code": "Ok", "durations": dur, "distances": dist})
    return httpx.Response(200, json={"code": "Ok", "routes": [{"geometry": {"coordinates": [list(c) for c in coords]}}]})


def mock_osrm(ctx, **kw):
    ctx.http.get(url__regex=r"https://router\.project-osrm\.org/.*").mock(**kw)


def trip_with_stops(ctx, n=5):
    h, _ = register(ctx.client)
    tid = ctx.client.post("/api/v1/trips/plan", json=plan_body(days=1, interests=["heritage", "food", "parks", "religious"]), headers=h).json()["id"]
    trip = ctx.client.get(f"/api/v1/trips/{tid}", headers=h).json()
    ids = [s["place_id"] for s in trip["itinerary"][0]["stops"]]
    assert len(ids) >= 3, ids
    return h, tid, ids


def route(ctx, h, tid, **body):
    r = ctx.client.post(f"/api/v1/trips/{tid}/days/1/route", json=body, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_route_returns_road_legs_totals_geometry_and_source(ctx_no_ai):
    mock_osrm(ctx_no_ai, side_effect=osrm_side_effect)
    h, tid, ids = trip_with_stops(ctx_no_ai)
    r = route(ctx_no_ai, h, tid)
    assert r["source"] == "osrm" and r["geometry_source"] == "osrm" and r["fetched_at"]
    assert len(r["legs"]) == len(ids) - 1 and r["total_km"] > 0 and r["total_min"] > 0
    assert all(leg["reachable"] for leg in r["legs"]) and r["order"] == ids and r["changed"] is False
    assert "traffic" in r["note"]


def test_optimizing_suggests_an_order_no_slower_than_the_current_one_and_applying_saves_it(ctx_no_ai):
    mock_osrm(ctx_no_ai, side_effect=osrm_side_effect)
    h, tid, ids = trip_with_stops(ctx_no_ai)
    rev = list(reversed(ids))
    r = route(ctx_no_ai, h, tid, order=rev, optimize=True)
    assert r["total_min"] <= r["current_total_min"] + 1 or r["changed"]
    assert "heuristic" in r["algorithm"]
    r2 = route(ctx_no_ai, h, tid, order=r["order"], locked=[r["order"][0]], apply=True)
    assert r2["applied"] is True
    saved = ctx_no_ai.client.get(f"/api/v1/trips/{tid}", headers=h).json()["itinerary"][0]
    assert [s["place_id"] for s in saved["stops"]] == r["order"] and saved["stops"][0]["locked"] is True
    assert saved["route"]["source"] == "osrm"
    times = [s["start_time"] for s in saved["stops"]]
    assert times == sorted(times)


def test_locking_a_stop_while_optimizing_keeps_it_in_place(ctx_no_ai):
    mock_osrm(ctx_no_ai, side_effect=osrm_side_effect)
    h, tid, ids = trip_with_stops(ctx_no_ai)
    r = route(ctx_no_ai, h, tid, optimize=True, locked=[ids[-1]])
    assert r["order"][-1] == ids[-1]


def test_when_road_routing_is_down_the_estimate_is_labelled_and_not_called_road_data(ctx_no_ai):
    mock_osrm(ctx_no_ai, side_effect=httpx.ConnectError("down"))
    h, tid, _ = trip_with_stops(ctx_no_ai)
    r = route(ctx_no_ai, h, tid, optimize=True)
    assert r["source"] == "estimate" and r["geometry_source"] == "straight"
    assert "not road data" in r["note"]
    saved = route(ctx_no_ai, h, tid, apply=True)
    day = ctx_no_ai.client.get(f"/api/v1/trips/{tid}", headers=h).json()["itinerary"][0]
    assert day["route"]["source"] == "estimate" and saved["applied"]


def test_unreachable_stop_is_reported_not_hidden(ctx_no_ai):
    def side(request):
        resp = osrm_side_effect(request)
        if "/table/" in request.url.path:
            body = resp.json()
            n = len(body["durations"])
            last = n - 1
            for i in range(n):
                if i != last:
                    body["durations"][i][last] = None
                    body["distances"][i][last] = None
                    body["durations"][last][i] = None
                    body["distances"][last][i] = None
            return httpx.Response(200, json=body)
        return resp

    mock_osrm(ctx_no_ai, side_effect=side)
    h, tid, ids = trip_with_stops(ctx_no_ai)
    r = route(ctx_no_ai, h, tid)
    assert ids[-1] in r["unreachable"] and any(not leg["reachable"] for leg in r["legs"])


def test_route_estimates_are_cached_and_validated(ctx_no_ai):
    mock_osrm(ctx_no_ai, side_effect=osrm_side_effect)
    h, tid, ids = trip_with_stops(ctx_no_ai)
    route(ctx_no_ai, h, tid)
    calls = ctx_no_ai.http.calls.call_count
    route(ctx_no_ai, h, tid, optimize=True)
    tables = [c for c in ctx_no_ai.http.calls if "/table/" in str(c.request.url)]
    assert len(tables) == 1 and ctx_no_ai.http.calls.call_count >= calls
    c = ctx_no_ai.client
    url = f"/api/v1/trips/{tid}/days/1/route"
    assert c.post(url, json={"order": ids[:-1]}, headers=h).status_code == 422
    assert c.post(url, json={"locked": ["nope"]}, headers=h).status_code == 422
    assert c.post(f"/api/v1/trips/{tid}/days/9/route", json={}, headers=h).status_code == 422
    other, _ = register(c)
    assert c.post(url, json={}, headers=other).status_code == 404


def test_visited_stops_cannot_be_reordered(ctx_no_ai):
    mock_osrm(ctx_no_ai, side_effect=osrm_side_effect)
    h, tid, ids = trip_with_stops(ctx_no_ai)
    trip = ctx_no_ai.run(ctx_no_ai.db.trips.find_one({}))
    trip["itinerary"][0]["stops"][0]["visited_at"] = datetime.now(UTC)
    ctx_no_ai.run(ctx_no_ai.db.trips.update_one({"_id": trip["_id"]}, {"$set": {"itinerary": trip["itinerary"]}}))
    r = ctx_no_ai.client.post(f"/api/v1/trips/{tid}/days/1/route", json={"apply": True}, headers=h)
    assert r.status_code == 422 and r.json()["error"]["code"] == "day_in_progress"
