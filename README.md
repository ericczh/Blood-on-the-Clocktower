# 血染钟楼 · 说书人助手（重构版）

## 官方魔典复刻

对局页（`/games/:id`）是集石官方魔典 <https://clocktower.gstonegames.com/grimoire/> 的复刻版，
全屏圆桌 + 官方 token 素材，说书人单机使用（**不含官方的联机「创建/加入小镇」**）。

已复刻的功能：

| 分组 | 内容 |
|---|---|
| 圆桌 | 角色 token（弧形名字 + 首夜/非首夜/备忘标记/影响配置四种叶子）、裹尸布死亡标记、幽灵票、待处决标记、座位号与玩家名条 |
| 玩家菜单 | 改名、改变称谓、移动玩家、交换座位、提名、投票权、清空位置、移除座位、标记「这是我」 |
| 备忘标记 | 在场角色的 reminders + 全局 remindersGlobal + 善良/邪恶 + 自定义笔记；点标记即移除 |
| 昼夜 | 进入夜晚/白天（背景随之切换）；token 两侧的蓝/红行动序号，悬停出说书人提示词 |
| 夜晚顺序 | 圆桌两侧紧凑顺序表 + 菜单里的完整「夜晚顺序表」（含爪牙信息/恶魔信息两步与全部提示词） |
| 提名投票 | 提名 → 自动转圈计票（可调每票秒数）→ 票数/是否过半 → 结束并记入投票记录；投票记录表可清空、可设为玩家可见 |
| 角色 | 选择剧本（官方 7 个版本带简介/难度/人数 + 库内全部板子）、一键配版、锁定配版、恶魔的伪装 ×3、传奇/奇遇角色、重置角色 |
| 参考 | 角色能力表（含相克 jinxes）、当前游戏状态 JSON 复制/加载 |
| 设置 | 缩放、每票秒数、每人发言时间倒计时、显示不在场角色、关闭动画、静音、自定义背景、隐藏角色（转屏给玩家看） |
| 保留的自有功能 | 逐日记录、锁定配版、「这是我」个人统计、胜负判定、删除对局 |

快捷键：`S` 昼夜切换 · `H` 隐藏/显示角色 · `A` 添加座位 · `Esc` 关闭弹窗。

### 官方数据与素材

角色数据（含备忘标记、夜间提示词、setup 标记、夜晚顺序权重）和 token 素材都从官方魔典抓到本地，
不依赖外网：

```bash
python3 tools/grimoire_fetch.py     # 抓数据 + 素材 → data/official/ 与 uploads/grimoire/
python3 tools/import_official.py    # 把官方角色数据合并进角色库(自动备份数据库)
python3 tools/import_official.py --dry-run   # 只看会改什么
```

- `data/official/`：roles(209) / fabled(18) / jinxes(33) / editions(7) / gameinfo / imgalt
- `uploads/grimoire/`：角色图、备忘标记图标、裹尸布等界面素材、字体（约 80MB，由 FastAPI 挂在 `/grimoire`）
- 导入按 **id → 归一化 id → 中文名** 匹配现有角色并**原地更新**，保留数据库里的 id
  （剧本和历史对局都按 id 引用，换 id 会打断它们）；官方 id 记进 `characters.aliases`

### 载入自定义剧本

菜单 → 选择剧本 → 载入自定义 剧本/角色，支持粘贴 JSON、输入 URL、上传 `.json`。
能对上的角色复用角色库，自带完整定义的自定义角色会一并录入角色库；可以先预览再导入。

## 项目架构

当前架构（FastAPI + React）：

