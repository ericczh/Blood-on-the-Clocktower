"""可变设置:管理员密码 / 注册邀请码 / 邀请码提示(存 DB,可改),带内存缓存。"""
from .config import ADMIN_PASSWORD as DEFAULT_ADMIN
from .config import DEFAULT_INVITE_CODE, DEFAULT_INVITE_HINT

_KEY = "admin_password"
_INVITE_KEY = "invite_code"
_INVITE_HINT_KEY = "invite_hint"
_cache = {"pw": None, "invite": None, "hint": None}


def _load():
    from .db import SessionLocal
    from .models import Setting
    with SessionLocal() as db:
        s = db.get(Setting, _KEY)
        _cache["pw"] = s.value if (s and s.value) else DEFAULT_ADMIN


def current_admin_password() -> str:
    if _cache["pw"] is None:
        _load()
    return _cache["pw"] or DEFAULT_ADMIN


def set_admin_password(db, new_pw: str):
    from .models import Setting
    s = db.get(Setting, _KEY)
    if s:
        s.value = new_pw
    else:
        db.add(Setting(key=_KEY, value=new_pw))
    db.commit()
    _cache["pw"] = new_pw


def current_invite_code() -> str:
    if _cache["invite"] is None:
        from .db import SessionLocal
        from .models import Setting
        with SessionLocal() as db:
            s = db.get(Setting, _INVITE_KEY)
            _cache["invite"] = s.value if (s and s.value) else DEFAULT_INVITE_CODE
    return _cache["invite"] or DEFAULT_INVITE_CODE


def set_invite_code(db, code: str):
    from .models import Setting
    s = db.get(Setting, _INVITE_KEY)
    if s:
        s.value = code
    else:
        db.add(Setting(key=_INVITE_KEY, value=code))
    db.commit()
    _cache["invite"] = code


def current_invite_hint() -> str:
    if _cache["hint"] is None:
        from .db import SessionLocal
        from .models import Setting
        with SessionLocal() as db:
            s = db.get(Setting, _INVITE_HINT_KEY)
            _cache["hint"] = s.value if (s and s.value is not None) else DEFAULT_INVITE_HINT
    return _cache["hint"] if _cache["hint"] is not None else DEFAULT_INVITE_HINT


def set_invite_hint(db, hint: str):
    from .models import Setting
    s = db.get(Setting, _INVITE_HINT_KEY)
    if s:
        s.value = hint
    else:
        db.add(Setting(key=_INVITE_HINT_KEY, value=hint))
    db.commit()
    _cache["hint"] = hint
