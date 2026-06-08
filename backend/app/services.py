"""业务逻辑 —— 从现有 services/ 1:1 移植到 SQLAlchemy 2.0 会话风格。

行为与旧版完全一致(软删除、id 生成、座位初始化、9 条标签正则)。
"""
import re
import json
import uuid
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Character, Script, Game, FileUpload

# ── 能力文字模式 → 标签推断(从 character_service.py 原样复制)──────────────
_PAT_FIRST_NIGHT = re.compile(r"首个夜晚|首夜")
_PAT_FIRST_NIGHT_INFO = re.compile(r"首(个)?夜晚.{0,40}(得知|知道|获悉|告知|了解|看到|看见)")
# 血染钟楼约定:"每个夜晚" = 每夜(含首夜);"每个夜晚*"(带星号)= 非首夜(从第二夜起)
_PAT_NIGHT_TOKEN = re.compile(r"每(?:个|天|晚)(?:夜晚|的夜晚|夜)([*＊]?)")
_PAT_OTHER_NIGHTS_EXTRA = re.compile(r"非首夜|每个非首夜|每个(?:你的)?非首夜夜晚|第二夜起|从第二夜")
_PAT_LIMITED = re.compile(r"一次|仅限一次|限制.{0,5}次|只能(.{0,5})一次|每局只")
_PAT_GAINS_ABILITY = re.compile(r"获得.{0,20}(能力|角色|作为)|变成.{0,20}(镇民|外来者|爪牙|恶魔|传奇)|成为.{0,20}角色")
# 公开触发:能力里出现"公开"(白天公开行动)
_PAT_PUBLIC_TRIGGER = re.compile(r"公开")
# 死亡触发:自身死亡触发("你死亡/你死于处决/你被处决"),区别于他人死亡
_PAT_DEATH_TRIGGER = re.compile(r"你死|你被处决")
# 被动:玩家全程不主动行动 → 不含以下任一"行动/触发"标记,即判为被动
_PAT_ANY_ACTION = re.compile(r"夜晚|每晚|白天|公开|你要选择|你可以选择|你可以猜|你可以询问|你可以发起|你可以让|你可以杀|你死|你被处决")

_TAG_FIELDS = {
    "firstNightInfo": "tag_first_night_info",
    "firstNightAct": "tag_first_night_act",
    "everyNight": "tag_every_night",
    "otherNights": "tag_other_nights",
    "limited": "tag_limited",
    "gainsAbility": "tag_gains_ability",
    "passive": "tag_passive",
    "deathTrigger": "tag_death_trigger",
    "publicTrigger": "tag_public_trigger",
}


def _night_tags(ability: str):
    """按星号区分:'每个夜晚'→每夜;'每个夜晚*'→非首夜。"""
    every = other = False
    for m in _PAT_NIGHT_TOKEN.finditer(ability):
        if m.group(1):       # 命中星号
            other = True
        else:
            every = True
    if _PAT_OTHER_NIGHTS_EXTRA.search(ability):
        other = True
    return every, other


def _infer_tags(ability: str) -> dict:
    if not ability:
        return {}
    every_night, other_nights = _night_tags(ability)
    return {
        "tag_first_night_info": bool(_PAT_FIRST_NIGHT_INFO.search(ability)),
        "tag_first_night_act": bool(_PAT_FIRST_NIGHT.search(ability)),
        "tag_every_night": every_night,
        "tag_other_nights": other_nights,
        "tag_limited": bool(_PAT_LIMITED.search(ability)),
        "tag_gains_ability": bool(_PAT_GAINS_ABILITY.search(ability)),
        "tag_passive": not bool(_PAT_ANY_ACTION.search(ability)),
        "tag_death_trigger": bool(_PAT_DEATH_TRIGGER.search(ability)),
        "tag_public_trigger": bool(_PAT_PUBLIC_TRIGGER.search(ability)),
    }


