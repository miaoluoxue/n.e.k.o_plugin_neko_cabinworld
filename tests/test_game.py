from __future__ import annotations

import json
import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from core.game import CabinGame, CabinOptions, CabinSessionStore, session_key

ROOT = Path(__file__).resolve().parent.parent


def _world():
    return json.loads((ROOT / "static" / "world.json").read_text(encoding="utf-8"))


def _finish_travel(game, now):
    stamp = now
    for _ in range(12):
        state = game.snapshot(stamp + 5)
        journey = state["journey"]
        if not journey:
            return state
        if journey["phase"] == "map":
            destination = journey["suggested"]
            assert game.travel_go(destination, now=stamp + 6)["ok"]
        stamp += 20
    raise AssertionError("travel did not settle")


def test_session_key_isolated_by_channel_and_user():
    assert session_key({"channel": "qq", "user_id": "a"}) != session_key(
        {"channel": "qq", "user_id": "b"}
    )
    assert session_key(None) == "panel:default"
    assert session_key({"channel": "panel", "session_id": "s1"}) == "panel:s1"
    assert session_key({"platform": "qq", "conversation_id": "c1"}) == "qq:c1"


def test_idle_session_cache_is_pruned_but_saved(tmp_path):
    store = CabinSessionStore(_world(), tmp_path, CabinOptions())
    first = store.get("panel:first")
    store.get("panel:second")
    first.stop()
    assert first.save_path and first.save_path.exists()
    stamp = time.time()
    store._last_access["panel:first"] = stamp - store.SESSION_TTL_S - 1
    store._last_access["panel:second"] = stamp
    store._prune_sessions(stamp)
    assert "panel:first" not in store._games
    assert "panel:second" in store._games
    assert first.save_path.exists()


