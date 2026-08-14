#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
血染钟楼 · 说书人助手 —— 服务前台运行器(启动 FastAPI / uvicorn)

一个命令启动,不用管之前是前台还是后台在跑:

    ./.venv/bin/python worker/run_server.py        # 自动清掉旧实例,前台跑(Ctrl+C 退出)
    ./.venv/bin/python worker/run_server.py --no-kill   # 端口被占就直接报错退出

启动前会按顺序清场:
  1. 先停 setup_server.py 的看护进程 —— 它带崩溃自愈,只杀服务子进程会被 3 秒后拉回来;
  2. 再清掉还占着端口的监听进程;
  3. 轮询等端口真正释放(kill -9 后内核释放 socket 有延迟),再 bind。

也被 worker/setup_server.py 在后台拉起(看护进程模型不变,崩溃自愈 / 可 stop)。

监听 0.0.0.0:5555;前端 SPA 由 FastAPI 托管(backend/app/static_dist),
数据库 data/botc.db。对外由 Cloudflare 隧道(NYC_botc_prod)→ https://botc.ltd。

回滚:本文件改回 import main + app.run 即恢复旧 Flask 版(老代码仍在仓库)。
"""
import os
import shutil
import signal
import socket
import subprocess
import sys
import time

# 切到项目根:确保 backend 包可导入、data/ 等相对路径正确
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
sys.path.insert(0, ROOT)

PID_FILE = os.path.join(ROOT, ".run", "server.pid")

# 只有命令行里出现这些特征的进程才允许被杀 —— 防止误伤别的服务。
# 端口是本项目约定的 5555,但万一被无关程序占了,宁可报错也不能乱杀。
OWN_MARKERS = ("run_server.py", "setup_server.py", "backend.app.main", os.path.join(ROOT, ""))


def _lsof():
    return shutil.which("lsof") or "/usr/sbin/lsof"


def _cmdline(pid):
    """取进程命令行;进程已退出或没权限时返回空串。"""
    try:
        r = subprocess.run(["ps", "-p", str(pid), "-o", "command="],
                           capture_output=True, text=True, timeout=5)
        return r.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def _alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def _port_busy(port):
    """端口是否仍被占用(能连上 = 有人在听)。"""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _listeners(port):
    """占着该端口的监听进程 PID。

    必须带 -sTCP:LISTEN:不带它时 lsof 会把「远端端口恰好是这个数」的外连进程
    也列出来(浏览器、IM 之类被误杀过)。
    """
    try:
        out = subprocess.check_output([_lsof(), "-ti", f"tcp:{port}", "-sTCP:LISTEN"],
                                      stderr=subprocess.DEVNULL, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return []
    return [int(x) for x in out.split() if x.strip().isdigit()]


def _stop_supervisor():
    """停掉 setup_server.py 的看护进程。

    它会先杀自己的服务子进程再退出,所以之后不会自愈复活。
    只认 .run/server.pid 且命令行确实是 setup_server.py 的进程,PID 被复用时不会误杀。
    """
    try:
        pid = int(open(PID_FILE, encoding="utf-8").read().strip())
    except (OSError, ValueError):
        return
    if not _alive(pid):
        return
    if "setup_server.py" not in _cmdline(pid):
        print(f"[botc] .run/server.pid 里的 {pid} 不是看护进程,跳过(不误杀)", flush=True)
        return

    print(f"[botc] 停掉后台看护进程 {pid}(它带崩溃自愈,不先停会把服务拉回来)", flush=True)
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        return
    for _ in range(20):  # 最多等 10s
        if not _alive(pid):
            break
        time.sleep(0.5)
    else:
        try:
            os.kill(pid, signal.SIGKILL)
        except OSError:
            pass
    try:
        os.remove(PID_FILE)
    except OSError:
        pass


def _free_port(port):
    """清掉占用端口的旧实例。返回 True 表示端口可用。"""
    _stop_supervisor()

    me = os.getpid()
    for pid in _listeners(port):
        if pid == me:
            continue
        cmd = _cmdline(pid)
        if not any(m and m in cmd for m in OWN_MARKERS):
            # 不是本项目的进程 —— 停下来让人工判断,别当场 kill
            print(f"[botc] ❌ 端口 {port} 被无关进程占用,拒绝自动杀:", flush=True)
            print(f"        PID {pid}: {cmd[:160]}", flush=True)
            return False
        print(f"[botc] 杀掉占用 {port} 的旧进程 {pid}", flush=True)
        try:
            os.kill(pid, signal.SIGKILL)
        except OSError:
            pass

    # kill -9 后内核释放 socket 有短延迟,等端口真正空出来再返回,免得 bind 撞 Address already in use
    for _ in range(30):
        if not _port_busy(port):
            return True
        time.sleep(0.1)
    print(f"[botc] ❌ 端口 {port} 迟迟没释放,请手工看看:lsof -nP -iTCP:{port} -sTCP:LISTEN", flush=True)
    return False


def main():
    port = int(os.environ.get("PORT", 5555))
    no_kill = "--no-kill" in sys.argv

    if _port_busy(port):
        if no_kill:
            sys.exit(f"[botc] 端口 {port} 已被占用(--no-kill,不自动清理)")
        if not _free_port(port):
            sys.exit(1)

    import uvicorn
    print(f"[botc] FastAPI 启动,监听 0.0.0.0:{port}  →  http://localhost:{port}", flush=True)
    # 关掉 uvicorn 默认 access log,改用 main.py 的详细中间件日志(避免每条请求两行)
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=port, log_level="info", access_log=False)


if __name__ == "__main__":
    main()