```
botc-assistant-py/
├── backend/app/            # FastAPI 服务端
│   ├── main.py             # 入口:挂 /api 路由 + 托管 SPA + /grimoire 素材
│   ├── models.py           # SQLAlchemy 2.0 模型
│   ├── services.py         # 业务逻辑
│   ├── routers/            # characters / scripts / games / grimoire / auth / files …
│   └── static_dist/        # 前端构建产物(由 npm run build 生成)
├── frontend/src/
│   ├── pages/              # 首页 / 角色库 / 板子管理 / 个人中心
│   └── grimoire/           # 官方魔典复刻(对局页)
├── tools/                  # grimoire_fetch.py 抓官方数据素材、import_official.py 入库
├── worker/                 # run_server.py 前台跑、setup_server.py 后台跑+自愈
├── data/official/          # 官方角色/传奇/相克/版本数据
├── uploads/grimoire/       # 官方素材(gitignore,用 tools/grimoire_fetch.py 拉)
└── wiki_tools.py           # 角色/剧本 Wiki 同步 CLI
```

以下是**旧版 Flask** 的结构，只作回滚参考（`main.py` + `templates/` + `routes/`）：

```
botc-assistant-py/
├── main.py                 # 旧版 Flask 入口(停用)
├── config.py               # 配置管理
├── models.py               # 数据模型
├── routes/                 # 路由层（按功能分模块）
│   ├── __init__.py
│   ├── main_routes.py      # 主页路由
│   ├── character_routes.py # 角色管理路由
│   ├── script_routes.py    # 剧本管理路由
│   ├── game_routes.py      # 游戏管理路由
│   └── api_routes.py       # API接口路由
├── services/               # 业务逻辑层
│   ├── __init__.py
│   ├── character_service.py
│   ├── script_service.py
│   ├── game_service.py
│   └── file_service.py
├── templates/              # 模板文件
├── static/                 # 静态资源
├── uploads/                # 用户上传文件（不提交到Git）
└── data/                   # 数据库文件（不提交到Git）
```

## 核心改进

### 1. 分层架构
- **路由层（Routes）**：处理HTTP请求和响应
- **服务层（Services）**：封装业务逻辑
- **模型层（Models）**：数据库模型定义

### 2. 数据库支持
- 使用 SQLite（开发）/ PostgreSQL（生产）
- 剧本种子可从 `data/scripts.json` 初始化
- 角色与对局数据以数据库为准

### 3. 文件管理
- 上传文件保存到 `uploads/` 目录（独立于代码）
- 文件引用计数管理，自动清理未使用文件
- 支持URL和本地文件两种方式

### 4. 软删除功能
- 所有删除操作默认为软删除（标记 deleted_at）
- 可通过API查看和恢复已删除数据
- 支持硬删除（永久删除）

### 5. 接口分级管理

#### 页面路由（服务端渲染）
- `GET /` - 首页
- `GET /character/` - 角色列表
- `GET /character/new` - 创建角色页面
- `GET /character/<id>/edit` - 编辑角色页面
- `GET /script/` - 剧本列表
- `GET /script/<id>` - 剧本详情页
- `GET /script/new` - 创建剧本页面
- `GET /script/<id>/edit` - 编辑剧本页面
- `GET /game/<id>` - 游戏详情页

#### 表单提交路由
- `POST /character/new` - 创建角色
- `POST /character/<id>/edit` - 更新角色
- `POST /character/<id>/delete` - 删除角色
- `POST /character/<id>/restore` - 恢复角色
- `POST /script/new` - 创建剧本
- `POST /script/<id>/edit` - 更新剧本
- `POST /script/<id>/delete` - 删除剧本
- `POST /script/<id>/restore` - 恢复剧本
- `POST /game/new` - 创建游戏
- `POST /game/<id>/delete` - 删除游戏
- `POST /game/<id>/restore` - 恢复游戏

#### AJAX API路由
- `POST /game/<id>/update` - 游戏状态更新（统一接口）
- `GET /api/export/characters` - 导出角色
- `GET /api/export/scripts` - 导出剧本
- `GET /api/export/games` - 导出游戏
- `POST /api/import/characters` - 导入角色
- `GET /api/trash/characters` - 查看已删除角色
- `GET /api/trash/scripts` - 查看已删除剧本
- `GET /api/trash/games` - 查看已删除游戏
- `GET /api/images/<filename>` - 获取图片

