"""剧本 REST 路由。"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..deps import get_db, require_admin
from ..schemas import ScriptIn, AdminIn, LockIn
from .. import services

router = APIRouter(prefix="/api/scripts", tags=["scripts"])


@router.get("")
def list_scripts(
    db: Session = Depends(get_db),
    characters: str | None = Query(None, description="逗号分隔的角色 id 过滤"),
    match: str = Query("all", pattern="^(all|any)$"),
):
    if characters:
        cid_list = [c for c in characters.split(",") if c]
        result = services.scripts.filter_by_character_ids(db, cid_list, match=match)
    else:
        result = services.scripts.list_all(db)
    return [s.to_dict() for s in result]


@router.get("/{sid}")
def get_script(sid: str, db: Session = Depends(get_db)):
    script = services.scripts.get(db, sid)
    if not script:
        raise HTTPException(404, "剧本不存在")
    return script.to_dict()


@router.post("", status_code=201)
def create_script(payload: ScriptIn, db: Session = Depends(get_db)):
    script = services.scripts.create(db, payload.name, payload.characterIds)
    return script.to_dict()


@router.put("/{sid}")
def update_script(sid: str, payload: ScriptIn, db: Session = Depends(get_db)):
    existing = services.scripts.get(db, sid)
    if not existing:
        raise HTTPException(404, "剧本不存在")
    if existing.locked:
        require_admin(payload.adminPassword)  # 锁定板子仅管理员可编辑
    script = services.scripts.update(db, sid, name=payload.name, character_ids=payload.characterIds)
    return script.to_dict()


@router.delete("/{sid}")
def delete_script(sid: str, payload: AdminIn, db: Session = Depends(get_db)):
    existing = services.scripts.get(db, sid)
    if not existing:
        raise HTTPException(404, "剧本不存在")
    if existing.locked:
        require_admin(payload.adminPassword)  # 锁定板子仅管理员可删除
    services.scripts.soft_delete(db, sid)
    return {"ok": True}


@router.post("/{sid}/lock")
def set_lock(sid: str, payload: LockIn, db: Session = Depends(get_db)):
    require_admin(payload.adminPassword)  # 加锁/解锁都需管理员
    script = services.scripts.set_locked(db, sid, payload.locked)
    if not script:
        raise HTTPException(404, "剧本不存在")
    return script.to_dict()


@router.post("/{sid}/restore")
def restore_script(sid: str, db: Session = Depends(get_db)):
    if not services.scripts.restore(db, sid):
        raise HTTPException(404, "恢复失败")
    return {"ok": True}
