"""官方魔典元数据:版本(剧本简介)、角色相克、人数配置。

数据由 tools/grimoire_fetch.py 从集石官方魔典抓下来落在 data/official/,
这里只做只读透出 —— 内容不随对局变化,前端拿一次缓存住即可。
"""
import json
from functools import lru_cache

from fastapi import APIRouter, HTTPException

from ..config import OFFICIAL_DIR

router = APIRouter(prefix="/api/grimoire", tags=["grimoire"])

_FILES = {"editions", "jinxes", "gameinfo"}


@lru_cache(maxsize=8)
def _load(name: str):
    path = OFFICIAL_DIR / f"{name}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


@router.get("/meta")
def meta():
    """一次性给全:版本列表 + 相克表 + 人数分布表。"""
    return {name: _load(name) or [] for name in ("editions", "jinxes", "gameinfo")}


@router.get("/{name}")
def one(name: str):
    if name not in _FILES:
        raise HTTPException(404, "没有这份数据")
    data = _load(name)
    if data is None:
        raise HTTPException(404, "官方数据尚未抓取,请先跑 tools/grimoire_fetch.py")
    return data
