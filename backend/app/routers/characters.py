"""角色 REST 路由。"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..deps import get_db, require_admin
from ..schemas import CharacterIn, AdminIn
from .. import services
from ..config import UPLOAD_FOLDER

router = APIRouter(prefix="/api/characters", tags=["characters"])


@router.get("")
def list_characters(
    db: Session = Depends(get_db),
    types: str | None = Query(None, description="逗号分隔的阵营过滤"),
    tags: str | None = Query(None, description="逗号分隔的标签(AND)"),
):
    type_list = [t for t in types.split(",") if t] if types else None
    tag_dict = {t: True for t in tags.split(",") if t} if tags else None
    if type_list or tag_dict:
        chars = services.characters.filtered(db, types=type_list, tags=tag_dict)
    else:
        chars = services.characters.list_all(db)
    return [c.to_dict() for c in chars]


@router.get("/{cid}")
def get_character(cid: str, db: Session = Depends(get_db)):
    char = services.characters.get(db, cid)
    if not char:
        raise HTTPException(404, "角色不存在")
    return char.to_dict()


@router.post("", status_code=201)
def create_character(payload: CharacterIn, db: Session = Depends(get_db)):
    require_admin(payload.adminPassword)
    char = services.characters.create(db, payload.model_dump(exclude={"adminPassword"}))
    return char.to_dict()


@router.put("/{cid}")
def update_character(cid: str, payload: CharacterIn, db: Session = Depends(get_db)):
    require_admin(payload.adminPassword)
    old = services.characters.get(db, cid)
    if not old:
        raise HTTPException(404, "角色不存在")
    old_image = old.image
    new_image = payload.image or ""
    char = services.characters.update(db, cid, payload.model_dump(exclude={"adminPassword"}))
    # 图片引用计数维护(与旧版一致)
    if old_image and old_image != new_image:
        services.files.decrement_reference(db, old_image, UPLOAD_FOLDER)
    if new_image and new_image != old_image:
        services.files.increment_reference(db, new_image)
    return char.to_dict()


@router.delete("/{cid}")
def delete_character(cid: str, payload: AdminIn, db: Session = Depends(get_db)):
    require_admin(payload.adminPassword)
    if not services.characters.soft_delete(db, cid):
        raise HTTPException(404, "角色不存在")
    return {"ok": True}


@router.post("/{cid}/restore")
def restore_character(cid: str, db: Session = Depends(get_db)):
    if not services.characters.restore(db, cid):
        raise HTTPException(404, "恢复失败")
    return {"ok": True}


@router.post("/auto-tag")
def auto_tag(db: Session = Depends(get_db)):
    n = services.characters.bulk_auto_tag(db)
    return {"ok": True, "processed": n}
