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


def test_character_crud(client):
    # 未锁内容:创建/编辑/删除均无需密码
    r = client.post("/api/characters", json={"name": "测试角色", "type": "outsider", "ability": "首个夜晚，你得知一条有用的信息"})
    assert r.status_code == 201
    cid = r.json()["id"]
    assert client.get(f"/api/characters/{cid}").json()["name"] == "测试角色"
    r = client.put(f"/api/characters/{cid}", json={"name": "改名了", "type": "minion", "ability": "首个夜晚，你得知一条有用的信息"})
    assert r.json()["name"] == "改名了" and r.json()["type"] == "minion"
    client.post("/api/characters/auto-tag")
    assert client.get(f"/api/characters/{cid}").json()["tags"]["firstNightInfo"] is True
    # 删除(无需密码)
    assert client.request("DELETE", f"/api/characters/{cid}", json={}).json()["ok"]
    assert all(c["id"] != cid for c in client.get("/api/characters").json())
    assert client.post(f"/api/characters/{cid}/restore").json()["ok"]
    client.request("DELETE", f"/api/characters/{cid}", json={})


def test_admin_verify(client):
    assert client.post("/api/admin/verify", json={"adminPassword": "wrong"}).status_code == 403
    assert client.post("/api/admin/verify", json={"adminPassword": "eric"}).json()["ok"]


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
    # 未锁:无密码可改
    assert client.put(f"/api/scripts/{sid}", json={"name": "改1", "characterIds": ["imp"]}).status_code == 200
    # 加锁需管理员
    assert client.post(f"/api/scripts/{sid}/lock", json={"locked": True, "adminPassword": "wrong"}).status_code == 403
    assert client.post(f"/api/scripts/{sid}/lock", json={"locked": True, "adminPassword": "eric"}).json()["locked"] is True
    # 锁定后:改/删一律 423(须先解锁,即便带密码)
    assert client.put(f"/api/scripts/{sid}", json={"name": "改2", "characterIds": ["imp"], "adminPassword": "eric"}).status_code == 423
    assert client.request("DELETE", f"/api/scripts/{sid}", json={"adminPassword": "eric"}).status_code == 423
    # 解锁后:又能改删
    assert client.post(f"/api/scripts/{sid}/lock", json={"locked": False, "adminPassword": "eric"}).json()["locked"] is False
    assert client.put(f"/api/scripts/{sid}", json={"name": "改3", "characterIds": ["imp"]}).status_code == 200
    assert client.request("DELETE", f"/api/scripts/{sid}", json={}).status_code == 200


def test_reorder_scripts(client):
    ids = [s["id"] for s in client.get("/api/scripts").json()]
    rev = list(reversed(ids))
    assert client.post("/api/scripts/reorder", json={"ids": rev, "adminPassword": "x"}).status_code == 403
    assert client.post("/api/scripts/reorder", json={"ids": rev, "adminPassword": "eric"}).json()["count"] == len(rev)
    assert [s["id"] for s in client.get("/api/scripts").json()] == rev
    client.post("/api/scripts/reorder", json={"ids": ids, "adminPassword": "eric"})  # 还原


def test_character_lock_and_bulk(client):
    a = client.post("/api/characters", json={"name": "锁A", "adminPassword": "eric"}).json()["id"]
    b = client.post("/api/characters", json={"name": "锁B", "adminPassword": "eric"}).json()["id"]
    # 加锁需管理员
    assert client.post(f"/api/characters/{a}/lock", json={"locked": True, "adminPassword": "x"}).status_code == 403
    assert client.post(f"/api/characters/{a}/lock", json={"locked": True, "adminPassword": "eric"}).json()["locked"] is True
    # 锁定角色:改/删 423(即便带密码)
    assert client.put(f"/api/characters/{a}", json={"name": "改", "adminPassword": "eric"}).status_code == 423
    assert client.request("DELETE", f"/api/characters/{a}", json={"adminPassword": "eric"}).status_code == 423
    # 批量锁定需管理员
    assert client.post("/api/characters/lock-bulk", json={"ids": [a, b], "locked": True, "adminPassword": "x"}).status_code == 403
    r = client.post("/api/characters/lock-bulk", json={"ids": [a, b], "locked": True, "adminPassword": "eric"}).json()
    assert r["count"] == 2
    assert client.get(f"/api/characters/{b}").json()["locked"] is True
    # 批量解锁后清理
    client.post("/api/characters/lock-bulk", json={"ids": [a, b], "locked": False, "adminPassword": "eric"})
    assert client.request("DELETE", f"/api/characters/{a}", json={"adminPassword": "eric"}).status_code == 200
    client.request("DELETE", f"/api/characters/{b}", json={"adminPassword": "eric"})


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


