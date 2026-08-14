#!/usr/bin/env python3
"""从集石官方魔典(clocktower.gstonegames.com/grimoire)抓取角色数据与素材。

官方魔典是 bra1n/townsquare 的中文版 Vue SPA,全部数据内联在 app.js 的
JSON.parse('...') 里。这个脚本把它们扒出来落到本地,供说书人助手离线使用:

  data/official/roles.json      209 个角色(含 reminders / 夜间提示词 / setup / flavor)
  data/official/fabled.json     18 个传奇·奇遇角色
  data/official/jinxes.json     33 组角色相克
  data/official/editions.json   7 个官方版本(剧本简介/难度/人数)
  data/official/gameinfo.json   5~15 人的阵营分布表
  data/official/imgalt.json     角色 id → 图标文件名的别名映射

  uploads/grimoire/roles/*.png  角色 token 图
  uploads/grimoire/icons/*.png  备忘标记图标
  uploads/grimoire/ui/*.png     裹尸布/幽灵票/叶子/时钟/背景等界面素材
  uploads/grimoire/fonts/*      Papyrus / PiratesBay 字体

用法:
    python3 tools/grimoire_fetch.py            # 全量(数据 + 素材)
    python3 tools/grimoire_fetch.py --data     # 只抓数据
    python3 tools/grimoire_fetch.py --assets   # 只抓素材(需已有 data/official)

本机 python.org 版 Python 的 urllib 校验证书会失败,所有下载统一走 curl。
"""
import argparse
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data" / "official"
ASSET_DIR = ROOT / "uploads" / "grimoire"

BASE = "https://clocktower.gstonegames.com/grimoire/"
CDN = "https://oss.gstonegames.com/data_file/clocktower"

# app.js 里各 JSON.parse('...') 数据块的定位锚点(用内容特征定位,避免写死偏移)
ANCHORS = {
    "editions": '"id":"tb"',
    "gameinfo": '"townsfolk":3,"outsider":0,"minion":1,"demon":1',
    "imgalt": '"alhadikhia":"al-hadikhia"',
    "roles": '"id":"washerwoman"',
    "fabled": '"id":"doomsayer"',
    "jinxes": '"hatred"',
}

# 界面素材(CSS 里引用的固定文件)
UI_ASSETS = [
    "token1.png", "shroud1.png", "life1.png", "vote1.png", "reminder1.png",
    "leaf-left.png", "leaf-right.png", "leaf-orange.png",
    "leaf-top1.png", "leaf-top2.png", "leaf-top3.png", "leaf-top4.png", "leaf-top5.png",
    "clock-big.png", "clock-small.png", "clouds.png",
    "bg_day.png", "bg_night.png", "death1.png", "demon-head.png",
    "icons/plus1.png", "icons/x.png",
    "icons/good.png", "icons/evil.png",   # 「善良 / 邪恶」两个通用备忘标记
]
FONT_ASSETS = ["papyrus.woff2", "papyrus.woff", "papyrus.ttf", "piratesbay.ttf"]


def curl(url: str, dest: Path) -> bool:
    """下载 url 到 dest,成功返回 True。已存在且非空则跳过。"""
    if dest.exists() and dest.stat().st_size > 0:
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(
        ["curl", "-sfL", "--retry", "2", "--max-time", "30", url, "-o", str(dest)],
        capture_output=True,
    )
    if r.returncode != 0:
        dest.unlink(missing_ok=True)
        return False
    return True


def curl_text(url: str) -> str:
    r = subprocess.run(
        ["curl", "-sfL", "--retry", "2", "--max-time", "60", url],
        capture_output=True, text=True,
    )
    if r.returncode != 0:
        sys.exit(f"下载失败: {url}")
    return r.stdout


def fetch_bundle() -> str:
    """取首页 → 解析出 app.<hash>.js 的实际路径 → 返回 JS 源码。"""
    html = curl_text(BASE)
    m = re.search(r'src="(js/app\.[0-9a-f]+\.js)"', html)
    if not m:
        sys.exit("没能在首页 HTML 里找到 app.js,官方页面结构可能变了")
    return curl_text(BASE + m.group(1))


