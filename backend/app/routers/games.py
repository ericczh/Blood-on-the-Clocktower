"""对局 REST 路由。"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..deps import get_db
from ..schemas import GameCreate, SeatUpdate, DayUpdate, FinishIn
from .. import services
from ..config import DISTRIBUTION

router = APIRouter(prefix="/api/games", tags=["games"])


@router.get("")
def list_games(db: Session = Depends(get_db), status: str | None = Query(None)):
    items = services.games.list_all(db)
    if status:
        items = [g for g in items if g.status == status]
    return [g.to_dict() for g in items]


@router.get("/{gid}")
def get_game(gid: str, db: Session = Depends(get_db)):
    game = services.games.get(db, gid)
    if not game:
        raise HTTPException(404, "对局不存在")
    data = game.to_dict()
    data["distribution"] = DISTRIBUTION.get(len(data["seats"]))
    return data


@router.post("", status_code=201)
def create_game(payload: GameCreate, db: Session = Depends(get_db)):
    script = services.scripts.get(db, payload.scriptId)
    if not script:
        raise HTTPException(404, "剧本不存在")
    game = services.games.create(db, payload.scriptId, script.name, payload.playerCount)
    return game.to_dict()


@router.patch("/{gid}/seats/{seat_id}")
def update_seat(gid: str, seat_id: int, payload: SeatUpdate, db: Session = Depends(get_db)):
    game = services.games.update_seat(db, gid, seat_id, payload.model_dump(exclude_none=True))
    if not game:
        raise HTTPException(404, "对局不存在")
    return game.to_dict()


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
