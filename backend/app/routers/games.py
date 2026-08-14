"""对局 REST 路由。"""
from fastapi import APIRouter, Depends, HTTPException, Header, Query
from sqlalchemy.orm import Session

from ..deps import get_db
from ..auth import current_user_required, current_user_optional
from ..models import User
from ..schemas import (GameCreate, SeatUpdate, DayUpdate, FinishIn, ClaimIn, ClaimOwnerlessIn,
                       AssignIn, SetupLockIn, SeatsReplaceIn, GrimoireUpdate, GameScriptIn)
from .. import services
from ..config import DISTRIBUTION

router = APIRouter(prefix="/api/games", tags=["games"])


@router.get("")
def list_games(
    db: Session = Depends(get_db),
    user: User | None = Depends(current_user_optional),
    x_guest_id: str | None = Header(None),
    status: str | None = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100, alias="pageSize"),
    date_from: int | None = Query(None, alias="dateFrom"),
    date_to: int | None = Query(None, alias="dateTo"),
):
    """首页"我创建的"对局:登录按账号,未登录按浏览器访客ID。分页 + 日期区间(epoch 秒)。"""
    uid = user.id if user else None
    guest = None if user else x_guest_id
    items, total = services.games.list_for_owner(
        db, uid, guest, status=status, date_from=date_from, date_to=date_to, page=page, page_size=page_size
    )
    return {"items": [g.to_dict() for g in items], "total": total, "page": page, "pageSize": page_size}


@router.get("/mine")
def my_games(db: Session = Depends(get_db), user: User = Depends(current_user_required)):
    """个人中心"我的对局" = 我勾过"这是我"的全部对局(用于胜率/角色统计)。"""
    return [g.to_dict() for g in services.games.participated(db, user.id)]


@router.post("/claim-ownerless")
def claim_ownerless(payload: ClaimOwnerlessIn, db: Session = Depends(get_db), user: User = Depends(current_user_required)):
    """把无归属的历史对局 + 本机访客对局,一键归入我的账号并标记已保存。"""
    n = services.games.claim_ownerless(db, user.id, payload.guestId or "")
    return {"ok": True, "count": n}


@router.get("/{gid}")
def get_game(gid: str, db: Session = Depends(get_db)):
    game = services.games.get(db, gid)
    if not game:
        raise HTTPException(404, "对局不存在")
    data = game.to_dict()
    data["distribution"] = DISTRIBUTION.get(len(data["seats"]))
    return data


@router.post("", status_code=201)
def create_game(
    payload: GameCreate,
    db: Session = Depends(get_db),
    user: User | None = Depends(current_user_optional),
    x_guest_id: str | None = Header(None),
):
    script = services.scripts.get(db, payload.scriptId)
    if not script:
        raise HTTPException(404, "剧本不存在")
    uid = user.id if user else None
    guest = None if user else x_guest_id
    game = services.games.create(db, payload.scriptId, script.name, payload.playerCount, owner_user_id=uid, owner_guest_id=guest)
    return game.to_dict()


@router.post("/{gid}/save")
def save_game(gid: str, db: Session = Depends(get_db), user: User = Depends(current_user_required)):
    game = services.games.set_saved(db, gid, user.id)
    if game is None:
        raise HTTPException(404, "对局不存在")
    if game is False:
        raise HTTPException(403, "只能保存自己创建的对局")
    return game.to_dict()


def _with_dist(game) -> dict:
    data = game.to_dict()
    data["distribution"] = DISTRIBUTION.get(len(data["seats"]))
    return data


@router.post("/{gid}/seats")
def add_seat(gid: str, db: Session = Depends(get_db)):
    """对局加一个座位(增加人数),版型随座位数自适应。"""
    game = services.games.add_seat(db, gid)
    if not game:
        raise HTTPException(404, "对局不存在")
    return _with_dist(game)


@router.post("/{gid}/seats/remove")
def remove_seat(gid: str, db: Session = Depends(get_db)):
    """对局减一个座位(默认删最后一个,至少保留 1 个)。"""
    game = services.games.remove_seat(db, gid)
    if not game:
        raise HTTPException(404, "对局不存在")
    return _with_dist(game)