def test_auth_register_login(client):
    # 邀请码错 → 403
    assert client.post("/api/auth/register", json={"username": "u1", "password": "1234", "inviteCode": "wrong"}).status_code == 403
    # 正确邀请码 → 注册成功,拿到 token
    r = client.post("/api/auth/register", json={"username": "u1", "password": "1234", "nickname": "玩家1", "inviteCode": "botc2026"})
    assert r.status_code == 200
    tok = r.json()["token"]
    assert r.json()["user"]["nickname"] == "玩家1"
    h = {"Authorization": f"Bearer {tok}"}
    # me
    assert client.get("/api/auth/me", headers=h).json()["username"] == "u1"
    # 无 token → 401
    assert client.get("/api/auth/me").status_code == 401
    # 坏 token → 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
    # 重名 → 409
    assert client.post("/api/auth/register", json={"username": "u1", "password": "1234", "inviteCode": "botc2026"}).status_code == 409
    # 登录 ok / 密码错 401
    assert client.post("/api/auth/login", json={"username": "u1", "password": "1234"}).status_code == 200
    assert client.post("/api/auth/login", json={"username": "u1", "password": "x"}).status_code == 401
    # 改昵称
    assert client.put("/api/auth/me", headers=h, json={"nickname": "新名"}).json()["nickname"] == "新名"


def test_seat_claim(client):
    tok = client.post("/api/auth/register", json={"username": "claimer", "password": "1234", "inviteCode": "botc2026"}).json()["token"]
    uid = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"}).json()["id"]
    h = {"Authorization": f"Bearer {tok}"}
    sid = client.get("/api/scripts").json()[0]["id"]
    gid = client.post("/api/games", json={"scriptId": sid, "playerCount": 6}).json()["id"]
    # 未登录认领 → 401
    assert client.post(f"/api/games/{gid}/seats/2/claim", json={"claim": True}).status_code == 401
    # 认领座位 2:userId = 我,空名自动填昵称
    g = client.post(f"/api/games/{gid}/seats/2/claim", json={"claim": True}, headers=h).json()
    s2 = next(s for s in g["seats"] if s["id"] == 2)
    assert s2["userId"] == uid and s2["playerName"] == "claimer"
    # 认领座位 4 → 座位 2 自动清空(唯一)
    g = client.post(f"/api/games/{gid}/seats/4/claim", json={"claim": True}, headers=h).json()
    assert next(s for s in g["seats"] if s["id"] == 2)["userId"] == ""
    assert next(s for s in g["seats"] if s["id"] == 4)["userId"] == uid
    # 取消认领座位 4
    g = client.post(f"/api/games/{gid}/seats/4/claim", json={"claim": False}, headers=h).json()
    assert next(s for s in g["seats"] if s["id"] == 4)["userId"] == ""
    client.delete(f"/api/games/{gid}")


