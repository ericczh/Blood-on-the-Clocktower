#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
停止 botc 网站服务 —— 一个文件搞定。
等价于 `setup_server.py --stop`:关掉看护进程 + Flask, 之后不会自愈复活。
用法:python3 worker/stop_server.py
"""
import setup_server

if __name__ == "__main__":
    setup_server.stop()