@router.patch("/{gid}/seats/{seat_id}")
def update_seat(gid: str, seat_id: int, payload: SeatUpdate, db: Session = Depends(get_db)):
    game = services.games.update_seat(db, gid, seat_id, payload.model_dump(exclude_none=True))
    if not game:
        raise HTTPException(404, "对局不存在")
    return game.to_dict()


@router.put("/{gid}/seats")
def replace_seats(gid: str, payload: SeatsReplaceIn, db: Session = Depends(get_db)):
    """整圈替换座位:移动玩家、交换座位、随机座位。座位 id 按新顺序重排。"""
    game = services.games.replace_seats(db, gid, payload.seats)
    if not game:
        raise HTTPException(404, "对局不存在")
    return _with_dist(game)


@router.post("/{gid}/script")
def set_script(gid: str, payload: GameScriptIn, db: Session = Depends(get_db)):
    """给进行中的对局换板子(魔典的「选择剧本」)。"""
    game = services.games.set_script(db, gid, payload.scriptId)
    if game is None:
        raise HTTPException(404, "对局不存在")
    if game is False:
        raise HTTPException(404, "板子不存在")
    return _with_dist(game)


@router.patch("/{gid}/grimoire")
def update_grimoire(gid: str, payload: GrimoireUpdate, db: Session = Depends(get_db)):
    """局部更新魔典状态(昼夜、恶魔伪装、传奇角色、提名投票、投票记录、待处决标记)。"""
    game = services.games.update_grimoire(db, gid, payload.patch)
    if not game:
        raise HTTPException(404, "对局不存在")
    return _with_dist(game)


@router.post("/{gid}/seats/{seat_id}/claim")
def claim_seat(gid: str, seat_id: int, payload: ClaimIn, db: Session = Depends(get_db), user: User = Depends(current_user_required)):
    """登录用户把某座位标记为"我"(或取消)。userId 取自登录态,不可冒充他人。"""
    uid = user.id if payload.claim else None
    game = services.games.claim_seat(db, gid, seat_id, uid, user.nickname or user.username)
    if not game:
        raise HTTPException(404, "对局不存在")
    return game.to_dict()


@router.post("/{gid}/assign")
def assign_setup(gid: str, payload: AssignIn, db: Session = Depends(get_db)):
    """一键配版:批量把角色分配到各座位;lock=True 时同时锁定配版。"""
    mapping = {a.seatId: a.characterId for a in payload.assignments}
    game = services.games.assign_roles(db, gid, mapping)
    if not game:
        raise HTTPException(404, "对局不存在")
    if payload.lock:
        game = services.games.set_setup_locked(db, gid, True)
    return _with_dist(game)


@router.post("/{gid}/setup-lock")
def setup_lock(gid: str, payload: SetupLockIn, db: Session = Depends(get_db)):
    """锁定 / 解锁配版。"""
    game = services.games.set_setup_locked(db, gid, payload.locked)
    if not game:
        raise HTTPException(404, "对局不存在")
    return _with_dist(game)


@router.post("/{gid}/days")
def add_day(gid: str, db: Session = Depends(get_db)):
    game = services.games.add_day(db, gid)
    if not game:
        raise HTTPException(404, "对局不存在")
    return game.to_dict()


@router.patch("/{gid}/days/{idx}")
def update_day(gid: str, idx: int, payload: DayUpdate, db: Session = Depends(get_db)):
    game = services.games.update_day(db, gid, idx, payload.model_dump(exclude_none=True))
    if not game:
        raise HTTPException(404, "对局不存在")
    return game.to_dict()


@router.post("/{gid}/finish")
def finish_game(gid: str, payload: FinishIn, db: Session = Depends(get_db)):
    game = services.games.finish(db, gid, payload.winner)
    if not game:
        raise HTTPException(404, "对局不存在")
    return game.to_dict()


@router.delete("/{gid}")
def delete_game(gid: str, db: Session = Depends(get_db)):
    if not services.games.soft_delete(db, gid):
        raise HTTPException(404, "对局不存在")
    return {"ok": True}


@router.post("/{gid}/restore")
def restore_game(gid: str, db: Session = Depends(get_db)):
    if not services.games.restore(db, gid):
        raise HTTPException(404, "恢复失败")
    return {"ok": True}
