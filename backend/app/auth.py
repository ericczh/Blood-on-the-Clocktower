"""账号认证:密码哈希(pbkdf2)+ 无状态签名 token(HMAC)+ 当前用户依赖。

token 形如 `<base64(user_id)>.<base64(hmac)>`,服务端用 SECRET_KEY 验签,无需会话表。
"""
import base64
import hashlib
import hmac
import secrets

from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import SECRET_KEY
from .deps import get_db
from .models import User

_ITERATIONS = 200_000


def hash_password(password: str, salt: str | None = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), _ITERATIONS)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, _ = stored.split("$", 1)
    except ValueError:
        return False
    return hmac.compare_digest(hash_password(password, salt), stored)


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def make_token(user_id: int) -> str:
    raw = str(user_id).encode()
    sig = hmac.new(SECRET_KEY.encode(), raw, hashlib.sha256).digest()
    return f"{_b64(raw)}.{_b64(sig)}"


def parse_token(token: str) -> int | None:
    try:
        raw_b64, sig_b64 = token.split(".", 1)
        raw = _unb64(raw_b64)
        sig = _unb64(sig_b64)
        expected = hmac.new(SECRET_KEY.encode(), raw, hashlib.sha256).digest()
        if not hmac.compare_digest(sig, expected):
            return None
        return int(raw.decode())
    except Exception:
        return None


def current_user_optional(
    authorization: str | None = Header(None),
    db: Session = Depends(get_db),
) -> User | None:
    """从 Authorization: Bearer <token> 解析当前用户;无/无效则 None(不报错)。"""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    uid = parse_token(authorization[7:])
    if uid is None:
        return None
    return db.scalars(select(User).where(User.id == uid)).first()


def current_user_required(user: User | None = Depends(current_user_optional)) -> User:
    if not user:
        raise HTTPException(status_code=401, detail="请先登录")
    return user
