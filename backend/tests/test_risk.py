from datetime import date, timedelta

import httpx

from app.core.timeutil import utcnow
from tests.conftest import admin_headers, plan_body, register


def forecast(codes, probs=None, tmax=28.0):
    start = date.today() + timedelta(days=2)
    n = len(codes)
    return {
        "current": {"time": "x", "temperature_2m": 20, "weather_code": codes[0], "wind_speed_10m": 5, "precipitation": 0},
        "daily": {
            "time": [(start + timedelta(days=i)).isoformat() for i in range(n + 3)],
            "weather_code": codes + [1, 1, 1],
            "temperature_2m_max": [tmax] * (n + 3),
            "temperature_2m_min": [14.0] * (n + 3),
            "precipitation_probability_max": (probs or [5] * n) + [5, 5, 5],
        },
    }


def make_trip(ctx, days_ahead=2, days=2):
    h, _ = register(ctx.client)
    body = plan_body(start_date=(date.today() + timedelta(days=days_ahead)).isoformat(), days=days)
    r = ctx.client.post("/api/v1/trips/plan", json=body, headers=h)
    assert r.status_code == 201, r.text
    return h, r.json()["id"]


def risk(ctx, h, tid):
    r = ctx.client.get(f"/api/v1/trips/{tid}/risk", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def set_weather(ctx, **kw):
    ctx.weather.mock(return_value=httpx.Response(200, json=forecast(**kw)))


def test_normal_weather_shows_no_concerns_and_lists_sources(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[1, 1])
    h, tid = make_trip(ctx_no_ai)
    rep = risk(ctx_no_ai, h, tid)
    d = rep["days"][0]
    assert d["status"] == "ok" and d["suggestion"] is None
    keys = {f["key"]: f for f in d["factors"]}
    assert keys["weather"]["source"] == "Open-Meteo forecast" and keys["weather"]["fetched_at"]
    assert keys["help"]["status"] in ("ok", "watch") and keys["help"]["risk"] is not None
    assert "disclaimer" in rep and "not an official safety rating" in rep["disclaimer"]


def test_traveller_reports_and_missing_notices_are_not_counted_as_safe(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[1, 1])
    h, tid = make_trip(ctx_no_ai)
    d = risk(ctx_no_ai, h, tid)["days"][0]
    keys = {f["key"]: f for f in d["factors"]}
    assert keys["reports"]["status"] == "missing" and keys["reports"]["risk"] is None
    assert keys["notices"]["status"] == "missing" and "does not mean" in keys["notices"]["detail"]
    assert d["coverage"] == 65  # 40 weather + 25 help of 100 configured weight


def test_severe_weather_warns_that_day_and_offers_a_swap(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[95, 1])
    h, tid = make_trip(ctx_no_ai)
    trip = ctx_no_ai.run(ctx_no_ai.db.trips.find_one({}))
    museum = ctx_no_ai.run(ctx_no_ai.db.places.find_one({"_id": "lahore-museum-lahore"}))
    trip["itinerary"][1]["stops"] = [{**trip["itinerary"][1]["stops"][0], "place_id": museum["_id"], "name": museum["name"], "indoor": True}]
    for s in trip["itinerary"][0]["stops"]:
        s["indoor"] = False
    ctx_no_ai.run(ctx_no_ai.db.trips.update_one({"_id": trip["_id"]}, {"$set": {"itinerary": trip["itinerary"]}}))
    rep = risk(ctx_no_ai, h, tid)
    bad, good = rep["days"]
    assert bad["status"] == "warning" and "thunderstorm" in bad["factors"][0]["detail"].lower()
    assert good["status"] == "ok"
    assert bad["suggestion"]["type"] == "swap_days" and bad["suggestion"]["with_day"] == 2
    assert rep["status"] == "warning"
    swapped = ctx_no_ai.client.post(f"/api/v1/trips/{tid}/swap-days", json={"day_a": 1, "day_b": 2}, headers=h)
    assert swapped.status_code == 200
    assert swapped.json()["itinerary"][0]["stops"][0]["place_id"] == "lahore-museum-lahore"
    again = risk(ctx_no_ai, h, tid)["days"][0]
    assert again["status"] == "ok" and "indoors" in again["factors"][0]["detail"]


def test_heavy_rain_with_outdoor_plans_suggests_indoor_places(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[65, 65], probs=[90, 90])
    h, _ = register(ctx_no_ai.client)
    body = plan_body(start_date=(date.today() + timedelta(days=2)).isoformat(), days=1, interests=["food"])
    tid = ctx_no_ai.client.post("/api/v1/trips/plan", json=body, headers=h).json()["id"]
    d = risk(ctx_no_ai, h, tid)["days"][0]
    assert d["status"] == "warning"
    assert d["suggestion"]["type"] == "indoor"
    assert any(p["name"] == "Lahore Museum" for p in d["suggestion"]["places"])


def test_weather_api_failure_says_insufficient_information(ctx_no_ai):
    ctx_no_ai.weather.mock(side_effect=httpx.ConnectError("down"))
    h, tid = make_trip(ctx_no_ai)
    d = risk(ctx_no_ai, h, tid)["days"][0]
    assert d["status"] == "insufficient" and d["score"] is None
    assert d["factors"][0]["status"] == "missing" and "did not answer" in d["factors"][0]["detail"]


def test_a_date_beyond_the_forecast_is_insufficient_not_safe(ctx_no_ai):
    h, tid = make_trip(ctx_no_ai, days_ahead=40)
    d = risk(ctx_no_ai, h, tid)["days"][0]
    assert d["status"] == "insufficient" and "days ahead" in d["factors"][0]["detail"]


def test_stale_forecast_is_labelled_and_never_shown_as_all_clear(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[1, 1])
    h, tid = make_trip(ctx_no_ai)
    assert risk(ctx_no_ai, h, tid)["days"][0]["status"] == "ok"
    past = utcnow() - timedelta(minutes=5)
    ctx_no_ai.run(ctx_no_ai.db.cache.update_many({"_id": {"$regex": "^wx:"}}, {"$set": {"fresh_until": past}})) if hasattr(ctx_no_ai.db.cache, "update_many") else None
    for doc in ctx_no_ai.run(ctx_no_ai.db.cache.find({}).to_list(length=None)):
        if str(doc["_id"]).startswith("wx:"):
            ctx_no_ai.run(ctx_no_ai.db.cache.update_one({"_id": doc["_id"]}, {"$set": {"fresh_until": past}}))
    ctx_no_ai.weather.mock(side_effect=httpx.ConnectError("down"))
    d = risk(ctx_no_ai, h, tid)["days"][0]
    assert d["factors"][0]["stale"] is True
    assert d["status"] == "insufficient" and "out of date" in d["headline"]


def test_no_listed_hospital_is_flagged_with_the_listing_caveat(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[1, 1])
    ctx_no_ai.overpass.mock(return_value=httpx.Response(200, json={"elements": []}))
    h, tid = make_trip(ctx_no_ai)
    f = {x["key"]: x for x in risk(ctx_no_ai, h, tid)["days"][0]["factors"]}["help"]
    assert f["status"] == "watch" and "incomplete" in f["detail"]


def test_emergency_listing_outage_is_missing_data_not_a_risk_score(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[1, 1])
    ctx_no_ai.overpass.mock(side_effect=httpx.ConnectError("down"))
    ctx_no_ai.nominatim.mock(side_effect=httpx.ConnectError("down"))
    h, tid = make_trip(ctx_no_ai)
    d = risk(ctx_no_ai, h, tid)["days"][0]
    f = {x["key"]: x for x in d["factors"]}["help"]
    assert f["status"] == "missing" and f["risk"] is None
    assert d["coverage"] == 40


def test_reviewed_notices_count_and_old_ones_do_not(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[1, 1])
    h, tid = make_trip(ctx_no_ai)
    a = admin_headers(ctx_no_ai.client)
    body = {"destination": "Lahore", "title": "Road works", "detail": "Fort Road is partly closed.", "severity": "warning", "source": "City notice"}
    assert ctx_no_ai.client.post("/api/v1/admin/notices", json=body, headers=a).status_code == 201
    d = risk(ctx_no_ai, h, tid)["days"][0]
    n = {x["key"]: x for x in d["factors"]}["notices"]
    assert n["status"] == "warning" and n["source"] == "City notice" and n["fetched_at"]
    assert d["status"] == "warning"
    old = utcnow() - timedelta(days=200)
    for doc in ctx_no_ai.run(ctx_no_ai.db.notices.find({}).to_list(length=None)):
        ctx_no_ai.run(ctx_no_ai.db.notices.update_one({"_id": doc["_id"]}, {"$set": {"updated_at": old}}))
    d = risk(ctx_no_ai, h, tid)["days"][0]
    n = {x["key"]: x for x in d["factors"]}["notices"]
    assert n["status"] == "missing" and n["stale"] is True and "out of date" in n["detail"]
    assert d["status"] == "ok" or d["status"] == "insufficient"


def test_notices_are_admin_only_and_risk_is_owner_only(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[1, 1])
    h, tid = make_trip(ctx_no_ai)
    body = {"destination": "Lahore", "title": "x", "detail": "y", "severity": "info", "source": "src"}
    assert ctx_no_ai.client.post("/api/v1/admin/notices", json=body, headers=h).status_code == 403
    other, _ = register(ctx_no_ai.client)
    assert ctx_no_ai.client.get(f"/api/v1/trips/{tid}/risk", headers=other).status_code == 404
    assert ctx_no_ai.client.get(f"/api/v1/trips/{tid}/risk").status_code == 401


def test_the_evaluation_is_saved_with_the_trip_and_weights_are_configurable(ctx_no_ai):
    set_weather(ctx_no_ai, codes=[1, 1])
    h, tid = make_trip(ctx_no_ai)
    rep = risk(ctx_no_ai, h, tid)
    assert rep["weights"] == {"weather": 40, "help": 25, "notices": 20, "reports": 15}
    saved = ctx_no_ai.run(ctx_no_ai.db.trips.find_one({}))
    assert saved["risk"]["generated_at"] == rep["generated_at"]


def test_swapping_is_validated(ctx_no_ai):
    h, tid = make_trip(ctx_no_ai)
    c = ctx_no_ai.client
    assert c.post(f"/api/v1/trips/{tid}/swap-days", json={"day_a": 1, "day_b": 1}, headers=h).status_code == 422
    assert c.post(f"/api/v1/trips/{tid}/swap-days", json={"day_a": 1, "day_b": 5}, headers=h).status_code == 422
