"""账号认证路由:注册(需邀请码)/ 登录 / 我的资料。"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import (
    current_user_required,
    hash_password,
    make_token,
    verify_password,
)
from ..deps import get_db
from ..models import User
from ..schemas import LoginIn, RegisterIn, UpdateMeIn
from .. import settings

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register")
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    if payload.inviteCode.strip() != settings.current_invite_code():
        raise HTTPException(403, "邀请码不正确")
    username = payload.username.strip()
    if not username or not payload.password:
        raise HTTPException(400, "用户名和密码不能为空")
    if len(payload.password) < 4:
        raise HTTPException(400, "密码至少 4 位")
    if db.scalars(select(User).where(User.username == username)).first():
        raise HTTPException(409, "用户名已被注册")
    user = User(
        username=username,
        password_hash=hash_password(payload.password),
        nickname=(payload.nickname or username).strip(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"token": make_token(user.id), "user": user.to_dict()}


@router.get("/invite-hint")
def invite_hint():
    """公开:注册页展示的邀请码提示语(不暴露邀请码本身)。"""
    return {"hint": settings.current_invite_hint()}


@router.post("/login")
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = db.scalars(select(User).where(User.username == payload.username.strip())).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "用户名或密码不正确")
    return {"token": make_token(user.id), "user": user.to_dict()}


@router.get("/me")
def get_me(user: User = Depends(current_user_required)):
    return user.to_dict()


@router.put("/me")
def update_me(payload: UpdateMeIn, db: Session = Depends(get_db), user: User = Depends(current_user_required)):
    if payload.nickname is not None:
        user.nickname = payload.nickname.strip()
    if payload.avatar is not None:
        user.avatar = payload.avatar
    db.commit()
    db.refresh(user)
    return user.to_dict()
