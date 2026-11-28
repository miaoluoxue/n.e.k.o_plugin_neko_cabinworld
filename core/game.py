"""Pure gameplay state for the N.E.K.O cabin world."""

from __future__ import annotations

import hashlib
import json
import os
import random
import re
import threading
import time
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from functools import wraps
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from .adapters import ReservedVisitorAdapter, SingleResidentAdapter
from .boardgame import BOARDS

STAT_KEYS = ("satiety", "hydration", "joy", "energy", "calm", "warmth")
TABLETOP_IDS = frozenset(
    {
        "microwave",
        "rice_cooker",
        "electric_kettle",
        "air_fryer",
        "coffee_machine",
        "hair_dryer",
        "table_lamp",
    }
)
LOCAL_TZ = ZoneInfo("Asia/Shanghai")
STAT_LABELS = {
    "satiety": "饱腹",
    "hydration": "水分",
    "joy": "开心",
    "energy": "精力",
    "calm": "平静",
    "warmth": "温暖",
}
SEASON_WEATHER = {
    "春": (("晴天", "☀"), ("多云", "☁"), ("小雨", "☂"), ("微风", "♧")),
    "夏": (("晴天", "☀"), ("多云", "☁"), ("阵雨", "☂"), ("微风", "♧")),
    "秋": (("晴天", "☀"), ("多云", "☁"), ("小雨", "☂"), ("凉风", "♧")),
    "冬": (("晴天", "☀"), ("多云", "☁"), ("小雪", "❄"), ("寒风", "♧")),
}
DAILY_TASK_POOL = (
    {
        "kind": "visit",
        "target": "park",
        "title": "去公园慢慢走一圈",
        "reward_wallet": 6,
        "reward_tickets": 1,
    },
    {
        "kind": "visit",
        "target": "onsen",
        "title": "去汤屋放松一下",
        "reward_wallet": 6,
        "reward_tickets": 1,
    },
    {
        "kind": "visit",
        "target": "arcade",
        "title": "去电玩城看看新机台",
        "reward_wallet": 6,
        "reward_tickets": 1,
    },
    {
        "kind": "use",
        "target": "fish",
        "title": "在栈桥钓一次鱼",
        "reward_wallet": 8,
        "reward_tickets": 2,
    },
    {
        "kind": "use",
        "target": "kite",
        "title": "在草坪放一次风筝",
        "reward_wallet": 8,
        "reward_tickets": 2,
    },
    {
        "kind": "use",
        "target": "feed",
        "title": "给鱼缸里的小鱼喂食",
        "reward_wallet": 5,
        "reward_tickets": 1,
    },
    {
        "kind": "use",
        "target": "photo",
        "title": "在电玩城拍一张猫耳合影",
        "reward_wallet": 7,
        "reward_tickets": 2,
    },
    {
        "kind": "meal",
        "target": "restaurant",
        "title": "在餐厅坐下来吃一顿热饭",
        "reward_wallet": 10,
        "reward_tickets": 2,
    },
    {
        "kind": "arcade",
        "target": "any",
        "title": "完成一局棋或电玩小游戏",
        "reward_wallet": 8,
        "reward_tickets": 3,
    },
    {
        "kind": "pet",
        "target": "pet",
        "title": "摸摸猫娘的头",
        "reward_wallet": 5,
        "reward_tickets": 1,
    },
)
DAILY_WISH_POOL = (
    {
        "kind": "pet",
        "target": "pet",
        "title": "今天想被摸摸头",
        "need": 3,
        "reward_bond": 3,
    },
    {
        "kind": "company",
        "target": "company",
        "title": "想和主人贴在一起发会儿呆",
        "need": 1,
        "reward_bond": 4,
    },
    {
        "kind": "meal",
        "target": "restaurant",
        "title": "想和主人认真吃一顿热饭",
        "need": 1,
        "reward_bond": 3,
    },
    {
        "kind": "use",
        "target": "photo",
        "title": "想拍一张猫耳合影",
        "need": 1,
        "reward_bond": 4,
    },
    {
        "kind": "visit",
        "target": "onsen",
        "title": "想去汤屋暖一暖",
        "need": 1,
        "reward_bond": 2,
    },
    {
        "kind": "use",
        "target": "sunlight",
        "title": "想和主人晒一会儿太阳",
        "need": 1,
        "reward_bond": 3,
    },
)
ARCADE_PRIZES = (
    {
        "id": "paw_lamp",
        "name": "猫爪小夜灯",
        "icon": "✦",
        "cost": 12,
        "use_label": "打开夜灯",
        "stats": {"calm": 7, "warmth": 4},
    },
    {
        "id": "star_cushion",
        "name": "星星软垫",
        "icon": "★",
        "cost": 20,
        "use_label": "抱着软垫",
        "stats": {"calm": 6, "joy": 6},
    },
    {
        "id": "music_box",
        "name": "发条音乐盒",
        "icon": "♫",
        "cost": 32,
        "use_label": "听一小段旋律",
        "stats": {"joy": 9, "calm": 5},
    },
)


def _clamp(value: float) -> int:
    return max(0, min(100, round(value)))