def test_interaction_completes_and_changes_stats(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    game.data["room"] = "bedroom"
    before = game.snapshot(1000)["stats"][3]["value"]
    started = game.interact("cat_bed", "nap", now=1000)
    assert started["ok"]
    assert started["state"]["activity"]["label"] == "午睡"
    game.snapshot(1007)
    assert game.snapshot(1007)["activity"] is None
    assert game.snapshot(1007)["stats"][3]["value"] > before


def test_buy_eat_and_persist(tmp_path):
    save = tmp_path / "save.json"
    game = CabinGame(_world(), CabinOptions(), save, now=1000)
    assert game.move("shop", now=1000)["ok"]
    assert game.buy("bread", now=1000)["ok"]
    assert game.eat("bread", now=1000)["ok"]
    loaded = CabinGame(_world(), CabinOptions(), save, now=1001)
    assert loaded.snapshot(1001)["wallet"] == game.snapshot(1001)["wallet"]


def test_busy_state_rejects_second_action(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    game.data["room"] = "living"
    assert game.interact("fish_tank", "watch", now=1000)["ok"]
    second = game.interact("sofa", "sink", now=1001)
    assert second["ok"] is False
    assert game.stop(now=1002)["ok"]


def test_command_parser_moves_and_acts(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.command("去公园", now=1000)["ok"]
    _finish_travel(game, 1000)
    assert game.command("钓鱼", now=1030)["ok"]
    assert game.snapshot(1030)["activity"]["object_id"] == "pier"


def test_command_parser_understands_expanded_action_labels(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.command("想去看蝴蝶", now=1001)["ok"]
    assert _finish_travel(game, 1001)["activity"]["object_id"] == "flowers"
    game.stop(now=1002)
    assert game.command("去喂鱼", now=1003)["ok"]
    assert _finish_travel(game, 1003)["activity"]["object_id"] == "fish_tank"


def test_travel_requires_door_map_and_route_before_room_change(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    started = game.travel_start("park", now=1000)
    assert started["ok"]
    assert started["state"]["room"] == "home"
    assert started["state"]["journey"]["phase"] == "to_exit"
    assert game.travel_go("park", now=1001)["ok"] is False
    at_map = game.snapshot(1005)
    assert at_map["room"] == "home"
    assert at_map["journey"]["phase"] == "map"
    assert game.travel_go("park", now=1006)["ok"]
    walking = game.snapshot(1006.2)
    assert walking["room"] == "home"
    assert walking["journey"]["phase"] == "walking"
    arrived = game.snapshot(1020)
    assert arrived["room"] == "park"
    assert arrived["journey"] is None


def test_travel_can_be_cancelled_without_teleporting(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.travel_start("shop", now=1000)["ok"]
    assert game.travel_cancel(now=1001)["ok"]
    state = game.snapshot(1002)
    assert state["room"] == "home"
    assert state["journey"] is None


def test_house_rooms_use_doors_and_support_multi_hop_routes(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    game.data["room"] = "bedroom"
    game.data["position"] = {"room": "bedroom", "x": 480, "y": 390}
    started = game.travel_start("kitchen", now=1000)
    assert started["ok"]
    assert started["state"]["journey"]["phase"] == "house_walk"
    assert started["state"]["journey"]["house_route"] == [
        "bedroom",
        "living",
        "kitchen",
    ]
    living = game.snapshot(1003)
    assert living["room"] == "living"
    assert living["journey"]["phase"] == "house_walk"
    arrived = game.snapshot(1010)
    assert arrived["room"] == "kitchen"
    assert arrived["journey"] is None


def test_house_objects_have_collision_and_persistent_state(tmp_path):
    world = _world()
    assert world["house_map"]["entry"] == "home"
    assert all(
        str(room.get("context")) == "house"
        for room in world["rooms"]
        if room["id"] in {"home", "living", "bedroom", "kitchen", "bathroom", "balcony"}
    )
    for room_id in ("living", "bedroom", "kitchen", "bathroom", "balcony"):
        room = next(room for room in world["rooms"] if room["id"] == room_id)
        assert any(object_.get("collision") for object_ in room["objects"])
        assert any(object_.get("to_room") for object_ in room["objects"])
    game = CabinGame(world, CabinOptions(), tmp_path / "save.json", now=1000)
    game.data["room"] = "bathroom"
    assert game.interact("bathtub", "bathe", now=1000)["ok"]
    state = game.snapshot(1010)
    assert state["object_states"]["bathtub"]["wet"] is True
    assert state["environment"]["lighting"]["window"] >= 0
    loaded = CabinGame(world, CabinOptions(), tmp_path / "save.json", now=1010)
    loaded.data["room"] = "bathroom"
    assert loaded.snapshot(1010)["object_states"]["bathtub"]["wet"] is True


def test_restaurant_order_deducts_and_feeds(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.move("restaurant", now=1000)["ok"]
    wallet = game.snapshot(1000)["wallet"]
    satiety = game.snapshot(1000)["stats"][0]["value"]
    ordered = game.order("rice", now=1001)
    assert ordered["ok"]
    assert ordered["state"]["wallet"] == wallet - 5
    game.snapshot(1007)
    assert game.snapshot(1007)["served_dish"]["id"] == "rice"
    assert game.eat_meal(now=1008)["ok"]
    game.snapshot(1015)
    assert game.snapshot(1015)["stats"][0]["value"] > satiety
    assert game.snapshot(1015)["served_dish"] is None


def test_clock_weather_and_arcade_outcome(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    state = game.snapshot(1000)
    assert state["clock"]
    assert state["weather"]["name"]
    assert state["day_phase"]
    assert game.move("arcade", now=1000)["ok"]
    assert game.interact("claw_machine", "play", now=1001)["ok"]
    assert game.snapshot(1001)["activity"]["completion"]


def test_autonomy_selects_real_action_and_pauses_for_user(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    game.data["stats"]["energy"] = 18
    started = game.autonomy_tick(now=1100)
    assert started["ok"]
    state = started["state"]
    assert state["activity"]["autonomous"] is True
    assert state["intent"]["kind"] in {"rest", "play", "explore"}
    game.stop(now=1101)
    paused = game.autonomy_tick(now=1102)
    assert paused["ok"] is False
    assert paused["reason"] == "not_ready"


def test_completed_activity_writes_diary_and_keepsake(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.move("arcade", now=1000)["ok"]
    assert game.interact("claw_machine", "play", now=1001)["ok"]
    state = game.snapshot(1007)
    assert state["diary"]
    assert state["season"]
    if "抓到" in state["diary"][0]["text"]:
        assert state["keepsakes"]


def test_board_games_use_real_rule_adapters(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.move("arcade", now=1000)["ok"]
    assert game.board_start("gomoku", now=1001)["ok"]
    state = game.board_move("H8", now=1002)["state"]
    assert len(state["board_game"]["state"]["moves"]) >= 2
    assert state["board_game"]["view"]["rows"]
    assert game.board_quit(now=1003)["ok"]
    assert game.snapshot(1003)["board_game"] is None


def test_xiangqi_and_chess_accept_real_opening_moves(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.move("arcade", now=1000)["ok"]
    assert game.board_start("xiangqi", now=1001)["ok"]
    xiangqi = game.board_move("a1a2", now=1002)
    assert xiangqi["ok"], xiangqi
    assert xiangqi["state"]["board_game"]["kind"] == "xiangqi"
    assert game.board_quit(now=1003)["ok"]
    assert game.board_start("chess", now=1004)["ok"]
    chess = game.board_move("e2e4", now=1005)
    assert chess["ok"], chess
    assert chess["state"]["board_game"]["kind"] == "chess"
    assert len(chess["state"]["board_game"]["state"]["moves"]) >= 2


def test_room_layout_placement_is_saved_and_reset(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    game.data["room"] = "bedroom"
    assert game.save_layout(
        "table_lamp", 210, 300, rotation=1, elevation=0.82, now=1001
    )["ok"]
    layout = game.snapshot(1001)["layout"]
    assert layout["table_lamp"]["x"] == 210
    assert layout["table_lamp"]["rotation"] == 1
    assert layout["table_lamp"]["elevation"] == 0.82
    assert game.reset_layout(now=1002)["ok"]
    assert game.snapshot(1002)["layout"] == {}


def test_floor_furniture_elevation_is_grounded(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    game.data["room"] = "bedroom"
    assert game.save_layout(
        "cat_bed", 210, 300, rotation=1, elevation=0.82, now=1001
    )["ok"]
    assert game.snapshot(1001)["layout"]["cat_bed"]["elevation"] == 0.0


def test_whole_house_layout_and_position_are_room_addressable(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    game.data["room"] = "home"
    saved = game.save_layout(
        "table_lamp",
        210,
        300,
        rotation=1,
        elevation=0.82,
        room_id="bedroom",
        now=1001,
    )
    assert saved["ok"], saved
    state = game.snapshot(1001)
    assert state["room"] == "home"
    assert state["layout"] == {}
    assert state["house_layout"]["bedroom"]["table_lamp"]["x"] == 210

    moved = game.sync_house_position("bedroom", 410, 390, now=1002)
    assert moved["ok"], moved
    assert moved["state"]["room"] == "bedroom"
    assert moved["state"]["position"]["x"] == 410
    assert game.reset_layout("bedroom", now=1003)["ok"]
    assert game.snapshot(1003)["house_layout"].get("bedroom") in (None, {})


def test_custom_furniture_can_be_created_used_and_removed(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    created = game.create_furniture("猫爪摇椅", "♧", "摇一摇", "joy", 8, now=1001)
    assert created["ok"]
    item = created["state"]["custom_objects"][0]
    assert item["name"] == "猫爪摇椅"
    assert game.interact(item["id"], "use", now=1002)["ok"]
    assert game.remove_furniture(item["id"], now=1003)["ok"]
    assert game.snapshot(1003)["custom_objects"] == []


def test_memory_mini_game_hides_values_and_can_be_won(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.move("arcade", now=1000)["ok"]
    started = game.mini_start("memory", now=1001)
    assert started["ok"]
    private = game.data["mini_game"]
    public = started["state"]["mini_game"]
    assert all(card["value"] is None for card in public["cards"])
    assert "deck" not in public
    remaining = list(range(8))
    while remaining:
        first = remaining.pop(0)
        value = private["deck"][first]
        second = next(index for index in remaining if private["deck"][index] == value)
        remaining.remove(second)
        assert game.mini_flip(first, now=1002)["ok"]
        state = game.mini_flip(second, now=1003)["state"]
    assert state["mini_game"]["status"] == "won"
    assert state["wallet"] > 30
    assert not game.mini_flip(0, now=1004)["ok"]


def test_mines_first_reveal_is_safe_and_board_is_hidden(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.move("arcade", now=1000)["ok"]
    started = game.mini_start("mines", now=1001)
    assert started["ok"]
    revealed = game.mini_reveal(40, now=1002)
    assert revealed["ok"]
    assert 40 in game.data["mini_game"]["revealed"]
    public = revealed["state"]["mini_game"]
    assert "mines" not in public
    assert public["status"] == "playing"
    mine = game.data["mini_game"]["mines"][0]
    lost = game.mini_reveal(mine, now=1003)
    assert lost["state"]["mini_game"]["status"] == "lost"
    assert "mines" not in lost["state"]["mini_game"]
    assert game.mini_quit(now=1004)["state"]["mini_game"] is None


def test_command_understands_arcade_board_and_mini_games(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    board = game.command("陪我下一盘五子棋", now=1001)
    assert board["ok"]
    assert board["state"]["journey"]["suggested"] == "arcade"
    assert _finish_travel(game, 1001)["board_game"]["kind"] == "gomoku"
    assert game.board_quit(now=1030)
    memory = game.command("去电玩城玩翻牌", now=1031)
    assert memory["ok"]
    memory_state = _finish_travel(game, 1031) if memory["state"]["journey"] else memory["state"]
    assert memory_state["mini_game"]["kind"] == "memory"
    mines = game.command("换成扫雷", now=1060)
    assert mines["ok"]
    assert mines["state"]["mini_game"]["kind"] == "mines"


def test_command_can_move_board_and_quit_it_naturally(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.command("下五子棋", now=1001)["ok"]
    _finish_travel(game, 1001)
    moved = game.command("H8", now=1030)
    assert moved["ok"]
    assert game.snapshot(1030)["board_game"]["state"]["moves"]
    assert game.command("不想下五子棋了", now=1031)["ok"]
    assert game.snapshot(1031)["board_game"] is None


def test_world_has_expanded_interactions_products_and_dishes():
    world = _world()
    objects = [obj for room in world["rooms"] for obj in room.get("objects", [])]
    objects_with_uses = [obj for obj in objects if obj.get("uses")]
    use_count = sum(len(obj.get("uses", [])) for obj in objects)
    dishes = [item for item in world["products"] if item.get("shelf") == "restaurant"]
    assert len(objects) >= 56
    assert len(objects_with_uses) >= 40
    assert use_count >= 90
    assert len(world["products"]) >= 33
    assert len(dishes) >= 10
    assert any(obj.get("mini") == "memory" for obj in objects)
    assert any(obj.get("mini") == "mines" for obj in objects)


def test_daily_special_is_stable_and_charged(tmp_path):
    stamp = datetime(2026, 11, 21, 14, tzinfo=ZoneInfo("Asia/Shanghai")).timestamp()
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=stamp)
    special = game.snapshot(stamp)["daily_special"]
    assert special
    assert special["price"] < special["original_price"]
    assert game.snapshot(stamp + 60)["daily_special"]["id"] == special["id"]
    assert game.move("shop", now=stamp)["ok"]
    wallet = game.snapshot(stamp)["wallet"]
    assert game.buy(special["id"], now=stamp)["ok"]
    assert game.snapshot(stamp)["wallet"] == wallet - special["price"]


def test_food_preference_persists_after_repeated_meals(tmp_path):
    save = tmp_path / "save.json"
    game = CabinGame(_world(), CabinOptions(), save, now=1000)
    game.data["bag"]["bread"] = 3
    for index in range(3):
        assert game.eat("bread", now=1001 + index)["ok"]
    state = game.snapshot(1004)
    assert state["favorite_food"]["id"] == "bread"
    assert state["food_preferences"][0]["count"] == 3
    loaded = CabinGame(_world(), CabinOptions(), save, now=1005)
    assert loaded.snapshot(1005)["favorite_food"]["id"] == "bread"


def test_winter_onsen_adds_weather_benefit(tmp_path):
    stamp = datetime(2026, 1, 12, 14, tzinfo=ZoneInfo("Asia/Shanghai")).timestamp()
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=stamp)
    assert game.move("onsen", now=stamp)["ok"]
    assert game.snapshot(stamp)["season"] == "冬"
    assert "冬日汤屋" in game.snapshot(stamp)["environment"]["note"]
    started = game.interact("onsen_soak", "soak", now=stamp + 1)
    assert started["ok"]
    assert started["state"]["activity"]["stats"]["warmth"] >= 40


def test_corrupt_save_fields_fall_back_without_crashing_snapshot(tmp_path):
    save = tmp_path / "save.json"
    save.write_text(
        json.dumps({
            "room": "missing-room",
            "stats": {"satiety": "bad", "joy": None},
            "wallet": "not-a-number",
            "bag": {"bread": "bad", "water": 2},
            "last_tick": "broken",
            "last_allowance": "1970-01-01",
            "wants": {"play": "broken"},
            "autonomy": {"paused_until": "later", "next_decide_at": None},
            "activity": {"ends_at": "never", "stats": [], "wallet": "bad"},
            "layout": {"home": {"cat_bed": {"x": "far", "rotation": "sideways"}}},
            "custom_objects": {"home": "bad"},
            "food_preferences": {"bread": "many", "water": 2},
        }),
        encoding="utf-8",
    )
    game = CabinGame(_world(), CabinOptions(), save, now=1000)
    state = game.snapshot(1000)
    assert state["room"] == "home"
    assert state["activity"] is None
    assert state["wallet"] == 30
    assert state["bag"] == [{"id": "water", "name": "矿泉水", "count": 2, "kind": "drink"}]
    assert state["layout"]["cat_bed"]["rotation"] == 0
    assert state["custom_objects"] == []
    assert state["food_preferences"] == [{"id": "water", "name": "矿泉水", "count": 2}]


def test_daily_tasks_reward_money_tickets_and_stamp(tmp_path):
    stamp = datetime(2026, 11, 21, 14, tzinfo=ZoneInfo("Asia/Shanghai")).timestamp()
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=stamp)
    state = game.snapshot(stamp)
    assert len(state["daily"]["tasks"]) == 3
    wallet = state["wallet"]
    tickets = state["arcade"]["tickets"]
    expected_wallet = 0
    expected_tickets = 0
    for task in game.data["daily"]["tasks"]:
        task["progress"] = task["need"]
        expected_wallet += task["reward_wallet"]
        expected_tickets += task["reward_tickets"]
        assert game.claim_daily(task["id"], now=stamp)["ok"]
    claimed = game.snapshot(stamp)
    assert claimed["daily"]["claimed"] == 3
    assert claimed["wallet"] == wallet + expected_wallet
    assert claimed["arcade"]["tickets"] == tickets + expected_tickets
    assert claimed["daily_stamps"] == [claimed["daily"]["date"]]
    assert not game.claim_daily(game.data["daily"]["tasks"][0]["id"], now=stamp)["ok"]
    loaded = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=stamp + 1)
    assert loaded.snapshot(stamp + 1)["daily_stamps"] == [claimed["daily"]["date"]]
    status = game.command("今天的每日任务是什么", now=stamp)
    assert status["ok"]
    assert status["summary"]


def test_arcade_tickets_unlock_a_prize_for_the_cabin(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    assert game.move("arcade", now=1000)["ok"]
    game.data["tickets"] = 20
    redeemed = game.redeem_prize("paw_lamp", now=1001)
    assert redeemed["ok"]
    assert redeemed["state"]["arcade"]["tickets"] == 8
    assert redeemed["state"]["arcade"]["prizes"][0]["owned"] is True
    assert next(
        item for item in game.data["custom_objects"]["home"] if item["id"] == "prize_paw_lamp"
    )["name"] == "猫爪小夜灯"
    assert not game.redeem_prize("paw_lamp", now=1002)["ok"]


def test_cat_bond_pet_cooldown_and_daily_wish(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    game._ensure_daily(1000)
    game.data["daily"]["wish"] = {
        "id": "wish:pet:pet",
        "kind": "pet",
        "target": "pet",
        "title": "今天想被摸摸头",
        "need": 2,
        "progress": 0,
        "completed": False,
        "rewarded": False,
        "reward_bond": 3,
    }
    bond = game.snapshot(1000)["bond"]["value"]
    first = game.pet_cat(now=1001)
    assert first["ok"]
    assert first["state"]["bond"]["value"] == bond + 2
    assert first["state"]["mood_tags"]
    assert not game.pet_cat(now=1002)["ok"]
    second = game.pet_cat(now=1050)
    assert second["ok"]
    assert second["state"]["bond"]["value"] == bond + 7
    assert second["state"]["daily"]["wish"]["completed"] is True


def test_company_activity_completes_and_raises_bond(tmp_path):
    game = CabinGame(_world(), CabinOptions(), tmp_path / "save.json", now=1000)
    bond = game.snapshot(1000)["bond"]["value"]
    started = game.company(now=1001)
    assert started["ok"]
    assert started["state"]["activity"]["kind"] == "company"
    completed = game.snapshot(1010)
    assert completed["activity"] is None
    assert completed["bond"]["value"] >= bond + 3
    assert completed["bond_events"]
