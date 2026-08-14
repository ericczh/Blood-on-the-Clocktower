"""FastAPI 入口:挂载 /api 路由 + 托管 React SPA(单进程)。"""
import time
from datetime import datetime
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from .db import init_db
from .config import STATIC_DIST, GRIMOIRE_DIR
from .routers import characters, scripts, games, files, sync, admin, auth, grimoire


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="血染钟楼说书人助手 API", version="2.0", lifespan=lifespan)

# 开发期允许 Vite dev server 跨域(生产同源,无影响)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def access_log(request: Request, call_next):
    """打印每个请求详情:时间 访客IP 方法 路径?查询 -> 状态 耗时。
    只记 method/path/query/status,不记请求体(避免泄露管理员密码)。"""
    start = time.perf_counter()
    response = await call_next(request)
    dur = (time.perf_counter() - start) * 1000
    # Cloudflare 透传的真实访客 IP
    ip = request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "-")
    q = f"?{request.url.query}" if request.url.query else ""
    ts = datetime.now().strftime("%H:%M:%S")
    # 只对 /api 打详情(静态资源/SPA 不刷屏)
    if request.url.path.startswith("/api"):
        print(f"[{ts}] {ip} {request.method} {request.url.path}{q} -> {response.status_code} {dur:.0f}ms", flush=True)
    return response


app.include_router(characters.router)
app.include_router(scripts.router)
app.include_router(games.router)
app.include_router(files.router)
app.include_router(sync.router)
app.include_router(admin.router)
app.include_router(auth.router)
app.include_router(grimoire.router)


@app.get("/api/health")
def health():
    return {"ok": True}


# ── 官方魔典素材(角色图/备忘标记图标/裹尸布等界面素材/字体)────────
if GRIMOIRE_DIR.exists():
    app.mount("/grimoire", StaticFiles(directory=str(GRIMOIRE_DIR)), name="grimoire")


# ── 托管前端 SPA(构建产物存在时)──────────────────────────────
if STATIC_DIST.exists() and (STATIC_DIST / "index.html").exists():
    assets_dir = STATIC_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    _INDEX = STATIC_DIST / "index.html"

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str):
        """非 /api 路径一律回 index.html,交给 React Router(刷新不 404)。"""
        if full_path.startswith("api/"):
            raise HTTPException(404, "Not Found")
        # 命中真实静态文件(favicon 等)就直接给
        candidate = STATIC_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_INDEX)