## 启动方式

现在跑的是 **FastAPI + React SPA**（`backend/app/main.py` + `frontend/`），
FastAPI 直接托管前端构建产物，单进程，监听 5555。

> 旧文档里的 `python app_new.py` 已作废 —— 那个文件不存在了。
> 根目录的 `main.py` 是更早的 Flask 版（没有魔典页），只作回滚保留。

### 日常：一个命令启动（前台）
```bash
cd botc-assistant-py
./.venv/bin/python worker/run_server.py     # Ctrl+C 退出
```

不用管之前是前台还是后台在跑，它会自己清场：

1. 先停 `setup_server.py` 的**看护进程** —— 它带崩溃自愈，只杀服务子进程会被 3 秒后拉回来；
2. 再清掉还占着 5555 的监听进程；
3. 轮询等端口真正释放（`kill -9` 后内核释放 socket 有延迟）再 bind。

**只杀本项目自己的进程**：命令行里必须含 `run_server.py` / `setup_server.py` /
`backend.app.main` / 项目路径才动手；端口被无关程序占了会打印它是谁并退出（码 1），不乱杀。
`lsof` 一定带 `-sTCP:LISTEN`，不带它会把「远端端口恰好是 5555」的外连进程也列出来误杀。

加 `--no-kill` 则端口被占时直接报错退出，什么都不动。

### 后台跑 + 崩溃自愈（对外提供服务时用）
```bash
./.venv/bin/python worker/setup_server.py            # 启动
./.venv/bin/python worker/setup_server.py --status   # 看本机 + 公网状态
./.venv/bin/python worker/setup_server.py --logs     # 实时日志
./.venv/bin/python worker/setup_server.py --restart  # 重启
./.venv/bin/python worker/setup_server.py --stop     # 停止(不会自愈复活)
```

访问 http://localhost:5555 ，公网走已有的 Cloudflare 隧道 → https://botc.ltd 。
日志在 `logs/server.log`，看护进程 PID 在 `.run/server.pid`。

> 后台模式带自愈：直接 `kill` 服务进程会被看护进程拉回来，必须 `--stop` 才是真停
> （或者直接跑上面的 `run_server.py`，它会替你停掉看护进程）。

### 改了前端代码
`frontend/` 是源码，FastAPI 托管的是构建产物，**改完必须构建才会生效**：
```bash
cd frontend && npm run build      # 产物输出到 backend/app/static_dist/
```
边写边看用 Vite dev server（`npm run dev`，5173，已代理 `/api` 和 `/grimoire` 到 5556）：
```bash
PORT=5556 ./.venv/bin/python -m uvicorn backend.app.main:app --reload --port 5556
```

### 首次部署 / 换机器
`uploads/` 在 .gitignore 里，官方魔典素材不进仓库，克隆后要先抓一次：
```bash
python3 -m venv .venv && ./.venv/bin/pip install -r backend/requirements.txt
python3 tools/grimoire_fetch.py     # 官方数据 + 素材(约 80MB)
python3 tools/import_official.py    # 官方角色数据入库
cd frontend && npm ci && npm run build
```

### 一键启动 服务 + 临时 Tunnel
```bash
cd botc-assistant-py
./start_with_tunnel.sh
```
用于临时对外（`trycloudflare.com` 随机域名），和上面的正式隧道是两套。
脚本会创建/激活 `.venv`、装依赖、起服务、用 `http2` 协议起隧道并打印公网地址。
日志：`.run/flask.log`、`.run/cloudflared.log`。

### 一键停止（对应 start_with_tunnel.sh）
```bash
./stop.sh
```
按 PID 文件停服务和隧道；没有 PID 文件时按 `5555` 端口清理残留进程。

### macOS 双击运行
也可以直接在 Finder 里双击这些文件：
- `start_with_tunnel.command`
- `stop.command`

