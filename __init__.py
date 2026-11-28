"""N.E.K.O plugin entry for the HTML cabin world."""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from plugin.sdk.plugin import (
    Err,
    NekoPluginBase,
    Ok,
    SdkError,
    lifecycle,
    llm_tool,
    neko_plugin,
    plugin_entry,
    ui,
)

from .core.game import CabinOptions, CabinSessionStore, session_key


def _config_int(section: dict[str, Any], key: str, default: int, minimum: int = 0) -> int:
    try:
        return max(minimum, int(section.get(key, default)))
    except (TypeError, ValueError):
        return default


def _config_float(section: dict[str, Any], key: str, default: float, minimum: float) -> float:
    try:
        return max(minimum, float(section.get(key, default)))
    except (TypeError, ValueError):
        return default


def _config_bool(section: dict[str, Any], key: str, default: bool) -> bool:
    value = section.get(key, default)
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {"true", "1", "yes", "on"}:
            return True
        if normalized in {"false", "0", "no", "off"}:
            return False
    return default


@neko_plugin
class NekoCabinWorldPlugin(NekoPluginBase):
    """猫娘小屋世界：HTML 场景 + Python 状态机。"""

    def __init__(self, ctx: Any) -> None:
        super().__init__(ctx)
        self.logger = self.enable_file_logging(log_level="INFO")
        self.store: CabinSessionStore | None = None
        self._autonomy_stop = threading.Event()
        self._autonomy_thread: threading.Thread | None = None
        self._autonomy_interval = 30.0

    @lifecycle(id="startup")
    async def startup(self, **_) -> Any:
        try:
            if (self.config_dir / "static").exists():
                self.register_static_ui(
                    "static",
                    index_file="index.html",
                    cache_control="no-cache, no-store, must-revalidate",
                )
            config_path = Path(self.config_dir) / "data" / "config" / "game.json"
            try:
                section = json.loads(config_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                section = {}
            options = CabinOptions(
                daily_allowance=_config_int(section, "daily_allowance", 20),
                wallet_cap=_config_int(section, "wallet_cap", 160, 30),
                bag_slots=_config_int(section, "bag_slots", 12, 1),
                autonomy_enabled=_config_bool(section, "autonomy_enabled", True),
                autonomy_interval_s=_config_float(
                    section, "autonomy_interval_s", 30.0, 5.0
                ),
            )
            world_path = Path(self.config_dir) / "static" / "world.json"
            world = json.loads(world_path.read_text(encoding="utf-8"))
            save_dir = Path(self.data_path("saves"))
            self.store = CabinSessionStore(world, save_dir, options)
            self._autonomy_interval = max(5.0, options.autonomy_interval_s)
            self._autonomy_stop = threading.Event()
            self._autonomy_thread = threading.Thread(
                target=self._autonomy_loop,
                daemon=True,
                name="neko-cabin-autonomy",
            )
            self._autonomy_thread.start()
            return Ok({
                "status": "ready",
                "rooms": len(world.get("rooms", [])),
                "products": len(world.get("products", [])),
            })
        except Exception as exc:
            self.logger.exception("cabin startup failed")
            return Err(SdkError(f"猫娘小屋启动失败: {exc}"))

    @lifecycle(id="shutdown")
    async def shutdown(self, **_) -> Any:
        self._autonomy_stop.set()
        if self._autonomy_thread and self._autonomy_thread.is_alive():
            self._autonomy_thread.join(timeout=5.0)
        return Ok({"status": "shutdown"})

    def _autonomy_loop(self) -> None:
        while not self._autonomy_stop.wait(self._autonomy_interval):
            if not self.store:
                continue
            try:
                self.store.tick_all()
            except Exception as exc:  # noqa: BLE001 - background boundary
                self.logger.warning("cabin autonomy tick failed: %s", exc)

    def _game(self, ctx: dict[str, Any] | None) -> Any:
        if not self.store:
            raise SdkError("猫娘小屋还没准备好")
        return self.store.get(session_key(ctx))

    @ui.context(id="dashboard")
    async def context_dashboard(self, _ctx: dict[str, Any] | None = None) -> dict:
        try:
            return self._game(_ctx).snapshot()
        except (SdkError, OSError, KeyError, TypeError, ValueError):
            return {"room": "home", "stats": [], "bag": [], "log": []}

    @plugin_entry(
        id="get_cabin_state",
        name="获取小屋状态",
        description="读取当前用户的猫娘小屋状态，供 HTML 面板轮询。",
        input_schema={"type": "object", "properties": {}},
        metadata={"agent_hidden": True},
    )
    async def entry_get_state(self, _ctx: dict[str, Any] | None = None,
                              **_) -> Any:
        try:
            return Ok(self._game(_ctx).snapshot())
        except (SdkError, OSError, KeyError, TypeError, ValueError) as exc:
            return Err(SdkError(str(exc)))

    def _dispatch(self, game: Any, action: str, args: dict[str, Any]) -> dict[str, Any]:
        action = str(action or "").strip()
        if action == "move":
            return game.travel_start(str(args.get("room") or ""))
        if action == "travel_start":
            return game.travel_start(str(args.get("room") or ""))
        if action == "travel_go":
            return game.travel_go(str(args.get("room") or ""))
        if action == "travel_cancel":
            return game.travel_cancel()
        if action == "use":
            return game.interact(
                str(args.get("object") or ""),
                str(args.get("use") or ""),
            )
        if action == "buy":
            return game.buy(str(args.get("product") or ""))
        if action == "order":
            return game.order(str(args.get("product") or ""))
        if action == "eat_meal":
            return game.eat_meal()
        if action == "board_start":
            return game.board_start(str(args.get("game") or "gomoku"))
        if action == "board_move":
            return game.board_move(str(args.get("move") or ""))
        if action == "board_quit":
            return game.board_quit()
        if action == "save_layout":
            return game.save_layout(
                str(args.get("object") or ""),
                float(args.get("x", 0) or 0),
                float(args.get("y", 0) or 0),
                int(args.get("rotation", 0) or 0),
                float(args.get("elevation", 0) or 0),
                str(args.get("room") or "") or None,
            )
        if action == "reset_layout":
            return game.reset_layout(str(args.get("room") or "") or None)
        if action == "sync_house_position":
            return game.sync_house_position(
                str(args.get("room") or ""),
                float(args.get("x", 0) or 0),
                float(args.get("y", 0) or 0),
            )
        if action == "create_furniture":
            return game.create_furniture(
                str(args.get("name") or ""),
                str(args.get("icon") or "✦"),
                str(args.get("use_label") or "把玩"),
                str(args.get("stat") or "joy"),
                int(args.get("amount", 4) or 4),
            )
        if action == "remove_furniture":
            return game.remove_furniture(str(args.get("object") or ""))
        if action == "set_autonomy":
            return game.set_autonomy(bool(args.get("value", False)))
        if action == "mini_start":
            return game.mini_start(str(args.get("game") or "memory"))
        if action == "mini_flip":
            return game.mini_flip(int(args.get("index", -1)))
        if action == "mini_reveal":
            return game.mini_reveal(int(args.get("index", -1)))
        if action == "mini_quit":
            return game.mini_quit()
        if action == "claim_daily":
            return game.claim_daily(str(args.get("task") or ""))
        if action == "redeem_prize":
            return game.redeem_prize(str(args.get("prize") or ""))
        if action == "pet_cat":
            return game.pet_cat()
        if action == "company":
            return game.company()
        if action == "eat":
            return game.eat(str(args.get("product") or ""))
        if action == "stop":
            return game.stop()
        if action == "command":
            return game.command(str(args.get("input") or ""))
        return {"ok": False, "error": "没有这个动作"}

    @plugin_entry(
        id="cabin_action",
        name="小屋操作",
        description="HTML 面板操作猫娘小屋：移动、使用家具、购买、吃东西或停止当前活动。",
        input_schema={
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": [
                        "move", "travel_start", "travel_go", "travel_cancel",
                        "use", "buy", "order", "eat_meal", "eat", "stop",
                        "board_start", "board_move", "board_quit",
                        "mini_start", "mini_flip", "mini_reveal", "mini_quit",
                        "claim_daily", "redeem_prize", "pet_cat", "company",
                        "save_layout", "reset_layout",
                        "sync_house_position",
                        "create_furniture", "remove_furniture",
                        "set_autonomy", "command",
                    ],
                },
                "room": {"type": "string"},
                "object": {"type": "string"},
                "use": {"type": "string"},
                "product": {"type": "string"},
                "input": {"type": "string"},
                "value": {"type": "boolean"},
                "game": {"type": "string"},
                "move": {"type": "string"},
                "index": {"type": "integer"},
                "task": {"type": "string"},
                "prize": {"type": "string"},
                "x": {"type": "number"},
                "y": {"type": "number"},
                "rotation": {"type": "integer"},
                "elevation": {"type": "number"},
                "name": {"type": "string"},
                "icon": {"type": "string"},
                "use_label": {"type": "string"},
                "stat": {"type": "string"},
                "amount": {"type": "integer"},
            },
            "required": ["action"],
        },
        metadata={"agent_hidden": True},
    )
    async def entry_action(self, action: str = "", _ctx: dict[str, Any] | None = None,
                           **kwargs: Any) -> Any:
        try:
            result = self._dispatch(self._game(_ctx), action, kwargs)
            return Ok(result)
        except (SdkError, OSError, KeyError, TypeError, ValueError) as exc:
            self.logger.warning("cabin action failed: %s", exc)
            return Err(SdkError("小屋操作失败"))

    @plugin_entry(
        id="cabin_chat",
        name="和猫娘聊小屋",
        description="用户用自然语言叫猫娘生活、玩耍、查询或领取每日目标，并兑换电玩奖票奖品。",
        input_schema={
            "type": "object",
            "properties": {"input": {"type": "string"}},
            "required": ["input"],
        },
        llm_result_fields=["summary"],
    )
    async def entry_chat(self, input: str = "", _ctx: dict[str, Any] | None = None,
                         **_) -> Any:
        try:
            result = self._game(_ctx).command(input)
            return Ok(result)
        except (SdkError, OSError, KeyError, TypeError, ValueError) as exc:
            self.logger.warning("cabin chat failed: %s", exc)
            return Err(SdkError("小屋指令执行失败"))

    @llm_tool(
        name="cabin_world",
        description=(
            "让猫娘在自己的 HTML 小屋世界里行动。用户提到回家、逛房间、家具互动、"
            "餐厅吃饭、电玩小游戏、下棋、摸头贴贴、每日目标、奖票奖品或停止当前活动时调用。"
            "一次只做一件事；结果必须以工具回执为准。"
        ),
        parameters={
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": [
                        "move", "travel_start", "travel_go", "travel_cancel",
                        "use", "buy", "order", "eat_meal", "eat", "stop",
                        "board_start", "board_move", "board_quit",
                        "mini_start", "mini_flip", "mini_reveal", "mini_quit",
                        "claim_daily", "redeem_prize", "pet_cat", "company",
                        "save_layout", "reset_layout",
                        "sync_house_position",
                        "create_furniture", "remove_furniture",
                        "set_autonomy", "command",
                    ],
                },
                "room": {
                    "type": "string",
                    "enum": [
                        "home", "living", "bedroom", "kitchen", "bathroom",
                        "balcony", "park", "shop", "onsen", "arcade", "restaurant",
                    ],
                },
                "object": {"type": "string"},
                "use": {"type": "string"},
                "product": {"type": "string"},
                "input": {"type": "string"},
                "value": {"type": "boolean"},
                "game": {"type": "string"},
                "move": {"type": "string"},
                "index": {"type": "integer"},
                "task": {"type": "string"},
                "prize": {"type": "string"},
                "x": {"type": "number"},
                "y": {"type": "number"},
                "rotation": {"type": "integer"},
                "elevation": {"type": "number"},
                "name": {"type": "string"},
                "icon": {"type": "string"},
                "use_label": {"type": "string"},
                "stat": {"type": "string"},
                "amount": {"type": "integer"},
            },
            "required": ["action"],
        },
    )
    async def tool_cabin_world(
        self,
        action: str,
        room: str = "",
        object: str = "",
        use: str = "",
        product: str = "",
        input: str = "",
        value: bool = False,
        game: str = "",
        move: str = "",
        index: int = -1,
        task: str = "",
        prize: str = "",
        x: float = 0,
        y: float = 0,
        rotation: int = 0,
        elevation: float = 0,
        name: str = "",
        icon: str = "",
        use_label: str = "",
        stat: str = "",
        amount: int = 4,
        _ctx: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if not self.store:
            return {"ok": False, "error": "猫娘小屋还没准备好"}
        args = {
            "room": room,
            "object": object,
            "use": use,
            "product": product,
            "input": input,
            "value": value,
            "game": game,
            "move": move,
            "index": index,
            "task": task,
            "prize": prize,
            "x": x,
            "y": y,
            "rotation": rotation,
            "elevation": elevation,
            "name": name,
            "icon": icon,
            "use_label": use_label,
            "stat": stat,
            "amount": amount,
        }
        result = self._dispatch(self._game(_ctx), action, args)
        result.setdefault("state", self._game(_ctx).snapshot())
        return result
