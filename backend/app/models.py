"""SQLAlchemy 2.0 模型 —— 与现有 Flask-SQLAlchemy 表同名同列,直连同一个 botc.db。

to_dict() 输出与旧版完全一致(camelCase),前端契约不变。
"""
import json
from datetime import datetime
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
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "nameEn": self.name_en,
            "type": self.type,
            "ability": self.ability,
            "image": self.image,
            "firstNight": self.first_night,
            "otherNights": self.other_nights,
            "causeDrunk": self.cause_drunk,
            "causePoison": self.cause_poison,
            "causeMadness": self.cause_madness,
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
    locked: Mapped[bool] = mapped_column(Boolean, default=False)  # 管理员锁定:仅管理员可改/删
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "characterIds": json.loads(self.character_ids) if self.character_ids else [],
            "locked": bool(self.locked),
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
