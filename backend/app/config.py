"""后端配置:路径、端口、常量。与现有 Flask 版保持一致,数据零迁移。"""
import os
from pathlib import Path

# botc-assistant-py/  (backend/app/config.py → parents[2])
ROOT = Path(__file__).resolve().parents[2]

DATA_DIR = Path(os.environ.get("BOTC_DATA_DIR", ROOT / "data"))
DB_PATH = Path(os.environ.get("BOTC_DB_PATH", DATA_DIR / "botc.db"))
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DB_PATH}")

UPLOAD_FOLDER = Path(os.environ.get("BOTC_UPLOAD_DIR", ROOT / "uploads" / "images"))
# 官方魔典素材(tools/grimoire_fetch.py 抓取):角色图/备忘标记图标/界面素材/字体
GRIMOIRE_DIR = Path(os.environ.get("BOTC_GRIMOIRE_DIR", ROOT / "uploads" / "grimoire"))
OFFICIAL_DIR = Path(os.environ.get("BOTC_OFFICIAL_DIR", DATA_DIR / "official"))
ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
MAX_UPLOAD_BYTES = 16 * 1024 * 1024  # 16MB

# 板子截图 OCR(独立 venv,重依赖不进主程序;子进程调用)
OCR_PYTHON = Path(os.environ.get("BOTC_OCR_PYTHON", Path.home() / ".botc-ocr-proto" / "bin" / "python"))
OCR_SCRIPT = ROOT / "utils" / "ocr_board.py"

ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "eric")          # 默认管理员密码(可被 DB 覆盖)
ADMIN_SECONDARY = os.environ.get("ADMIN_SECONDARY", "eric1020")    # 二级密码:用于修改管理员密码

DEFAULT_INVITE_CODE = os.environ.get("BOTC_INVITE_CODE", "botc2026")  # 注册邀请码默认值(可被 DB 覆盖)
DEFAULT_INVITE_HINT = os.environ.get("BOTC_INVITE_HINT", "血染谁最蓝？")  # 邀请码提示语(公开显示,可被 DB 覆盖)


def _load_secret_key() -> str:
    """登录 token 的签名密钥:优先环境变量,否则从 data/.secret 读,没有就生成并落盘(600)。"""
    env = os.environ.get("BOTC_SECRET_KEY")
    if env:
        return env
    import secrets
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    f = DATA_DIR / ".secret"
    if f.exists():
        return f.read_text().strip()
    key = secrets.token_hex(32)
    f.write_text(key)
    try:
        os.chmod(f, 0o600)
    except OSError:
        pass
    return key


SECRET_KEY = _load_secret_key()

# 开发期默认 5556(避免撞现网 5555);切换上线时 worker 会传 PORT=5555
PORT = int(os.environ.get("PORT", 5556))

# 前端构建产物目录(FastAPI 托管 SPA)
STATIC_DIST = Path(os.environ.get("BOTC_STATIC_DIST", ROOT / "backend" / "app" / "static_dist"))

# 现有 wiki_tools.py(独立 CLI),用 venv python 触发同步
WIKI_TOOLS = ROOT / "wiki_tools.py"
PYTHON_BIN = os.environ.get("BOTC_PYTHON", str(ROOT / ".venv" / "bin" / "python"))

TYPE_LABELS = {
    "townsfolk": "镇民",
    "outsider": "外来者",
    "minion": "爪牙",
    "demon": "恶魔",
    "traveller": "旅行者",
    "fabled": "传奇",
    "fabled2": "奇遇角色",
}

# 人数 → [镇民, 外来者, 爪牙, 恶魔] 分布
DISTRIBUTION = {
    5: [3, 0, 1, 1], 6: [3, 1, 1, 1], 7: [5, 0, 1, 1], 8: [5, 1, 1, 1],
    9: [5, 2, 1, 1], 10: [7, 0, 2, 1], 11: [7, 1, 2, 1], 12: [7, 2, 2, 1],
    13: [9, 0, 3, 1], 14: [9, 1, 3, 1], 15: [9, 2, 3, 1],
}