# ══════════════════════════ 角色 ══════════════════════════
class characters:
    @staticmethod
    def list_all(db: Session, include_deleted=False):
        stmt = select(Character)
        if not include_deleted:
            stmt = stmt.where(Character.deleted_at.is_(None))
        return list(db.scalars(stmt.order_by(Character.created_at.desc())))

    @staticmethod
    def get(db: Session, cid: str, include_deleted=False) -> Optional[Character]:
        stmt = select(Character).where(Character.id == cid)
        if not include_deleted:
            stmt = stmt.where(Character.deleted_at.is_(None))
        return db.scalars(stmt).first()

    @staticmethod
    def filtered(db: Session, types=None, tags=None, include_deleted=False):
        stmt = select(Character)
        if not include_deleted:
            stmt = stmt.where(Character.deleted_at.is_(None))
        if types:
            stmt = stmt.where(Character.type.in_(types))
        if tags:
            for tag_key, val in tags.items():
                field = _TAG_FIELDS.get(tag_key)
                if field is not None and val is not None:
                    stmt = stmt.where(getattr(Character, field) == bool(val))
        return list(db.scalars(stmt.order_by(Character.name)))

    @staticmethod
    def create(db: Session, data: dict) -> Character:
        cid = (data.get("id") or "").strip() or uuid.uuid4().hex[:8]
        if db.get(Character, cid):
            cid = f"{cid}_{uuid.uuid4().hex[:4]}"
        char = Character(
            id=cid,
            name=data.get("name", ""),
            name_en=data.get("nameEn", ""),
            type=data.get("type", "townsfolk"),
            ability=data.get("ability", ""),
            image=data.get("image", ""),
            first_night=data.get("firstNight"),
            other_nights=data.get("otherNights"),
            cause_drunk=bool(data.get("causeDrunk", False)),
            cause_poison=bool(data.get("causePoison", False)),
            cause_madness=bool(data.get("causeMadness", False)),
        )
        db.add(char)
        db.commit()
        db.refresh(char)
        return char

    @staticmethod
    def update(db: Session, cid: str, data: dict) -> Optional[Character]:
        char = characters.get(db, cid)
        if not char:
            return None
        char.name = data.get("name", char.name)
        char.name_en = data.get("nameEn", char.name_en)
        char.type = data.get("type", char.type)
        char.ability = data.get("ability", char.ability)
        char.image = data.get("image", char.image)
        char.first_night = data.get("firstNight", char.first_night)
        char.other_nights = data.get("otherNights", char.other_nights)
        char.cause_drunk = data.get("causeDrunk", char.cause_drunk)
        char.cause_poison = data.get("causePoison", char.cause_poison)
        db.commit()
        db.refresh(char)
        return char

    @staticmethod
    def soft_delete(db: Session, cid: str) -> bool:
        char = characters.get(db, cid)
        if char:
            char.soft_delete()
            db.commit()
            return True
        return False

    @staticmethod
    def restore(db: Session, cid: str) -> bool:
        char = characters.get(db, cid, include_deleted=True)
        if char and char.is_deleted:
            char.restore()
            db.commit()
            return True
        return False

    @staticmethod
    def auto_tag(db: Session, cid: str) -> bool:
        char = characters.get(db, cid)
        if not char:
            return False
        for field, val in _infer_tags(char.ability or "").items():
            setattr(char, field, val)
        db.commit()
        return True

    @staticmethod
    def bulk_auto_tag(db: Session, include_deleted=False) -> int:
        chars = characters.list_all(db, include_deleted)
        for char in chars:
            for field, val in _infer_tags(char.ability or "").items():
                setattr(char, field, val)
        db.commit()
        return len(chars)


# ══════════════════════════ 剧本 ══════════════════════════
class scripts:
    @staticmethod
    def list_all(db: Session, include_deleted=False):
        stmt = select(Script)
        if not include_deleted:
            stmt = stmt.where(Script.deleted_at.is_(None))
        return list(db.scalars(stmt.order_by(Script.created_at.desc())))

    @staticmethod
    def get(db: Session, sid: str, include_deleted=False) -> Optional[Script]:
        stmt = select(Script).where(Script.id == sid)
        if not include_deleted:
            stmt = stmt.where(Script.deleted_at.is_(None))
        return db.scalars(stmt).first()

    @staticmethod
    def filter_by_character_ids(db: Session, character_ids, include_deleted=False, match="all"):
        all_scripts = scripts.list_all(db, include_deleted=include_deleted)
        wanted = [cid for cid in (character_ids or []) if cid]
        if not wanted:
            return all_scripts
        result = []
        for script in all_scripts:
            script_ids = set(script.to_dict().get("characterIds", []))
            ok = any(c in script_ids for c in wanted) if match == "any" else all(c in script_ids for c in wanted)
            if ok:
                result.append(script)
        return result

    @staticmethod
    def create(db: Session, name: str, character_ids: list) -> Script:
        script = Script(id=uuid.uuid4().hex[:8], name=name, character_ids=json.dumps(character_ids or []))
        db.add(script)
        db.commit()
        db.refresh(script)
        return script

    @staticmethod
    def update(db: Session, sid: str, name=None, character_ids=None) -> Optional[Script]:
        script = scripts.get(db, sid)
        if not script:
            return None
        if name is not None:
            script.name = name
        if character_ids is not None:
            script.character_ids = json.dumps(character_ids)
        db.commit()
        db.refresh(script)
        return script

    @staticmethod
    def set_locked(db: Session, sid: str, locked: bool):
        script = scripts.get(db, sid)
        if not script:
            return None
        script.locked = locked
        db.commit()
        db.refresh(script)
        return script

    @staticmethod
    def soft_delete(db: Session, sid: str) -> bool:
        script = scripts.get(db, sid)
        if script:
            script.soft_delete()
            db.commit()
            return True
        return False

    @staticmethod
    def restore(db: Session, sid: str) -> bool:
        script = scripts.get(db, sid, include_deleted=True)
        if script and script.is_deleted:
            script.restore()
            db.commit()
            return True
        return False


