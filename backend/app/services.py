"""业务逻辑 —— 从现有 services/ 1:1 移植到 SQLAlchemy 2.0 会话风格。

行为与旧版完全一致(软删除、id 生成、座位初始化、9 条标签正则)。
"""
import re
import json
import uuid
from datetime import timezone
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
def _norm_id(s: str) -> str:
    """角色 id 归一化:去掉大小写与 _ - 空格的差异(fang_gu / FangGu / fanggu 视为同一个)。"""
    return (s or "").lower().replace("_", "").replace("-", "").replace(" ", "")


# 官方剧本 JSON 里的 team → 本项目 type
_TEAM_TO_TYPE = {
    "townsfolk": "townsfolk", "outsider": "outsider", "minion": "minion",
    "demon": "demon", "traveler": "traveller", "traveller": "traveller",
    "fabled": "fabled",
}


class characters:
    @staticmethod
    def list_all(db: Session, include_deleted=False):
        stmt = select(Character)
        if not include_deleted:
            stmt = stmt.where(Character.deleted_at.is_(None))
        return list(db.scalars(stmt.order_by(Character.sort_order, Character.name)))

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
        return list(db.scalars(stmt.order_by(Character.sort_order, Character.name)))

    @staticmethod
    def reorder(db: Session, ids) -> int:
        n = 0
        for i, cid in enumerate(ids):
            char = characters.get(db, cid)
            if char:
                char.sort_order = i
                n += 1
        db.commit()
        return n

    @staticmethod
    def set_tag_bulk(db: Session, tag_key: str, add_ids, remove_ids) -> int:
        """批量设置某个内置能力标签:add_ids 置 True,remove_ids 置 False。"""
        field = _TAG_FIELDS.get(tag_key)
        if not field:
            return 0
        n = 0
        for cid in (add_ids or []):
            char = characters.get(db, cid)
            if char:
                setattr(char, field, True)
                n += 1
        for cid in (remove_ids or []):
            char = characters.get(db, cid)
            if char:
                setattr(char, field, False)
                n += 1
        db.commit()
        return n

    @staticmethod
    def create(db: Session, data: dict) -> Character:
        cid = (data.get("id") or "").strip() or uuid.uuid4().hex[:8]
        if db.get(Character, cid):
            cid = f"{cid}_{uuid.uuid4().hex[:4]}"
        # 新角色排到最后(sort_order = 当前最大值 + 1),避免出现在角色库顶部
        from sqlalchemy import func
        max_order = db.scalar(select(func.max(Character.sort_order))) or 0
        char = Character(
            id=cid,
            sort_order=max_order + 1,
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
            custom_tags=json.dumps(data.get("customTags") or []),
            # 魔典字段(手工建档时一般为空,剧本 JSON 导入时会带过来)
            icon=data.get("icon") or "",
            reminders=json.dumps(data.get("reminders") or [], ensure_ascii=False),
            reminders_global=json.dumps(data.get("remindersGlobal") or [], ensure_ascii=False),
            first_night_reminder=data.get("firstNightReminder") or "",
            other_night_reminder=data.get("otherNightReminder") or "",
            setup=bool(data.get("setup", False)),
            flavor=data.get("flavor") or "",
            edition=data.get("edition") or "",
            is_official=False,
            aliases=json.dumps(data.get("aliases") or [], ensure_ascii=False),
        )
        db.add(char)
        # 内置标签:显式给了就用,否则按技能自动推断(保证新角色有合理初始分类)
        tags = data.get("tags")
        if tags:
            for tag_key, field in _TAG_FIELDS.items():
                if tag_key in tags:
                    setattr(char, field, bool(tags[tag_key]))
        else:
            for field, val in _infer_tags(char.ability or "").items():
                setattr(char, field, val)
        db.commit()
        db.refresh(char)
        return char

    @staticmethod
    def lookup_index(db: Session) -> dict:
        """建一张「外部写法 → 角色」的索引,用于解析剧本 JSON 里的角色引用。

        同一个角色在不同来源里 id 写法不一样(官方剧本工具 fanggu / 集石魔典 fang_gu),
        所以 id、归一化 id、别名、中文名、英文名全都当键收进来。先进先赢,不覆盖。
        """
        index: dict[str, Character] = {}
        for char in characters.list_all(db):
            keys = [char.id, _norm_id(char.id), char.name, char.name_en]
            if char.aliases:
                try:
                    keys += json.loads(char.aliases)
                except (ValueError, TypeError):
                    pass
            for key in keys:
                if not key:
                    continue
                index.setdefault(str(key), char)
                index.setdefault(_norm_id(str(key)), char)
        return index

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
        # 内置标签手动覆盖(只更新显式给出的键)
        tags = data.get("tags")
        if tags is not None:
            for tag_key, field in _TAG_FIELDS.items():
                if tag_key in tags:
                    setattr(char, field, bool(tags[tag_key]))
        # 自定义标签
        if data.get("customTags") is not None:
            char.custom_tags = json.dumps(data["customTags"])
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
    def set_locked(db: Session, cid: str, locked: bool):
        char = characters.get(db, cid)
        if not char:
            return None
        char.locked = locked
        db.commit()
        db.refresh(char)
        return char

    @staticmethod
    def bulk_set_locked(db: Session, ids, locked: bool) -> int:
        n = 0
        for cid in ids:
            char = characters.get(db, cid)
            if char:
                char.locked = locked
                n += 1
        db.commit()
        return n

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
        return list(db.scalars(stmt.order_by(Script.sort_order, Script.created_at.desc())))

    @staticmethod
    def reorder(db: Session, ids) -> int:
        n = 0
        for i, sid in enumerate(ids):
            script = scripts.get(db, sid)
            if script:
                script.sort_order = i
                n += 1
        db.commit()
        return n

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
    def create(db: Session, name: str, character_ids: list, description=None,
               first_night_order=None, other_night_order=None) -> Script:
        script = Script(id=uuid.uuid4().hex[:8], name=name,
                        character_ids=json.dumps(character_ids or []), description=description or "",
                        first_night_order=json.dumps(first_night_order or []),
                        other_night_order=json.dumps(other_night_order or []))
        db.add(script)
        db.commit()
        db.refresh(script)
        return script

    @staticmethod
    def parse_json(db: Session, data, name_override: str = "") -> dict:
        """解析血染钟楼标准剧本 JSON,返回预览(不写库)。

        标准格式是一个数组,元素要么是角色 id 字符串,要么是完整角色对象;
        其中 id 为 "_meta" 的对象是剧本自身的元信息(名字/作者)。

        每个条目分三类:
          matched  —— 在角色库里找到了(按 id / 别名 / 中文名 / 英文名)
          new      —— 自带完整定义的自定义角色,确认后录入角色库
          unknown  —— 只给了个 id,库里又没有,没法凭空造出来
        """
        if isinstance(data, dict):  # 有些导出会包一层 {"name":…, "roles":[…]}
            data = data.get("roles") or data.get("characters") or []
        if not isinstance(data, list):
            raise ValueError("剧本 JSON 应该是一个数组")

        meta, entries = {}, []
        for item in data:
            if isinstance(item, str):
                entries.append({"id": item})
            elif isinstance(item, dict):
                if item.get("id") == "_meta":
                    meta = item
                else:
                    entries.append(item)

        index = characters.lookup_index(db)
        matched, new_roles, unknown = [], [], []
        seen: set[str] = set()  # 同一角色的不同写法(fanggu / fang_gu)只收一次
        for entry in entries:
            raw = str(entry.get("id") or "").strip()
            name = (entry.get("name") or "").strip()
            hit = (index.get(raw) or index.get(_norm_id(raw))
                   or (index.get(name) or index.get(_norm_id(name)) if name else None))
            if hit:
                if hit.id in seen:
                    continue
                seen.add(hit.id)
                matched.append({"id": hit.id, "name": hit.name, "type": hit.type,
                                "image": hit.image or "", "sourceId": raw})
            elif name and (entry.get("ability") or entry.get("team")):
                new_roles.append({
                    "id": raw or _norm_id(name) or uuid.uuid4().hex[:8],
                    "name": name,
                    "nameEn": entry.get("nameEn") or "",
                    "type": _TEAM_TO_TYPE.get(entry.get("team") or "", "townsfolk"),
                    "ability": entry.get("ability") or "",
                    "image": entry.get("image") if isinstance(entry.get("image"), str) else "",
                    "firstNight": entry.get("firstNight") or 0,
                    "otherNights": entry.get("otherNight") or entry.get("otherNights") or 0,
                    "firstNightReminder": entry.get("firstNightReminder") or "",
                    "otherNightReminder": entry.get("otherNightReminder") or "",
                    "reminders": entry.get("reminders") or [],
                    "remindersGlobal": entry.get("remindersGlobal") or [],
                    "setup": bool(entry.get("setup")),
                    "flavor": entry.get("flavor") or "",
                })
            else:
                unknown.append(raw or name or "(空条目)")

        return {
            "name": name_override or meta.get("name") or "导入的剧本",
            "author": meta.get("author") or "",
            "matched": matched,
            "newRoles": new_roles,
            "unknown": unknown,
        }

    @staticmethod
    def import_json(db: Session, data, name_override: str = "", create_new_roles: bool = True) -> dict:
        """解析剧本 JSON 并落库:自定义角色录入角色库,然后建剧本。"""
        preview = scripts.parse_json(db, data, name_override)
        created = []
        if create_new_roles:
            for role in preview["newRoles"]:
                created.append(characters.create(db, role))
        character_ids = [m["id"] for m in preview["matched"]] + [c.id for c in created]
        script = scripts.create(db, preview["name"], character_ids,
                                description=f"导入自剧本 JSON{'(作者:' + preview['author'] + ')' if preview['author'] else ''}")
        return {
            "script": script.to_dict(),
            "matchedCount": len(preview["matched"]),
            "createdRoles": [c.to_dict() for c in created],
            "unknown": preview["unknown"],
        }

    @staticmethod
    def update(db: Session, sid: str, name=None, character_ids=None, description=None,
               first_night_order=None, other_night_order=None) -> Optional[Script]:
        script = scripts.get(db, sid)
        if not script:
            return None
        if name is not None:
            script.name = name
        if character_ids is not None:
            script.character_ids = json.dumps(character_ids)
        if description is not None:
            script.description = description
        if first_night_order is not None:
            script.first_night_order = json.dumps(first_night_order)
        if other_night_order is not None:
            script.other_night_order = json.dumps(other_night_order)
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
    def bulk_set_locked(db: Session, ids, locked: bool) -> int:
        n = 0
        for sid in ids:
            script = scripts.get(db, sid)
            if script:
                script.locked = locked
                n += 1
        db.commit()
        return n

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
_SEAT_KEYS = ("playerName", "characterId", "alive", "hasVote", "drunkPoisoned", "notes", "claimedRole",
              "reminders", "pronouns")

