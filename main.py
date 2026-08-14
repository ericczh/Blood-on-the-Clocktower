"""血染钟楼 · 说书人助手 — 旧版 Flask 入口（已停用，保留作回滚）

⚠️ 这个文件跑的是旧版服务端渲染界面（templates/ + routes/），
   没有魔典对局页。现在正式跑的是 FastAPI + React：

     ./.venv/bin/python worker/run_server.py       # 前台跑一次（5555）
     ./.venv/bin/python worker/setup_server.py     # 后台跑 + 崩溃自愈
     ./.venv/bin/python worker/setup_server.py --status / --stop / --restart / --logs

   前端改过代码要先构建：cd frontend && npm run build

   文档里以前写的 `python app_new.py` 是更早的文件名，那个文件已经不存在了。

真要跑这个旧版：python main.py（同样监听 5555，会和新版抢端口）。
"""
import os
from flask import Flask
from config import config, Config
from models import db
from routes import register_blueprints


def create_app(config_name='default'):
    """应用工厂"""
    app = Flask(__name__)
    app.config.from_object(config[config_name])
    
    # 初始化数据库
    db.init_app(app)
    
    # 注册路由
    register_blueprints(app)
    
    # 创建数据库表
    with app.app_context():
        db.create_all()
        # 导入默认剧本种子数据（仅首次）
        _seed_default_scripts()
    
    # 确保上传目录存在
    Config.UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
    
    return app


def _seed_default_scripts():
    """首次启动时从 scripts.json 导入默认剧本。"""
    from pathlib import Path
    import json
    from models import Script
    
    data_dir = Path(__file__).parent / 'data'

    script_file = data_dir / 'scripts.json'
    if script_file.exists() and Script.query.count() == 0:
        scripts = json.loads(script_file.read_text('utf-8'))
        for s in scripts:
            script = Script(
                id=s.get('id'),
                name=s.get('name'),
                character_ids=json.dumps(s.get('characterIds', [])),
            )
            db.session.add(script)
        db.session.commit()
        print(f"✓ 导入了 {len(scripts)} 个默认剧本")


if __name__ == "__main__":
    env = os.environ.get('FLASK_ENV', 'development')
    app = create_app(env)
    app.run(debug=Config.DEBUG, port=Config.PORT, host='0.0.0.0')
