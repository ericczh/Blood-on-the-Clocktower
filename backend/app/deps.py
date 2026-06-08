"""FastAPI 依赖:数据库会话 + 管理员校验。"""
from fastapi import HTTPException

from .db import SessionLocal
from .config import ADMIN_PASSWORD


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def require_admin(password: str | None):
    """删除等敏感操作:校验管理员密码(与旧版一致,默认 'eric')。"""
    if password != ADMIN_PASSWORD:
        raise HTTPException(status_code=403, detail="管理员密码不正确")
