"""元数据 + Wiki 同步触发(复用现有 wiki_tools.py CLI,不重写)。"""
import subprocess

from fastapi import APIRouter, Query

from ..config import TYPE_LABELS, DISTRIBUTION, WIKI_TOOLS, PYTHON_BIN, ROOT

router = APIRouter(prefix="/api", tags=["meta"])


@router.get("/meta")
def meta():
    """前端用的元数据:阵营标签 + 人数分布。"""
    return {"typeLabels": TYPE_LABELS, "distribution": DISTRIBUTION}


@router.post("/sync/wiki")
def sync_wiki(force: int = Query(0)):
    """后台触发 Wiki 角色同步(复用旧 CLI)。立即返回,不阻塞请求。"""
    if not WIKI_TOOLS.exists():
        return {"ok": False, "error": "wiki_tools.py 不存在"}
    cmd = [PYTHON_BIN, str(WIKI_TOOLS), "import"]
    if force:
        cmd.append("--force")
    # 与请求解绑,后台运行
    subprocess.Popen(cmd, cwd=str(ROOT), start_new_session=True,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return {"ok": True, "message": "已在后台开始从 Wiki 同步角色,稍后刷新角色库查看。"}
