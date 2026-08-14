"""管理员设置:用二级密码修改管理员密码。"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..deps import get_db, require_admin
from ..schemas import ChangeAdminPwIn, AdminIn, InviteCodeIn
from ..config import ADMIN_SECONDARY
from .. import settings

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.post("/verify")
def verify_admin(payload: AdminIn):
    """校验管理员密码(用于进入管理员模式)。"""
    if payload.adminPassword != settings.current_admin_password():
        raise HTTPException(403, "管理员密码不正确")
    return {"ok": True}


@router.post("/change-password")
def change_password(payload: ChangeAdminPwIn, db: Session = Depends(get_db)):
    if payload.secondaryPassword != ADMIN_SECONDARY:
        raise HTTPException(403, "二级密码不正确")
    if not payload.newPassword or not payload.newPassword.strip():
        raise HTTPException(400, "新密码不能为空")
    settings.set_admin_password(db, payload.newPassword.strip())
    return {"ok": True}


@router.post("/invite-code")
def manage_invite_code(payload: InviteCodeIn, db: Session = Depends(get_db)):
    """管理员查看 / 修改注册邀请码 + 提示语。提供 code/hint 则更新,否则仅返回当前值。"""
    require_admin(payload.adminPassword)
    if payload.code is not None and payload.code.strip():
        settings.set_invite_code(db, payload.code.strip())
    if payload.hint is not None:
        settings.set_invite_hint(db, payload.hint.strip())
    return {"code": settings.current_invite_code(), "hint": settings.current_invite_hint()}
