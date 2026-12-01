"""Risk-aware planning: explains what could affect each day of a trip, from data we can name.

This is a decision aid, not an official safety rating. Every factor carries its source and the
time it was fetched. Missing, stale or conflicting data is shown as such and never as "all clear".
"""

import logging
from datetime import date, timedelta

from app.core.config import Settings
from app.core.timeutil import as_utc, utcnow
from app.services import safety as safety_svc
from app.services import weather as weather_svc

log = logging.getLogger("app.risk")

DISCLAIMER = (
    "This is a planning aid built from the sources listed, not an official safety rating or a guarantee. "
    "Check local conditions before you travel."
)
FORECAST_DAYS = 16  # Open-Meteo forecast horizon we request
HELP_RADIUS_M = 15_000
LABELS = {"weather": "Weather forecast", "help": "Nearby emergency help", "notices": "Destination notices", "reports": "Traveller reports"}
ORDER = {"ok": 0, "insufficient": 1, "watch": 2, "warning": 3}


def weights(settings: Settings) -> dict[str, float]:
    return {
        "weather": settings.risk_weight_weather, "help": settings.risk_weight_help,
        "notices": settings.risk_weight_notices, "reports": settings.risk_weight_reports,
    }


def _factor(key, w, status, risk, detail, source=None, fetched_at=None, stale=False) -> dict:
    return {"key": key, "label": LABELS[key], "weight": w, "status": status, "risk": risk, "detail": detail,
            "source": source, "fetched_at": fetched_at, "stale": stale}


def _status_for(risk: int) -> str:
    return "warning" if risk >= 70 else "watch" if risk >= 40 else "ok"


# ---------- weather
def weather_risk(day: dict, all_indoor: bool = False) -> tuple[int, str, bool]:
    """Returns (risk 0-100, plain reason, mixed_signals) for one forecast day."""
    code, prob = day.get("code"), day.get("precip_probability") or 0
    tmax, tmin = day.get("temp_max_c"), day.get("temp_min_c")
    label = str(day.get("label", "")).lower()
    reasons: list[str] = []
    risk = 5
    if code in (95, 96, 99):
        risk, _ = 90, reasons.append(f"{label} forecast")
    elif code in (65, 66, 67, 75, 82, 86):
        risk, _ = 80, reasons.append(f"{label} forecast")
    elif code in (61, 63, 71, 73, 77, 80, 81, 85):
        risk, _ = 55, reasons.append(f"{label} forecast")
    elif code in (51, 53, 55, 56, 57):
        risk, _ = 30, reasons.append(f"{label} forecast")
    elif code in (45, 48):
        risk, _ = 35, reasons.append("fog can slow travel and hide views")
    if prob >= 80 and risk < 60:
        risk = 60
        reasons.append(f"{prob}% chance of precipitation")
    elif prob >= 60 and risk < 40:
        risk = 40
        reasons.append(f"{prob}% chance of precipitation")
    if tmax is not None and tmax >= 40:
        risk = max(risk, 60)
        reasons.append(f"high of {round(tmax)}°C")
    elif tmax is not None and tmax >= 36:
        risk = max(risk, 35)
        reasons.append(f"hot, up to {round(tmax)}°C")
    if tmin is not None and tmin <= -5:
        risk = max(risk, 45)
        reasons.append(f"low of {round(tmin)}°C")
    wet_only = risk > 5 and not ((tmax is not None and tmax >= 36) or (tmin is not None and tmin <= -5))
    if all_indoor and wet_only and risk > 30:
        risk = 30
        reasons.append("your planned stops are indoors, which lowers the effect")
    mixed = code in (0, 1, 2) and prob >= 70
    if mixed:
        reasons.append("the forecast gives mixed signals (clear sky but a high chance of rain)")
    return risk, ("; ".join(reasons).capitalize() + "." if reasons else "No weather concerns in the forecast."), mixed


