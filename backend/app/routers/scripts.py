"""剧本 REST 路由。"""
import json
import uuid
import difflib
import subprocess
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from sqlalchemy.orm import Session

from ..deps import get_db, require_admin
from ..schemas import ScriptIn, AdminIn, LockIn, BulkLockIn, ReorderIn, ScriptImportIn
from ..config import OCR_PYTHON, OCR_SCRIPT, UPLOAD_FOLDER, MAX_UPLOAD_BYTES
from .. import services

router = APIRouter(prefix="/api/scripts", tags=["scripts"])

# 阵营 key 已与前端 CharType 对齐
_VALID_FACTIONS = {"townsfolk", "outsider", "minion", "demon", "traveller", "fabled"}


@router.post("/ocr-draft")
async def ocr_draft(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """上传板子截图 → OCR 出结构化角色草稿(名字/英文/技能/阵营/图标),并与库内角色做匹配。

    不直接建档,只返回草稿;前端校对后再确认生成。OCR 跑在独立 venv 子进程里。
    """
    if not Path(OCR_PYTHON).exists():
        raise HTTPException(503, "OCR 组件未安装(缺少识别用的 Python 环境)")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(400, "请上传 PNG/JPG/WEBP 图片")
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "图片过大(上限 16MB)")

    UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
    tmp_img = Path(tempfile.gettempdir()) / f"ocr_{uuid.uuid4().hex[:10]}{ext}"
    tmp_img.write_bytes(content)
    out_json = Path(tempfile.gettempdir()) / f"ocr_{uuid.uuid4().hex[:10]}.json"
    try:
        proc = subprocess.run(
            [str(OCR_PYTHON), str(OCR_SCRIPT), str(tmp_img), str(UPLOAD_FOLDER), str(out_json)],
            capture_output=True, timeout=180,
        )
        if not out_json.exists():
            raise HTTPException(500, f"OCR 失败:{(proc.stderr or b'').decode('utf-8', 'ignore')[-300:]}")
        data = json.loads(out_json.read_text(encoding="utf-8"))
    except subprocess.TimeoutExpired:
        raise HTTPException(504, "OCR 超时(图片太大或太复杂)")
    finally:
        tmp_img.unlink(missing_ok=True)
        out_json.unlink(missing_ok=True)

    # 与库内角色做匹配:精确同名→复用;近似→建议;否则新角色
    chars = services.characters.list_all(db)
    by_name = {c.name: c for c in chars}
    all_names = list(by_name.keys())
    roles = []
    for r in data.get("roles", []):
        cn = (r.get("cn") or "").strip()
        if not cn:
            continue
        fac = r.get("faction") if r.get("faction") in _VALID_FACTIONS else "townsfolk"
        exact = by_name.get(cn)
        near = difflib.get_close_matches(cn, all_names, n=1, cutoff=0.7)
        cand = exact or (by_name.get(near[0]) if near else None)
        roles.append({
            "cn": cn, "en": (r.get("en") or "").strip(), "faction": fac,
            "ability": (r.get("ability") or "").strip(),
            "matchId": cand.id if cand else None,       # 候选(精确或近似)角色 id,可一键复用
            "matchName": cand.name if cand else None,
            "isNew": exact is None,                      # 无精确同名 → 默认新建
        })
    db.commit()
    return {"titleGuess": data.get("titleGuess") or "", "playerCount": data.get("playerCount"), "roles": roles}


def _fetch_json_url(url: str):
    """拉取远端剧本 JSON。走 curl,本机 Python 的证书链校验不过。"""
    if not url.startswith(("http://", "https://")):
        raise HTTPException(400, "URL 必须以 http:// 或 https:// 开头")
    proc = subprocess.run(["curl", "-sfL", "--max-time", "20", url], capture_output=True, text=True)
    if proc.returncode != 0 or not proc.stdout.strip():
        raise HTTPException(502, "拉取该 URL 失败(检查链接是否可公开访问)")
    try:
        return json.loads(proc.stdout)
    except ValueError:
        raise HTTPException(400, "该 URL 返回的不是合法 JSON")


