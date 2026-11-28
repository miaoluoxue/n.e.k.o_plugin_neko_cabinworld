from __future__ import annotations

import json
import tomllib
from pathlib import Path

from core.boardgame import BOARDS

ROOT = Path(__file__).resolve().parent.parent


def test_manifest_and_static_bundle():
    manifest = tomllib.loads((ROOT / "plugin.toml").read_text(encoding="utf-8"))
    assert manifest["plugin"]["id"] == "neko_cabinworld"
    assert manifest["plugin"]["entry"].endswith(":NekoCabinWorldPlugin")
    assert manifest["plugin"]["ui"]["panel"][0]["entry"] == "static/house-v2/index.html"
    index = (ROOT / "static" / "house-v2" / "index.html").read_text(encoding="utf-8")
    for element_id in (
        "scene",
        "room-name",
        "room-note",
        "hover-name",
        "world-bubble",
        "object-actions",
        "action-list",
        "layout-tools",
        "layout-selection",
    ):
        assert index.count(f'id="{element_id}"') == 1
    assert not (ROOT / "static" / "index.html").exists()
    assert not (ROOT / "static" / "app.js").exists()
    assert not (ROOT / "static" / "v2").exists()


def test_asset_prompt_document_covers_independent_asset_groups():
    prompts = (ROOT / "docs" / "ASSET-PROMPTS.md").read_text(encoding="utf-8")
    for heading in (
        "## UI 素材",
        "## 猫娘角色素材",
        "## 房间底图",
        "## 场景家具与物件",
        "## 商品和餐点图标",
        "## 小游戏与棋盘",
        "## 特效素材",
        "## 宣传与市场素材",
    ):
        assert heading in prompts
    assert "横屏桌面浏览器优先" in prompts
    assert "手机是辅助" in prompts
    assert prompts.count("```text") >= 30
    assert "## 场景对象动画（后续可选）" in prompts
    progress = (ROOT / "docs" / "ASSET-PROGRESS.md").read_text(encoding="utf-8")
    assert "本仓库当前只维护 V2 连续住宅" in progress
    assert "48/48 件家具" in progress


def test_v2_runtime_assets_are_present():
    asset_root = ROOT / "static" / "assets"
    assert (asset_root / "cat" / "cat-idle-v2.png").is_file()
    assert (asset_root / "cat" / "cat-walk-source-v1.png").is_file()
    fourdir = asset_root / "cat" / "cat-walk-fourdir-v1.png"
    assert fourdir.is_file() and fourdir.stat().st_size > 250_000
    world = json.loads((ROOT / "static" / "world.json").read_text(encoding="utf-8"))
    house_rooms = [
        room for room in world["rooms"] if room.get("context") == "house"
    ]
    assert len(house_rooms) == 6
    for room in house_rooms:
        assert room["topdown"] is True
        assert "base_asset" not in room
        assert not any("sprite" in obj for obj in room["objects"])
    appliance_objects = [
        obj for room in house_rooms for obj in room["objects"]
        if obj.get("id") in {
            "microwave", "rice_cooker", "electric_kettle", "air_fryer",
            "coffee_machine", "air_purifier", "robot_vacuum", "hair_dryer",
            "table_lamp", "humidifier",
        }
    ]
    assert {obj["id"] for obj in appliance_objects} == {
        "microwave",
        "rice_cooker",
        "electric_kettle",
        "air_fryer",
        "coffee_machine",
        "air_purifier",
        "robot_vacuum",
        "hair_dryer",
        "table_lamp",
        "humidifier",
    }
    assert (ROOT / "static" / "iso-room.js").is_file()
    assert (ROOT / "static" / "vendor" / "furniture" / "assets.js").is_file()
    v2 = ROOT / "static" / "house-v2"
    for name in (
        "index.html",
        "main.js",
        "cabin-house.js",
        "post-pipeline.js",
        "styles.css",
    ):
        assert (v2 / name).is_file()
    assert (v2 / "vendor" / "three.module.js").is_file()
    assert not (asset_root / "rooms").exists()
    assert not (asset_root / "props").exists()
    assert not (asset_root / "animations").exists()


