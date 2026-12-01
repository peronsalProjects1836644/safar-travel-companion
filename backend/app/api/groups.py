from fastapi import APIRouter, Depends

from app.core.deps import current_user, get_db, limit_user
from app.core.errors import AppError
from app.models.group import (
    ApproveIn,
    GroupCreate,
    GroupOut,
    GroupSummary,
    InviteIn,
    InvitePreview,
    SuggestIn,
    VoteIn,
)
from app.services import groups as svc

router = APIRouter(prefix="/groups", tags=["groups"])


def _uid(user: dict) -> str:
    return str(user["_id"])


@router.post("", response_model=GroupOut, status_code=201, dependencies=[Depends(limit_user("group", 20, 3600))])
async def create_group(body: GroupCreate, user: dict = Depends(current_user), db=Depends(get_db)):
    return svc.to_out(await svc.create(db, user, body), _uid(user))


@router.get("", response_model=list[GroupSummary])
async def my_groups(user: dict = Depends(current_user), db=Depends(get_db)):
    rows = await db.groups.find({"members.user_id": _uid(user)}).to_list(length=None)
    rows.sort(key=lambda g: g["created_at"], reverse=True)
    return [svc.to_summary(g, _uid(user)) for g in rows]


@router.get("/join/{token}", response_model=InvitePreview, dependencies=[Depends(limit_user("join", 30, 600))])
async def preview(token: str, user: dict = Depends(current_user), db=Depends(get_db)):
    return await svc.preview_invite(db, token, _uid(user))


@router.post("/join/{token}", response_model=GroupOut, dependencies=[Depends(limit_user("join", 30, 600))])
async def join(token: str, user: dict = Depends(current_user), db=Depends(get_db)):
    return svc.to_out(await svc.join(db, token, user), _uid(user))


@router.get("/{group_id}", response_model=GroupOut)
async def get_group(group_id: str, user: dict = Depends(current_user), db=Depends(get_db)):
    return svc.to_out(await svc.get_for_member(db, group_id, _uid(user)), _uid(user))


@router.delete("/{group_id}", status_code=204)
async def delete_group(group_id: str, user: dict = Depends(current_user), db=Depends(get_db)):
    g = await svc.get_for_member(db, group_id, _uid(user))
    svc.require_owner(g, _uid(user))
    await db.groups.delete_one({"_id": g["_id"]})


@router.post("/{group_id}/invites")
async def create_invite(group_id: str, body: InviteIn, user: dict = Depends(current_user), db=Depends(get_db)):
    g = await svc.get_for_member(db, group_id, _uid(user))
    svc.require_owner(g, _uid(user))
    token = await svc.create_invite(db, g, body.hours)
    return {"token": token, "expires_at": svc.active_invite(g)["expires_at"].isoformat()}


@router.delete("/{group_id}/invites", status_code=204)
async def revoke_invites(group_id: str, user: dict = Depends(current_user), db=Depends(get_db)):
    g = await svc.get_for_member(db, group_id, _uid(user))
    svc.require_owner(g, _uid(user))
    await svc.revoke_invites(db, g)


@router.post("/{group_id}/suggestions", response_model=GroupOut, status_code=201, dependencies=[Depends(limit_user("suggest", 60, 3600))])
async def suggest(group_id: str, body: SuggestIn, user: dict = Depends(current_user), db=Depends(get_db)):
    g = await svc.get_for_member(db, group_id, _uid(user))
    await svc.suggest(db, g, user, body.place_id)
    return svc.to_out(g, _uid(user))


@router.put("/{group_id}/suggestions/{sid}/vote", response_model=GroupOut)
async def vote(group_id: str, sid: str, body: VoteIn, user: dict = Depends(current_user), db=Depends(get_db)):
    g = await svc.get_for_member(db, group_id, _uid(user))
    await svc.vote(db, g, _uid(user), sid, body.vote)
    return svc.to_out(g, _uid(user))


@router.post("/{group_id}/suggestions/{sid}/approve", response_model=GroupOut)
async def approve(group_id: str, sid: str, body: ApproveIn, user: dict = Depends(current_user), db=Depends(get_db)):
    g = await svc.get_for_member(db, group_id, _uid(user))
    svc.require_owner(g, _uid(user))
    await svc.decide(db, g, sid, True, body.day)
    return svc.to_out(g, _uid(user))


@router.post("/{group_id}/suggestions/{sid}/reject", response_model=GroupOut)
async def reject(group_id: str, sid: str, user: dict = Depends(current_user), db=Depends(get_db)):
    g = await svc.get_for_member(db, group_id, _uid(user))
    svc.require_owner(g, _uid(user))
    await svc.decide(db, g, sid, False, None)
    return svc.to_out(g, _uid(user))


@router.delete("/{group_id}/members/{member_id}", response_model=GroupOut)
async def remove_member(group_id: str, member_id: str, user: dict = Depends(current_user), db=Depends(get_db)):
    """Owner only: remove another member."""
    g = await svc.get_for_member(db, group_id, _uid(user))
    svc.require_owner(g, _uid(user))
    if svc.role_of(g, member_id) is None:
        raise AppError(404, "member_not_found", "Member not found.")
    if member_id == _uid(user):
        raise AppError(422, "owner_cannot_leave", "The owner cannot leave. Delete the group instead.")
    await svc.remove_member(db, g, member_id)
    return svc.to_out(g, _uid(user))


@router.post("/{group_id}/leave", status_code=204)
async def leave(group_id: str, user: dict = Depends(current_user), db=Depends(get_db)):
    g = await svc.get_for_member(db, group_id, _uid(user))
    if svc.role_of(g, _uid(user)) == "owner":
        raise AppError(422, "owner_cannot_leave", "The owner cannot leave. Delete the group instead.")
    await svc.remove_member(db, g, _uid(user))
