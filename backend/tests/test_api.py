"""后端 API 全量测试。运行:cd 项目根 && ./.venv/bin/pytest backend/tests -q"""
import base64

# 1x1 透明 PNG
_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


def test_health_and_meta(client):
    assert client.get("/api/health").json()["ok"] is True
    meta = client.get("/api/meta").json()
    assert meta["typeLabels"]["demon"] == "恶魔"
    assert 7 in {int(k) for k in meta["distribution"]}


def test_characters_list_and_filter(client):
    allc = client.get("/api/characters").json()
    assert len(allc) >= 200
    # 结构
    c0 = allc[0]
    assert {"id", "name", "type", "tags"} <= set(c0)
    # 阵营过滤
    demons = client.get("/api/characters?types=demon").json()
    assert demons and all(c["type"] == "demon" for c in demons)
    # 标签过滤(AND)
    tagged = client.get("/api/characters?tags=firstNightInfo").json()
    assert all(c["tags"]["firstNightInfo"] for c in tagged)


def test_character_crud_and_admin(client):
    # 无密码创建 → 403
    assert client.post("/api/characters", json={"name": "x"}).status_code == 403
    # 创建(带管理员密码)
    r = client.post("/api/characters", json={"name": "测试角色", "type": "outsider", "ability": "首个夜晚，你得知一条有用的信息", "adminPassword": "eric"})
    assert r.status_code == 201
    cid = r.json()["id"]
    # 读
    assert client.get(f"/api/characters/{cid}").json()["name"] == "测试角色"
    # 无密码更新 → 403
    assert client.put(f"/api/characters/{cid}", json={"name": "y"}).status_code == 403
    # 更新(PUT 整体替换:前端保存时带全字段 + 密码)
    r = client.put(f"/api/characters/{cid}", json={"name": "改名了", "type": "minion", "ability": "首个夜晚，你得知一条有用的信息", "adminPassword": "eric"})
    assert r.json()["name"] == "改名了" and r.json()["type"] == "minion"
    # auto-tag 后该角色应命中 firstNightInfo(能力含"首夜...得知")
    client.post("/api/characters/auto-tag")
    assert client.get(f"/api/characters/{cid}").json()["tags"]["firstNightInfo"] is True
    # 删除:密码错 → 403
    assert client.request("DELETE", f"/api/characters/{cid}", json={"adminPassword": "wrong"}).status_code == 403
    # 删除:密码对 → ok,且列表不再含它
    assert client.request("DELETE", f"/api/characters/{cid}", json={"adminPassword": "eric"}).json()["ok"]
    assert all(c["id"] != cid for c in client.get("/api/characters").json())
    # 恢复
    assert client.post(f"/api/characters/{cid}/restore").json()["ok"]
    assert any(c["id"] == cid for c in client.get("/api/characters").json())
    # 清理(硬删除没有接口,留作软删即可,不影响真实库——这是副本)
    client.request("DELETE", f"/api/characters/{cid}", json={"adminPassword": "eric"})


def test_script_crud_and_filter(client):
    r = client.post("/api/scripts", json={"name": "测试板子", "characterIds": ["washerwoman", "imp"]})
    assert r.status_code == 201
    sid = r.json()["id"]
    assert set(client.get(f"/api/scripts/{sid}").json()["characterIds"]) == {"washerwoman", "imp"}
    # 更新
    client.put(f"/api/scripts/{sid}", json={"name": "板子2", "characterIds": ["imp"]})
    assert client.get(f"/api/scripts/{sid}").json()["name"] == "板子2"
    # 按角色过滤(any/all)
    got = client.get("/api/scripts?characters=imp&match=all").json()
    assert any(s["id"] == sid for s in got)
    # 删除 + 恢复
    assert client.request("DELETE", f"/api/scripts/{sid}", json={"adminPassword": "eric"}).json()["ok"]
    assert client.post(f"/api/scripts/{sid}/restore").json()["ok"]
    client.request("DELETE", f"/api/scripts/{sid}", json={"adminPassword": "eric"})


