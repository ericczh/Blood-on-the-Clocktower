"""后端配置:路径、端口、常量。与现有 Flask 版保持一致,数据零迁移。"""
import os
from pathlib import Path

# botc-assistant-py/  (backend/app/config.py → parents[2])
ROOT = Path(__file__).resolve().parents[2]

DATA_DIR = Path(os.environ.get("BOTC_DATA_DIR", ROOT / "data"))
DB_PATH = Path(os.environ.get("BOTC_DB_PATH", DATA_DIR / "botc.db"))
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DB_PATH}")

UPLOAD_FOLDER = Path(os.environ.get("BOTC_UPLOAD_DIR", ROOT / "uploads" / "images"))
ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
MAX_UPLOAD_BYTES = 16 * 1024 * 1024  # 16MB

ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "eric")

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