def js_string_at(src: str, pos: int) -> str:
    """读取包含 pos 的那个单引号 JS 字符串字面量,返回解转义后的内容。

    数据块形如 JSON.parse('[{...}]'),字符串内部的 ' 与 \\ 都被转义过。
    """
    start = src.rindex("'", 0, pos)
    i = start + 1
    out = []
    while True:
        ch = src[i]
        if ch == "\\":
            # 保留转义序列原样交给 json.loads,只把 \' 还原成 '(JSON 不认这个转义)
            out.append("'" if src[i + 1] == "'" else src[i:i + 2])
            i += 2
            continue
        if ch == "'":
            break
        out.append(ch)
        i += 1
    return "".join(out)


def extract_data(src: str) -> dict:
    """按锚点把 6 个数据块抠出来。"""
    result = {}
    for name, anchor in ANCHORS.items():
        pos = src.find(anchor)
        if pos < 0:
            sys.exit(f"没找到 {name} 的锚点 {anchor!r},官方数据结构可能变了")
        result[name] = json.loads(js_string_at(src, pos))
    return result


def save_data(data: dict) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    for name, value in data.items():
        path = DATA_DIR / f"{name}.json"
        path.write_text(json.dumps(value, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"  {path.relative_to(ROOT)}  ({len(value)} 条)")


def download_assets(roles: list, fabled: list, imgalt: dict) -> None:
    """并发拉取角色图 / 备忘标记图标 / 界面素材 / 字体。"""
    jobs: list[tuple[str, Path]] = []

    # 角色 token 图 + 备忘标记图标(两者文件名可能因 imgalt 别名而不同)
    for role in roles + fabled:
        rid = role.get("id")
        if not rid:
            continue
        icon = imgalt.get(rid, rid)
        jobs.append((f"{CDN}/role_icon/{rid}.png", ASSET_DIR / "roles" / f"{rid}.png"))
        jobs.append((f"{CDN}/web/icons/{icon}.png", ASSET_DIR / "icons" / f"{icon}.png"))

    for name in UI_ASSETS:
        jobs.append((f"{CDN}/web/{name}", ASSET_DIR / "ui" / Path(name).name))
    for name in FONT_ASSETS:
        jobs.append((f"{CDN}/web/fonts/{name}", ASSET_DIR / "fonts" / name))

    # 同一 URL 去重(不同角色可能共用别名图标)
    seen, uniq = set(), []
    for url, dest in jobs:
        if url not in seen:
            seen.add(url)
            uniq.append((url, dest))

    print(f"  下载 {len(uniq)} 个文件…")
    with ThreadPoolExecutor(max_workers=12) as pool:
        results = list(pool.map(lambda j: (j[0], curl(*j)), uniq))

    failed = [url for url, ok in results if not ok]
    print(f"  成功 {len(results) - len(failed)} / {len(results)}")
    if failed:
        print(f"  失败 {len(failed)} 个(官方 CDN 上就没有,通常是新角色缺图):")
        for url in failed[:20]:
            print(f"    {url}")


def main() -> None:
    ap = argparse.ArgumentParser(description="抓取集石官方魔典数据与素材")
    ap.add_argument("--data", action="store_true", help="只抓数据")
    ap.add_argument("--assets", action="store_true", help="只抓素材")
    args = ap.parse_args()
    do_data = args.data or not args.assets
    do_assets = args.assets or not args.data

    if do_data:
        print("抓取官方 bundle…")
        src = fetch_bundle()
        print(f"  app.js {len(src) / 1024:.0f} KB")
        print("解析数据块…")
        save_data(extract_data(src))

    if do_assets:
        missing = [n for n in ("roles", "fabled", "imgalt") if not (DATA_DIR / f"{n}.json").exists()]
        if missing:
            sys.exit(f"缺少 {missing},请先跑一次 --data")
        load = lambda n: json.loads((DATA_DIR / f"{n}.json").read_text(encoding="utf-8"))
        print("下载素材…")
        download_assets(load("roles"), load("fabled"), load("imgalt"))

    print("完成。")


if __name__ == "__main__":
    main()
