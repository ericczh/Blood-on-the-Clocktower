"""板子截图 OCR 最小原型(试效果用,非正式功能)。

用法:
    ~/.botc-ocr-proto/bin/python utils/ocr_proto.py <板子图片路径> [--raw] [--icons]

思路:OCR 出所有文字 + 坐标 → 按左右两栏切分 → 用阵营标题(善良阵营·镇民…)
划分 y 区段定阵营 → 识别"角色名行"(中文名+英文名)→ 把名字到下一个名字之间的
长句拼成技能 → 模糊匹配数据库已有角色。最后报告结构化结果,判断纯代码到底多准。
"""
import sys
import re
import sqlite3
import difflib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "botc.db"

FACTION_KEYS = [
    ("townsfolk", "镇民"), ("outsider", "外来"), ("minion", "爪牙"),
    ("demon", "恶魔"), ("traveller", "旅行者"), ("fabled", "传奇"),
]
FAC_LABEL = {"townsfolk": "镇民", "outsider": "外来者", "minion": "爪牙",
             "demon": "恶魔", "traveller": "旅行者", "fabled": "传奇"}

NAME_RE = re.compile(r"^([一-鿿·]{2,8})\s*([A-Za-z][A-Za-z'\.\s]*)?$")
SENT_PUNCT = "。：，、！？[]【】（）()"


def load_db_names():
    if not DB.exists():
        return []
    con = sqlite3.connect(str(DB))
    rows = con.execute("SELECT name FROM characters WHERE deleted_at IS NULL").fetchall()
    con.close()
    return [r[0] for r in rows]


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
    """阵营标题行(如 善良阵营·镇民 / 邪恶阵营·恶魔)→ 阵营 key。"""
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
    cn = m.group(1).replace("·", "")
    return 2 <= len(cn) <= 8


def split_name(text):
    m = NAME_RE.match(text)
    cn = m.group(1)
    en = (m.group(2) or "").strip()
    return cn, en


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    flags = {a for a in sys.argv[1:] if a.startswith("--")}
    if not args:
        print("用法: ocr_proto.py <图片路径> [--raw] [--icons]"); sys.exit(1)
    img_path = args[0]
    if not Path(img_path).exists():
        print(f"找不到图片: {img_path}"); sys.exit(1)

    items = run_ocr(img_path)
    xs = [it["cx"] for it in items]
    W = max(xs) + min(xs)  # 近似图宽中线
    mid = W / 2
    # 侧边夜晚顺序栏的 x 带:最左/最右一窄条,过滤掉
    left_rail = mid * 0.18
    right_rail = mid * 2 - mid * 0.18

    if "--raw" in flags:
        print(f"== 原始 OCR({len(items)} 行)==")
        for it in items:
            print(f"  y={it['cy']:6.0f} x={it['cx']:6.0f} {it['score']:.2f} {it['text']}")
        print()

    # 1) 阵营 y 区段
    headers = [(it["cy"], faction_header(it["text"])) for it in items if faction_header(it["text"])]
    headers.sort()
    def faction_at(y):
        cur = None
        for hy, fac in headers:
            if hy <= y + 5:
                cur = fac
        return cur
    print("== 识别到的阵营标题 ==")
    for hy, fac in headers:
        print(f"  y={hy:.0f}  {FAC_LABEL.get(fac, fac)}")

    # 2) 过滤掉侧边栏 + 顶/底噪声,分左右两栏
    body = [it for it in items if left_rail < it["cx"] < right_rail and 150 < it["cy"] < 1680]
    for it in body:
        it["col"] = "L" if it["cx"] < mid else "R"

    # 3) 每栏内找名字行,名字之间的内容拼成技能
    roles = []
    for col in ("L", "R"):
        colitems = [it for it in body if it["col"] == col]
        name_idx = [i for i, it in enumerate(colitems) if is_name_line(it["text"]) and not faction_header(it["text"])]
        for k, i in enumerate(name_idx):
            it = colitems[i]
            cn, en = split_name(it["text"])
            j = name_idx[k + 1] if k + 1 < len(name_idx) else len(colitems)
            ability_lines = [colitems[t]["text"] for t in range(i + 1, j)
                             if not faction_header(colitems[t]["text"])]
            roles.append({
                "faction": faction_at(it["cy"]), "cn": cn, "en": en,
                "ability": "".join(ability_lines), "y": it["cy"], "col": col,
            })
    roles.sort(key=lambda r: (r["y"]))

    # 4) 匹配数据库
    names = load_db_names()
    print(f"\n== 结构化结果({len(roles)} 个角色)==")
    by_fac = {}
    for r in roles:
        by_fac.setdefault(r["faction"], []).append(r)
    for fac in ["townsfolk", "outsider", "minion", "demon", None]:
        if fac not in by_fac:
            continue
        print(f"\n【{FAC_LABEL.get(fac, '未归类')}】{len(by_fac[fac])} 个")
        for r in by_fac[fac]:
            m = difflib.get_close_matches(r["cn"], names, n=1, cutoff=0.6)
            if m and m[0] == r["cn"]:
                tag = f"✓ 库内已有「{m[0]}」"
            elif m:
                tag = f"≈ 近似「{m[0]}」(需确认)"
            else:
                tag = "✗ 新角色(需建档)"
            ab = r["ability"][:38] + ("…" if len(r["ability"]) > 38 else "")
            print(f"  {tag}\n      {r['cn']} {r['en']}\n      技能: {ab}")

    if "--icons" in flags:
        import cv2, numpy as np
        img = cv2.imread(img_path); h, w = img.shape[:2]
        gray = cv2.medianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), 5)
        circles = cv2.HoughCircles(gray, cv2.HOUGH_GRADIENT, 1, int(w * 0.06),
                                   param1=100, param2=40, minRadius=int(w * 0.025), maxRadius=int(w * 0.09))
        out = Path("/tmp/ocr_icons"); out.mkdir(exist_ok=True)
        n = 0
        if circles is not None:
            for i, (x, y, r) in enumerate(np.around(circles[0]).astype(int)):
                if x < left_rail or x > right_rail:  # 跳过侧边夜晚栏图标
                    continue
                x0, y0 = max(0, x - r), max(0, y - r)
                crop = img[y0:min(h, y + r), x0:min(w, x + r)]
                if crop.size:
                    cv2.imwrite(str(out / f"icon_{i:02d}.png"), crop); n += 1
        print(f"\n== 图标抠图:角色区圆形 {n} 个 → /tmp/ocr_icons/ ==")


if __name__ == "__main__":
    main()