async def _weather_for_trip(http, db, settings, trip) -> tuple[dict | None, str | None]:
    today = date.today()
    start = date.fromisoformat(trip["start_date"])
    reach = (start - today).days + trip["days"]
    if reach > FORECAST_DAYS:
        return None, "beyond_horizon"
    stop = next((s for d in trip["itinerary"] for s in d["stops"]), None)
    if not stop:
        return None, "no_stops"
    try:
        return await weather_svc.get_weather(http, db, settings, stop["lat"], stop["lng"], max(1, min(FORECAST_DAYS, reach + 1))), None
    except Exception as exc:  # noqa: BLE001 - any upstream failure must degrade to "missing"
        log.warning("risk weather lookup failed: %s", exc)
        return None, "unavailable"


# ---------- nearby help
async def _help_for_trip(http, db, settings, trip) -> dict | None:
    stop = next((s for d in trip["itinerary"] for s in d["stops"]), None)
    if not stop:
        return None
    try:
        return await safety_svc.nearby_help(http, db, settings, stop["lat"], stop["lng"], "hospital", HELP_RADIUS_M)
    except Exception as exc:  # noqa: BLE001
        log.warning("risk help lookup failed: %s", exc)
        return None


def help_factor(w: float, data: dict | None) -> dict:
    src = "OpenStreetMap volunteers via Overpass (completeness varies)"
    if data is None or data.get("source") == "unavailable":
        return _factor("help", w, "missing", None, "Hospital listings could not be loaded, so nearby help is not assessed.", src)
    n = len(data["items"])
    stale = data["source"] == "stale"
    if n == 0:
        return _factor("help", w, "watch", 55, f"No hospital is listed within {HELP_RADIUS_M // 1000} km. The listing may be incomplete, so check before you go.", src, stale=stale)
    nearest = data["items"][0]["distance_km"]
    risk = 25 if n <= 2 else 5
    return _factor("help", w, _status_for(risk), risk, f"{n} listed hospital{'s' if n != 1 else ''} within {HELP_RADIUS_M // 1000} km, nearest about {nearest} km. Listings come from volunteers and may be incomplete.", src, stale=stale)


# ---------- notices
async def _notices(db, destination: str) -> list[dict]:
    return await db.notices.find({"destination_key": destination.lower(), "verified": True}).to_list(length=50)


def notices_factor(w: float, rows: list[dict], settings: Settings, day_date: date) -> dict:
    src = "Notices reviewed by a Safar administrator"
    cutoff = utcnow() - timedelta(days=settings.risk_notice_stale_days)
    live, stale = [], []
    for n in rows:
        s, e = n.get("starts_on"), n.get("ends_on")
        if s and day_date < date.fromisoformat(s):
            continue
        if e and day_date > date.fromisoformat(e):
            continue
        (live if as_utc(n["updated_at"]) >= cutoff else stale).append(n)
    if not live and not stale:
        return _factor("notices", w, "missing", None, "No reviewed notices exist for this destination. That does not mean there are no concerns.", src)
    if not live:
        t = stale[0]
        return _factor("notices", w, "missing", None, f"The only notice, \"{t['title']}\", was last reviewed {as_utc(t['updated_at']).date()}, so it may be out of date and is not scored.", t["source"], as_utc(t["updated_at"]).isoformat(), True)
    sev = {"info": 10, "caution": 50, "warning": 80}
    top = max(live, key=lambda n: sev[n["severity"]])
    risk = sev[top["severity"]]
    detail = "; ".join(f"{n['title']}: {n['detail']}" for n in live)
    return _factor("notices", w, _status_for(risk), risk, detail, top["source"], as_utc(top["updated_at"]).isoformat())


# ---------- suggestions
async def _indoor_ideas(db, trip) -> list[dict]:
    used = {s["place_id"] for d in trip["itinerary"] for s in d["stops"]}
    rows = await db.places.find({"destination_key": trip["destination"].lower(), "indoor": True}).limit(12).to_list(length=None)
    return [{"id": r["_id"], "name": r["name"], "category": r["category"]} for r in rows if r["_id"] not in used][:3]


