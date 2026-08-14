"""SQLAlchemy 2.0 模型 —— 与现有 Flask-SQLAlchemy 表同名同列,直连同一个 botc.db。

to_dict() 输出与旧版完全一致(camelCase),前端契约不变。
"""
import json
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import String, Text, Integer, Boolean, DateTime
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


class SoftDeleteMixin:
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    def soft_delete(self):
        self.deleted_at = datetime.utcnow()

    def restore(self):
        self.deleted_at = None

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None


class Character(Base, SoftDeleteMixin):
    __tablename__ = "characters"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    name_en: Mapped[Optional[str]] = mapped_column(String(100))
    type: Mapped[str] = mapped_column(String(20), nullable=False, default="townsfolk")
    ability: Mapped[Optional[str]] = mapped_column(Text)
    image: Mapped[Optional[str]] = mapped_column(String(500))
    first_night: Mapped[Optional[int]] = mapped_column(Integer)
    other_nights: Mapped[Optional[int]] = mapped_column(Integer)
    cause_drunk: Mapped[bool] = mapped_column(Boolean, default=False)
    cause_poison: Mapped[bool] = mapped_column(Boolean, default=False)
    cause_madness: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_first_night_info: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_first_night_act: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_every_night: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_other_nights: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_limited: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_gains_ability: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_passive: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_death_trigger: Mapped[bool] = mapped_column(Boolean, default=False)
    tag_public_trigger: Mapped[bool] = mapped_column(Boolean, default=False)
    locked: Mapped[bool] = mapped_column(Boolean, default=False)  # 管理员锁定:隐藏改/删
    sort_order: Mapped[int] = mapped_column(Integer, default=0)   # 排序位
    custom_tags: Mapped[Optional[str]] = mapped_column(Text)      # 自定义标签 JSON 数组(如 ["很强","信息型"])
    # ── 官方魔典字段(tools/import_official.py 导入)──────────────
    icon: Mapped[Optional[str]] = mapped_column(String(500))              # 备忘标记用的小图标
    reminders: Mapped[Optional[str]] = mapped_column(Text)                # 本角色的备忘标记 JSON 数组
    reminders_global: Mapped[Optional[str]] = mapped_column(Text)         # 全局备忘标记(不在场也可用)
    first_night_reminder: Mapped[Optional[str]] = mapped_column(Text)     # 首夜说书人提示词
    other_night_reminder: Mapped[Optional[str]] = mapped_column(Text)     # 其他夜说书人提示词
    setup: Mapped[bool] = mapped_column(Boolean, default=False)           # 是否影响开局配置(token 上带叶子)
    flavor: Mapped[Optional[str]] = mapped_column(Text)                   # 风味文本
    edition: Mapped[Optional[str]] = mapped_column(String(20))            # 所属官方版本 tb/bmr/snv/…
    is_official: Mapped[bool] = mapped_column(Boolean, default=False)     # 是否官方角色
    aliases: Mapped[Optional[str]] = mapped_column(Text)                  # 别名 id JSON 数组(导入剧本 JSON 时解析用)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "customTags": json.loads(self.custom_tags) if self.custom_tags else [],
            "nameEn": self.name_en,
            "type": self.type,
            "ability": self.ability,
            "image": self.image,
            "firstNight": self.first_night,
            "otherNights": self.other_nights,
            "causeDrunk": self.cause_drunk,
            "causePoison": self.cause_poison,
            "causeMadness": self.cause_madness,
            "locked": bool(self.locked),
            "icon": self.icon,
            "reminders": json.loads(self.reminders) if self.reminders else [],
            "remindersGlobal": json.loads(self.reminders_global) if self.reminders_global else [],
            "firstNightReminder": self.first_night_reminder or "",
            "otherNightReminder": self.other_night_reminder or "",
            "setup": bool(self.setup),
            "flavor": self.flavor or "",
            "edition": self.edition or "",
            "isOfficial": bool(self.is_official),
            "tags": {
                "firstNightInfo": self.tag_first_night_info,
                "firstNightAct": self.tag_first_night_act,
                "everyNight": self.tag_every_night,
                "otherNights": self.tag_other_nights,
                "limited": self.tag_limited,
                "gainsAbility": self.tag_gains_ability,
                "passive": self.tag_passive,
                "deathTrigger": self.tag_death_trigger,
                "publicTrigger": self.tag_public_trigger,
            },
        }


