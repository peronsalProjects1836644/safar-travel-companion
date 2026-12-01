"""Group trips: a shared space where members suggest and vote on places and the owner approves them.

Access is checked on every call: only members can see a group, only the owner can invite, approve or
remove. Invite tokens are random, stored only as a hash, expire and can be revoked.
"""

import hashlib
import secrets
import uuid
from datetime import date, timedelta

from bson import ObjectId
from bson.errors import InvalidId

from app.core.errors import AppError
from app.core.timeutil import as_utc, utcnow
from app.services import places as places_svc

MAX_MEMBERS = 12
MAX_SUGGESTIONS = 40
MAX_OWNED = 10


def _oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise AppError(404, "group_not_found", "Group not found.") from None


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def role_of(group: dict, user_id: str) -> str | None:
    return next((m["role"] for m in group["members"] if m["user_id"] == user_id), None)


async def get_for_member(db, group_id: str, user_id: str) -> dict:
    g = await db.groups.find_one({"_id": _oid(group_id)})
    # A stranger gets the same answer as for a group that does not exist.
    if not g or role_of(g, user_id) is None:
        raise AppError(404, "group_not_found", "Group not found.")
    return g


def require_owner(group: dict, user_id: str) -> None:
    if role_of(group, user_id) != "owner":
        raise AppError(403, "owner_only", "Only the group owner can do that.")


async def save(db, group: dict) -> None:
    group["updated_at"] = utcnow()
    await db.groups.replace_one({"_id": group["_id"]}, group)


async def create(db, user: dict, body) -> dict:
    if await db.groups.count_documents({"members": {"$elemMatch": {"user_id": str(user["_id"]), "role": "owner"}}}) >= MAX_OWNED:
        raise AppError(422, "too_many_groups", f"You can own up to {MAX_OWNED} group trips.")
    dest = await db.places.find_one({"destination_key": body.destination.lower()})
    if not dest:
        raise AppError(404, "unknown_destination", f"We do not have places for '{body.destination}' yet.")
    now = utcnow()
    doc = {
        "name": body.name, "destination": dest["destination"], "start_date": body.start_date.isoformat(), "days": body.days,
        "members": [{"user_id": str(user["_id"]), "name": user["name"], "role": "owner", "joined_at": now}],
        "invites": [], "suggestions": [], "approved": [], "created_at": now, "updated_at": now,
    }
    doc["_id"] = (await db.groups.insert_one(doc)).inserted_id
    return doc


async def create_invite(db, group: dict, hours: int) -> str:
    for inv in group["invites"]:
        inv["revoked"] = True  # one active link at a time
    token = secrets.token_urlsafe(24)
    group["invites"].append({"token_hash": _hash(token), "expires_at": utcnow() + timedelta(hours=hours), "revoked": False, "created_at": utcnow()})
    await save(db, group)
    return token


async def revoke_invites(db, group: dict) -> None:
    for inv in group["invites"]:
        inv["revoked"] = True
    await save(db, group)


def active_invite(group: dict) -> dict | None:
    now = utcnow()
    return next((i for i in group["invites"] if not i["revoked"] and as_utc(i["expires_at"]) > now), None)


async def _by_token(db, token: str) -> dict:
    h = _hash(token)
    g = await db.groups.find_one({"invites.token_hash": h})
    inv = next((i for i in (g or {}).get("invites", []) if i["token_hash"] == h), None)
    if not g or not inv or inv["revoked"] or as_utc(inv["expires_at"]) <= utcnow():
        raise AppError(410, "invite_invalid", "This invitation link has expired or was cancelled. Ask the owner for a new one.")
    return g


async def preview_invite(db, token: str, user_id: str) -> dict:
    g = await _by_token(db, token)
    owner = next(m for m in g["members"] if m["role"] == "owner")
    member = role_of(g, user_id) is not None
    return {"group_name": g["name"], "destination": g["destination"], "owner_name": owner["name"].split()[0],
            "member_count": len(g["members"]), "already_member": member, "group_id": str(g["_id"]) if member else None}


async def join(db, token: str, user: dict) -> dict:
    g = await _by_token(db, token)
    uid = str(user["_id"])
    if role_of(g, uid) is None:
        if len(g["members"]) >= MAX_MEMBERS:
            raise AppError(422, "group_full", f"This group already has {MAX_MEMBERS} members.")
        g["members"].append({"user_id": uid, "name": user["name"], "role": "member", "joined_at": utcnow()})
        await save(db, g)
    return g