def test_script_lock(client):
    sid = client.post("/api/scripts", json={"name": "锁测试", "characterIds": ["imp"]}).json()["id"]
    # 未锁:无密码可改可删
    assert client.put(f"/api/scripts/{sid}", json={"name": "改1", "characterIds": ["imp"]}).status_code == 200
    # 加锁需管理员
    assert client.post(f"/api/scripts/{sid}/lock", json={"locked": True, "adminPassword": "wrong"}).status_code == 403
    assert client.post(f"/api/scripts/{sid}/lock", json={"locked": True, "adminPassword": "eric"}).json()["locked"] is True
    # 锁定后:无密码改/删 → 403
    assert client.put(f"/api/scripts/{sid}", json={"name": "改2", "characterIds": ["imp"]}).status_code == 403
    assert client.request("DELETE", f"/api/scripts/{sid}", json={}).status_code == 403
    # 带密码可改
    assert client.put(f"/api/scripts/{sid}", json={"name": "改2", "characterIds": ["imp"], "adminPassword": "eric"}).status_code == 200
    # 解锁后:无密码又能改删
    assert client.post(f"/api/scripts/{sid}/lock", json={"locked": False, "adminPassword": "eric"}).json()["locked"] is False
    assert client.put(f"/api/scripts/{sid}", json={"name": "改3", "characterIds": ["imp"]}).status_code == 200
    assert client.request("DELETE", f"/api/scripts/{sid}", json={}).status_code == 200


def test_game_lifecycle(client):
    # 取一个真实剧本
    sid = client.get("/api/scripts").json()[0]["id"]
    # 开局
    r = client.post("/api/games", json={"scriptId": sid, "playerCount": 7})
    assert r.status_code == 201
    g = r.json()
    gid = g["id"]
    assert len(g["seats"]) == 7 and g["status"] == "active"
    assert len(g["days"]) == 1 and g["days"][0]["dayNumber"] == 0
    # 查看带 distribution
    detail = client.get(f"/api/games/{gid}").json()
    assert detail["distribution"] == [5, 0, 1, 1]
    # 改座位
    r = client.patch(f"/api/games/{gid}/seats/1", json={"playerName": "张三", "characterId": "imp", "alive": False, "drunkPoisoned": True})
    seat1 = next(s for s in r.json()["seats"] if s["id"] == 1)
    assert seat1["playerName"] == "张三" and seat1["alive"] is False and seat1["drunkPoisoned"] is True
    # 新一天
    assert len(client.post(f"/api/games/{gid}/days").json()["days"]) == 2
    # 改当天 notes
    r = client.patch(f"/api/games/{gid}/days/1", json={"notes": "第一天投票处决了张三"})
    assert r.json()["days"][1]["notes"] == "第一天投票处决了张三"
    # 判定胜负
    r = client.post(f"/api/games/{gid}/finish", json={"winner": "good"})
    assert r.json()["status"] == "finished" and r.json()["winner"] == "good"
    # 删除 + 恢复
    assert client.delete(f"/api/games/{gid}").json()["ok"]
    assert client.post(f"/api/games/{gid}/restore").json()["ok"]
    client.delete(f"/api/games/{gid}")


def test_file_upload_and_serve(client):
    r = client.post("/api/files", files={"file": ("t.png", _PNG, "image/png")})
    assert r.status_code == 200
    fn = r.json()["filename"]
    assert fn.endswith(".png")
    # 取回图片
    img = client.get(f"/api/images/{fn}")
    assert img.status_code == 200 and img.content == _PNG
    # 不支持的类型
    assert client.post("/api/files", files={"file": ("t.txt", b"x", "text/plain")}).status_code == 400


def test_404s(client):
    assert client.get("/api/characters/__nope__").status_code == 404
    assert client.get("/api/games/__nope__").status_code == 404
    assert client.get("/api/scripts/__nope__").status_code == 404