class Script(Base, SoftDeleteMixin):
    __tablename__ = "scripts"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    character_ids: Mapped[Optional[str]] = mapped_column(Text)  # JSON 字符串
    description: Mapped[Optional[str]] = mapped_column(Text)     # 板子介绍 / 特殊规则(私货,如 双子星=双恶魔)
    first_night_order: Mapped[Optional[str]] = mapped_column(Text)   # 每板独立首夜行动顺序(角色 id JSON 列表)
    other_night_order: Mapped[Optional[str]] = mapped_column(Text)   # 每板独立非首夜行动顺序
    locked: Mapped[bool] = mapped_column(Boolean, default=False)  # 管理员锁定:仅管理员可改/删
    sort_order: Mapped[int] = mapped_column(Integer, default=0)   # 排序位
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "characterIds": json.loads(self.character_ids) if self.character_ids else [],
            "description": self.description or "",
            "firstNightOrder": json.loads(self.first_night_order) if self.first_night_order else [],
            "otherNightOrder": json.loads(self.other_night_order) if self.other_night_order else [],
            "locked": bool(self.locked),
        }


# 魔典状态的默认值 —— 老对局没有这个字段,读出来时用它补齐,前端不必到处判空
DEFAULT_GRIMOIRE = {
    "isNight": False,          # 当前是夜晚还是白天
    "bluffs": ["", "", ""],    # 恶魔的伪装(3 个角色 id)
    "fabled": [],              # 在场的传奇/奇遇角色 id
    "nomination": None,        # 进行中的提名 {nominator, nominee, votes, lockedVote, isVoteInProgress}
    "markedPlayer": -1,        # 被标记「待处决」的座位 id
    "voteHistory": [],         # 投票记录
    "isVoteHistoryAllowed": True,  # 投票记录是否对玩家可见
    "votingSpeed": 3000,       # 每票之间的毫秒数
    "timerSeconds": 0,         # 倒计时:每位玩家的秒数(0 = 未使用)
}


class Game(Base, SoftDeleteMixin):
    __tablename__ = "games"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    script_id: Mapped[str] = mapped_column(String(50), nullable=False)
    script_name: Mapped[Optional[str]] = mapped_column(String(200))
    seats: Mapped[Optional[str]] = mapped_column(Text)  # JSON 字符串
    days: Mapped[Optional[str]] = mapped_column(Text)  # JSON 字符串
    status: Mapped[str] = mapped_column(String(20), default="active")
    winner: Mapped[Optional[str]] = mapped_column(String(20))
    owner_user_id: Mapped[Optional[int]] = mapped_column(Integer)      # 创建者(登录用户)
    owner_guest_id: Mapped[Optional[str]] = mapped_column(String(64))  # 创建者(未登录:浏览器访客ID)
    saved: Mapped[bool] = mapped_column(Boolean, default=False)        # 是否已保存(未保存的滚动保留最近5场)
    setup_locked: Mapped[bool] = mapped_column(Boolean, default=False)  # 配版是否已锁定(防误触重新生成)
    grimoire: Mapped[Optional[str]] = mapped_column(Text)  # 魔典状态 JSON(昼夜/伪装/传奇/提名投票/投票记录/界面设置)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "scriptId": self.script_id,
            "scriptName": self.script_name,
            "seats": json.loads(self.seats) if self.seats else [],
            "days": json.loads(self.days) if self.days else [],
            "status": self.status,
            "winner": self.winner,
            "ownerUserId": self.owner_user_id,
            "saved": bool(self.saved),
            "setupLocked": bool(self.setup_locked),
            "grimoire": {**DEFAULT_GRIMOIRE, **(json.loads(self.grimoire) if self.grimoire else {})},
            # created_at 是 naive UTC,按 UTC 取绝对纪元秒,前端 new Date(epoch*1000) 显示本地时间正确
            "createdAt": int(self.created_at.replace(tzinfo=timezone.utc).timestamp()) if self.created_at else 0,
        }


class Setting(Base):
    """通用键值设置(目前用于存可变的管理员密码)。"""
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[Optional[str]] = mapped_column(Text)


class User(Base):
    """注册用户:用于个人对局记录 / 常用角色统计。密码以 pbkdf2 加盐哈希存储。"""
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(200), nullable=False)
    nickname: Mapped[str] = mapped_column(String(50), default="")
    avatar: Mapped[Optional[str]] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "username": self.username,
            "nickname": self.nickname or self.username,
            "avatar": self.avatar or "",
            "createdAt": int(self.created_at.timestamp()) if self.created_at else 0,
        }


class FileUpload(Base):
    __tablename__ = "file_uploads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    original_name: Mapped[Optional[str]] = mapped_column(String(255))
    file_size: Mapped[Optional[int]] = mapped_column(Integer)
    mime_type: Mapped[Optional[str]] = mapped_column(String(100))
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    reference_count: Mapped[int] = mapped_column(Integer, default=0)