# ══════════════════════════ 对局 ══════════════════════════
_SEAT_KEYS = ("playerName", "characterId", "alive", "hasVote", "drunkPoisoned", "notes", "claimedRole")
_DAY_KEYS = ("nightActions", "nominations", "deaths", "notes")


class games:
    @staticmethod
    def list_all(db: Session, include_deleted=False):
        stmt = select(Game)
        if not include_deleted:
            stmt = stmt.where(Game.deleted_at.is_(None))
        return list(db.scalars(stmt.order_by(Game.created_at.desc())))

    @staticmethod
    def get(db: Session, gid: str, include_deleted=False) -> Optional[Game]:
        stmt = select(Game).where(Game.id == gid)
        if not include_deleted:
            stmt = stmt.where(Game.deleted_at.is_(None))
        return db.scalars(stmt).first()

    @staticmethod
    def create(db: Session, script_id: str, script_name: str, player_count: int) -> Game:
        seats = [{
            "id": i, "playerName": "", "characterId": "", "alive": True,
            "hasVote": True, "drunkPoisoned": False, "notes": "", "claimedRole": "",
        } for i in range(1, player_count + 1)]
        days = [{"dayNumber": 0, "phase": "night", "nightActions": [], "nominations": [], "deaths": [], "notes": ""}]
        game = Game(
            id=uuid.uuid4().hex[:8], script_id=script_id, script_name=script_name,
            seats=json.dumps(seats), days=json.dumps(days), status="active",
        )
        db.add(game)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def update_seat(db: Session, gid: str, seat_id: int, data: dict) -> Optional[Game]:
        game = games.get(db, gid)
        if not game:
            return None
        seats = json.loads(game.seats)
        for seat in seats:
            if seat["id"] == seat_id:
                for key in _SEAT_KEYS:
                    if key in data and data[key] is not None:
                        seat[key] = data[key]
                break
        game.seats = json.dumps(seats)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def add_day(db: Session, gid: str) -> Optional[Game]:
        game = games.get(db, gid)
        if not game:
            return None
        days = json.loads(game.days)
        days.append({
            "dayNumber": len(days), "phase": "night",
            "nightActions": [], "nominations": [], "deaths": [], "notes": "",
        })
        game.days = json.dumps(days)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def update_day(db: Session, gid: str, day_index: int, data: dict) -> Optional[Game]:
        game = games.get(db, gid)
        if not game:
            return None
        days = json.loads(game.days)
        if 0 <= day_index < len(days):
            for key in _DAY_KEYS:
                if key in data and data[key] is not None:
                    days[day_index][key] = data[key]
        game.days = json.dumps(days)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def finish(db: Session, gid: str, winner: str) -> Optional[Game]:
        game = games.get(db, gid)
        if not game:
            return None
        game.status = "finished"
        game.winner = winner
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def soft_delete(db: Session, gid: str) -> bool:
        game = games.get(db, gid)
        if game:
            game.soft_delete()
            db.commit()
            return True
        return False

    @staticmethod
    def restore(db: Session, gid: str) -> bool:
        game = games.get(db, gid, include_deleted=True)
        if game and game.is_deleted:
            game.restore()
            db.commit()
            return True
        return False


# ══════════════════════════ 文件引用计数 ══════════════════════════
class files:
    @staticmethod
    def increment_reference(db: Session, filename: str):
        rec = db.scalars(select(FileUpload).where(FileUpload.filename == filename)).first()
        if rec:
            rec.reference_count += 1
            db.commit()

    @staticmethod
    def decrement_reference(db: Session, filename: str, upload_folder):
        if not filename or filename.startswith("http"):
            return
        rec = db.scalars(select(FileUpload).where(FileUpload.filename == filename)).first()
        if rec:
            if rec.reference_count > 0:
                rec.reference_count -= 1
            if rec.reference_count <= 0:
                fp = upload_folder / filename
                if fp.exists():
                    fp.unlink()
                db.delete(rec)
            db.commit()
