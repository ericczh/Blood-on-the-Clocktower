"""板子截图 → 结构化角色草稿(供后端子进程调用)。

用法:
    <proto-venv>/bin/python utils/ocr_board.py <图片路径> <图标输出目录> <结果JSON路径>

只负责"读图 + 解析 + 抠图标",不碰数据库;角色去重匹配由后端做。
结果写到 <结果JSON路径>(stdout 不输出 JSON,避免被 OCR 日志污染)。

输出 JSON:
{
  "titleGuess": "…",
  "playerCount": [7, 15] | null,
  "roles": [
    {"cn": "牛仔", "en": "Cowboy", "faction": "townsfolk",
     "ability": "…", "iconFile": "abcd.png" | null}
  ]
}
"""
import sys
import re
import json
from pathlib import Path

FACTION_KEYS = [
    ("townsfolk", "镇民"), ("outsider", "外来"), ("minion", "爪牙"),
    ("demon", "恶魔"), ("traveller", "旅行者"), ("fabled", "传奇"),
]
NAME_RE = re.compile(r"^([一-鿿·]{2,8})\s*([A-Za-z][A-Za-z'\.\s]*)?$")
SENT_PUNCT = "。：，、！？[]【】（）()"


def box_center(box):
    xs = [p[0] for p in box]; ys = [p[1] for p in box]
    return sum(xs) / 4, sum(ys) / 4


def run_ocr(img_path):
    from rapidocr_onnxruntime import RapidOCR
    engine = RapidOCR()
    result, _ = engine(img_path)
    items = []
    for box, text, score in (result or []):
        cx, cy = box_center(box)
        items.append({"text": text.strip(), "score": float(score), "cx": cx, "cy": cy})
    items.sort(key=lambda it: (it["cy"], it["cx"]))
    return items


def faction_header(text):
    if "阵营" not in text:
        return None
    for fac, kw in FACTION_KEYS:
        if kw in text:
            return fac
    return None


def is_name_line(text):
    if any(p in text for p in SENT_PUNCT):
        return False
    m = NAME_RE.match(text)
    if not m:
        return False
    return 2 <= len(m.group(1).replace("·", "")) <= 8


def main():
    import cv2
    img_path, _icon_dir, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
    img = cv2.imread(img_path)
    H = img.shape[0] if img is not None else 100000

    items = run_ocr(img_path)
    if not items:
        Path(out_path).write_text(json.dumps({"roles": [], "titleGuess": "", "playerCount": None}, ensure_ascii=False))
        return

    xs = [it["cx"] for it in items]
    W = max(xs) + min(xs)
    mid = W / 2
    lo, hi = mid * 0.18, mid * 2 - mid * 0.18

    # 阵营 y 区段
    headers = sorted((it["cy"], faction_header(it["text"])) for it in items if faction_header(it["text"]))

    def faction_at(y):
        cur = None
        for hy, fac in headers:
            if hy <= y + 5:
                cur = fac
        return cur

    # 玩家人数 / 标题
    player_count = None
    title_guess = ""
    for it in items:
        m = re.search(r"支持\s*(\d+)\s*[-—~]\s*(\d+)\s*人", it["text"])
        if m:
            player_count = [int(m.group(1)), int(m.group(2))]
        if not title_guess and it["cy"] < W * 0.06 and re.fullmatch(r"[一-鿿]{2,8}", it["text"]):
            title_guess = it["text"]

    # 正文行(去掉侧边夜晚栏 + 顶部 + 底部图例),分左右两栏
    body = [it for it in items if lo < it["cx"] < hi and 150 < it["cy"] < H * 0.87]
    for it in body:
        it["col"] = "L" if it["cx"] < mid else "R"

    roles = []
    for col in ("L", "R"):
        colitems = [it for it in body if it["col"] == col]
        name_idx = [i for i, it in enumerate(colitems)
                    if is_name_line(it["text"]) and not faction_header(it["text"])]
        for k, i in enumerate(name_idx):
            it = colitems[i]
            m = NAME_RE.match(it["text"])
            cn, en = m.group(1), (m.group(2) or "").strip()
            j = name_idx[k + 1] if k + 1 < len(name_idx) else len(colitems)
            ability = "".join(colitems[t]["text"] for t in range(i + 1, j)
                              if not faction_header(colitems[t]["text"]))
            # 英文名漏到技能开头(名字行是纯中文时):把开头的英文词搬回英文名
            if not en:
                mm = re.match(r"^([A-Za-z][A-Za-z'\.]*)\s*(.*)$", ability)
                if mm:
                    en, ability = mm.group(1), mm.group(2)
            roles.append({"faction": faction_at(it["cy"]), "cn": cn.replace("·", ""), "en": en,
                          "ability": ability, "col": col, "iconFile": None})

    for role in roles:
        role.pop("col", None)

    Path(out_path).write_text(json.dumps(
        {"titleGuess": title_guess, "playerCount": player_count, "roles": roles},
        ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