def test_house_v2_lighting_is_local_and_smoke_testable():
    root = ROOT / "static" / "house-v2"
    html = (root / "index.html").read_text(encoding="utf-8")
    main = (root / "main.js").read_text(encoding="utf-8")
    scene = (root / "cabin-house.js").read_text(encoding="utf-8")
    post = (root / "post-pipeline.js").read_text(encoding="utf-8")
    assert 'canvas id="scene"' in html
    assert 'id="light-toggle"' in html
    assert 'id="layout-toggle"' in html
    assert 'type="module"' in html
    assert "https://" not in html
    assert "https://" not in main
    assert "https://" not in scene
    assert "renderer.shadowMap.autoUpdate = false" in main
    assert "renderer.shadowMap.enabled = QUALITY !== \"low\"" in main
    assert "new THREE.DirectionalLight" in scene
    assert "new THREE.HemisphereLight" in scene
    assert "buildLightPatches()" in scene
    assert "markShadowDirty()" in scene
    assert "new HousePostPipeline" in main
    assert "HalfFloatType" in post
    assert "BLOOM_DOWN_FRAGMENT" in post
    assert "aces(" in post
    assert "class HousePostPipeline" in post
    assert "https://" not in post

    wall_root = ROOT / "static" / "assets" / "materials" / "walls"
    wall_assets = (
        "living-wallpaper-gpt-v1",
        "home-wallpaper-linen-v1",
        "bedroom-wallpaper-rose-v1",
        "kitchen-wall-tile-cream-v1",
        "bathroom-wall-tile-aqua-v1",
        "balcony-wall-stucco-v1",
    )
    for name in wall_assets:
        for suffix in ("", "-normal", "-roughness"):
            path = wall_root / f"{name}{suffix}.webp"
            assert path.is_file()
            assert path.stat().st_size > 2_000
    floor_root = ROOT / "static" / "assets" / "materials" / "floors"
    for name in (
        "home-terrazzo-v1",
        "living-oak-planks-v1",
        "bedroom-honey-planks-v1",
        "kitchen-cream-checker-v1",
        "bathroom-mint-mosaic-v1",
        "balcony-teak-deck-v1",
    ):
        path = floor_root / f"{name}.webp"
        assert path.is_file()
        assert path.stat().st_size > 5_000
    assert "wallArtTexture" in scene
    assert "wallArtNormalTexture" in scene
    assert "wallArtRoughnessTexture" in scene

    actor = (root / "yui-actor.js").read_text(encoding="utf-8")
    model = ROOT / "static" / "assets" / "models" / "yui.vrm"
    assert model.is_file() and model.stat().st_size > 40_000_000
    motion = ROOT / "static" / "assets" / "models" / "yui-motion.glb"
    assert motion.is_file() and motion.stat().st_size > 300_000
    assert (root / "vendor" / "GLTFLoader.js").is_file()
    assert "new YuiActor" in scene
    assert "EYE_Blink" in actor
    assert "MTH_A" in actor
    assert "UpperArmL" in actor
    assert "UpperLegL" in actor
    assert "applyLegIk" in actor
    assert "applyArmIk" in actor
    assert "orientHandToForearm" in actor
    assert "applyFingerPose" in actor
    assert "playHeadGesture" in actor
    assert "updateUpperBodyMotion" in actor
    assert "updateFacing" in actor
    assert "this.visemes[vowel] += (target - this.visemes[vowel])" in actor
    assert "updateSecondaryMotion" in actor
    assert "Hun_Unarmed_Run_Fwd_Loop" not in actor
    assert "loadAsync(this.motionUrl)" not in actor
    assert "Math.exp(-Math.max(dt, 0.001) * 12)" in actor
    assert "z = -halfStride + halfStride * 2 * t" in actor
    assert "z = halfStride - halfStride * 2 * eased" in actor
    assert "renderSize" in scene
    assert "betweenCameraAndTarget" in scene
    assert "rankedDistance" in scene
    assert "gltf-loader" not in actor
    assert "https://" not in actor