def test_invite_code_admin(client):
    # 错误管理员密码 → 403
    assert client.post("/api/admin/invite-code", json={"adminPassword": "x"}).status_code == 403
    # 查询当前
    assert client.post("/api/admin/invite-code", json={"adminPassword": "eric"}).json()["code"] == "botc2026"
    try:
        # 修改
        assert client.post("/api/admin/invite-code", json={"adminPassword": "eric", "code": "tempcode"}).json()["code"] == "tempcode"
        # 新邀请码可用于注册
        assert client.post("/api/auth/register", json={"username": "u_tmp", "password": "1234", "inviteCode": "tempcode"}).status_code == 200
        # 旧邀请码失效
        assert client.post("/api/auth/register", json={"username": "u_tmp2", "password": "1234", "inviteCode": "botc2026"}).status_code == 403
    finally:
        client.post("/api/admin/invite-code", json={"adminPassword": "eric", "code": "botc2026"})


def test_game_ownership_and_pagination(client):
    sid = client.get("/api/scripts").json()[0]["id"]
    GA = {"X-Guest-Id": "pyGuestA"}
    GB = {"X-Guest-Id": "pyGuestB"}
    # guestA 建 7 局 → 未保存只滚动保留 5
    for _ in range(7):
        assert client.post("/api/games", json={"scriptId": sid, "playerCount": 6}, headers=GA).json()["saved"] is False
    la = client.get("/api/games?pageSize=50", headers=GA).json()
    assert la["total"] == 5 and len(la["items"]) == 5
    # 分页
    p = client.get("/api/games?page=1&pageSize=2", headers=GA).json()
    assert len(p["items"]) == 2 and p["total"] == 5
    # guestB 看不到 guestA 的局
    assert client.get("/api/games?pageSize=50", headers=GB).json()["total"] == 0
    # 清理
    for g in client.get("/api/games?pageSize=50", headers=GA).json()["items"]:
        client.delete(f"/api/games/{g['id']}")


def test_game_save_claim_mine(client):
    tok = client.post("/api/auth/register", json={"username": "gowner", "password": "1234", "inviteCode": "botc2026"}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    uid = client.get("/api/auth/me", headers=h).json()["id"]
    sid = client.get("/api/scripts").json()[0]["id"]
    gid = client.post("/api/games", json={"scriptId": sid, "playerCount": 6}, headers=h).json()["id"]
    # 保存:需登录 + 本人
    assert client.post(f"/api/games/{gid}/save").status_code == 401
    assert client.post(f"/api/games/{gid}/save", headers=h).json()["saved"] is True
    # 认领座位 → /mine 出现
    client.post(f"/api/games/{gid}/seats/1/claim", json={"claim": True}, headers=h)
    assert any(g["id"] == gid for g in client.get("/api/games/mine", headers=h).json())
    assert client.get("/api/games/mine").status_code == 401
    # claim-ownerless:本机访客局归入我账号 + 标记已保存
    gx = client.post("/api/games", json={"scriptId": sid, "playerCount": 6}, headers={"X-Guest-Id": "pyMerge"}).json()["id"]
    assert client.post("/api/games/claim-ownerless", json={"guestId": "pyMerge"}, headers=h).json()["count"] >= 1
    g2 = client.get(f"/api/games/{gx}").json()
    assert g2["ownerUserId"] == uid and g2["saved"] is True
    client.delete(f"/api/games/{gid}")
    client.delete(f"/api/games/{gx}")


def test_admin_change_password(client):
    # 二级密码错 → 403
    assert client.post("/api/admin/change-password", json={"secondaryPassword": "x", "newPassword": "newpw"}).status_code == 403
    # 二级密码对 → 改成功
    assert client.post("/api/admin/change-password", json={"secondaryPassword": "eric1020", "newPassword": "newpw"}).json()["ok"]
    try:
        # 旧密码 eric 在需要管理员的校验上失效,新密码 newpw 生效
        assert client.post("/api/admin/verify", json={"adminPassword": "eric"}).status_code == 403
        assert client.post("/api/admin/verify", json={"adminPassword": "newpw"}).json()["ok"]
    finally:
        # 还原为 eric,避免影响其它用例
        client.post("/api/admin/change-password", json={"secondaryPassword": "eric1020", "newPassword": "eric"})