@router.post("/import")
async def import_script(payload: ScriptImportIn, db: Session = Depends(get_db)):
    """载入自定义剧本/角色:接受 JSON 数组、粘贴文本或远端 URL。

    preview=true 只解析不落库,前端可以先给用户看「匹配到 X 个、新建 Y 个」再确认。
    """
    data = payload.data
    if data is None and payload.url:
        data = _fetch_json_url(payload.url)
    if data is None and payload.text:
        try:
            data = json.loads(payload.text)
        except ValueError:
            raise HTTPException(400, "粘贴的内容不是合法 JSON")
    if data is None:
        raise HTTPException(400, "请提供剧本 JSON、粘贴文本或 URL")

    try:
        if payload.preview:
            return services.scripts.parse_json(db, data, payload.name or "")
        return services.scripts.import_json(db, data, payload.name or "", payload.createNewRoles)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.post("/import-file")
async def import_script_file(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """上传剧本 JSON 文件并导入。"""
    if not (file.filename or "").lower().endswith(".json"):
        raise HTTPException(400, "请上传 .json 文件")
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "文件过大")
    try:
        data = json.loads(content.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(400, "文件不是合法的 UTF-8 JSON")
    try:
        return services.scripts.import_json(db, data)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("")
def list_scripts(
    db: Session = Depends(get_db),
    characters: str | None = Query(None, description="逗号分隔的角色 id 过滤"),
    match: str = Query("all", pattern="^(all|any)$"),
):
    if characters:
        cid_list = [c for c in characters.split(",") if c]
        result = services.scripts.filter_by_character_ids(db, cid_list, match=match)
    else:
        result = services.scripts.list_all(db)
    return [s.to_dict() for s in result]


@router.get("/{sid}")
def get_script(sid: str, db: Session = Depends(get_db)):
    script = services.scripts.get(db, sid)
    if not script:
        raise HTTPException(404, "剧本不存在")
    return script.to_dict()


@router.post("", status_code=201)
def create_script(payload: ScriptIn, db: Session = Depends(get_db)):
    script = services.scripts.create(db, payload.name, payload.characterIds, description=payload.description,
                                     first_night_order=payload.firstNightOrder, other_night_order=payload.otherNightOrder)
    return script.to_dict()


@router.put("/{sid}")
def update_script(sid: str, payload: ScriptIn, db: Session = Depends(get_db)):
    existing = services.scripts.get(db, sid)
    if not existing:
        raise HTTPException(404, "剧本不存在")
    if existing.locked:
        raise HTTPException(423, "板子已锁定,请先解锁")
    script = services.scripts.update(db, sid, name=payload.name, character_ids=payload.characterIds, description=payload.description,
                                     first_night_order=payload.firstNightOrder, other_night_order=payload.otherNightOrder)
    return script.to_dict()


@router.delete("/{sid}")
def delete_script(sid: str, payload: AdminIn, db: Session = Depends(get_db)):
    existing = services.scripts.get(db, sid)
    if not existing:
        raise HTTPException(404, "剧本不存在")
    if existing.locked:
        raise HTTPException(423, "板子已锁定,请先解锁")
    services.scripts.soft_delete(db, sid)
    return {"ok": True}


@router.post("/lock-bulk")
def lock_bulk_scripts(payload: BulkLockIn, db: Session = Depends(get_db)):
    require_admin(payload.adminPassword)
    n = services.scripts.bulk_set_locked(db, payload.ids, payload.locked)
    return {"ok": True, "count": n}


@router.post("/reorder")
def reorder_scripts(payload: ReorderIn, db: Session = Depends(get_db)):
    require_admin(payload.adminPassword)
    n = services.scripts.reorder(db, payload.ids)
    return {"ok": True, "count": n}


@router.post("/{sid}/lock")
def set_lock(sid: str, payload: LockIn, db: Session = Depends(get_db)):
    require_admin(payload.adminPassword)  # 加锁/解锁都需管理员
    script = services.scripts.set_locked(db, sid, payload.locked)
    if not script:
        raise HTTPException(404, "剧本不存在")
    return script.to_dict()


@router.post("/{sid}/restore")
def restore_script(sid: str, db: Session = Depends(get_db)):
    if not services.scripts.restore(db, sid):
        raise HTTPException(404, "恢复失败")
    return {"ok": True}