# ---------- main
async def evaluate(http, db, settings: Settings, trip: dict) -> dict:
    w = weights(settings)
    total_w = sum(w.values()) or 1
    wx, wx_problem = await _weather_for_trip(http, db, settings, trip)
    help_data = await _help_for_trip(http, db, settings, trip)
    notice_rows = await _notices(db, trip["destination"])
    start = date.fromisoformat(trip["start_date"])
    by_date = {d["date"]: d for d in (wx or {}).get("daily", [])}
    days: list[dict] = []
    for plan in trip["itinerary"]:
        d_date = start + timedelta(days=plan["day"] - 1)
        factors: list[dict] = []
        mixed = False
        fd = by_date.get(d_date.isoformat())
        stale_wx = bool(wx and wx.get("stale"))
        if fd:
            risk, reason, mixed = weather_risk(fd, bool(plan["stops"]) and all(s.get("indoor") for s in plan["stops"]))
            factors.append(_factor("weather", w["weather"], _status_for(risk), risk, reason, "Open-Meteo forecast", wx.get("fetched_at"), stale_wx))
        else:
            why = {"beyond_horizon": f"The forecast only reaches about {FORECAST_DAYS} days ahead, so this day cannot be assessed yet.",
                   "unavailable": "The weather service did not answer, so this day cannot be assessed.",
                   "no_stops": "This day has no stops to place on the forecast."}.get(wx_problem or "", "No forecast is available for this day.")
            factors.append(_factor("weather", w["weather"], "missing", None, why, "Open-Meteo forecast"))
        factors.append(help_factor(w["help"], help_data))
        factors.append(notices_factor(w["notices"], notice_rows, settings, d_date))
        factors.append(_factor("reports", w["reports"], "missing", None, "Traveller reports are not part of Safar yet.", None))

        usable = [f for f in factors if f["risk"] is not None]
        avail = sum(f["weight"] for f in usable)
        coverage = round(100 * avail / total_w)
        weather_ok = factors[0]["risk"] is not None
        score = round(sum(f["weight"] * f["risk"] for f in usable) / avail) if avail and weather_ok else None
        if not weather_ok:
            status, headline = "insufficient", "Insufficient information to assess this day."
        else:
            worst = max(f["risk"] for f in usable)
            status = "warning" if worst >= 70 else "watch" if (worst >= 40 or (score or 0) >= 30 or mixed) else "ok"
            if status == "ok" and (stale_wx or any(f["stale"] for f in usable)):
                status = "insufficient"
            headline = {
                "warning": "Weather or conditions may disrupt this day.",
                "watch": "Keep an eye on this day.",
                "ok": "No concerns found in the data we have.",
                "insufficient": "Some data is out of date, so no all-clear is shown.",
            }[status]
        suggestion = None
        if status in ("watch", "warning") and factors[0]["risk"] is not None and factors[0]["risk"] >= 40:
            def outdoors(p):
                return sum(1 for x in p["stops"] if not x.get("indoor"))

            calm = [o for o in trip["itinerary"] if o["day"] != plan["day"] and o["stops"]
                    and by_date.get((start + timedelta(days=o["day"] - 1)).isoformat()) is not None
                    and weather_risk(by_date[(start + timedelta(days=o["day"] - 1)).isoformat()])[0] < 40
                    and outdoors(o) < outdoors(plan)]
            if calm and trip.get("status", "planned") == "planned":
                o = calm[0]
                suggestion = {"type": "swap_days", "with_day": o["day"], "places": [],
                              "text": f"Day {o['day']} looks calmer and has fewer outdoor stops. Swap the two days so the outdoor plans move to better weather."}
            else:
                ideas = await _indoor_ideas(db, trip)
                if ideas:
                    suggestion = {"type": "indoor", "with_day": None, "places": ideas,
                                  "text": "Consider indoor places for this day, or keep your plan and check the forecast again nearer the date."}
        days.append({"day": plan["day"], "date": d_date.isoformat(), "status": status, "headline": headline, "score": score,
                     "coverage": coverage, "factors": factors, "suggestion": suggestion})
    worst_day = max((d["status"] for d in days), key=lambda s: ORDER[s], default="ok")
    return {"trip_id": str(trip["_id"]), "generated_at": utcnow().isoformat(), "status": worst_day, "days": days,
            "weights": w, "disclaimer": DISCLAIMER}


def swap_days(trip: dict, a: int, b: int) -> None:
    it = trip["itinerary"]
    da, db_ = it[a - 1], it[b - 1]
    for k in ("stops", "theme", "distance_km"):
        da[k], db_[k] = db_.get(k), da.get(k)
