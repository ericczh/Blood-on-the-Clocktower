#!/usr/bin/env python3
"""把 data/official/ 里的官方魔典角色数据导入角色库。

导入策略(官方数据优先,不看 locked):

- **匹配** 现有角色的顺序:精确 id → 归一化 id(去 _ - 与大小写)→ 中文名。
  匹配上就**原地更新**,保留数据库里原来的 id —— 剧本和历史对局都按 id 引用角色,
  换 id 会把 123 个剧本和 34 场对局全打断。官方 id 记进 aliases,供剧本 JSON 导入时解析。
- **覆盖** 的字段:名称、阵营、能力、图片、图标、夜间顺序、备忘标记、setup、
  风味文本、版本、首夜/其他夜提示词。
- **保留** 的字段:英文名(官方数据没有)、自定义标签、排序位、locked、tag_* 手工标记。
- 匹配不上的官方角色 → 新增。数据库里官方没有的角色(自定义角色)→ 原样不动。

夜间顺序有个坑:官方用 7500 这种大权重,你库里用 52 这种小序号,两套刻度混在一起排序会乱。
所以匹配上的角色直接吃官方权重,没匹配上的自定义角色按它在旧顺序里的左右邻居**插值**到官方刻度上,
相对位置保持不变。

用法:
    python3 tools/import_official.py            # 导入(自动备份数据库)
    python3 tools/import_official.py --dry-run  # 只看会改什么,不写库
"""
import argparse
import json
import shutil
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data" / "official"
DB_PATH = ROOT / "data" / "botc.db"
ASSET_DIR = ROOT / "uploads" / "grimoire"

# 官方 team → 本项目 type
TEAM_MAP = {
    "townsfolk": "townsfolk", "outsider": "outsider", "minion": "minion",
    "demon": "demon", "traveler": "traveller", "fabled": "fabled",
}


def norm(s: str) -> str:
    return s.lower().replace("_", "").replace("-", "").replace(" ", "")


def load(name: str):
    path = DATA_DIR / f"{name}.json"
    if not path.exists():
        sys.exit(f"缺少 {path},请先跑 python3 tools/grimoire_fetch.py")
    return json.loads(path.read_text(encoding="utf-8"))


def pick_images(role_id: str, alt: str) -> tuple[str, str]:
    """返回 (token 大图, 备忘标记小图标) 的本地路径,缺图时互相兜底。"""
    token = ASSET_DIR / "roles" / f"{role_id}.png"
    icon = ASSET_DIR / "icons" / f"{alt}.png"
    token_url = f"/grimoire/roles/{role_id}.png" if token.exists() else ""
    icon_url = f"/grimoire/icons/{alt}.png" if icon.exists() else ""
    return (token_url or icon_url), (icon_url or token_url)


def interpolate(old_value: int, old_pairs: list[tuple[int, int]]) -> int:
    """把旧刻度上的 old_value 映射到官方刻度。

    old_pairs 是所有「既有旧序号、又有官方权重」的角色的 (旧序号, 官方权重),按旧序号排好。
    取 old_value 左右最近的两个锚点做中点,两端外的分别往外挪一格。
    """
    if not old_pairs:
        return old_value
    before = [w for o, w in old_pairs if o < old_value]
    after = [w for o, w in old_pairs if o > old_value]
    if before and after:
        return (max(before) + min(after)) // 2
    if before:
        return max(before) + 50
    return max(min(after) - 50, 1)