# 新座位的初始形态(create / add_seat 共用,避免两处漏字段)
_NEW_SEAT = {
    "playerName": "", "characterId": "", "alive": True, "hasVote": True,
    "drunkPoisoned": False, "notes": "", "claimedRole": "", "userId": "",
    "reminders": [],   # 魔典备忘标记 [{role, name, icon}]
    "pronouns": "",    # 称谓
}
_DAY_KEYS = ("nightActions", "nominations", "deaths", "notes")
_UNSAVED_KEEP = 5  # 未保存的对局每个创建者最多滚动保留这么多场


def _epoch(dt) -> int:
    return int(dt.replace(tzinfo=timezone.utc).timestamp()) if dt else 0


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
    def create(db: Session, script_id: str, script_name: str, player_count: int,
               owner_user_id=None, owner_guest_id=None) -> Game:
        seats = [{"id": i, **_NEW_SEAT} for i in range(1, player_count + 1)]
        days = [{"dayNumber": 0, "phase": "night", "nightActions": [], "nominations": [], "deaths": [], "notes": ""}]
        game = Game(
            id=uuid.uuid4().hex[:8], script_id=script_id, script_name=script_name,
            seats=json.dumps(seats), days=json.dumps(days), status="active",
            owner_user_id=owner_user_id, owner_guest_id=owner_guest_id, saved=False,
        )
        db.add(game)
        db.commit()
        db.refresh(game)
        games._prune_unsaved(db, owner_user_id, owner_guest_id)
        return game

    @staticmethod
    def _owner_filter(stmt, owner_user_id, owner_guest_id):
        if owner_user_id is not None:
            return stmt.where(Game.owner_user_id == owner_user_id)
        if owner_guest_id:
            return stmt.where(Game.owner_guest_id == owner_guest_id)
        # 无归属上下文:不匹配任何对局
        return stmt.where(Game.id.is_(None))

    @staticmethod
    def _prune_unsaved(db: Session, owner_user_id, owner_guest_id, keep: int = _UNSAVED_KEEP):
        """同一创建者的未保存对局只滚动保留最近 keep 场,多出的(最老的)硬删除。"""
        if owner_user_id is None and not owner_guest_id:
            return
        stmt = select(Game).where(Game.deleted_at.is_(None), Game.saved.is_(False))
        stmt = games._owner_filter(stmt, owner_user_id, owner_guest_id)
        unsaved = list(db.scalars(stmt.order_by(Game.created_at.desc())))
        for g in unsaved[keep:]:
            db.delete(g)
        if len(unsaved) > keep:
            db.commit()

    @staticmethod
    def list_for_owner(db: Session, owner_user_id, owner_guest_id, *, status=None,
                       date_from=None, date_to=None, page=1, page_size=10):
        """某创建者的对局,按日期倒序,支持状态/日期区间过滤 + 分页。返回 (items, total)。"""
        if owner_user_id is None and not owner_guest_id:
            return [], 0
        stmt = select(Game).where(Game.deleted_at.is_(None))
        stmt = games._owner_filter(stmt, owner_user_id, owner_guest_id)
        rows = list(db.scalars(stmt.order_by(Game.created_at.desc())))
        if status:
            rows = [g for g in rows if g.status == status]
        if date_from is not None:
            rows = [g for g in rows if _epoch(g.created_at) >= date_from]
        if date_to is not None:
            rows = [g for g in rows if _epoch(g.created_at) <= date_to]
        total = len(rows)
        start = max(0, (page - 1) * page_size)
        return rows[start:start + page_size], total

    @staticmethod
    def set_saved(db: Session, gid: str, owner_user_id) -> Optional[Game]:
        """保存对局(仅本人对局)。返回 None 表示对局不存在;返回 False 表示无权。"""
        game = games.get(db, gid)
        if not game:
            return None
        if owner_user_id is None or game.owner_user_id != owner_user_id:
            return False
        game.saved = True
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def claim_ownerless(db: Session, owner_user_id: int, guest_id: str = "") -> int:
        """把"无归属"对局 + 本机访客对局归到该用户名下并标记已保存。返回归入数量。"""
        stmt = select(Game).where(Game.deleted_at.is_(None))
        rows = list(db.scalars(stmt))
        n = 0
        for g in rows:
            ownerless = g.owner_user_id is None and not g.owner_guest_id
            mine_guest = bool(guest_id) and g.owner_guest_id == guest_id
            if ownerless or mine_guest:
                g.owner_user_id = owner_user_id
                g.owner_guest_id = None
                g.saved = True
                n += 1
        if n:
            db.commit()
        return n

    @staticmethod
    def participated(db: Session, user_id: int):
        """该用户勾过"这是我"(座位 userId == user_id)的全部对局,按日期倒序。"""
        stmt = select(Game).where(Game.deleted_at.is_(None)).order_by(Game.created_at.desc())
        out = []
        for g in db.scalars(stmt):
            try:
                seats = json.loads(g.seats) if g.seats else []
            except (ValueError, TypeError):
                seats = []
            if any(str(s.get("userId") or "") == str(user_id) for s in seats):
                out.append(g)
        return out

    @staticmethod
    def add_seat(db: Session, gid: str) -> Optional[Game]:
        game = games.get(db, gid)
        if not game:
            return None
        seats = json.loads(game.seats)
        next_id = max((s["id"] for s in seats), default=0) + 1
        seats.append({"id": next_id, **_NEW_SEAT})
        game.seats = json.dumps(seats)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def remove_seat(db: Session, gid: str, seat_id=None) -> Optional[Game]:
        game = games.get(db, gid)
        if not game:
            return None
        seats = json.loads(game.seats)
        if len(seats) <= 1:
            return game  # 至少保留 1 个座位
        if seat_id is None:
            seats = seats[:-1]  # 默认删最后一个
        else:
            seats = [s for s in seats if s["id"] != seat_id]
        game.seats = json.dumps(seats)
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
    def assign_roles(db: Session, gid: str, mapping: dict) -> Optional[Game]:
        """一键配版:按 {seat_id: character_id} 批量写入各座位角色(不动其它字段)。"""
        game = games.get(db, gid)
        if not game:
            return None
        seats = json.loads(game.seats)
        for seat in seats:
            if seat["id"] in mapping:
                seat["characterId"] = mapping[seat["id"]] or ""
        game.seats = json.dumps(seats)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def replace_seats(db: Session, gid: str, seats: list) -> Optional[Game]:
        """整体替换座位数组 —— 移动/交换座位、随机座位这类会打乱整圈顺序的操作用它。

        座位 id 一律按新顺序重排成 1..n(魔典里 id 就是圈上的位次),
        但 userId/角色/备忘标记等随玩家一起走,不会被重排冲掉。
        """
        game = games.get(db, gid)
        if not game:
            return None
        cleaned = []
        for i, seat in enumerate(seats, start=1):
            merged = {**_NEW_SEAT, **{k: v for k, v in seat.items() if k in _SEAT_KEYS or k == "userId"}}
            merged["id"] = i
            cleaned.append(merged)
        game.seats = json.dumps(cleaned)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def set_script(db: Session, gid: str, script_id: str) -> Optional[Game]:
        """换板子。已经分配下去、但新板子里没有的角色会被清空,免得座位上挂着外板角色。"""
        game = games.get(db, gid)
        if not game:
            return None
        script = scripts.get(db, script_id)
        if not script:
            return False
        allowed = set(script.to_dict()["characterIds"])
        seats = json.loads(game.seats)
        for seat in seats:
            if seat.get("characterId") and seat["characterId"] not in allowed:
                seat["characterId"] = ""
        game.seats = json.dumps(seats)
        game.script_id = script.id
        game.script_name = script.name
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def update_grimoire(db: Session, gid: str, patch: dict) -> Optional[Game]:
        """浅合并魔典状态。前端只发变化的键,不用每次回传整个状态。"""
        game = games.get(db, gid)
        if not game:
            return None
        try:
            current = json.loads(game.grimoire) if game.grimoire else {}
        except (ValueError, TypeError):
            current = {}
        game.grimoire = json.dumps({**current, **patch}, ensure_ascii=False)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def set_setup_locked(db: Session, gid: str, locked: bool) -> Optional[Game]:
        game = games.get(db, gid)
        if not game:
            return None
        game.setup_locked = bool(locked)
        db.commit()
        db.refresh(game)
        return game

    @staticmethod
    def claim_seat(db: Session, gid: str, seat_id: int, user_id, nickname: str = "") -> Optional[Game]:
        """认领座位为"我":user_id 为 None 表示取消认领。
        认领新座位时,自动清掉同一对局里我之前认领的其它座位(保证唯一)。"""
        game = games.get(db, gid)
        if not game:
            return None
        seats = json.loads(game.seats)
        for seat in seats:
            # 我之前认领的别的座位先清空
            if user_id is not None and seat.get("userId") == user_id and seat["id"] != seat_id:
                seat["userId"] = ""
            if seat["id"] == seat_id:
                seat["userId"] = user_id if user_id is not None else ""
                if user_id is not None and not seat.get("playerName"):
                    seat["playerName"] = nickname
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