def test_house_v2_loads_and_uses_furniture_library():
    root = ROOT / "static" / "house-v2"
    main = (root / "main.js").read_text(encoding="utf-8")
    scene = (root / "cabin-house.js").read_text(encoding="utf-8")
    furniture = (ROOT / "static" / "iso-room.js").read_text(encoding="utf-8")
    library = (ROOT / "static" / "vendor" / "furniture" / "assets.js").read_text(
        encoding="utf-8"
    )
    license_file = ROOT / "static" / "vendor" / "furniture" / "LICENSE.txt"

    assert "Kenney Furniture Kit" in library
    assert "CC0-1.0" in library
    assert license_file.is_file()
    assert "Creative Commons Zero, CC0" in license_file.read_text(encoding="utf-8")
    assert "window.THREE = THREE" in main
    assert "../vendor/furniture/assets.js" in main
    assert "buildFromFurnitureLibrary" in furniture
    for builder in (
        'cat_bed: "bed"',
        'wardrobe: "wardrobe"',
        'desk: "desk"',
        'sofa: "sofa"',
        'living_tv: "tv"',
        'bookshelf: "shelf"',
        'tea_table: "table"',
        'floor_lamp: "lamp"',
        'living_plant: "plant"',
        'balcony_chair: "chair"',
        'fridge: "fridge"',
        'kitchen_counter: "kitchenCounter"',
        'stove: "stove"',
        'kitchen_sink: "kitchenSink"',
        'dining_table: "diningTable"',
        'bathroom_sink: "bathroomSink"',
        'bathtub: "bathtub"',
        'washing_machine: "washer"',
        'entry_bench: "bench"',
        'coat_rack: "coatRack"',
        'microwave: "microwave"',
        'coffee_machine: "coffeeMachine"',
        'table_lamp: "tableLamp"',
        'soft_rug: "rug"',
    ):
        assert builder in furniture
    assert "using procedural fallback" in furniture
    assert "FURNITURE_GRID = 0.25" in scene
    assert "WALL_ATTACH_DISTANCE = 0.62" in scene
    three = ROOT / "static" / "vendor" / "three"
    for name in ("three.module.js", "GLTFLoader.js", "BufferGeometryUtils.js"):
        assert (three / name).stat().st_size > 10_000
    assert "MIT License" in (three / "LICENSE.txt").read_text(encoding="utf-8")


def test_kenney_models_are_complete_valid_glb_assets():
    model_root = ROOT / "static" / "vendor" / "furniture" / "models"
    expected = {
        "bedDouble", "bookcaseClosedDoors", "desk", "bookcaseOpen",
        "loungeSofaLong", "cabinetTelevision", "televisionModern", "tableCoffee",
        "lampRoundFloor", "pottedPlant", "loungeChair", "kitchenFridgeLarge",
        "kitchenCabinet", "kitchenStoveElectric", "kitchenSink", "tableCrossCloth",
        "bathroomSink", "bathtub", "washer", "benchCushion", "coatRackStanding",
        "kitchenMicrowave", "kitchenCoffeeMachine", "lampRoundTable", "rugRounded",
    }
    assert {path.stem for path in model_root.glob("*.glb")} == expected
    library = (model_root.parent / "assets.js").read_text(encoding="utf-8")
    for name in sorted(expected):
        assert f'"{name}"' in library
        data = (model_root / f"{name}.glb").read_bytes()
        assert data[:4] == b"glTF"
        assert int.from_bytes(data[4:8], "little") == 2
        assert int.from_bytes(data[8:12], "little") == len(data)
        json_length = int.from_bytes(data[12:16], "little")
        assert data[16:20] == b"JSON"
        document = json.loads(data[20:20 + json_length])
        assert document["asset"]["version"] == "2.0"
        assert document.get("meshes")


def test_world_and_config_are_data_only():
    world = json.loads((ROOT / "static" / "world.json").read_text(encoding="utf-8"))
    config = json.loads(
        (ROOT / "data" / "config" / "game.json").read_text(encoding="utf-8")
    )
    assert {room["id"] for room in world["rooms"]} == {
        "home",
        "living",
        "bedroom",
        "kitchen",
        "bathroom",
        "balcony",
        "park",
        "shop",
        "onsen",
        "arcade",
        "restaurant",
    }
    assert config["bag_slots"] == 12


def test_world_links_ids_and_catalog_references_are_consistent():
    world = json.loads((ROOT / "static" / "world.json").read_text(encoding="utf-8"))
    room_ids = {room["id"] for room in world["rooms"]}
    shelves = {product["shelf"] for product in world["products"]}
    product_ids = [product["id"] for product in world["products"]]
    assert len(product_ids) == len(set(product_ids))
    for room in world["rooms"]:
        object_ids = [obj["id"] for obj in room["objects"]]
        assert len(object_ids) == len(set(object_ids))
        for obj in room["objects"]:
            assert 30 <= obj["x"] <= 930
            assert 190 <= obj["y"] <= 480
            if obj.get("portal"):
                assert obj["portal"] in room_ids
            if obj.get("shop"):
                assert obj["shop"] in shelves
            if obj.get("menu"):
                assert obj["menu"] == "restaurant"
            if obj.get("mini"):
                assert obj["mini"] in {"memory", "mines"}
            if obj.get("prize_shop"):
                assert obj["id"] == "prize_shelf"
            for game in obj.get("games", []):
                assert game in BOARDS
