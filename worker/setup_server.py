#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
============================================================
 botc 网站服务管理器 —— 手动启停 + 崩溃自动重启, 不开机自启
============================================================
本机跑 Flask, 经 Cloudflare 隧道对外提供 https://botc.ltd。
开机不会自动起;你想让网站上线就 start, 想下线就 stop。

【用法】(脚本在 worker/ 子目录)
    python3 worker/setup_server.py            # 启动(后台, 带崩溃自愈)
    python3 worker/setup_server.py --status   # 看运行状态 + 公网可达性
    python3 worker/setup_server.py --stop     # 停止(连看护进程一起关, 不会自愈复活)
    python3 worker/setup_server.py --restart  # 重启
    python3 worker/setup_server.py --logs     # 实时查看日志(tail -f, Ctrl+C 退出)

【机制(关键)】
- start 在后台拉起一个"看护进程(supervisor)", 由它来跑 run_server.py;
  Flask 若崩溃 / 被杀, 看护进程会自动重启它(崩溃自愈)。
- --stop 是给看护进程发 TERM:它会先杀掉 Flask 子进程再自己退出,
  所以 stop 之后不会被自愈机制复活 —— 真停。
- 不用 launchd, 所以不会开机自启;关机/重启后需要你再 start。
- PID(看护进程)写在项目根 .run/server.pid, 日志写在 .run/server.log。
- cloudflared 隧道是另一套(系统级, 一直在跑), 本脚本只管 Flask 这一头。
============================================================
"""
import os
import sys
import time
import signal
import shutil
import subprocess
import datetime

# 本脚本在 worker/ 子目录;ROOT 是项目根(main.py / .venv / .run 所在)
WORKER_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(WORKER_DIR)
RUN_DIR = os.path.join(ROOT, ".run")          # PID 等运行期文件
LOG_DIR = os.path.join(ROOT, "logs")          # 统一日志目录
PID_FILE = os.path.join(RUN_DIR, "server.pid")
LOG_FILE = os.path.join(LOG_DIR, "server.log")
VENV_PY = os.path.join(ROOT, ".venv", "bin", "python")
RUN_SCRIPT = os.path.join(WORKER_DIR, "run_server.py")
PORT = int(os.environ.get("PORT", 5555))
PUBLIC_URL = "https://botc.ltd/"
LOCAL_URL = f"http://127.0.0.1:{PORT}/"
RESTART_DELAY = 3          # 崩溃后重启间隔(秒)


# ---------- 小工具 ----------
def _read_pid():
    try:
        return int(open(PID_FILE, encoding="utf-8").read().strip())
    except Exception:
        return None


def _alive(pid):
    if not pid:
        return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def _lsof_bin():
    """定位 lsof(常在 /usr/sbin,部分 PATH 不含,故显式兜底)。"""
    import shutil
    return shutil.which("lsof") or "/usr/sbin/lsof"


def _port_pids():
    try:
        r = subprocess.run([_lsof_bin(), f"-tiTCP:{PORT}", "-sTCP:LISTEN"],
                           capture_output=True, text=True)
    except (FileNotFoundError, OSError):
        return []
    return [int(x) for x in r.stdout.split() if x.strip()]


def _http_code(url, timeout=12):
    """用 curl 探活(避开本机 python urllib 的 HTTPS 证书坑)。"""
    r = subprocess.run(
        ["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "--max-time", str(timeout), url],
        capture_output=True, text=True,
    )
    return r.stdout.strip() or "000"


def _running_pid():
    """看护进程是否在跑:优先 PID 文件, 兜底按端口找。"""
    pid = _read_pid()
    if _alive(pid):
        return pid
    ps = _port_pids()
    return ps[0] if ps else None


def _log(msg):
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{ts}] [supervisor] {msg}", flush=True)


# ---------- 看护进程主体 ----------
def supervise():
    """常驻看护:跑 run_server.py, 崩溃则自动重启;收到 TERM/INT 则杀子进程后退出。"""
    state = {"stop": False, "child": None}

    def _shutdown(signum, frame):
        state["stop"] = True
        ch = state["child"]
        if ch and ch.poll() is None:
            try:
                ch.terminate()
            except Exception:
                pass

    signal.signal(signal.SIGTERM, _shutdown)
    signal.signal(signal.SIGINT, _shutdown)

    _log("看护进程启动")
    while not state["stop"]:
        child = subprocess.Popen(
            [VENV_PY, RUN_SCRIPT], cwd=ROOT,
            stdout=open(LOG_FILE, "a", encoding="utf-8"),
            stderr=subprocess.STDOUT,
            env={**os.environ, "PORT": str(PORT)},
        )
        state["child"] = child
        _log(f"已拉起 Flask(PID {child.pid})")
        rc = child.wait()
        if state["stop"]:
            break
        _log(f"⚠️ Flask 退出(code {rc}), {RESTART_DELAY}s 后自动重启……")
        for _ in range(RESTART_DELAY * 2):
            if state["stop"]:
                break
            time.sleep(0.5)

    ch = state["child"]
    if ch and ch.poll() is None:
        try:
            ch.terminate()
            time.sleep(1)
            if ch.poll() is None:
                ch.kill()
        except Exception:
            pass
    _log("看护进程退出")


# ---------- 动作 ----------
def start():
    if not os.path.exists(VENV_PY):
        print(f"❌ 找不到虚拟环境解释器:{VENV_PY}")
        print("   先建好 venv:python3 -m venv .venv && ./.venv/bin/pip install -r requirements.txt")
        return
    pid = _running_pid()
    if pid:
        print(f"ℹ️ 已经在运行(看护进程 PID {pid})。用 --status 看状态, --restart 重启。")
        return

    os.makedirs(RUN_DIR, exist_ok=True)
    os.makedirs(LOG_DIR, exist_ok=True)
    logf = open(LOG_FILE, "a", encoding="utf-8")
    proc = subprocess.Popen(
        [VENV_PY, os.path.abspath(__file__), "--supervise"],
        cwd=ROOT, stdout=logf, stderr=logf,
        start_new_session=True,          # 与终端解绑, 关掉终端也不退
        env={**os.environ, "PORT": str(PORT)},
    )
    with open(PID_FILE, "w", encoding="utf-8") as f:
        f.write(str(proc.pid))

    for _ in range(20):
        if _http_code(LOCAL_URL, 3) == "200":
            print(f"✅ 已启动(看护进程 PID {proc.pid}, 带崩溃自愈)")
            print(f"   本机:{LOCAL_URL}  →  HTTP 200")
            print(f"   公网:{PUBLIC_URL}")
            print(f"   日志:{LOG_FILE}")
            return
        if not _alive(proc.pid):
            break
        time.sleep(1)
    print(f"❌ 启动失败, 看日志:{LOG_FILE}")
    subprocess.run(["tail", "-n", "20", LOG_FILE])


def stop():
    pid = _running_pid()
    if not pid:
        print("ℹ️ 没有在运行的服务。")
        if os.path.exists(PID_FILE):
            os.remove(PID_FILE)
        return

    print(f"正在停止看护进程(PID {pid})……")
    try:
        os.kill(pid, signal.SIGTERM)     # 看护进程会先杀 Flask 再退出
    except OSError:
        pass
    for _ in range(16):
        if not _alive(pid):
            break
        time.sleep(0.5)
    if _alive(pid):
        try:
            os.kill(pid, signal.SIGKILL)
        except OSError:
            pass
    for p in _port_pids():               # 兜底:清掉还占着端口的残留 Flask
        try:
            os.kill(p, signal.SIGKILL)
        except OSError:
            pass
    if os.path.exists(PID_FILE):
        os.remove(PID_FILE)
    print("✅ 已停止(不会自愈复活)。")


def status():
    pid = _running_pid()
    local = _http_code(LOCAL_URL, 5)
    public = _http_code(PUBLIC_URL, 12)
    print("botc 网站服务状态")
    print(f"  看护进程     : {'运行中 ✅ PID ' + str(pid) if pid else '未运行 ❌'}")
    print(f"  本机 5555    : HTTP {local}  ({'正常' if local == '200' else '异常'})")
    print(f"  公网 botc.ltd : HTTP {public}  ({'可访问 ✅' if public == '200' else '不可访问 ❌'})")
    if public != "200" and local == "200":
        print("  提示:本机正常但公网不通 —— 多半是 cloudflared 隧道没在跑或 DNS 问题。")
    print(f"  日志         : {LOG_FILE}")


def restart():
    stop()
    time.sleep(1)
    start()


def logs():
    """实时查看日志(tail -f)。"""
    if not os.path.exists(LOG_FILE):
        print(f"日志还不存在:{LOG_FILE}(先 start 启动服务)")
        return
    print(f"实时日志:{LOG_FILE}(Ctrl+C 退出)\n")
    tail = shutil.which("tail") or "/usr/bin/tail"
    try:
        subprocess.run([tail, "-n", "200", "-f", LOG_FILE])
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    arg = sys.argv[1] if len(sys.argv) > 1 else ""
    if arg == "--supervise":
        supervise()
    elif arg == "--stop":
        stop()
    elif arg == "--status":
        status()
    elif arg == "--restart":
        restart()
    elif arg in ("--logs", "--log", "--tail"):
        logs()
    else:
        start()
