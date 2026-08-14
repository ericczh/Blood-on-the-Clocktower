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
    tags: Optional[dict] = None              # 内置能力标签的手动覆盖(camelCase → bool)
    customTags: Optional[list[str]] = None   # 自定义标签数组
    adminPassword: Optional[str] = None  # 新建/编辑角色需管理员密码


class ScriptIn(BaseModel):
    name: str
    characterIds: list[str] = Field(default_factory=list)
    description: Optional[str] = None  # 板子介绍 / 特殊规则
    firstNightOrder: Optional[list[str]] = None  # 每板首夜行动顺序
    otherNightOrder: Optional[list[str]] = None  # 每板非首夜行动顺序
    adminPassword: Optional[str] = None  # 仅当板子被锁定时才需要


class ScriptImportIn(BaseModel):
    """载入自定义剧本:三选一 —— 直接给 JSON、给 URL、或给粘贴的文本。"""
    data: Optional[list | dict] = None
    url: Optional[str] = None
    text: Optional[str] = None
    name: Optional[str] = None            # 覆盖 _meta 里的剧本名
    preview: bool = False                 # 只解析不落库
    createNewRoles: bool = True           # 是否把自定义角色录入角色库


class LockIn(BaseModel):
    locked: bool
    adminPassword: Optional[str] = None


class BulkLockIn(BaseModel):
    ids: list[str] = Field(default_factory=list)
    locked: bool
    adminPassword: Optional[str] = None


class ReorderIn(BaseModel):
    ids: list[str] = Field(default_factory=list)  # 按新顺序排列的 id 列表
    adminPassword: Optional[str] = None


class TagBulkIn(BaseModel):
    tag: str                                       # 内置能力标签键(camelCase)
    addIds: list[str] = Field(default_factory=list)     # 置为具备该能力
    removeIds: list[str] = Field(default_factory=list)  # 取消该能力
    adminPassword: Optional[str] = None


class ChangeAdminPwIn(BaseModel):
    secondaryPassword: Optional[str] = None  # 二级密码 eric1020
    newPassword: str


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
    reminders: Optional[list] = None   # 魔典备忘标记 [{role, name, icon}]
    pronouns: Optional[str] = None     # 称谓


class GameScriptIn(BaseModel):
    scriptId: str


class SeatsReplaceIn(BaseModel):
    """整圈替换座位(移动/交换座位、随机座位)。"""
    seats: list[dict] = Field(default_factory=list)


class GrimoireUpdate(BaseModel):
    """魔典状态的局部更新 —— 只发变化的键,服务端浅合并。

    形状由 models.DEFAULT_GRIMOIRE 定义(isNight / bluffs / fabled /
    nomination / markedPlayer / voteHistory / …),这里不逐字段约束,
    避免每加一个魔典功能就要改两处 schema。
    """
    patch: dict = Field(default_factory=dict)


class DayUpdate(BaseModel):
    nightActions: Optional[list] = None
    nominations: Optional[list] = None
    deaths: Optional[list] = None
    notes: Optional[str] = None


class FinishIn(BaseModel):
    winner: str


class AssignItem(BaseModel):
    seatId: int
    characterId: str = ""


class AssignIn(BaseModel):
    assignments: list[AssignItem] = Field(default_factory=list)  # 每个座位分配的角色
    lock: bool = False  # 是否同时锁定配版


class SetupLockIn(BaseModel):
    locked: bool = True


class AdminIn(BaseModel):
    adminPassword: Optional[str] = None


# ── 账号认证 ──────────────────────────────────────────────
class RegisterIn(BaseModel):
    username: str = ""
    password: str = ""
    nickname: Optional[str] = None
    inviteCode: str = ""


class LoginIn(BaseModel):
    username: str = ""
    password: str = ""


class UpdateMeIn(BaseModel):
    nickname: Optional[str] = None
    avatar: Optional[str] = None


class ClaimIn(BaseModel):
    claim: bool = True  # True 认领该座位为"我";False 取消认领


class ClaimOwnerlessIn(BaseModel):
    guestId: Optional[str] = None  # 把本机访客对局也一并归入


class InviteCodeIn(BaseModel):
    adminPassword: Optional[str] = None
    code: Optional[str] = None  # 提供则更新邀请码;不提供仅查询
    hint: Optional[str] = None  # 提供则更新提示语
