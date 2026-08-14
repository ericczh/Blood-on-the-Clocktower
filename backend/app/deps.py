"""FastAPI 依赖:数据库会话 + 管理员校验。"""
from fastapi import HTTPException

from .db import SessionLocal
from . import settings


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def require_admin(password: str | None):
    """敏感操作:校验当前管理员密码(可在个人中心修改,默认 'eric')。"""
    if password != settings.current_admin_password():
        raise HTTPException(status_code=403, detail="管理员密码不正确")
