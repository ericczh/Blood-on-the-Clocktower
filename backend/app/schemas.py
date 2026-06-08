"""Pydantic v2 请求模型(camelCase,对齐前端契约)。

响应直接返回各模型的 to_dict()(已是 camelCase),故响应不强制 schema。
"""
from typing import Optional
from pydantic import BaseModel, Field


class CharacterIn(BaseModel):
    id: Optional[str] = None
    name: str = ""
    nameEn: Optional[str] = ""
    type: str = "townsfolk"
    ability: Optional[str] = ""
    image: Optional[str] = ""
    firstNight: Optional[int] = None
    otherNights: Optional[int] = None
    causeDrunk: bool = False
    causePoison: bool = False
    causeMadness: bool = False
    adminPassword: Optional[str] = None  # 新建/编辑角色需管理员密码


class ScriptIn(BaseModel):
    name: str
    characterIds: list[str] = Field(default_factory=list)
    adminPassword: Optional[str] = None  # 仅当板子被锁定时才需要


class LockIn(BaseModel):
    locked: bool
    adminPassword: Optional[str] = None


class GameCreate(BaseModel):
    scriptId: str
    playerCount: int = 7


class SeatUpdate(BaseModel):
    playerName: Optional[str] = None
    characterId: Optional[str] = None
    alive: Optional[bool] = None
    hasVote: Optional[bool] = None
    drunkPoisoned: Optional[bool] = None
    notes: Optional[str] = None
    claimedRole: Optional[str] = None


class DayUpdate(BaseModel):
    nightActions: Optional[list] = None
    nominations: Optional[list] = None
    deaths: Optional[list] = None
    notes: Optional[str] = None


class FinishIn(BaseModel):
    winner: str


class AdminIn(BaseModel):
    adminPassword: Optional[str] = None
