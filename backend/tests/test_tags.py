"""标签推断规则测试(每夜/非首夜按星号、公开、自身死亡、被动)。"""
from backend.app.services import _infer_tags


def t(ability):
    return _infer_tags(ability)


def test_every_vs_other_night_by_star():
    every = t("每个夜晚，你会得知存活的邻座中有几名邪恶玩家。")
    assert every["tag_every_night"] is True and every["tag_other_nights"] is False
    other = t("每个夜晚*，你要选择一名玩家：他死亡。")
    assert other["tag_other_nights"] is True and other["tag_every_night"] is False


def test_public_trigger():
    assert t("每局游戏限一次，你可以在白天时公开选择一名玩家：如果他是恶魔，他死亡。")["tag_public_trigger"] is True
    assert t("每个夜晚，你要选择一名玩家。")["tag_public_trigger"] is False


def test_death_trigger_self_only():
    assert t("如果你死于处决，你的阵营落败。")["tag_death_trigger"] is True
    assert t("当你死亡时，会有一名玩家开始醉酒。")["tag_death_trigger"] is True
    # 他人死于处决,不算自身死亡触发
    assert t("每个夜晚*，你会得知今天白天死于处决的玩家的角色。")["tag_death_trigger"] is False


def test_passive_when_no_action():
    assert t("恶魔的负面能力对你无效。")["tag_passive"] is True
    assert t("会有额外的外来者在场。")["tag_passive"] is True
    # 有夜晚行动 → 非被动
    assert t("每个夜晚，你要选择一名玩家。")["tag_passive"] is False
    # 有白天行动 → 非被动
    assert t("每个白天，你可以私下询问说书人。")["tag_passive"] is False