async def suggest(db, group: dict, user: dict, place_id: str) -> None:
    place = await places_svc.get_place(db, place_id)
    if place["destination"].lower() != group["destination"].lower():
        raise AppError(422, "wrong_destination", "That place is not in this group's destination.")
    if len(group["suggestions"]) >= MAX_SUGGESTIONS:
        raise AppError(422, "too_many_suggestions", "This group has reached the suggestion limit.")
    if any(s["place_id"] == place_id for s in group["suggestions"]):
        raise AppError(409, "already_suggested", "That place was already suggested. Vote for it instead.")
    uid = str(user["_id"])
    group["suggestions"].append({
        "id": uuid.uuid4().hex[:10], "place_id": place_id, "name": place["name"], "category": place["category"],
        "by": uid, "by_name": user["name"], "votes": [uid], "status": "pending", "day": None, "created_at": utcnow(),
    })
    await save(db, group)


def _suggestion(group: dict, sid: str) -> dict:
    s = next((x for x in group["suggestions"] if x["id"] == sid), None)
    if not s:
        raise AppError(404, "suggestion_not_found", "Suggestion not found.")
    return s


async def vote(db, group: dict, user_id: str, sid: str, on: bool) -> None:
    s = _suggestion(group, sid)
    if s["status"] != "pending":
        raise AppError(422, "voting_closed", "Voting is closed for this suggestion.")
    votes = set(s["votes"])  # a set, so one member can never count twice
    votes.add(user_id) if on else votes.discard(user_id)
    s["votes"] = sorted(votes)
    await save(db, group)


async def decide(db, group: dict, sid: str, approve: bool, day: int | None) -> None:
    s = _suggestion(group, sid)
    if s["status"] != "pending":
        raise AppError(422, "already_decided", "This suggestion was already decided.")
    if approve:
        if day is None or not 1 <= day <= group["days"]:
            raise AppError(422, "invalid_day", f"This group trip has {group['days']} days.")
        s["status"], s["day"] = "approved", day
        group["approved"].append({"place_id": s["place_id"], "name": s["name"], "category": s["category"], "day": day, "approved_at": utcnow()})
    else:
        s["status"] = "rejected"
    await save(db, group)


async def remove_member(db, group: dict, user_id: str) -> None:
    group["members"] = [m for m in group["members"] if m["user_id"] != user_id]
    for s in group["suggestions"]:
        s["votes"] = [v for v in s["votes"] if v != user_id]
    await save(db, group)


def to_out(group: dict, user_id: str) -> dict:
    me = role_of(group, user_id)
    start = date.fromisoformat(group["start_date"])
    owner = next(m for m in group["members"] if m["role"] == "owner")
    inv = active_invite(group) if me == "owner" else None
    out = {
        "id": str(group["_id"]), "name": group["name"], "destination": group["destination"],
        "start_date": group["start_date"], "days": group["days"], "me": me, "owner_name": owner["name"],
        "members": [{"user_id": m["user_id"], "name": m["name"], "role": m["role"]} for m in group["members"]],
        "suggestions": sorted(
            [{"id": s["id"], "place_id": s["place_id"], "name": s["name"], "category": s["category"], "by_name": s["by_name"],
              "votes": len(s["votes"]), "voted": user_id in s["votes"], "status": s["status"], "day": s.get("day")}
             for s in group["suggestions"]],
            key=lambda s: (s["status"] != "pending", -s["votes"], s["name"]),
        ),
        "itinerary": [
            {"day": d, "date": (start + timedelta(days=d - 1)).isoformat(),
             "stops": [{"place_id": a["place_id"], "name": a["name"], "category": a["category"]} for a in group["approved"] if a["day"] == d]}
            for d in range(1, group["days"] + 1)
        ],
        "invite": ({"active": inv is not None, "expires_at": as_utc(inv["expires_at"]).isoformat() if inv else None} if me == "owner" else None),
        "max_members": MAX_MEMBERS, "updated_at": as_utc(group["updated_at"]).isoformat(),
    }
    return out


def to_summary(group: dict, user_id: str) -> dict:
    return {"id": str(group["_id"]), "name": group["name"], "destination": group["destination"], "start_date": group["start_date"],
            "days": group["days"], "me": role_of(group, user_id), "member_count": len(group["members"])}