def main() -> None:
    ap = argparse.ArgumentParser(description="导入官方魔典角色数据")
    ap.add_argument("--dry-run", action="store_true", help="只报告差异,不写库")
    args = ap.parse_args()

    official = load("roles") + load("fabled")
    imgalt = load("imgalt")

    if not DB_PATH.exists():
        sys.exit(f"找不到数据库 {DB_PATH}")
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = list(conn.execute("SELECT * FROM characters WHERE deleted_at IS NULL"))

    by_id = {r["id"]: r for r in rows}
    by_norm = {norm(r["id"]): r for r in rows}
    by_name = {}
    for r in rows:  # 同名取第一个(库里理论上不该有同名角色)
        by_name.setdefault(r["name"], r)

    # ── 1. 建立 官方角色 → 现有行 的对应 ───────────────────────
    pairs: list[tuple[dict, sqlite3.Row | None]] = []
    taken: set[str] = set()
    for role in official:
        hit = by_id.get(role["id"]) or by_norm.get(norm(role["id"])) or by_name.get(role["name"])
        if hit and hit["id"] in taken:
            hit = None  # 一个现有角色只认领一次,重复的当新角色处理
        if hit:
            taken.add(hit["id"])
        pairs.append((role, hit))

    updates = [(o, h) for o, h in pairs if h is not None]
    inserts = [o for o, h in pairs if h is None]
    untouched = [r for r in rows if r["id"] not in taken]

    # ── 2. 夜间顺序:自定义角色插值到官方刻度 ───────────────────
    #    锚点 = 匹配上的角色的(旧序号, 官方权重)
    anchors = {"first": [], "other": []}
    for role, row in updates:
        if row["first_night"] and role.get("firstNight"):
            anchors["first"].append((row["first_night"], role["firstNight"]))
        if row["other_nights"] and role.get("otherNight"):
            anchors["other"].append((row["other_nights"], role["otherNight"]))
    for k in anchors:
        anchors[k].sort()

    rescale: dict[str, tuple[int, int]] = {}
    for row in untouched:
        fn, on = row["first_night"] or 0, row["other_nights"] or 0
        new_fn = interpolate(fn, anchors["first"]) if fn else 0
        new_on = interpolate(on, anchors["other"]) if on else 0
        if (new_fn, new_on) != (fn, on):
            rescale[row["id"]] = (new_fn, new_on)

    # ── 3. 报告 ────────────────────────────────────────────────
    print(f"官方角色 {len(official)} 个:更新 {len(updates)},新增 {len(inserts)}")
    print(f"库里未被官方覆盖的自定义角色 {len(untouched)} 个,其中 {len(rescale)} 个需要重排夜间顺序")
    renamed = [(h["id"], h["name"], o["name"]) for o, h in updates if h["name"] != o["name"]]
    if renamed:
        print(f"改名 {len(renamed)} 个:" + "、".join(f"{a}({b}→{c})" for a, b, c in renamed[:10]))
    retyped = [(h["id"], h["type"], TEAM_MAP[o["team"]]) for o, h in updates
               if h["type"] != TEAM_MAP[o["team"]]]
    if retyped:
        print(f"改阵营 {len(retyped)} 个:" + "、".join(f"{a}({b}→{c})" for a, b, c in retyped[:10]))
    if inserts:
        print(f"新增:" + "、".join(f"{o['name']}({o['id']})" for o in inserts[:15])
              + ("…" if len(inserts) > 15 else ""))

    if args.dry_run:
        print("\n--dry-run,没有写库。")
        return

    # ── 4. 写库(先备份)──────────────────────────────────────
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = DB_PATH.with_suffix(f".db.bak-official-{stamp}")
    shutil.copy2(DB_PATH, backup)
    print(f"\n已备份数据库 → {backup.name}")

    now = datetime.utcnow().isoformat(sep=" ", timespec="seconds")
    for role, row in pairs:
        alt = imgalt.get(role["id"], role["id"])
        image, icon = pick_images(role["id"], alt)
        ctype = TEAM_MAP[role["team"]]
        # 库里已细分「奇遇角色」的,官方只有笼统的 fabled,不要把细分抹掉
        if row is not None and row["type"] == "fabled2" and ctype == "fabled":
            ctype = "fabled2"

        aliases = sorted({role["id"], norm(role["id"]), alt} - {row["id"] if row else ""})
        fields = {
            "name": role["name"],
            "type": ctype,
            "ability": role.get("ability") or "",
            "image": image or (row["image"] if row else ""),
            "icon": icon,
            "first_night": role.get("firstNight") or 0,
            "other_nights": role.get("otherNight") or 0,
            "reminders": json.dumps(role.get("reminders") or [], ensure_ascii=False),
            "reminders_global": json.dumps(role.get("remindersGlobal") or [], ensure_ascii=False),
            "first_night_reminder": role.get("firstNightReminder") or "",
            "other_night_reminder": role.get("otherNightReminder") or "",
            "setup": 1 if role.get("setup") else 0,
            "flavor": role.get("flavor") or "",
            "edition": role.get("edition") or "",
            "is_official": 1,
            "aliases": json.dumps(aliases, ensure_ascii=False),
            "updated_at": now,
        }
        if row is not None:
            sets = ", ".join(f"{k} = ?" for k in fields)
            conn.execute(f"UPDATE characters SET {sets} WHERE id = ?",
                         (*fields.values(), row["id"]))
        else:
            fields["id"] = role["id"]
            fields["created_at"] = now
            cols = ", ".join(fields)
            conn.execute(f"INSERT INTO characters ({cols}) VALUES ({', '.join('?' * len(fields))})",
                         tuple(fields.values()))

    for cid, (fn, on) in rescale.items():
        conn.execute("UPDATE characters SET first_night = ?, other_nights = ? WHERE id = ?", (fn, on, cid))

    conn.commit()
    conn.close()
    print(f"完成:更新 {len(updates)},新增 {len(inserts)},重排 {len(rescale)}")


if __name__ == "__main__":
    main()
