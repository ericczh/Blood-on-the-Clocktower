"""pytest 夹具:把真实 botc.db 复制到临时文件,所有写操作只动副本。"""
import os
import shutil
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]

# 必须在 import backend.app 之前设置环境(config/db 在 import 期读取)
_TMP = tempfile.mkdtemp(prefix="botc_test_")
_DB_COPY = Path(_TMP) / "test.db"
shutil.copy(ROOT / "data" / "botc.db", _DB_COPY)
# 把副本里的可变设置(邀请码/管理员密码)清回默认,使测试不受线上设置漂移影响
import sqlite3  # noqa: E402
_c = sqlite3.connect(_DB_COPY)
try:
    _c.execute("DELETE FROM settings WHERE key IN ('invite_code','admin_password')")
    _c.commit()
except sqlite3.OperationalError:
    pass  # 旧库可能尚无 settings 表,init_db 会建
finally:
    _c.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_DB_COPY}"
os.environ["BOTC_UPLOAD_DIR"] = str(Path(_TMP) / "uploads")
os.environ["BOTC_STATIC_DIST"] = "/nonexistent"
os.environ["ADMIN_PASSWORD"] = "eric"

from fastapi.testclient import TestClient  # noqa: E402
from backend.app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c