def _safe_float(value: Any, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _safe_int(value: Any, default: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _synchronized(method):
    @wraps(method)
    def wrapper(self, *args, **kwargs):
        with self._lock:
            return method(self, *args, **kwargs)

    return wrapper


def session_key(ctx: dict[str, Any] | None) -> str:
    ctx = ctx if isinstance(ctx, dict) else {}
    user = (
        ctx.get("user_id")
        or ctx.get("sender_id")
        or ctx.get("qq")
        or ctx.get("uid")
        or ctx.get("session_id")
        or ctx.get("conversation_id")
        or ctx.get("actor")
        or "default"
    )
    channel = ctx.get("channel") or ctx.get("platform") or "panel"
    return f"{channel}:{user}"


def safe_session_file(save_dir: Path, key: str) -> Path:
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:20]
    return save_dir / f"{digest}.json"


@dataclass
class CabinOptions:
    daily_allowance: int = 20
    wallet_cap: int = 160
    bag_slots: int = 12
    autonomy_enabled: bool = True
    autonomy_interval_s: float = 30.0


class CabinGame:
    """One user's cabin simulation.

    Rules stay outside the Canvas renderer. The frontend only renders the state and asks for
    actions through the plugin entries.
    """

    def __init__(
        self,
        world: dict[str, Any],
        options: CabinOptions,
        save_path: Path | None = None,
        *,
        now: float | None = None,
    ) -> None:
        self.world = world
        self.options = options
        self.save_path = save_path
        self._lock = threading.RLock()
        self.now = now or time.time()
        self.data = self._default_state()
        if save_path:
            self._load()
        self._advance(self.now)

    def _default_state(self) -> dict[str, Any]:
        return {
            "room": "home",
            "stats": {
                "satiety": 76,
                "hydration": 72,
                "joy": 68,
                "energy": 82,
                "calm": 70,
                "warmth": 48,
            },
            "wallet": 30,
            "bag": {},
            "last_allowance": "",
            "last_tick": self.now,
            "position": {"room": "home", "x": 480.0, "y": 450.0},
            "journey": None,
            "activity": None,
            "log": [],
            "wants": {
                "rest": 20,
                "play": 35,
                "explore": 30,
                "social": 20,
            },
            "autonomy": {
                "enabled": self.options.autonomy_enabled,
                "paused_until": 0.0,
                "next_decide_at": self.now + 8.0,
                "last_thought": "",
            },
            "intent": None,
            "diary": [],
            "keepsakes": [],
            "served_dish": None,
            "food_preferences": {},
            "favorite_food": "",
            "bond": 12,
            "pet_cooldown_until": 0.0,
            "company_cooldown_until": 0.0,
            "bond_events": [],
            "daily": {"date": "", "tasks": [], "stamp_awarded": False},
            "tickets": 0,
            "owned_prizes": [],
            "daily_stamps": [],
            "board_game": None,
            "layout": {},
            "custom_objects": {},
            "object_states": {},
            "mini_game": None,
        }

    def _load(self) -> None:
        assert self.save_path
        try:
            raw = json.loads(self.save_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return
        if not isinstance(raw, dict):
            return
        stats = raw.get("stats") if isinstance(raw.get("stats"), dict) else {}
        bag = raw.get("bag") if isinstance(raw.get("bag"), dict) else {}
        log = raw.get("log") if isinstance(raw.get("log"), list) else []
        diary = raw.get("diary") if isinstance(raw.get("diary"), list) else []
        keepsakes = raw.get("keepsakes") if isinstance(raw.get("keepsakes"), list) else []
        raw_wants = raw.get("wants") if isinstance(raw.get("wants"), dict) else {}
        raw_autonomy = (
            raw.get("autonomy") if isinstance(raw.get("autonomy"), dict) else {}
        )
        raw_activity = raw.get("activity")
        activity = None
        if isinstance(raw_activity, dict):
            started = _safe_float(raw_activity.get("started_at"), self.now)
            ends = _safe_float(raw_activity.get("ends_at"), 0)
            if ends > 0:
                activity = {
                    **raw_activity,
                    "started_at": started,
                    "ends_at": max(started + 0.01, ends),
                    "stats": (
                        raw_activity["stats"]
                        if isinstance(raw_activity.get("stats"), dict)
                        else {}
                    ),
                    "wallet": _safe_int(raw_activity.get("wallet"), 0),
                }
        layout: dict[str, dict[str, dict[str, Any]]] = {}
        if isinstance(raw.get("layout"), dict):
            for room_id, entries in raw["layout"].items():
                if not isinstance(room_id, str) or not isinstance(entries, dict):
                    continue
                clean_entries = {}
                for object_id, position in entries.items():
                    if not isinstance(object_id, str) or not isinstance(position, dict):
                        continue
                    elevation = max(
                        0.0,
                        min(1.4, _safe_float(position.get("elevation"), 0)),
                    )
                    if object_id not in TABLETOP_IDS:
                        elevation = 0.0
                    clean_entries[object_id] = {
                        "x": _safe_float(position.get("x"), 480),
                        "y": _safe_float(position.get("y"), 300),
                        "rotation": _safe_int(position.get("rotation"), 0) % 4,
                        "elevation": elevation,
                    }
                layout[room_id] = clean_entries
        custom_objects: dict[str, list[dict[str, Any]]] = {}
        if isinstance(raw.get("custom_objects"), dict):
            for room_id, entries in raw["custom_objects"].items():
                if isinstance(room_id, str) and isinstance(entries, list):
                    custom_objects[room_id] = [
                        entry for entry in entries if isinstance(entry, dict)
                    ]
        raw_preferences = (
            raw.get("food_preferences")
            if isinstance(raw.get("food_preferences"), dict)
            else {}
        )
        self.data.update({
            "room": str(raw.get("room") or "home"),
            "stats": {
                key: _clamp(_safe_float(stats.get(key), self.data["stats"][key]))
                for key in STAT_KEYS
            },
            "wallet": max(0, _safe_int(raw.get("wallet"), 30)),
            "bag": {
                str(k): max(0, _safe_int(v, 0))
                for k, v in bag.items()
                if isinstance(k, str) and _safe_int(v, 0) > 0
            },
            "last_allowance": str(raw.get("last_allowance") or ""),
            "last_tick": _safe_float(raw.get("last_tick"), self.now),
            "position": (
                {
                    "room": str(raw["position"].get("room") or "home"),
                    "x": _safe_float(raw["position"].get("x"), 480),
                    "y": _safe_float(raw["position"].get("y"), 450),
                }
                if isinstance(raw.get("position"), dict)
                else {"room": str(raw.get("room") or "home"), "x": 480.0, "y": 450.0}
            ),
            "journey": raw.get("journey") if isinstance(raw.get("journey"), dict) else None,
            "activity": activity,
            "log": [item for item in log if isinstance(item, dict)][:24],
            "wants": {
                key: _clamp(_safe_float(raw_wants.get(key), self.data["wants"][key]))
                for key in self.data["wants"]
            },
            "autonomy": {
                **self.data["autonomy"],
                "enabled": (
                    raw_autonomy.get("enabled")
                    if isinstance(raw_autonomy.get("enabled"), bool)
                    else self.data["autonomy"]["enabled"]
                ),
                "paused_until": _safe_float(raw_autonomy.get("paused_until"), 0),
                "next_decide_at": _safe_float(raw_autonomy.get("next_decide_at"), 0),
                "last_thought": str(raw_autonomy.get("last_thought") or ""),
                "last_tick": _safe_float(raw_autonomy.get("last_tick"), 0),
            },
            "intent": raw.get("intent") if isinstance(raw.get("intent"), dict) else None,
            "diary": [item for item in diary if isinstance(item, dict)][:30],
            "keepsakes": [item for item in keepsakes if isinstance(item, dict)][:30],
            "served_dish": str(raw.get("served_dish") or "") or None,
            "food_preferences": (
                {
                    str(key): max(0, _safe_int(value, 0))
                    for key, value in raw_preferences.items()
                    if isinstance(key, str) and _safe_int(value, 0) > 0
                }
            ),
            "favorite_food": str(raw.get("favorite_food") or ""),
            "bond": max(0, min(100, _safe_int(raw.get("bond"), 12))),
            "pet_cooldown_until": _safe_float(raw.get("pet_cooldown_until"), 0),
            "company_cooldown_until": _safe_float(
                raw.get("company_cooldown_until"), 0
            ),
            "bond_events": [
                item
                for item in (
                    raw.get("bond_events")
                    if isinstance(raw.get("bond_events"), list)
                    else []
                )
                if isinstance(item, dict)
            ][:40],
            "daily": raw.get("daily") if isinstance(raw.get("daily"), dict) else {
                "date": "",
                "tasks": [],
                "stamp_awarded": False,
            },
            "tickets": max(0, _safe_int(raw.get("tickets"), 0)),
            "owned_prizes": [
                str(item)
                for item in (
                    raw.get("owned_prizes")
                    if isinstance(raw.get("owned_prizes"), list)
                    else []
                )
                if isinstance(item, str)
            ],
            "daily_stamps": [
                str(item)
                for item in (
                    raw.get("daily_stamps")
                    if isinstance(raw.get("daily_stamps"), list)
                    else []
                )
                if isinstance(item, str)
            ][:120],
            "board_game": raw.get("board_game") if isinstance(raw.get("board_game"), dict) else None,
            "layout": layout,
            "custom_objects": custom_objects,
            "object_states": (
                {
                    str(object_id): dict(value)
                    for object_id, value in raw["object_states"].items()
                    if isinstance(object_id, str) and isinstance(value, dict)
                }
                if isinstance(raw.get("object_states"), dict)
                else {}
            ),
            "mini_game": raw.get("mini_game") if isinstance(raw.get("mini_game"), dict) else None,
        })
        if self.room() is None:
            self.data["room"] = "home"

    def _save(self) -> None:
        if not self.save_path:
            return
        self.save_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.save_path.with_suffix(".json.tmp")
        temporary.write_text(
            json.dumps(self.data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(temporary, self.save_path)

    def rooms(self) -> list[dict[str, Any]]:
        rooms = self.world.get("rooms")
        return rooms if isinstance(rooms, list) else []

    def room(self, room_id: str | None = None) -> dict[str, Any] | None:
        wanted = room_id or str(self.data["room"])
        return next((room for room in self.rooms() if room.get("id") == wanted), None)

    def objects(self, room_id: str | None = None) -> list[dict[str, Any]]:
        room = self.room(room_id)
        objects = room.get("objects") if room else None
        return objects if isinstance(objects, list) else []

    def products(self) -> list[dict[str, Any]]:
        products = self.world.get("products")
        return products if isinstance(products, list) else []

    def _product(self, product_id: str) -> dict[str, Any] | None:
        return next(
            (item for item in self.products() if item.get("id") == product_id),
            None,
        )

    def _object(self, object_id: str) -> dict[str, Any] | None:
        return self._object_in_room(str(self.data["room"]), object_id)

    def _object_in_room(
        self, room_id: str, object_id: str
    ) -> dict[str, Any] | None:
        return next(
            (
                item
                for item in (
                    self.objects(room_id)
                    + list(self.data["custom_objects"].get(room_id, []))
                )
                if item.get("id") == object_id
            ),
            None,
        )

    def _apply_stats(self, changes: dict[str, Any]) -> None:
        for key, delta in changes.items():
            if key in STAT_KEYS:
                self.data["stats"][key] = _clamp(
                    float(self.data["stats"][key]) + float(delta)
                )

    def _apply_wallet(self, delta: int) -> None:
        if not delta:
            return
        self.data["wallet"] = max(
            0,
            min(
                max(0, int(self.options.wallet_cap)),
                int(self.data["wallet"]) + int(delta),
            ),
        )

    def _environment(self, now: float) -> dict[str, Any]:
        local_now = datetime.fromtimestamp(now, tz=LOCAL_TZ)
        month = local_now.month
        season = (
            "春" if month in (3, 4, 5)
            else "夏" if month in (6, 7, 8)
            else "秋" if month in (9, 10, 11)
            else "冬"
        )
        choices = SEASON_WEATHER[season]
        weather_name, weather_icon = choices[
            (local_now.date().toordinal() + local_now.hour // 4) % len(choices)
        ]
        if 5 <= local_now.hour < 9:
            day_phase = "清晨"
        elif 9 <= local_now.hour < 17:
            day_phase = "白天"
        elif 17 <= local_now.hour < 20:
            day_phase = "傍晚"
        else:
            day_phase = "夜晚"
        room = self.room() or {}
        outdoor = room.get("theme") == "park"
        indoor = str(room.get("context") or "") == "house"
        notes: list[str] = []
        if outdoor and weather_name in {"小雨", "阵雨", "小雪", "寒风"}:
            notes.append("户外天气拖慢了脚步，也让人没那么想久留")
        elif outdoor and weather_name in {"晴天", "多云"}:
            notes.append("户外天气正好，适合慢慢逛")
        if season == "冬" and room.get("theme") == "onsen":
            notes.append("冬日汤屋更能留住暖意")
        if indoor and day_phase == "夜晚":
            notes.append("住宅统一亮起了暖色小灯")
        window_light = {
            "清晨": 0.72,
            "白天": 0.96,
            "傍晚": 0.58,
            "夜晚": 0.16,
        }[day_phase]
        if weather_name in {"小雨", "阵雨", "小雪"}:
            window_light = max(0.1, window_light - 0.18)
        return {
            "season": season,
            "weather": weather_name,
            "icon": weather_icon,
            "day_phase": day_phase,
            "outdoor": outdoor,
            "indoor": indoor,
            "lighting": {
                "window": round(window_light, 2),
                "lamp": 0.82 if day_phase in {"傍晚", "夜晚"} and indoor else 0.0,
                "tone": "warm" if day_phase in {"傍晚", "夜晚"} else "daylight",
            },
            "note": "；".join(notes) or "屋里的温度刚刚好",
        }

    def _interaction_environment(
        self,
        stats: dict[str, Any],
        duration: float,
        use_id: str,
        now: float,
    ) -> tuple[dict[str, Any], float, str]:
        env = self._environment(now)
        adjusted = dict(stats)
        weather = str(env["weather"])
        room = self.room() or {}
        if env["outdoor"] and weather in {"小雨", "阵雨", "小雪", "寒风"}:
            duration += 1.5
            adjusted["joy"] = float(adjusted.get("joy", 0)) - 2
        if use_id == "kite" and weather not in {"晴天", "多云", "微风", "凉风"}:
            adjusted["joy"] = float(adjusted.get("joy", 0)) - 5
            env["note"] = "风不够稳，风筝很难飞起来"
        if room.get("theme") == "onsen" and env["season"] == "冬":
            adjusted["warmth"] = float(adjusted.get("warmth", 0)) + 5
        return adjusted, duration, str(env["note"])

    def _daily_special(self, now: float) -> dict[str, Any] | None:
        products = [
            item
            for item in self.products()
            if item.get("shelf") != "restaurant" and int(item.get("price", 0) or 0) > 1
        ]
        if not products:
            return None
        day = datetime.fromtimestamp(now, tz=LOCAL_TZ).date().toordinal()
        product = products[day % len(products)]
        original = max(0, int(product.get("price", 0)))
        sale = max(1, int(round(original * 0.8)))
        return {
            "id": product.get("id"),
            "name": product.get("name"),
            "original_price": original,
            "price": sale,
        }

    def _price(self, product: dict[str, Any], now: float) -> int:
        special = self._daily_special(now)
        if special and special.get("id") == product.get("id"):
            return int(special["price"])
        return max(0, int(product.get("price", 0)))

    def _remember_food(self, product_id: str) -> int:
        if not product_id or not self._product(product_id):
            return 0
        preferences = self.data.setdefault("food_preferences", {})
        count = int(preferences.get(product_id, 0)) + 1
        preferences[product_id] = count
        if count >= 3:
            self.data["favorite_food"] = product_id
        return 4 if count >= 3 else 2 if count == 2 else 0

    def _ensure_daily(self, now: float) -> None:
        today = datetime.fromtimestamp(now, tz=LOCAL_TZ).date().isoformat()
        daily = self.data.get("daily")
        if (
            isinstance(daily, dict)
            and daily.get("date") == today
            and isinstance(daily.get("tasks"), list)
            and len(daily["tasks"]) == 3
            and isinstance(daily.get("wish"), dict)
        ):
            return
        rng = random.Random(f"daily:{today}")
        templates = list(DAILY_TASK_POOL)
        rng.shuffle(templates)
        tasks = []
        for template in templates[:3]:
            tasks.append({
                **template,
                "id": f"{template['kind']}:{template['target']}",
                "progress": 0,
                "need": 1,
                "claimed": False,
            })
        wish_template = dict(DAILY_WISH_POOL[rng.randrange(len(DAILY_WISH_POOL))])
        wish = {
            **wish_template,
            "id": f"wish:{wish_template['kind']}:{wish_template['target']}",
            "progress": 0,
            "completed": False,
            "rewarded": False,
        }
        self.data["daily"] = {
            "date": today,
            "tasks": tasks,
            "wish": wish,
            "stamp_awarded": False,
        }
        self._save()

    def _progress_daily(self, kind: str, target: str, now: float) -> None:
        self._ensure_daily(now)
        for task in self.data["daily"]["tasks"]:
            if task.get("claimed") or task.get("kind") != kind:
                continue
            wanted = str(task.get("target") or "")
            if wanted not in {"", "any", target}:
                continue
            task["progress"] = min(
                int(task.get("need", 1) or 1),
                int(task.get("progress", 0) or 0) + 1,
            )

    def _add_bond(self, amount: int, now: float, reason: str) -> None:
        if not amount:
            return
        previous = int(self.data.get("bond", 0))
        self.data["bond"] = max(0, min(100, previous + int(amount)))
        if self.data["bond"] == previous:
            return
        local = datetime.fromtimestamp(now, tz=LOCAL_TZ)
        self.data["bond_events"].insert(0, {
            "text": reason,
            "amount": int(amount),
            "date": local.date().isoformat(),
            "time": local.strftime("%H:%M"),
        })
        self.data["bond_events"] = self.data["bond_events"][:40]

    def _progress_wish(self, kind: str, target: str, now: float) -> None:
        self._ensure_daily(now)
        wish = self.data["daily"].get("wish")
        if not isinstance(wish, dict) or wish.get("rewarded"):
            return
        if wish.get("kind") != kind:
            return
        wanted = str(wish.get("target") or "")
        if wanted not in {"", "any", target}:
            return
        need = max(1, int(wish.get("need", 1) or 1))
        wish["progress"] = min(need, int(wish.get("progress", 0) or 0) + 1)
        wish["completed"] = wish["progress"] >= need
        if wish["completed"]:
            wish["rewarded"] = True
            self._add_bond(
                max(0, int(wish.get("reward_bond", 0) or 0)),
                now,
                f"实现了心愿：{wish.get('title', '今天的小愿望')}",
            )
            self._append_log(f"猫娘的心愿实现了：{wish.get('title')}", now)

    def _bond_info(self) -> dict[str, Any]:
        value = max(0, min(100, int(self.data.get("bond", 0))))
        levels = (
            (20, "初见", "开始记住彼此的节奏"),
            (40, "熟悉", "会主动凑过来分享小事"),
            (65, "亲近", "开始自然地依赖和撒娇"),
            (85, "黏人搭档", "一个眼神就知道对方在想什么"),
            (101, "心意相通", "把彼此放进了每天的生活里"),
        )
        for ceiling, label, note in levels:
            if value < ceiling:
                return {"value": value, "level": label, "note": note}
        return {"value": value, "level": "心意相通", "note": "把彼此放进了每天的生活里"}

    def _mood_tags(self) -> list[str]:
        tags = []
        stats = self.data["stats"]
        if int(self.data.get("bond", 0)) >= 65:
            tags.append("很黏你")
        if stats["joy"] >= 75:
            tags.append("尾巴轻快")
        if stats["energy"] <= 25:
            tags.append("困困")
        if stats["calm"] <= 30:
            tags.append("有点炸毛")
        if stats["warmth"] <= 30:
            tags.append("想取暖")
        wish = self.data.get("daily", {}).get("wish")
        if isinstance(wish, dict) and wish.get("rewarded"):
            tags.append("心愿满足")
        return tags[:4] or ["正在发呆"]

    def _public_daily(self) -> dict[str, Any]:
        daily = self.data.get("daily") if isinstance(self.data.get("daily"), dict) else {}
        tasks = []
        for task in daily.get("tasks", []):
            if not isinstance(task, dict):
                continue
            progress = int(task.get("progress", 0) or 0)
            need = max(1, int(task.get("need", 1) or 1))
            tasks.append({
                "id": str(task.get("id") or ""),
                "kind": str(task.get("kind") or ""),
                "target": str(task.get("target") or ""),
                "title": str(task.get("title") or "今日小目标"),
                "progress": min(progress, need),
                "need": need,
                "completed": progress >= need,
                "claimed": bool(task.get("claimed")),
                "reward_wallet": int(task.get("reward_wallet", 0) or 0),
                "reward_tickets": int(task.get("reward_tickets", 0) or 0),
            })
        wish = daily.get("wish") if isinstance(daily.get("wish"), dict) else {}
        need = max(1, int(wish.get("need", 1) or 1))
        progress = min(need, int(wish.get("progress", 0) or 0))
        return {
            "date": str(daily.get("date") or ""),
            "tasks": tasks,
            "completed": sum(task["completed"] for task in tasks),
            "claimed": sum(task["claimed"] for task in tasks),
            "stamp_awarded": bool(daily.get("stamp_awarded")),
            "wish": {
                "id": str(wish.get("id") or ""),
                "kind": str(wish.get("kind") or ""),
                "title": str(wish.get("title") or "今天还没有心愿"),
                "progress": progress,
                "need": need,
                "completed": progress >= need,
                "reward_bond": int(wish.get("reward_bond", 0) or 0),
            } if wish else None,
        }

    @_synchronized
    def claim_daily(self, task_id: str, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._ensure_daily(stamp)
        task = next(
            (
                item
                for item in self.data["daily"]["tasks"]
                if item.get("id") == task_id
            ),
            None,
        )
        if not task:
            return {"ok": False, "error": "没有这个今日目标"}
        if task.get("claimed"):
            return {"ok": False, "error": "这个奖励已经领过了"}
        if int(task.get("progress", 0) or 0) < int(task.get("need", 1) or 1):
            return {"ok": False, "error": "这个目标还没完成"}
        task["claimed"] = True
        wallet = max(0, int(task.get("reward_wallet", 0) or 0))
        tickets = max(0, int(task.get("reward_tickets", 0) or 0))
        self._apply_wallet(wallet)
        self.data["tickets"] = int(self.data.get("tickets", 0)) + tickets
        self._append_log(f"完成今日目标：{task.get('title')}，领到 {wallet} 元和 {tickets} 张奖票", stamp)
        if all(item.get("claimed") for item in self.data["daily"]["tasks"]):
            if not self.data["daily"].get("stamp_awarded"):
                day = str(self.data["daily"].get("date") or "")
                if day and day not in self.data["daily_stamps"]:
                    self.data["daily_stamps"].insert(0, day)
                    self.data["daily_stamps"] = self.data["daily_stamps"][:120]
                self.data["daily"]["stamp_awarded"] = True
        self._save()
        return {
            "ok": True,
            "summary": f"领到了 {wallet} 元和 {tickets} 张奖票",
            "state": self.snapshot(stamp),
        }


    def _append_log(self, text: str, now: float) -> None:
        self.data["log"].insert(0, {
            "text": text,
            "at": datetime.fromtimestamp(now, tz=LOCAL_TZ).strftime("%H:%M"),
        })
        self.data["log"] = self.data["log"][:24]

    def _append_memory(self, text: str, now: float) -> None:
        local = datetime.fromtimestamp(now, tz=LOCAL_TZ)
        entry = {"text": text, "date": local.date().isoformat(), "time": local.strftime("%H:%M")}
        self.data["diary"].insert(0, entry)
        self.data["diary"] = self.data["diary"][:30]
        if any(word in text for word in ("钓到", "抓到", "节拍全中", "全记住了", "赢了")):
            if not any(item.get("text") == text for item in self.data["keepsakes"]):
                self.data["keepsakes"].insert(0, entry)
                self.data["keepsakes"] = self.data["keepsakes"][:30]

    def _tick_decay(self, elapsed_s: float) -> None:
        hours = max(0.0, elapsed_s) / 3600.0
        if hours <= 0:
            return
        self.data["stats"]["satiety"] = _clamp(
            float(self.data["stats"]["satiety"]) - hours * 4
        )
        self.data["stats"]["hydration"] = _clamp(
            float(self.data["stats"]["hydration"]) - hours * 5
        )
        self.data["stats"]["energy"] = _clamp(
            float(self.data["stats"]["energy"]) + hours * 2
        )

    def _update_object_state(
        self,
        activity: dict[str, Any],
        now: float,
    ) -> None:
        object_id = str(activity.get("object_id") or "")
        use_id = str(activity.get("use") or "")
        if not object_id:
            return
        states = self.data.setdefault("object_states", {})
        current = states.setdefault(
            object_id,
            {
                "room": str(activity.get("room") or self.data["room"]),
                "last_use": "",
                "last_used_at": 0.0,
                "uses": 0,
            },
        )
        current["room"] = str(activity.get("room") or current.get("room") or self.data["room"])
        current["last_use"] = use_id
        current["last_used_at"] = now
        current["uses"] = int(current.get("uses", 0) or 0) + 1
        text = f"{object_id} {use_id}".lower()
        flags = {
            "wet": any(word in text for word in ("shower", "bathe", "wash", "rinse", "bubbles")),
            "hot": any(word in text for word in ("cook", "stove", "steam", "tea")),
            "clean": any(word in text for word in ("clean", "laundry", "organize", "fold")),
            "watered": any(word in text for word in ("water", "fill")),
            "rested": any(word in text for word in ("nap", "lounge", "sink", "rest", "sit")),
            "open": "open" in text,
        }
        current.update({key: value for key, value in flags.items() if value})

    def _advance(self, now: float) -> None:
        self._ensure_daily(now)
        last_tick = float(self.data.get("last_tick", now) or now)
        self._tick_decay(now - last_tick)
        self.data["last_tick"] = now
        allowance_granted = self._grant_allowance(now)
        if self._finish_journey(now):
            return
        activity = self.data.get("activity")
        if not isinstance(activity, dict) or now < float(activity.get("ends_at", 0)):
            if allowance_granted:
                self._save()
            return
        self._apply_stats(activity.get("stats") or {})
        self._apply_wallet(int(activity.get("wallet", 0) or 0))
        text = str(activity.get("completion") or "做完了一件事")
        self._update_object_state(activity, now)
        self._append_log(text, now)
        self._append_memory(text, now)
        if activity.get("kind") == "cook" and activity.get("product_id"):
            self.data["served_dish"] = str(activity["product_id"])
        if activity.get("kind") == "meal":
            self.data["served_dish"] = None
            product_id = str(activity.get("product_id") or "")
            if product_id:
                self._apply_stats({"joy": self._remember_food(product_id)})
                self._progress_daily("meal", "restaurant", now)
                self._progress_wish("meal", "restaurant", now)
        if activity.get("kind") == "company":
            self._add_bond(
                max(0, int(activity.get("bond", 0) or 0)),
                now,
                "和主人贴在一起安静待了一会儿",
            )
            self._progress_wish("company", "company", now)
        self.data["activity"] = None
        self.data["intent"] = None
        self._save()

    def _grant_allowance(self, now: float) -> bool:
        today = datetime.fromtimestamp(now, tz=LOCAL_TZ).date().isoformat()
        if self.data.get("last_allowance") == today:
            return False
        amount = max(0, int(self.options.daily_allowance))
        self.data["wallet"] = min(
            max(0, int(self.options.wallet_cap)),
            int(self.data["wallet"]) + amount,
        )
        self.data["last_allowance"] = today
        self._append_log(f"领到了今天的 {amount} 元零花钱", now)
        return True

    def _busy(self) -> bool:
        return (
            isinstance(self.data.get("activity"), dict)
            or isinstance(self.data.get("journey"), dict)
        )

    def _touch_user(self, now: float) -> None:
        autonomy = self.data.setdefault("autonomy", {})
        autonomy["paused_until"] = max(
            float(autonomy.get("paused_until", 0)),
            now + max(60.0, float(self.options.autonomy_interval_s) * 3),
        )
        autonomy["next_decide_at"] = float(autonomy["paused_until"])
        self.data["intent"] = None

    @_synchronized
    def set_autonomy(self, enabled: bool, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self.data["autonomy"]["enabled"] = bool(enabled)
        self.data["autonomy"]["next_decide_at"] = stamp + 3.0
        if not enabled and not self._busy():
            self.data["intent"] = None
        self._save()
        return {
            "ok": True,
            "summary": "猫娘开始自己安排生活" if enabled else "猫娘暂停自主活动",
            "state": self.snapshot(stamp),
        }

    def _world_map(self) -> dict[str, Any]:
        value = self.world.get("world_map")
        return value if isinstance(value, dict) else {"nodes": [], "edges": []}

    def _house_map(self) -> dict[str, Any]:
        value = self.world.get("house_map")
        return value if isinstance(value, dict) else {"entry": "home", "links": []}

    def _room_context(self, room_id: str) -> str:
        room = self.room(room_id)
        return str(room.get("context") or "town") if room else "town"

    def _house_route(self, start: str, destination: str) -> list[str]:
        if start == destination:
            return [start]
        adjacency: dict[str, list[str]] = {}
        for link in self._house_map().get("links", []):
            left = str(link.get("from") or "")
            right = str(link.get("to") or "")
            if not left or not right or link.get("locked_by"):
                continue
            adjacency.setdefault(left, []).append(right)
            adjacency.setdefault(right, []).append(left)
        queue: list[list[str]] = [[start]]
        seen = {start}
        while queue:
            route = queue.pop(0)
            for neighbor in adjacency.get(route[-1], []):
                if neighbor in seen:
                    continue
                candidate = [*route, neighbor]
                if neighbor == destination:
                    return candidate
                seen.add(neighbor)
                queue.append(candidate)
        return []

    def _door_to_room(self, target_room: str, room_id: str | None = None) -> dict[str, Any] | None:
        return next(
            (
                obj
                for obj in self.objects(room_id)
                if str(obj.get("to_room") or "") == target_room
            ),
            None,
        )

    def _exit_door(self) -> dict[str, Any] | None:
        objects = self.objects()
        outward = [obj for obj in objects if obj.get("portal")]
        return next(
            (obj for obj in outward if obj.get("portal") == "park"),
            outward[0] if outward else None,
        )

    def _set_exit_journey(
        self,
        suggested: str,
        pending: dict[str, Any] | None,
        stamp: float,
    ) -> None:
        room_id = str(self.data["room"])
        position = self.data["position"]
        position["room"] = room_id
        door = self._exit_door()
        if not door:
            self.data["journey"] = {
                "phase": "map",
                "from": room_id,
                "suggested": suggested,
                "pending": pending,
                "route": [],
                "started_at": stamp,
                "ends_at": stamp + 1,
            }
            return
        target_x = _safe_float(door.get("x"), 480)
        target_y = _safe_float(door.get("y"), 390) + 95
        distance = abs(target_x - _safe_float(position.get("x"), 480)) + abs(
            target_y - _safe_float(position.get("y"), 390)
        )
        self.data["journey"] = {
            "phase": "to_exit",
            "from": room_id,
            "suggested": suggested,
            "pending": pending,
            "door": door.get("id"),
            "target_x": target_x,
            "target_y": target_y,
            "route": [],
            "started_at": stamp,
            "ends_at": stamp + max(0.45, min(2.8, distance / 360)),
        }

    def _set_house_journey(
        self,
        route: list[str],
        suggested: str,
        pending: dict[str, Any] | None,
        stamp: float,
        *,
        after_route: str = "",
    ) -> None:
        room_id = str(self.data["room"])
        next_room = route[1]
        door = self._door_to_room(next_room, room_id)
        if not door:
            self.data["journey"] = None
            return
        position = self.data["position"]
        target_x = _safe_float(door.get("x"), 480)
        target_y = _safe_float(door.get("y"), 390) + 95
        distance = abs(target_x - _safe_float(position.get("x"), 480)) + abs(
            target_y - _safe_float(position.get("y"), 390)
        )
        self.data["journey"] = {
            "phase": "house_walk",
            "house_route": route,
            "house_index": 0,
            "destination": route[-1],
            "suggested": suggested,
            "pending": pending,
            "after_route": after_route,
            "door": door.get("id"),
            "target_x": target_x,
            "target_y": target_y,
            "route": [],
            "started_at": stamp,
            "ends_at": stamp + max(0.45, min(2.2, distance / 360)),
        }

    def _route_between(self, start: str, destination: str) -> list[str]:
        if start == destination:
            return [start]
        adjacency: dict[str, list[str]] = {}
        for edge in self._world_map().get("edges", []):
            left = str(edge.get("from") or "")
            right = str(edge.get("to") or "")
            if left and right:
                adjacency.setdefault(left, []).append(right)
                adjacency.setdefault(right, []).append(left)
        queue: list[list[str]] = [[start]]
        seen = {start}
        while queue:
            path = queue.pop(0)
            for neighbor in adjacency.get(path[-1], []):
                if neighbor in seen:
                    continue
                route = [*path, neighbor]
                if neighbor == destination:
                    return route
                seen.add(neighbor)
                queue.append(route)
        return []

    def _journey_public(self, now: float) -> dict[str, Any] | None:
        journey = self.data.get("journey")
        if not isinstance(journey, dict):
            return None
        phase = str(journey.get("phase") or "")
        started = _safe_float(journey.get("started_at"), now)
        ends = max(started + 0.01, _safe_float(journey.get("ends_at"), now))
        progress = max(0.0, min(1.0, (now - started) / (ends - started)))
        out = {**journey, "progress": progress}
        if phase in {"to_exit", "house_walk"}:
            position = self.data["position"]
            out["x"] = _safe_float(position.get("x"), 480) + (
                _safe_float(journey.get("target_x"), 480)
                - _safe_float(position.get("x"), 480)
            ) * progress
            out["y"] = _safe_float(position.get("y"), 390) + (
                _safe_float(journey.get("target_y"), 390)
                - _safe_float(position.get("y"), 390)
            ) * progress
        elif phase in {"walking", "house_walk"}:
            if phase == "house_walk":
                position = self.data["position"]
                out["x"] = _safe_float(position.get("x"), 480) + (
                    _safe_float(journey.get("target_x"), 480)
                    - _safe_float(position.get("x"), 480)
                ) * progress
                out["y"] = _safe_float(position.get("y"), 390) + (
                    _safe_float(journey.get("target_y"), 390)
                    - _safe_float(position.get("y"), 390)
                ) * progress
                return out
            nodes = {
                str(node.get("id")): node
                for node in self._world_map().get("nodes", [])
            }
            route = [str(item) for item in journey.get("route", [])]
            points = [
                (
                    _safe_float(nodes.get(node_id, {}).get("x"), 480),
                    _safe_float(nodes.get(node_id, {}).get("y"), 270),
                )
                for node_id in route
            ]
            if points:
                scaled = progress * max(1, len(points) - 1)
                index = min(len(points) - 2, int(scaled))
                local = scaled - index
                left = points[index]
                right = points[index + 1] if len(points) > 1 else left
                out["x"] = left[0] + (right[0] - left[0]) * local
                out["y"] = left[1] + (right[1] - left[1]) * local
        return out

    def _finish_journey(self, now: float) -> bool:
        journey = self.data.get("journey")
        if not isinstance(journey, dict) or now < _safe_float(journey.get("ends_at"), 0):
            return False
        phase = str(journey.get("phase") or "")
        if phase == "to_exit":
            journey["phase"] = "map"
            journey["started_at"] = now
            journey["ends_at"] = now + 1
            self.data["position"]["x"] = _safe_float(journey.get("target_x"), 480)
            self.data["position"]["y"] = _safe_float(journey.get("target_y"), 390)
            self._append_log("走到了门口", now)
            self._save()
            return True
        if phase == "house_walk":
            route = [str(item) for item in journey.get("house_route", [])]
            index = int(journey.get("house_index", 0) or 0)
            if index + 1 >= len(route):
                self.data["journey"] = None
                self._save()
                return True
            next_room = route[index + 1]
            door = self._door_to_room(next_room, str(self.data["room"]))
            arrival = door.get("arrival") if isinstance(door, dict) else None
            if not isinstance(arrival, dict):
                arrival = {"x": 480, "y": 450, "facing": "down"}
            self.data["room"] = next_room
            self.data["position"] = {
                "room": next_room,
                "x": _safe_float(arrival.get("x"), 480),
                "y": _safe_float(arrival.get("y"), 390),
                "facing": str(arrival.get("facing") or "down"),
            }
            journey["house_index"] = index + 1
            room = self.room(next_room)
            self._append_log(f"从门边走进了{room['name'] if room else next_room}", now)
            if index + 2 >= len(route):
                pending = journey.get("pending")
                after_route = str(journey.get("after_route") or "")
                self.data["journey"] = None
                self._progress_daily("visit", next_room, now)
                self._progress_wish("visit", next_room, now)
                if after_route:
                    self._set_exit_journey(after_route, pending, now)
                self._save()
                if (
                    not after_route
                    and isinstance(pending, dict)
                    and pending.get("room") == next_room
                ):
                    self._run_pending_action(pending, now)
                return True
            next_door = self._door_to_room(route[index + 2], next_room)
            if not next_door:
                self.data["journey"] = None
                self._save()
                return True
            target_x = _safe_float(next_door.get("x"), 480)
            target_y = _safe_float(next_door.get("y"), 390) + 95
            distance = abs(target_x - _safe_float(arrival.get("x"), 480)) + abs(
                target_y - _safe_float(arrival.get("y"), 390)
            )
            journey["door"] = next_door.get("id")
            journey["target_x"] = target_x
            journey["target_y"] = target_y
            journey["started_at"] = now
            journey["ends_at"] = now + max(0.45, min(2.2, distance / 360))
            self._save()
            return True
        if phase == "walking":
            destination = str(journey.get("destination") or "")
            pending = journey.get("pending")
            house_after = str(journey.get("house_after") or "")
            if self.room(destination):
                self.data["room"] = destination
                self.data["position"] = {"room": destination, "x": 480.0, "y": 390.0}
                self._append_log(f"沿着小路走到了{self.room(destination)['name']}", now)
                self._progress_daily("visit", destination, now)
                self._progress_wish("visit", destination, now)
            if house_after and house_after != destination:
                route = self._house_route(destination, house_after)
                self.data["journey"] = None
                if route:
                    self._set_house_journey(
                        route,
                        house_after,
                        pending,
                        now,
                    )
                self._save()
                return True
            self.data["journey"] = None
            self._save()
            if isinstance(pending, dict) and pending.get("room") == destination:
                self._run_pending_action(pending, now)
            return True
        return False

    def _run_pending_action(self, pending: dict[str, Any], now: float) -> dict[str, Any]:
        kind = str(pending.get("type") or "")
        if kind == "interact":
            return self.interact(
                str(pending.get("object_id") or ""),
                str(pending.get("use_id") or ""),
                now,
            )
        if kind == "board_start":
            return self.board_start(str(pending.get("game") or "gomoku"), now)
        if kind == "mini_start":
            return self.mini_start(str(pending.get("game") or "memory"), now)
        if kind == "order":
            return self.order(str(pending.get("product") or ""), now)
        if kind == "buy":
            return self.buy(str(pending.get("product") or ""), now)
        if kind == "eat_meal":
            return self.eat_meal(now)
        if kind == "redeem_prize":
            return self.redeem_prize(str(pending.get("prize") or ""), now)
        return {"ok": False, "error": "到达后没有可执行的动作"}

    @_synchronized
    def travel_start(
        self,
        suggested: str = "",
        now: float | None = None,
        *,
        pending: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self._busy() or isinstance(self.data.get("journey"), dict):
            return {"ok": False, "error": "先完成当前旅行或活动"}
        room_id = str(self.data["room"])
        destination = self.room(suggested)
        if destination is None:
            return {"ok": False, "error": "没有这个房间"}
        if suggested == room_id:
            return {
                "ok": True,
                "summary": f"已经在{self.room(room_id)['name']}",
                "state": self.snapshot(stamp),
            }
        current_house = self._room_context(room_id) == "house"
        destination_house = str(destination.get("context") or "") == "house"
        if current_house and destination_house:
            route = self._house_route(room_id, suggested)
            if not route:
                return {"ok": False, "error": "住宅里的这扇门暂时走不通"}
            self._set_house_journey(route, suggested, pending, stamp)
        elif current_house and not destination_house:
            entry = str(self._house_map().get("entry") or "home")
            if room_id != entry:
                route = self._house_route(room_id, entry)
                if not route:
                    return {"ok": False, "error": "暂时找不到通往玄关的路"}
                self._set_house_journey(
                    route,
                    suggested,
                    pending,
                    stamp,
                    after_route=suggested,
                )
            else:
                self._set_exit_journey(suggested, pending, stamp)
        elif not current_house and destination_house and suggested != "home":
            entry = str(self._house_map().get("entry") or "home")
            self._set_exit_journey(entry, pending, stamp)
            self.data["journey"]["house_after"] = suggested
        else:
            self._set_exit_journey(suggested, pending, stamp)
        self._touch_user(stamp)
        self._save()
        return {
            "ok": True,
            "summary": (
                f"沿着家里的走廊去{destination['name']}"
                if current_house and destination_house
                else "走到门口，准备查看外面的路"
            ),
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def travel_go(self, destination: str, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        journey = self.data.get("journey")
        if not isinstance(journey, dict) or journey.get("phase") != "map":
            return {"ok": False, "error": "先走到门口并打开地图"}
        route = self._route_between(str(journey.get("from") or ""), destination)
        if not route:
            return {"ok": False, "error": "这条路线暂时走不通"}
        if len(route) == 1:
            self.data["journey"] = None
            self._save()
            return {"ok": True, "summary": "已经在这里", "state": self.snapshot(stamp)}
        total = 0.0
        nodes = {str(node.get("id")): node for node in self._world_map().get("nodes", [])}
        for left, right in zip(route, route[1:]):
            total += abs(
                _safe_float(nodes.get(left, {}).get("x"), 0)
                - _safe_float(nodes.get(right, {}).get("x"), 0)
            ) + abs(
                _safe_float(nodes.get(left, {}).get("y"), 0)
                - _safe_float(nodes.get(right, {}).get("y"), 0)
            )
        duration = max(1.0, min(7.0, total / 520 + (len(route) - 1) * 0.35))
        journey.update({
            "phase": "walking",
            "destination": destination,
            "route": route,
            "started_at": stamp,
            "ends_at": stamp + duration,
        })
        if str(journey.get("suggested") or "") != destination:
            journey["pending"] = None
        self._touch_user(stamp)
        self._save()
        return {
            "ok": True,
            "summary": "出发啦",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def travel_cancel(self, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self.data["journey"] = None
        self._touch_user(stamp)
        self._save()
        return {"ok": True, "summary": "先不出门了", "state": self.snapshot(stamp)}

    @_synchronized
    def move(
        self, room_id: str, now: float | None = None, *, autonomous: bool = False
    ) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self._busy():
            return {"ok": False, "error": "先做完手上的事，或者先停下"}
        room = self.room(room_id)
        if not room:
            return {"ok": False, "error": "没有这个房间"}
        if not autonomous:
            self._touch_user(stamp)
        self.data["room"] = room_id
        self.data["position"] = {"room": room_id, "x": 480.0, "y": 390.0}
        self._progress_daily("visit", room_id, stamp)
        self._progress_wish("visit", room_id, stamp)
        self._append_log(f"走到了{room['name']}", stamp)
        self._save()
        return {"ok": True, "summary": f"来到{room['name']}", "state": self.snapshot(stamp)}

    @_synchronized
    def interact(
        self,
        object_id: str,
        use_id: str,
        now: float | None = None,
        *,
        autonomous: bool = False,
    ) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self._busy():
            return {"ok": False, "error": "正在做别的事"}
        obj = self._object(object_id)
        if not obj:
            return {"ok": False, "error": "当前房间没有这个物件"}
        use = next(
            (item for item in obj.get("uses", []) if item.get("id") == use_id),
            None,
        )
        if not use:
            return {"ok": False, "error": "这个物件不能这样使用"}
        if not autonomous:
            self._touch_user(stamp)
        outcome: dict[str, Any] = {}
        outcomes = use.get("outcomes")
        if isinstance(outcomes, list) and outcomes:
            outcome = random.Random(f"{stamp:.6f}:{object_id}:{use_id}").choice(outcomes)
        duration = max(1.0, float(use.get("duration", 4)))
        stats = dict(outcome.get("stats") or use.get("stats") or {})
        stats, duration, environment_note = self._interaction_environment(
            stats, duration, use_id, stamp
        )
        wallet = int(outcome.get("wallet", use.get("wallet", 0)) or 0)
        completion = str(
            outcome.get("text")
            or f"在{obj.get('name', object_id)}{use.get('label', '互动')}"
        )
        self.data["activity"] = {
            "kind": "use",
            "room": str(self.data["room"]),
            "object_id": object_id,
            "object_name": obj.get("name", object_id),
            "use": use_id,
            "label": use.get("label", "互动"),
            "started_at": stamp,
            "ends_at": stamp + duration,
            "stats": stats,
            "wallet": wallet,
            "completion": completion,
            "environment_note": environment_note,
            "autonomous": autonomous,
            "intent": dict(self.data.get("intent") or {}) if autonomous else {},
        }
        self._progress_daily("use", use_id, stamp)
        self._progress_wish("use", use_id, stamp)
        self._save()
        return {
            "ok": True,
            "summary": f"开始{use.get('label', '互动')}",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def order(
        self, product_id: str, now: float | None = None, *, autonomous: bool = False
    ) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self.data["room"] != "restaurant":
            return {"ok": False, "error": "要先到餐厅才能点餐"}
        if self._busy():
            return {"ok": False, "error": "正在做别的事"}
        product = self._product(product_id)
        if not product or product.get("shelf") != "restaurant":
            return {"ok": False, "error": "菜单里没有这道菜"}
        price = self._price(product, stamp)
        if int(self.data["wallet"]) < price:
            return {"ok": False, "error": "零花钱不够"}
        if not autonomous:
            self._touch_user(stamp)
        self.data["wallet"] = int(self.data["wallet"]) - price
        duration = max(1.0, float(product.get("meal_seconds", 5)))
        self.data["activity"] = {
            "kind": "cook",
            "object_id": "restaurant",
            "object_name": "公园餐厅",
            "use": "cook",
            "label": f"等{product.get('name', product_id)}做好",
            "started_at": stamp,
            "ends_at": stamp + duration,
            "stats": {},
            "wallet": 0,
            "completion": f"餐厅把{product.get('name', product_id)}送到了桌边",
            "product_id": product_id,
            "autonomous": autonomous,
            "intent": dict(self.data.get("intent") or {}) if autonomous else {},
        }
        self._save()
        return {
            "ok": True,
            "summary": f"点了一份{product.get('name', product_id)}",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def eat_meal(self, now: float | None = None, *, autonomous: bool = False) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self.data["room"] != "restaurant":
            return {"ok": False, "error": "要回到餐厅才能吃"}
        if self._busy():
            return {"ok": False, "error": "正在做别的事"}
        product_id = str(self.data.get("served_dish") or "")
        product = self._product(product_id)
        if not product:
            return {"ok": False, "error": "还没有做好的餐点"}
        if not autonomous:
            self._touch_user(stamp)
        meal_stats = {key: product[key] for key in STAT_KEYS if key in product}
        environment = self._environment(stamp)
        if environment["season"] == "冬" and product.get("warmth"):
            meal_stats["warmth"] = float(meal_stats.get("warmth", 0)) + 3
        duration = max(2.0, float(product.get("meal_seconds", 5)))
        self.data["activity"] = {
            "kind": "meal",
            "object_id": "restaurant",
            "object_name": "公园餐厅",
            "use": "eat",
            "label": f"吃{product.get('name', product_id)}",
            "started_at": stamp,
            "ends_at": stamp + duration,
            "stats": meal_stats,
            "wallet": 0,
            "completion": f"在餐厅吃了{product.get('name', product_id)}",
            "product_id": product_id,
            "autonomous": autonomous,
            "intent": dict(self.data.get("intent") or {}) if autonomous else {},
        }
        self._save()
        return {
            "ok": True,
            "summary": f"开始吃{product.get('name', product_id)}",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def board_start(self, kind: str, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self.data["room"] != "arcade":
            return {"ok": False, "error": "要先到电玩城的棋盘桌"}
        module = BOARDS.get(kind)
        if not module:
            return {"ok": False, "error": "没有这种棋类"}
        if self._busy():
            return {"ok": False, "error": "先完成当前活动"}
        self._touch_user(stamp)
        state = module.new_state(level=2)
        self.data["mini_game"] = None
        self.data["board_game"] = {"kind": kind, "state": state}
        self._append_log(f"在棋盘桌开始下{module.NAME}", stamp)
        self._save()
        return {
            "ok": True,
            "summary": f"开始下{module.NAME}",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def board_move(self, move: str, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        self._touch_user(stamp)
        game = self.data.get("board_game")
        if not isinstance(game, dict) or not game.get("state"):
            return {"ok": False, "error": "现在没有进行中的棋局"}
        module = BOARDS.get(str(game.get("kind")))
        state = game["state"]
        if not module:
            return {"ok": False, "error": "棋局规则不可用"}
        parsed = module.parse_move(move, state)
        if parsed is None:
            return {"ok": False, "error": "看不懂这个坐标"}
        result = module.apply_move(state, parsed)
        if not result.get("ok"):
            return {"ok": False, "error": "这步不能走"}
        if not result.get("over"):
            reply = module.cat_move(state, level=2)
            if reply is not None:
                module.apply_move(state, reply)
        game["state"] = state
        if not module.pending(state):
            text = module.situation(state)
            self._append_log(f"棋局结束：{text}", stamp)
            self._append_memory(f"在棋盘桌下{module.NAME}：{text}", stamp)
            self._apply_stats({"joy": 6, "calm": 3})
            self._progress_daily("arcade", "any", stamp)
            self._save()
        return {
            "ok": True,
            "summary": module.situation(state),
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def board_quit(self, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._touch_user(stamp)
        game = self.data.get("board_game")
        if not isinstance(game, dict):
            return {"ok": True, "summary": "现在没有棋局", "state": self.snapshot(stamp)}
        module = BOARDS.get(str(game.get("kind")))
        name = module.NAME if module else "棋局"
        self.data["board_game"] = None
        self._append_log(f"收起了{name}", stamp)
        self._save()
        return {"ok": True, "summary": f"结束了{name}", "state": self.snapshot(stamp)}

    @_synchronized
    def save_layout(
        self,
        object_id: str,
        x: float,
        y: float,
        rotation: int = 0,
        elevation: float = 0.0,
        room_id: str | None = None,
        now: float | None = None,
    ) -> dict[str, Any]:
        stamp = now or time.time()
        target_room = str(room_id or self.data["room"])
        obj = self._object_in_room(target_room, object_id)
        if not obj:
            return {"ok": False, "error": "这个房间没有该物件"}
        self._touch_user(stamp)
        room_layout = self.data["layout"].setdefault(target_room, {})
        safe_elevation = max(0.0, min(1.4, float(elevation)))
        if object_id not in TABLETOP_IDS:
            safe_elevation = 0.0
        room_layout[object_id] = {
            "x": max(60.0, min(900.0, float(x))),
            "y": max(140.0, min(480.0, float(y))),
            "rotation": int(rotation) % 4,
            "elevation": safe_elevation,
        }
        self._save()
        return {"ok": True, "summary": "布置已保存", "state": self.snapshot(stamp)}

    @_synchronized
    def reset_layout(
        self, room_id: str | None = None, now: float | None = None
    ) -> dict[str, Any]:
        stamp = now or time.time()
        target_room = str(room_id or self.data["room"])
        if self.room(target_room) is None:
            return {"ok": False, "error": "没有这个房间"}
        self._touch_user(stamp)
        self.data["layout"].pop(target_room, None)
        self._save()
        return {"ok": True, "summary": "房间恢复初始布置", "state": self.snapshot(stamp)}

    @_synchronized
    def sync_house_position(
        self,
        room_id: str,
        x: float,
        y: float,
        now: float | None = None,
    ) -> dict[str, Any]:
        stamp = now or time.time()
        room = self.room(room_id)
        if room is None or room.get("context") != "house":
            return {"ok": False, "error": "不是住宅房间"}
        self._touch_user(stamp)
        clean_x = max(60.0, min(900.0, float(x)))
        clean_y = max(140.0, min(480.0, float(y)))
        self.data["room"] = room_id
        self.data["position"] = {
            "room": room_id,
            "x": clean_x,
            "y": clean_y,
        }
        self._save()
        return {
            "ok": True,
            "summary": f"走到了{room.get('name') or room_id}",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def create_furniture(
        self,
        name: str,
        icon: str,
        use_label: str,
        stat_key: str,
        amount: int,
        now: float | None = None,
    ) -> dict[str, Any]:
        stamp = now or time.time()
        clean_name = str(name or "").strip()[:24]
        clean_icon = str(icon or "✦").strip()[:4]
        clean_use = str(use_label or "把玩").strip()[:16]
        if not clean_name:
            return {"ok": False, "error": "家具需要一个名字"}
        if stat_key not in STAT_KEYS:
            return {"ok": False, "error": "没有这种效果"}
        digest = hashlib.sha256(
            f"{stamp:.6f}:{clean_name}:{self.data['room']}".encode("utf-8")
        ).hexdigest()[:8]
        object_id = f"made_{digest}"
        room_id = str(self.data["room"])
        item = {
            "id": object_id,
            "name": clean_name,
            "icon": clean_icon,
            "x": 480,
            "y": 300,
            "custom": True,
            "uses": [{
                "id": "use",
                "label": clean_use,
                "duration": 4,
                "stats": {stat_key: max(-20, min(20, int(amount)))},
            }],
        }
        self.data["custom_objects"].setdefault(room_id, []).append(item)
        self._touch_user(stamp)
        self._append_log(f"做了一件家具：{clean_name}", stamp)
        self._save()
        return {"ok": True, "summary": f"做好了{clean_name}", "state": self.snapshot(stamp)}

    @_synchronized
    def remove_furniture(self, object_id: str, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        room_id = str(self.data["room"])
        items = self.data["custom_objects"].get(room_id, [])
        before = len(items)
        self.data["custom_objects"][room_id] = [
            item for item in items if item.get("id") != object_id
        ]
        if len(self.data["custom_objects"][room_id]) == before:
            return {"ok": False, "error": "没有这件自制家具"}
        self.data["layout"].get(room_id, {}).pop(object_id, None)
        self._touch_user(stamp)
        self._save()
        return {"ok": True, "summary": "家具已移除", "state": self.snapshot(stamp)}

    @_synchronized
    def mini_start(self, kind: str, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        if self.data["room"] != "arcade":
            return {"ok": False, "error": "要先到电玩城"}
        if self._busy():
            return {"ok": False, "error": "先完成当前活动"}
        self._touch_user(stamp)
        rng = random.Random(f"{stamp:.6f}:{kind}")
        if kind == "memory":
            deck = [value for value in range(1, 5) for _ in range(2)]
            rng.shuffle(deck)
            game = {
                "kind": "memory",
                "deck": deck,
                "revealed": [],
                "matched": [],
                "moves": 0,
                "status": "playing",
                "message": "翻开两张相同的猫爪牌",
            }
        elif kind == "mines":
            size = 9
            game = {
                "kind": "mines",
                "size": size,
                "mines": [],
                "revealed": [],
                "status": "playing",
                "message": "第一格一定安全",
            }
        else:
            return {"ok": False, "error": "没有这个小游戏"}
        self.data["board_game"] = None
        self.data["mini_game"] = game
        self._save()
        return {"ok": True, "summary": "小游戏开始", "state": self.snapshot(stamp)}

    def _mini_finish(self, won: bool, now: float) -> None:
        self._apply_stats({"joy": 10 if won else 3, "calm": 2})
        self._apply_wallet(5 if won else -2)
        self.data["tickets"] = int(self.data.get("tickets", 0)) + (5 if won else 1)
        self._progress_daily("arcade", "any", now)
        self._append_log("电玩小游戏获胜" if won else "电玩小游戏失败", now)
        self._append_memory(
            "在电玩城赢了一局小游戏" if won else "在电玩城玩了一局小游戏",
            now,
        )

    @_synchronized
    def mini_flip(self, index: int, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        game = self.data.get("mini_game")
        if not isinstance(game, dict) or game.get("kind") != "memory":
            return {"ok": False, "error": "现在没有翻牌游戏"}
        if game.get("status") != "playing":
            return {"ok": False, "error": "这一局已经结束了"}
        deck = game["deck"]
        if not 0 <= index < len(deck) or index in game["revealed"] or index in game["matched"]:
            return {"ok": False, "error": "这张牌不能翻"}
        if len(game["revealed"]) >= 2:
            game["revealed"] = []
        game["revealed"].append(index)
        game["moves"] += 1
        if len(game["revealed"]) == 2:
            first, second = game["revealed"]
            if deck[first] == deck[second]:
                game["matched"].extend([first, second])
                game["revealed"] = []
                game["message"] = "找到了一对"
                if len(game["matched"]) == len(deck):
                    game["status"] = "won"
                    game["message"] = "全部配对成功"
                    self._mini_finish(True, stamp)
            else:
                game["message"] = "不是一对，再试一次"
        self._save()
        return {"ok": True, "summary": game["message"], "state": self.snapshot(stamp)}

    @staticmethod
    def _neighbors(index: int, size: int) -> list[int]:
        row, col = divmod(index, size)
        out = []
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                if dr == 0 and dc == 0:
                    continue
                nr, nc = row + dr, col + dc
                if 0 <= nr < size and 0 <= nc < size:
                    out.append(nr * size + nc)
        return out

    @_synchronized
    def mini_reveal(self, index: int, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        game = self.data.get("mini_game")
        if not isinstance(game, dict) or game.get("kind") != "mines":
            return {"ok": False, "error": "现在没有扫雷游戏"}
        if game.get("status") != "playing":
            return {"ok": False, "error": "这一局已经结束了"}
        size = int(game["size"])
        total = size * size
        if not 0 <= index < total:
            return {"ok": False, "error": "格子不存在"}
        if not game["mines"]:
            rng = random.Random(f"{stamp:.6f}:mines")
            candidates = [cell for cell in range(total) if cell != index]
            game["mines"] = sorted(rng.sample(candidates, 10))
        if index in game["mines"]:
            game["status"] = "lost"
            game["message"] = "踩到雷了"
            game["revealed"] = sorted(set(game["revealed"]) | {index})
            self._mini_finish(False, stamp)
            self._save()
            return {"ok": True, "summary": game["message"], "state": self.snapshot(stamp)}
        stack = [index]
        revealed = set(game["revealed"])
        mines = set(game["mines"])
        while stack:
            cell = stack.pop()
            if cell in revealed or cell in mines:
                continue
            revealed.add(cell)
            count = sum(1 for n in self._neighbors(cell, size) if n in mines)
            if count == 0:
                stack.extend(self._neighbors(cell, size))
        game["revealed"] = sorted(revealed)
        if len(game["revealed"]) >= total - len(game["mines"]):
            game["status"] = "won"
            game["message"] = "全部安全格都翻开了"
            self._mini_finish(True, stamp)
        else:
            game["message"] = "继续寻找安全格"
        self._save()
        return {"ok": True, "summary": game["message"], "state": self.snapshot(stamp)}

    @_synchronized
    def mini_quit(self, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._touch_user(stamp)
        self.data["mini_game"] = None
        self._save()
        return {"ok": True, "summary": "退出小游戏", "state": self.snapshot(stamp)}

    @_synchronized
    def redeem_prize(self, prize_id: str, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        if self.data["room"] != "arcade":
            return {"ok": False, "error": "要先到电玩城的奖品柜"}
        prize = next(
            (item for item in ARCADE_PRIZES if item.get("id") == prize_id),
            None,
        )
        if not prize:
            return {"ok": False, "error": "没有这个奖品"}
        owned = set(self.data.get("owned_prizes", []))
        if prize_id in owned:
            return {"ok": False, "error": "这个奖品已经兑换过了"}
        cost = max(0, int(prize.get("cost", 0) or 0))
        if int(self.data.get("tickets", 0)) < cost:
            return {"ok": False, "error": "奖票还不够"}
        self.data["tickets"] = int(self.data["tickets"]) - cost
        self.data["owned_prizes"].append(prize_id)
        object_id = f"prize_{prize_id}"
        item = {
            "id": object_id,
            "name": prize["name"],
            "icon": prize["icon"],
            "x": 480,
            "y": 300,
            "custom": True,
            "prize": True,
            "uses": [{
                "id": "use",
                "label": prize["use_label"],
                "duration": 4,
                "stats": dict(prize.get("stats") or {}),
            }],
        }
        self.data["custom_objects"].setdefault("home", []).append(item)
        self._touch_user(stamp)
        self._append_log(f"用 {cost} 张奖票兑换了{prize['name']}", stamp)
        self._append_memory(f"从电玩城带回了{prize['name']}", stamp)
        self._save()
        return {
            "ok": True,
            "summary": f"兑换了{prize['name']}，已经放到小屋",
            "state": self.snapshot(stamp),
        }

    def _public_mini_game(self) -> dict[str, Any] | None:
        """Return a renderable mini-game state without exposing hidden answers."""
        game = self.data.get("mini_game")
        if not isinstance(game, dict):
            return None
        kind = str(game.get("kind") or "")
        status = str(game.get("status") or "playing")
        message = str(game.get("message") or "")
        if kind == "memory":
            raw_deck = game.get("deck")
            if not isinstance(raw_deck, list) or len(raw_deck) % 2:
                return None
            try:
                deck = [int(value) for value in raw_deck]
            except (TypeError, ValueError):
                return None
            revealed = {int(value) for value in game.get("revealed", [])}
            matched = {int(value) for value in game.get("matched", [])}
            cards = [
                {
                    "index": index,
                    "value": value if index in revealed or index in matched else None,
                    "revealed": index in revealed,
                    "matched": index in matched,
                }
                for index, value in enumerate(deck)
            ]
            return {
                "kind": "memory",
                "status": status,
                "message": message,
                "moves": int(game.get("moves", 0) or 0),
                "cards": cards,
                "matched": len(matched),
                "total_pairs": len(deck) // 2,
            }
        if kind == "mines":
            try:
                size = max(3, int(game.get("size", 9) or 9))
            except (TypeError, ValueError):
                return None
            try:
                mines = {int(value) for value in game.get("mines", [])}
                revealed = {int(value) for value in game.get("revealed", [])}
            except (TypeError, ValueError):
                return None
            numbers: list[int | None] = []
            for index in range(size * size):
                if index not in revealed or index in mines:
                    numbers.append(None)
                    continue
                numbers.append(
                    sum(
                        1
                        for neighbor in self._neighbors(index, size)
                        if neighbor in mines
                    )
                )
            return {
                "kind": "mines",
                "status": status,
                "message": message,
                "size": size,
                "numbers": numbers,
                "revealed": sorted(revealed),
                "safe_total": size * size - (len(mines) if mines else 10),
                "safe_revealed": len(revealed - mines),
                "mine_total": len(mines) if mines else 10,
            }
        return None

    def _public_board_game(self) -> dict[str, Any] | None:
        game = self.data.get("board_game")
        if not isinstance(game, dict):
            return None
        kind = str(game.get("kind") or "")
        state = game.get("state")
        module = BOARDS.get(kind)
        if not module or not isinstance(state, dict):
            return None
        try:
            return {
                "kind": kind,
                "name": module.NAME,
                "state": state,
                "situation": module.situation(state),
                "text": module.text_board(state),
                "view": module.board_block(state),
            }
        except (KeyError, TypeError, ValueError, IndexError):
            return None

    @_synchronized
    def buy(
        self, product_id: str, now: float | None = None, *, autonomous: bool = False
    ) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self.data["room"] != "shop":
            return {"ok": False, "error": "要先到小卖部才能买"}
        if self._busy():
            return {"ok": False, "error": "正在做别的事"}
        product = self._product(product_id)
        if not product or product.get("shelf") == "restaurant":
            return {"ok": False, "error": "没有这种商品"}
        used_slots = len(self.data["bag"])
        if used_slots >= self.options.bag_slots and not self.data["bag"].get(product_id):
            return {"ok": False, "error": "背包满了"}
        price = self._price(product, stamp)
        if int(self.data["wallet"]) < price:
            return {"ok": False, "error": "零花钱不够"}
        if not autonomous:
            self._touch_user(stamp)
        self.data["wallet"] = int(self.data["wallet"]) - price
        self.data["bag"][product_id] = int(self.data["bag"].get(product_id, 0)) + 1
        special = self._daily_special(stamp)
        is_special = bool(special and special.get("id") == product_id)
        sold_as = f"{product.get('name', product_id)}（今日特价）" if is_special else str(
            product.get("name", product_id)
        )
        self._append_log(f"买了{sold_as}", stamp)
        self._save()
        return {
            "ok": True,
            "summary": f"买了{sold_as}",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def eat(
        self, product_id: str, now: float | None = None, *, autonomous: bool = False
    ) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self._busy():
            return {"ok": False, "error": "正在做别的事"}
        product = self._product(product_id)
        count = int(self.data["bag"].get(product_id, 0))
        if not product or count <= 0:
            return {"ok": False, "error": "背包里没有这个"}
        if not autonomous:
            self._touch_user(stamp)
        changes = {
            key: product[key]
            for key in STAT_KEYS
            if key in product
        }
        changes["joy"] = float(changes.get("joy", 0)) + self._remember_food(product_id)
        env = self._environment(stamp)
        if env["season"] == "冬" and product.get("warmth"):
            changes["warmth"] = float(changes.get("warmth", 0)) + 3
        self._apply_stats(changes)
        if not product.get("keep"):
            if count <= 1:
                self.data["bag"].pop(product_id, None)
            else:
                self.data["bag"][product_id] = count - 1
        action = "喝" if product.get("kind") == "drink" else "吃"
        if product.get("kind") == "use":
            action = "使用"
        self._append_log(f"{action}了{product.get('name', product_id)}", stamp)
        self._save()
        return {
            "ok": True,
            "summary": f"{action}了{product.get('name', product_id)}",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def stop(self, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._touch_user(stamp)
        self._advance(stamp)
        if isinstance(self.data.get("journey"), dict):
            self.data["journey"] = None
            self._append_log("停在原地，没有继续出门", stamp)
            self._save()
            return {"ok": True, "summary": "先不出门了", "state": self.snapshot(stamp)}
        activity = self.data.get("activity")
        if not isinstance(activity, dict):
            self._save()
            return {"ok": True, "summary": "现在没有正在做的事", "state": self.snapshot(stamp)}
        label = str(activity.get("label") or "活动")
        self.data["activity"] = None
        self._append_log(f"停下了{label}", stamp)
        self._save()
        return {"ok": True, "summary": f"停下了{label}", "state": self.snapshot(stamp)}

    @_synchronized
    def pet_cat(self, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self._busy():
            return {"ok": False, "error": "猫娘正在做别的事，先等一会儿吧"}
        cooldown = float(self.data.get("pet_cooldown_until", 0) or 0)
        if stamp < cooldown:
            remaining = max(1, int(round(cooldown - stamp)))
            return {"ok": False, "error": f"猫娘还想再黏一会儿，{remaining} 秒后再摸头吧"}
        self._touch_user(stamp)
        self._apply_stats({"joy": 5, "calm": 5})
        self._add_bond(2, stamp, "主人摸了摸头")
        self.data["pet_cooldown_until"] = stamp + 45
        self._progress_daily("pet", "pet", stamp)
        self._progress_wish("pet", "pet", stamp)
        self._append_log("被主人摸摸头，耳朵轻轻抖了一下", stamp)
        self._save()
        return {
            "ok": True,
            "summary": "猫娘眯起眼睛，主动把脑袋蹭到掌心",
            "state": self.snapshot(stamp),
        }

    @_synchronized
    def company(self, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        if self._busy():
            return {"ok": False, "error": "先结束手边的事，再来贴贴吧"}
        cooldown = float(self.data.get("company_cooldown_until", 0) or 0)
        if stamp < cooldown:
            remaining = max(1, int(round(cooldown - stamp)))
            return {"ok": False, "error": f"先各自缓一缓，{remaining} 秒后再贴贴吧"}
        self._touch_user(stamp)
        self.data["company_cooldown_until"] = stamp + 180
        self.data["activity"] = {
            "kind": "company",
            "object_id": "neko",
            "object_name": "猫娘",
            "use": "company",
            "label": "和主人贴在一起发呆",
            "started_at": stamp,
            "ends_at": stamp + 8,
            "stats": {"calm": 9, "joy": 5, "warmth": 4},
            "wallet": 0,
            "completion": "和主人靠在一起，安安静静地待了一会儿",
            "bond": 3,
            "autonomous": False,
            "intent": {},
        }
        self._save()
        return {
            "ok": True,
            "summary": "猫娘挪到你身边，尾巴慢慢绕了过来",
            "state": self.snapshot(stamp),
        }

    def _update_wants(self, elapsed_s: float) -> None:
        wants = self.data["wants"]
        hours = max(0.0, elapsed_s) / 3600.0
        wants["rest"] = _clamp(
            float(wants["rest"]) * 0.75
            + (100 - float(self.data["stats"]["energy"])) * 0.35
            + (100 - float(self.data["stats"]["calm"])) * 0.18
        )
        wants["play"] = _clamp(
            float(wants["play"]) * 0.75
            + (100 - float(self.data["stats"]["joy"])) * 0.5
        )
        wants["explore"] = _clamp(float(wants["explore"]) + 3 + hours * 24)
        wants["social"] = _clamp(float(wants["social"]) + 2 + hours * 12)

    @staticmethod
    def _autonomy_kind(use_id: str, label: str) -> str:
        text = f"{use_id} {label}".lower()
        if any(word in text for word in ("nap", "rest", "soak", "shower", "sink", "sit", "睡", "泡", "休息")):
            return "rest"
        if any(word in text for word in ("play", "swing", "fish", "kite", "stones", "抓", "玩", "秋千", "钓鱼", "风筝")):
            return "play"
        if any(word in text for word in ("read", "journal", "look", "watch", "闻", "看", "读", "写")):
            return "explore"
        return "explore"

    @_synchronized
    def autonomy_tick(self, now: float | None = None) -> dict[str, Any]:
        """Advance wants and start one self-directed action when idle."""
        stamp = now or time.time()
        self._advance(stamp)
        autonomy = self.data["autonomy"]
        last_tick = float(autonomy.get("last_tick", stamp) or stamp)
        self._update_wants(stamp - last_tick)
        autonomy["last_tick"] = stamp
        if (
            not autonomy.get("enabled", True)
            or self._busy()
            or stamp < float(autonomy.get("paused_until", 0))
            or stamp < float(autonomy.get("next_decide_at", 0))
        ):
            return {"ok": False, "reason": "not_ready"}

        # Survival needs outrank entertainment.
        satiety = float(self.data["stats"]["satiety"])
        hydration = float(self.data["stats"]["hydration"])
        if self.data.get("served_dish"):
            self.data["intent"] = {
                "kind": "eat",
                "reason": "点的餐已经送到桌边了",
                "target_room": "restaurant",
                "target_object": "restaurant",
            }
            autonomy["last_thought"] = self.data["intent"]["reason"]
            result = self.eat_meal(stamp, autonomous=True)
            autonomy["next_decide_at"] = stamp + float(self.options.autonomy_interval_s)
            self._save()
            return result
        if satiety < 34 and int(self.data["wallet"]) >= 5:
            self.data["room"] = "restaurant"
            self.data["intent"] = {
                "kind": "eat",
                "reason": "肚子饿了，想去餐厅吃点热的",
                "target_room": "restaurant",
                "target_object": "restaurant",
            }
            autonomy["last_thought"] = self.data["intent"]["reason"]
            result = self.order("rice", stamp, autonomous=True)
            autonomy["next_decide_at"] = stamp + float(self.options.autonomy_interval_s)
            self._save()
            return result
        if hydration < 28:
            water = self.data["bag"].get("water", 0)
            if water:
                self.data["intent"] = {
                    "kind": "eat",
                    "reason": "有点渴，先喝点水",
                    "target_room": self.data["room"],
                    "target_object": "bag",
                }
                result = self.eat("water", stamp, autonomous=True)
            elif int(self.data["wallet"]) >= 2:
                self.data["room"] = "shop"
                self.data["intent"] = {
                    "kind": "eat",
                    "reason": "嘴巴干了，想买瓶水",
                    "target_room": "shop",
                    "target_object": "drink_fridge",
                }
                result = self.buy("water", stamp, autonomous=True)
            else:
                result = {"ok": False}
            autonomy["last_thought"] = self.data["intent"]["reason"] if self.data["intent"] else ""
            autonomy["next_decide_at"] = stamp + float(self.options.autonomy_interval_s)
            self._save()
            if result.get("ok"):
                return result

        rng = random.Random(f"{stamp:.3f}:autonomy")
        choices: list[tuple[float, dict[str, Any], dict[str, Any], dict[str, Any]]] = []
        for room in self.rooms():
            for obj in room.get("objects", []):
                if obj.get("menu"):
                    continue
                for use in obj.get("uses", []):
                    kind = self._autonomy_kind(str(use.get("id")), str(use.get("label")))
                    score = float(self.data["wants"][kind]) + rng.random() * 24
                    if room.get("id") != self.data["room"]:
                        score -= 8
                    choices.append((score, room, obj, use))
        if not choices:
            autonomy["next_decide_at"] = stamp + float(self.options.autonomy_interval_s)
            return {"ok": False, "reason": "no_choice"}

        _, room, obj, use = max(choices, key=lambda item: item[0])
        kind = self._autonomy_kind(str(use.get("id")), str(use.get("label")))
        reasons = {
            "rest": f"有点想休息，去{room.get('name')}吧",
            "play": f"突然想去{room.get('name')}玩一会儿",
            "explore": f"想去{room.get('name')}看看{obj.get('name')}",
        }
        self.data["intent"] = {
            "kind": kind,
            "reason": reasons[kind],
            "target_room": room.get("id"),
            "target_object": obj.get("id"),
            "target_use": use.get("id"),
        }
        autonomy["last_thought"] = reasons[kind]
        if room.get("id") != self.data["room"]:
            self.move(str(room.get("id")), stamp, autonomous=True)
        result = self.interact(
            str(obj.get("id")),
            str(use.get("id")),
            stamp,
            autonomous=True,
        )
        if not result.get("ok"):
            self.data["intent"] = None
        autonomy["next_decide_at"] = stamp + float(self.options.autonomy_interval_s) + rng.random() * 12
        self._save()
        return result

    @_synchronized
    def snapshot(self, now: float | None = None) -> dict[str, Any]:
        stamp = now or time.time()
        self._advance(stamp)
        room = self.room() or {"id": "home", "name": "小屋"}
        activity = self.data.get("activity")
        progress = 0.0
        if isinstance(activity, dict):
            started = float(activity.get("started_at", stamp))
            ends = max(started + 0.01, float(activity.get("ends_at", stamp)))
            progress = max(0.0, min(1.0, (stamp - started) / (ends - started)))
        bag = []
        for product_id, count in self.data["bag"].items():
            product = self._product(product_id)
            if product and count > 0:
                bag.append({
                    "id": product_id,
                    "name": product.get("name", product_id),
                    "count": count,
                    "kind": product.get("kind", "eat"),
                })
        category = (max(self.data["stats"].items(), key=lambda item: item[1])[0]
                    if self.data["stats"] else "calm")
        if self.data["stats"].get("satiety", 100) < 25:
            mood_line = "肚子在提醒我该找点吃的了。"
        elif self.data["stats"].get("hydration", 100) < 25:
            mood_line = "有点渴，想去小卖部看看。"
        elif self.data["stats"].get("energy", 100) < 25:
            mood_line = "眼皮有点重，也许该睡一会儿。"
        elif self.data["stats"].get("joy", 0) > 75:
            mood_line = "今天心情亮晶晶的。"
        else:
            mood_line = "想和你一起在屋里待一会儿。"
        local_now = datetime.fromtimestamp(stamp, tz=LOCAL_TZ)
        month = local_now.month
        environment = self._environment(stamp)
        season = str(environment["season"])
        festival = ""
        if (month, local_now.day) == (1, 1):
            festival = "元旦"
        elif (month, local_now.day) == (2, 14):
            festival = "情人节"
        elif (month, local_now.day) == (6, 1):
            festival = "儿童节"
        elif (month, local_now.day) == (10, 1):
            festival = "国庆节"
        elif (month, local_now.day) == (12, 25):
            festival = "圣诞夜"
        day_phase = str(environment["day_phase"])
        weather_name = str(environment["weather"])
        weather_icon = str(environment["icon"])
        food_preferences = []
        for product_id, count in sorted(
            self.data.get("food_preferences", {}).items(),
            key=lambda item: (-int(item[1]), str(item[0])),
        ):
            product = self._product(product_id)
            if product:
                food_preferences.append({
                    "id": product_id,
                    "name": product.get("name", product_id),
                    "count": int(count),
                })
        favorite = self._product(str(self.data.get("favorite_food") or ""))
        owned_prizes = set(self.data.get("owned_prizes", []))
        lifecycle = "idle"
        if isinstance(self.data.get("journey"), dict):
            lifecycle = "moving"
        elif isinstance(activity, dict):
            lifecycle = "settling" if progress >= 1 else "acting"
        room_object_ids = {
            str(obj.get("id") or "")
            for obj in self.objects()
            if obj.get("id")
        }
        return {
            "server_time": stamp,
            "clock": local_now.strftime("%H:%M"),
            "day_phase": day_phase,
            "weather": {"name": weather_name, "icon": weather_icon},
            "season": season,
            "environment": environment,
            "festival": festival,
            "room": room.get("id"),
            "room_name": room.get("name"),
            "position": dict(self.data.get("position") or {}),
            "journey": self._journey_public(stamp),
            "world_map": self._world_map(),
            "house_map": self._house_map(),
            "lifecycle": lifecycle,
            "object_states": {
                object_id: value
                for object_id, value in self.data.get("object_states", {}).items()
                if object_id in room_object_ids
            },
            "stats": [
                {"id": key, "label": STAT_LABELS[key], "value": self.data["stats"][key]}
                for key in STAT_KEYS
            ],
            "dominant_stat": category,
            "mood_tags": self._mood_tags(),
            "bond": self._bond_info(),
            "affection": {
                "pet_ready": stamp >= float(self.data.get("pet_cooldown_until", 0) or 0),
                "pet_cooldown_s": max(
                    0,
                    int(round(float(self.data.get("pet_cooldown_until", 0) or 0) - stamp)),
                ),
                "company_ready": stamp >= float(
                    self.data.get("company_cooldown_until", 0) or 0
                ),
                "company_cooldown_s": max(
                    0,
                    int(
                        round(
                            float(self.data.get("company_cooldown_until", 0) or 0)
                            - stamp
                        )
                    ),
                ),
            },
            "bond_events": list(self.data.get("bond_events", []))[:8],
            "wallet": int(self.data["wallet"]),
            "bag": bag,
            "bag_slots": int(self.options.bag_slots),
            "activity": (
                {
                    **activity,
                    "progress": progress,
                }
                if isinstance(activity, dict) else None
            ),
            "mood_line": mood_line,
            "log": list(self.data["log"]),
            "wants": [
                {"id": key, "value": int(value)}
                for key, value in self.data["wants"].items()
            ],
            "autonomy": {
                "enabled": bool(self.data["autonomy"].get("enabled", True)),
                "thought": str(self.data["autonomy"].get("last_thought") or ""),
            },
            "intent": self.data.get("intent"),
            "diary": list(self.data["diary"]),
            "keepsakes": list(self.data["keepsakes"]),
            "served_dish": (
                {
                    "id": self.data["served_dish"],
                    "name": (self._product(str(self.data["served_dish"])) or {}).get("name", ""),
                }
                if self.data.get("served_dish") else None
            ),
            "daily_special": self._daily_special(stamp),
            "food_preferences": food_preferences[:8],
            "favorite_food": (
                {
                    "id": str(self.data.get("favorite_food")),
                    "name": favorite.get("name", ""),
                }
                if favorite else None
            ),
            "daily": self._public_daily(),
            "arcade": {
                "tickets": int(self.data.get("tickets", 0)),
                "prizes": [
                    {
                        **prize,
                        "owned": prize["id"] in owned_prizes,
                    }
                    for prize in ARCADE_PRIZES
                ],
            },
            "daily_stamps": list(self.data.get("daily_stamps", [])),
            "social": {
                "resident": SingleResidentAdapter.capabilities(),
                "visitor": ReservedVisitorAdapter.capabilities(),
            },
            "board_game": self._public_board_game(),
            "layout": dict(self.data["layout"].get(str(self.data["room"])) or {}),
            "house_layout": {
                room_id: {
                    object_id: dict(position)
                    for object_id, position in entries.items()
                }
                for room_id, entries in self.data["layout"].items()
                if isinstance(entries, dict)
            },
            "custom_objects": list(
                self.data["custom_objects"].get(str(self.data["room"]), [])
            ),
            "mini_game": self._public_mini_game(),
        }

    @_synchronized
    def command(self, text: str, now: float | None = None) -> dict[str, Any]:
        """Small deterministic command parser used when the host sends raw text."""
        value = (text or "").strip()
        if any(word in value for word in ("停下", "取消", "别做了")):
            return self.stop(now)
        stamp = now or time.time()
        self._advance(stamp)
        if self._busy():
            return {"ok": False, "error": "正在做别的事，可以先让我停下"}
        if any(word in value for word in ("摸头", "摸摸头", "揉揉头")):
            return self.pet_cat(stamp)
        if any(word in value for word in ("贴贴", "陪我发呆", "陪我待", "靠一会儿")):
            return self.company(stamp)
        if "心愿" in value:
            wish = self._public_daily().get("wish")
            if isinstance(wish, dict):
                return {
                    "ok": True,
                    "summary": (
                        f"{wish['title']}，进度 {wish['progress']}/{wish['need']}"
                    ),
                    "state": self.snapshot(stamp),
                }
        if any(word in value for word in ("今日目标", "每日任务")):
            daily = self._public_daily()
            summary = "；".join(
                f"{task['title']} {task['progress']}/{task['need']}"
                for task in daily["tasks"]
            )
            return {
                "ok": True,
                "summary": summary or "今天还没有安排目标",
                "state": self.snapshot(stamp),
            }
        if "奖票" in value and "兑换" not in value:
            return {
                "ok": True,
                "summary": f"现在有 {int(self.data.get('tickets', 0))} 张电玩奖票",
                "state": self.snapshot(stamp),
            }
        if any(word in value for word in ("兑换", "换奖品")):
            prize = next(
                (item for item in ARCADE_PRIZES if str(item["name"]) in value),
                None,
            )
            if prize:
                if self.data["room"] != "arcade":
                    return self.travel_start(
                        "arcade",
                        stamp,
                        pending={"type": "redeem_prize", "room": "arcade", "prize": prize["id"]},
                    )
                return self.redeem_prize(str(prize["id"]), stamp)
        if any(word in value for word in ("领取", "收下")) and any(
            word in value for word in ("目标", "奖励", "任务")
        ):
            self._ensure_daily(stamp)
            claimable = [
                task
                for task in self.data["daily"]["tasks"]
                if not task.get("claimed")
                and int(task.get("progress", 0) or 0)
                >= int(task.get("need", 1) or 1)
            ]
            if claimable:
                chosen = next(
                    (
                        task
                        for task in claimable
                        if str(task.get("title") or "") in value
                    ),
                    claimable[0],
                )
                return self.claim_daily(str(chosen["id"]), stamp)
        negative = any(
            word in value
            for word in ("不玩", "不想玩", "不下", "不想下", "别玩", "别下")
        )
        if any(word in value for word in ("退出小游戏", "退出扫雷", "退出翻牌")):
            return self.mini_quit(stamp)
        if board_game := self.data.get("board_game"):
            if isinstance(board_game, dict) and negative and "棋" in value:
                return self.board_quit(stamp)
            if re.fullmatch(r"[a-oA-O]\s*\d{1,2}|[a-iA-I]\d[a-iA-I]\d", value):
                return self.board_move(value, stamp)
        if "扫雷" in value and not negative:
            if self.data["room"] != "arcade":
                return self.travel_start(
                    "arcade",
                    stamp,
                    pending={"type": "mini_start", "room": "arcade", "game": "mines"},
                )
            return self.mini_start("mines", stamp)
        if any(word in value for word in ("翻牌", "记忆游戏")) and not negative:
            if self.data["room"] != "arcade":
                return self.travel_start(
                    "arcade",
                    stamp,
                    pending={"type": "mini_start", "room": "arcade", "game": "memory"},
                )
            return self.mini_start("memory", stamp)
        board_words = (
            (("五子棋",), "gomoku"),
            (("国际象棋",), "chess"),
            (("象棋",), "xiangqi"),
        )
        for words, kind in board_words:
            if negative or not any(word in value for word in words):
                continue
            if self.data["room"] != "arcade":
                return self.travel_start(
                    "arcade",
                    stamp,
                    pending={"type": "board_start", "room": "arcade", "game": kind},
                )
            return self.board_start(kind, stamp)
        if "吃饭" in value and self.data.get("served_dish"):
            if self.data["room"] != "restaurant":
                return self.travel_start(
                    "restaurant",
                    stamp,
                    pending={"type": "eat_meal", "room": "restaurant"},
                )
            return self.eat_meal(stamp)
        if negative and isinstance(self.data.get("mini_game"), dict):
            return self.mini_quit(stamp)
        room_words = (
            (("回家", "小屋", "玄关"), "home"),
            (("客厅",), "living"),
            (("卧室",), "bedroom"),
            (("厨房",), "kitchen"),
            (("卫生间", "浴室"), "bathroom"),
            (("阳台",), "balcony"),
            (("公园", "散步"), "park"),
            (("小卖部", "商店", "买东西"), "shop"),
            (("汤屋", "温泉", "泡汤"), "onsen"),
            (("电玩城", "街机"), "arcade"),
            (("餐厅", "吃饭"), "restaurant"),
        )
        for words, room_id in room_words:
            if any(word in value for word in words):
                return self.travel_start(room_id, stamp)
        action_words = (
            (("睡觉", "午睡", "猫娘床"), "cat_bed", "nap"),
            (("换衣服", "衣柜"), "wardrobe", "choose"),
            (("纪念盒", "纪念物"), "private_keepsake_box", "open"),
            (("看鱼", "鱼缸"), "fish_tank", "watch"),
            (("写日记", "日记"), "desk", "journal"),
            (("看书", "读书"), "bookshelf", "read"),
            (("晒太阳", "窗边"), "home_window", "sunlight"),
            (("打滚",), "soft_rug", "roll"),
            (("喝茶",), "tea_table", "tea"),
            (("听歌", "唱片"), "record_player", "listen"),
            (("照镜子", "试发夹"), "mirror", "pose"),
            (("整理毛线",), "yarn_basket", "sort"),
            (("做饭", "炒菜", "煮饭"), "stove", "cook"),
            (("洗碗",), "kitchen_sink", "wash"),
            (("冰箱",), "fridge", "open"),
            (("泡澡", "浴缸"), "bathtub", "bathe"),
            (("淋浴", "洗澡"), "bathroom_shower", "shower"),
            (("洗漱", "刷牙", "洗脸"), "bathroom_sink", "brush"),
            (("洗衣服", "洗衣机"), "washing_machine", "laundry"),
            (("晾衣服",), "drying_rack", "laundry"),
            (("浇花", "浇水"), "flower_box", "water"),
            (("树荫", "乘凉"), "big_tree", "shade"),
            (("捡叶子", "捡落叶"), "big_tree", "leaf"),
            (("秋千",), "swing", "swing"),
            (("滑滑梯", "滑梯"), "slide", "slide"),
            (("转马",), "carousel", "spin"),
            (("木桥", "看流水"), "bridge", "look"),
            (("芦苇",), "riverbank", "reeds"),
            (("钓鱼",), "pier", "fish"),
            (("看云", "发呆"), "bench", "clouds"),
            (("放风筝",), "meadow", "kite"),
            (("泡汤", "泡温泉"), "onsen_soak", "soak"),
            (("汤屋淋浴",), "onsen_shower", "shower"),
            (("泡脚",), "foot_bath", "soak_feet"),
            (("冷水池",), "cold_pool", "dip"),
            (("汤屋牛奶",), "onsen_milk", "milk"),
            (("抓毛线", "抓娃娃"), "claw_machine", "play"),
            (("节拍",), "rhythm_machine", "play"),
            (("拍照", "拍立得"), "photo_booth", "photo"),
            (("扭蛋",), "capsule_machine", "capsule"),
            (("冰淇淋",), "icecream_cabinet", "browse"),
        )
        for words, object_id, use_id in action_words:
            if not any(word in value for word in words):
                continue
            for room in self.rooms():
                if any(obj.get("id") == object_id for obj in room.get("objects", [])):
                    if room.get("id") == self.data["room"]:
                        return self.interact(object_id, use_id, stamp)
                    target_room = str(room.get("id"))
                    return self.travel_start(
                        target_room,
                        stamp,
                        pending={
                            "type": "interact",
                            "room": target_room,
                            "object_id": object_id,
                            "use_id": use_id,
                        },
                    )
        generic_matches: list[tuple[int, dict[str, Any], dict[str, Any]]] = []
        for room in self.rooms():
            for obj in room.get("objects", []):
                object_name = str(obj.get("name") or "")
                for use in obj.get("uses", []):
                    label = str(use.get("label") or "")
                    score = max(
                        len(object_name) if object_name and object_name in value else 0,
                        len(label) if label and label in value else 0,
                    )
                    if score:
                        generic_matches.append((score, room, obj))
        if generic_matches:
            _, room, obj = max(generic_matches, key=lambda item: item[0])
            use = next(
                (
                    item
                    for item in obj.get("uses", [])
                    if str(item.get("label") or "") in value
                ),
                obj.get("uses", [{}])[0],
            )
            if room.get("id") != self.data["room"]:
                return self.travel_start(
                    str(room.get("id")),
                    stamp,
                    pending={
                        "type": "interact",
                        "room": str(room.get("id")),
                        "object_id": str(obj.get("id")),
                        "use_id": str(use.get("id")),
                    },
                )
            return self.interact(str(obj.get("id")), str(use.get("id")), stamp)
        for product in self.products():
            name = str(product.get("name", ""))
            if name and name in value:
                if str(product.get("id")) in self.data["bag"]:
                    return self.eat(str(product["id"]), stamp)
                if product.get("shelf") == "restaurant":
                    if self.data["room"] == "restaurant":
                        return self.order(str(product["id"]), stamp)
                    return self.travel_start(
                        "restaurant",
                        stamp,
                        pending={
                            "type": "order",
                            "room": "restaurant",
                            "product": str(product["id"]),
                        },
                    )
                if self.data["room"] == "shop":
                    return self.buy(str(product["id"]), stamp)
                return self.travel_start(
                    "shop",
                    stamp,
                    pending={
                        "type": "buy",
                        "room": "shop",
                        "product": str(product["id"]),
                    },
                )
        return {
            "ok": False,
            "error": "没听懂要做什么，可以说去公园、睡觉、钓鱼、扫雷或买水",
        }


class CabinSessionStore:
    MAX_SESSIONS = 256
    SESSION_TTL_S = 7 * 24 * 60 * 60

    def __init__(
        self,
        world: dict[str, Any],
        save_dir: Path,
        options: CabinOptions,
    ) -> None:
        self.world = world
        self.save_dir = save_dir
        self.options = options
        self._games: dict[str, CabinGame] = {}
        self._last_access: dict[str, float] = {}
        self._store_lock = threading.RLock()

    def get(self, key: str) -> CabinGame:
        with self._store_lock:
            self._prune_sessions()
            if key in self._games:
                self._last_access[key] = time.time()
                return self._games[key]
            game = CabinGame(
                self.world,
                self.options,
                safe_session_file(self.save_dir, key),
            )
            self._games[key] = game
            self._last_access[key] = time.time()
            return game

    def all(self) -> Iterable[CabinGame]:
        with self._store_lock:
            return list(self._games.values())

    def tick_all(self, now: float | None = None) -> int:
        started = 0
        self._prune_sessions(now)
        for game in self.all():
            if game.autonomy_tick(now).get("ok"):
                started += 1
        return started

    def _prune_sessions(self, now: float | None = None) -> None:
        stamp = now or time.time()
        with self._store_lock:
            cutoff = stamp - self.SESSION_TTL_S
            stale = [
                key
                for key, last_seen in self._last_access.items()
                if last_seen < cutoff
            ]
            for key in stale:
                self._games.pop(key, None)
                self._last_access.pop(key, None)
            while len(self._games) > self.MAX_SESSIONS:
                oldest = min(
                    self._last_access,
                    key=lambda key: self._last_access[key],
                )
                self._games.pop(oldest, None)
                self._last_access.pop(oldest, None)
