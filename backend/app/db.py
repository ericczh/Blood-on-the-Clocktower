"""SQLAlchemy 2.0 引擎与会话。指向同一个 data/botc.db,零迁移。"""
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from .config import DATABASE_URL

# SQLite 跨线程(FastAPI 默认线程池)需要 check_same_thread=False
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


class Base(DeclarativeBase):
    pass


def init_db():
    """创建缺失的表(已有表不动)+ 轻量补列(create_all 不会给旧表加新列)。"""
    from . import models  # noqa: F401  确保模型已注册
    Base.metadata.create_all(bind=engine)
    _ensure_columns()


# 新增字段时在此登记:{表名: [(列名, 列定义SQL), ...]}
_MIGRATIONS = {
    "characters": [("cause_madness", "BOOLEAN DEFAULT 0")],
    "scripts": [("locked", "BOOLEAN DEFAULT 0")],
}


def _ensure_columns():
    from sqlalchemy import text
    with engine.begin() as conn:
        for table, cols in _MIGRATIONS.items():
            existing = {row[1] for row in conn.execute(text(f"PRAGMA table_info({table})"))}
            for name, ddl in cols:
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