### Cloudflare Tunnel
如果 Quick Tunnel 默认协议不稳定，使用下面的命令更稳：

```bash
cloudflared tunnel --url http://localhost:5555 --protocol http2
```

出现 `control stream encountered a failure while serving` 时，优先改用 `http2`，不要继续使用默认的 `quic`。

### 生产环境
就是上面的 `worker/setup_server.py`（uvicorn 跑 `backend.app.main:app`，看护进程负责崩溃自愈）。
需要多进程时用 gunicorn 带 uvicorn worker：
```bash
export BOTC_SECRET_KEY=your-secret-key
gunicorn backend.app.main:app -k uvicorn.workers.UvicornWorker -b 0.0.0.0:5555
```

## 默认数据

首次启动时，如果数据库里的 `scripts` 表为空，系统会从 `data/scripts.json` 导入默认剧本。

角色和对局数据以数据库为准，不再依赖旧的 JSON 备份文件。

如果你更新了数据库里的剧本，建议执行下面的命令回写种子文件：

```bash
cd botc-assistant-py
./.venv/bin/python wiki_tools.py export-scripts
```

## 日常维护

推荐按下面的顺序维护数据：

```bash
cd botc-assistant-py
./.venv/bin/python wiki_tools.py import --force
./.venv/bin/python wiki_tools.py import-scripts --force
./.venv/bin/python wiki_tools.py export-scripts
```

- `import`：同步角色资料、图片和能力文本
- `import-scripts`：同步剧本，并自动补抓剧本中缺失的角色
- `export-scripts`：把当前数据库里的剧本回写到 `data/scripts.json`

## 软删除与恢复

### 查看已删除数据
```bash
# 查看已删除角色
curl http://localhost:5555/api/trash/characters

# 查看已删除剧本
curl http://localhost:5555/api/trash/scripts

# 查看已删除游戏
curl http://localhost:5555/api/trash/games
```

### 恢复数据
通过POST请求到对应的restore接口：
```bash
# 恢复角色
curl -X POST http://localhost:5555/character/<id>/restore

# 恢复剧本
curl -X POST http://localhost:5555/script/<id>/restore

# 恢复游戏
curl -X POST http://localhost:5555/game/<id>/restore
```

## 文件存储说明

### 多人使用场景
- 上传的图片保存在 `uploads/images/` 目录
- 该目录应该：
  - 在开发环境：本地存储
  - 在生产环境：使用云存储（如AWS S3、阿里云OSS）
- 文件引用计数自动管理，删除角色时自动清理未使用文件

### 云存储配置（推荐）
生产环境建议使用云存储服务：
1. 配置环境变量指向云存储
2. 修改 `FileService` 使用云存储SDK
3. 图片URL直接使用云存储地址

## 部署到Render.com

1. 推送代码到GitHub
2. 在Render创建Web Service
3. 配置：
   - Build Command: `pip install -r backend/requirements.txt && cd frontend && npm ci && npm run build`
   - Start Command: `gunicorn backend.app.main:app -k uvicorn.workers.UvicornWorker`
   - 环境变量：
     - `BOTC_SECRET_KEY=<随机字符串>`
     - `DATABASE_URL=<PostgreSQL连接字符串>`（可选）
   - 注意：`uploads/` 不在仓库里，部署后要跑一次 `python3 tools/grimoire_fetch.py` 拉魔典素材

## 环境变量

- `FLASK_ENV`: 环境（development/production，仅旧版 Flask 用）
- `SECRET_KEY`: 密钥（生产环境必须设置）
- `DATABASE_URL`: 数据库连接字符串
- `PORT`: 端口号（默认5555）
- `FLASK_DEBUG`: 调试模式（True/False）

## 技术栈

- Flask 3.0
- Flask-SQLAlchemy 3.1
- SQLite（开发）/ PostgreSQL（生产）
- Gunicorn（生产服务器）
