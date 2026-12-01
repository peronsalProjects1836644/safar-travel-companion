from datetime import date, timedelta

from app.core.timeutil import utcnow
from tests.conftest import register


def new_group(ctx, **kw):
    h, user = register(ctx.client, name="Owner Khan")
    body = {"name": "Family trip", "destination": "Lahore", "start_date": (date.today() + timedelta(days=10)).isoformat(), "days": 2}
    body.update(kw)
    r = ctx.client.post("/api/v1/groups", json=body, headers=h)
    assert r.status_code == 201, r.text
    return h, r.json()


def invite(ctx, h, gid, hours=72):
    r = ctx.client.post(f"/api/v1/groups/{gid}/invites", json={"hours": hours}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()["token"]


def join(ctx, token, name="Sara Ali"):
    h, _ = register(ctx.client, name=name)
    r = ctx.client.post(f"/api/v1/groups/join/{token}", headers=h)
    return h, r


def test_owner_invites_members_suggest_vote_and_the_owner_approves_into_the_shared_plan(ctx):
    c = ctx.client
    oh, g = new_group(ctx)
    gid = g["id"]
    assert g["me"] == "owner" and g["invite"] == {"active": False, "expires_at": None}
    token = invite(ctx, oh, gid)
    mh, r = join(ctx, token)
    assert r.status_code == 200 and r.json()["me"] == "member" and r.json()["invite"] is None
    assert len(r.json()["members"]) == 2
    s = c.post(f"/api/v1/groups/{gid}/suggestions", json={"place_id": "lahore-fort-lahore"}, headers=mh)
    assert s.status_code == 201
    sid = s.json()["suggestions"][0]["id"]
    assert s.json()["suggestions"][0]["votes"] == 1 and s.json()["suggestions"][0]["voted"] is True
    v = c.put(f"/api/v1/groups/{gid}/suggestions/{sid}/vote", json={"vote": True}, headers=oh)
    assert v.json()["suggestions"][0]["votes"] == 2
    again = c.put(f"/api/v1/groups/{gid}/suggestions/{sid}/vote", json={"vote": True}, headers=oh)
    assert again.json()["suggestions"][0]["votes"] == 2  # no double counting
    assert c.put(f"/api/v1/groups/{gid}/suggestions/{sid}/vote", json={"vote": False}, headers=oh).json()["suggestions"][0]["votes"] == 1
    assert c.post(f"/api/v1/groups/{gid}/suggestions/{sid}/approve", json={"day": 1}, headers=mh).status_code == 403
    ok = c.post(f"/api/v1/groups/{gid}/suggestions/{sid}/approve", json={"day": 1}, headers=oh)
    assert ok.status_code == 200
    assert ok.json()["itinerary"][0]["stops"][0]["name"] == "Lahore Fort"
    seen = c.get(f"/api/v1/groups/{gid}", headers=mh).json()  # members see the approved plan
    assert seen["itinerary"][0]["stops"][0]["place_id"] == "lahore-fort-lahore" and seen["suggestions"][0]["status"] == "approved"
    assert c.put(f"/api/v1/groups/{gid}/suggestions/{sid}/vote", json={"vote": True}, headers=oh).status_code == 422


def test_duplicate_suggestions_and_wrong_destination_are_rejected(ctx):
    oh, g = new_group(ctx)
    c = ctx.client
    url = f"/api/v1/groups/{g['id']}/suggestions"
    assert c.post(url, json={"place_id": "lahore-fort-lahore"}, headers=oh).status_code == 201
    assert c.post(url, json={"place_id": "lahore-fort-lahore"}, headers=oh).status_code == 409
    assert c.post(url, json={"place_id": "baltit-fort-hunza"}, headers=oh).status_code == 422
    assert c.post(url, json={"place_id": "nope"}, headers=oh).status_code == 404


def test_strangers_cannot_see_or_touch_a_group(ctx):
    c = ctx.client
    oh, g = new_group(ctx)
    stranger, _ = register(c)
    gid = g["id"]
    assert c.get(f"/api/v1/groups/{gid}", headers=stranger).status_code == 404
    assert c.post(f"/api/v1/groups/{gid}/suggestions", json={"place_id": "lahore-fort-lahore"}, headers=stranger).status_code == 404
    assert c.post(f"/api/v1/groups/{gid}/invites", json={}, headers=stranger).status_code == 404
    assert c.delete(f"/api/v1/groups/{gid}", headers=stranger).status_code == 404
    assert c.get(f"/api/v1/groups/{gid}").status_code == 401
    assert c.get("/api/v1/groups", headers=stranger).json() == []
    assert len(c.get("/api/v1/groups", headers=oh).json()) == 1


def test_invites_expire_can_be_revoked_and_only_the_owner_manages_them(ctx):
    c = ctx.client
    oh, g = new_group(ctx)
    gid = g["id"]
    token = invite(ctx, oh, gid)
    mh, r = join(ctx, token)
    assert c.post(f"/api/v1/groups/{gid}/invites", json={}, headers=mh).status_code == 403
    assert c.get(f"/api/v1/groups/join/{token}", headers=mh).json()["already_member"] is True
    # a new link replaces the old one
    token2 = invite(ctx, oh, gid)
    _, late = join(ctx, token)
    assert late.status_code == 410 and late.json()["error"]["code"] == "invite_invalid"
    assert join(ctx, token2)[1].status_code == 200
    # revoke
    assert c.delete(f"/api/v1/groups/{gid}/invites", headers=oh).status_code == 204
    assert join(ctx, token2)[1].status_code == 410
    # expiry
    token3 = invite(ctx, oh, gid, hours=1)
    doc = ctx.run(ctx.db.groups.find_one({}))
    for i in doc["invites"]:
        if not i["revoked"]:
            i["expires_at"] = utcnow() - timedelta(minutes=1)
    ctx.run(ctx.db.groups.replace_one({"_id": doc["_id"]}, doc))
    assert join(ctx, token3)[1].status_code == 410
    assert join(ctx, "totally-made-up")[1].status_code == 410


def test_tokens_are_stored_only_as_hashes(ctx):
    oh, g = new_group(ctx)
    token = invite(ctx, oh, g["id"])
    doc = ctx.run(ctx.db.groups.find_one({}))
    assert token not in str(doc) and len(doc["invites"][0]["token_hash"]) == 64


def test_leaving_removing_and_deleting(ctx):
    c = ctx.client
    oh, g = new_group(ctx)
    gid = g["id"]
    token = invite(ctx, oh, gid)
    m1, _ = join(ctx, token, "Ali One")
    m2, r2 = join(ctx, token, "Sana Two")
    uid2 = [m["user_id"] for m in r2.json()["members"] if m["name"] == "Sana Two"][0]
    c.post(f"/api/v1/groups/{gid}/suggestions", json={"place_id": "lahore-fort-lahore"}, headers=m2)
    assert c.delete(f"/api/v1/groups/{gid}/members/{uid2}", headers=m1).status_code == 403
    removed = c.delete(f"/api/v1/groups/{gid}/members/{uid2}", headers=oh)
    assert removed.status_code == 200 and len(removed.json()["members"]) == 2
    assert removed.json()["suggestions"][0]["votes"] == 0  # a removed member's vote no longer counts
    assert c.get(f"/api/v1/groups/{gid}", headers=m2).status_code == 404
    assert c.post(f"/api/v1/groups/{gid}/leave", headers=m1).status_code == 204
    assert c.post(f"/api/v1/groups/{gid}/leave", headers=oh).status_code == 422
    assert c.delete(f"/api/v1/groups/{gid}", headers=oh).status_code == 204
    assert c.get(f"/api/v1/groups/{gid}", headers=oh).status_code == 404


def test_validation_limits(ctx):
    h, _ = register(ctx.client)
    c = ctx.client
    base = {"name": "x", "destination": "Lahore", "start_date": (date.today() + timedelta(days=3)).isoformat(), "days": 2}
    assert c.post("/api/v1/groups", json={**base, "destination": "Atlantis"}, headers=h).status_code == 404
    assert c.post("/api/v1/groups", json={**base, "days": 20}, headers=h).status_code == 422
    assert c.post("/api/v1/groups", json={**base, "start_date": "2001-01-01"}, headers=h).status_code == 422
    oh, g = new_group(ctx)
    token = invite(ctx, oh, g["id"])
    sid = c.post(f"/api/v1/groups/{g['id']}/suggestions", json={"place_id": "lahore-fort-lahore"}, headers=oh).json()["suggestions"][0]["id"]
    assert c.post(f"/api/v1/groups/{g['id']}/suggestions/{sid}/approve", json={"day": 5}, headers=oh).status_code == 422
    assert c.post(f"/api/v1/groups/{g['id']}/suggestions/{sid}/reject", headers=oh).json()["suggestions"][0]["status"] == "rejected"
    assert token
