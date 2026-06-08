#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
血染钟楼 · 说书人助手 —— 服务前台运行器(启动 FastAPI / uvicorn)
- 由 worker/setup_server.py 在后台拉起(看护进程模型不变,崩溃自愈/可 stop);
- 也可手动前台跑一次:`./.venv/bin/python worker/run_server.py`(Ctrl+C 退出)。

监听 0.0.0.0:5555;前端 SPA 由 FastAPI 托管(backend/app/static_dist),
数据库 data/botc.db。对外由 Cloudflare 隧道(NYC_botc_prod)→ https://botc.ltd。

回滚:本文件改回 import main + app.run 即恢复旧 Flask 版(老代码仍在仓库)。
"""
import os
import sys

# 切到项目根:确保 backend 包可导入、data/ 等相对路径正确
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
sys.path.insert(0, ROOT)


def main():
    import uvicorn
    port = int(os.environ.get("PORT", 5555))
    print(f"[botc] FastAPI 生产启动,监听 0.0.0.0:{port}", flush=True)
    # 关掉 uvicorn 默认 access log,改用 main.py 的详细中间件日志(避免每条请求两行)
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=port, log_level="info", access_log=False)


if __name__ == "__main__":
    main()
