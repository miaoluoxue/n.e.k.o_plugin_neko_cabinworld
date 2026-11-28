import * as THREE from "./vendor/three.module.js";
import { mergeGeometries } from "./vendor/BufferGeometryUtils.js";
import { TOPDOWN_LAYOUTS } from "../topdown.js";
import { createFurnitureEntity } from "../iso-room.js?v=furniture-models-11";
import { YuiActor } from "./yui-actor.js?v=yui3d-49";

const PALETTE = Object.freeze({
  paper: 0xfff4e4,
  wall: 0xf0dfcb,
  wallLight: 0xfff8ea,
  wallDeep: 0xd9bea1,
  trim: 0x7c665b,
  wood: 0xc88f62,
  woodDark: 0x76513f,
  plum: 0x555c80,
  plumDeep: 0x383d59,
  mint: 0xa8d3bd,
  mintDeep: 0x6d9f89,
  rose: 0xdfa3ad,
  gold: 0xe8bd6c,
  ink: 0x36333d,
  glass: 0xbfe8e8,
  water: 0x91d0d4,
});

const WALL_STYLES = Object.freeze({
  home: {
    base: "#eadfce",
    accent: "#9fb9a9",
    trim: "#f5ece0",
    pattern: "linen",
    panel: true,
    material: "home-wallpaper-linen-v1",
  },
  living: {
    base: "#efe7d8",
    accent: "#abc1b2",
    trim: "#f8f0e4",
    pattern: "damask",
    panel: true,
    material: "living-wallpaper-gpt-v1",
  },
  bedroom: {
    base: "#efded8",
    accent: "#d4a5ae",
    trim: "#f8eee7",
    pattern: "floral",
    panel: true,
    material: "bedroom-wallpaper-rose-v1",
  },
  kitchen: {
    base: "#ead9b9",
    accent: "#bf9864",
    trim: "#f4e8d2",
    pattern: "subway",
    panel: false,
    material: "kitchen-wall-tile-cream-v1",
  },
  bathroom: {
    base: "#d8e8e3",
    accent: "#86b4ad",
    trim: "#edf5f1",
    pattern: "subway",
    panel: false,
    material: "bathroom-wall-tile-aqua-v1",
  },
  balcony: {
    base: "#e6ddcd",
    accent: "#a9bd9c",
    trim: "#f0e8da",
    pattern: "stucco",
    panel: false,
    material: "balcony-wall-stucco-v1",
  },
});

const FLOOR_MATERIALS = Object.freeze({
  home: "home-terrazzo-v1",
  living: "living-oak-planks-v1",
  bedroom: "bedroom-honey-planks-v1",
  kitchen: "kitchen-cream-checker-v1",
  bathroom: "bathroom-mint-mosaic-v1",
  balcony: "balcony-teak-deck-v1",
});

export const HOUSE_ROOMS = Object.freeze({
  bedroom: {
    id: "bedroom",
    name: "卧室",
    note: "猫窝、床、书桌和衣柜围成安静的私人空间。",
    x0: 0,
    z0: 0,
    x1: 3.8,
    z1: 4.8,
    floor: "wood",
    accent: 0xd9b6ad,
  },
  home: {
    id: "home",
    name: "玄关",
    note: "换鞋凳、鞋柜、衣帽架和暖灯落在进门这一小块空间。",
    x0: 0,
    z0: 4.8,
    x1: 3.8,
    z1: 8.6,
    floor: "stone",
    accent: 0xb5cfbc,
  },
  living: {
    id: "living",
    name: "客厅",
    note: "全屋中枢：沙发、茶几、电视、小鱼缸和通往各房间的门。",
    x0: 3.8,
    z0: 0,
    x1: 9.8,
    z1: 8.6,
    floor: "wood",
    accent: 0x9fc8b2,
  },
  kitchen: {
    id: "kitchen",
    name: "厨房",
    note: "料理台、灶台、冰箱和十件小家电都落在真实台面上。",
    x0: 9.8,
    z0: 0,
    x1: 13.6,
    z1: 4.8,
    floor: "tile",
    accent: 0xe2bd83,
  },
  bathroom: {
    id: "bathroom",
    name: "卫生间",
    note: "浴缸、淋浴、洗漱台和洗衣区保持完整可走动的动线。",
    x0: 9.8,
    z0: 4.8,
    x1: 13.6,
    z1: 8.6,
    floor: "tile",
    accent: 0x9abfc0,
  },
  balcony: {
    id: "balcony",
    name: "阳台",
    note: "玻璃栏杆、花箱、晾衣架和猫爬架沿南侧展开。",
    x0: 3.8,
    z0: 8.6,
    x1: 9.8,
    z1: 11.25,
    floor: "deck",
    accent: 0xb5ce93,
  },
});

export const ROOM_CAMERAS = Object.freeze({
  overview: {
    target: [6.75, 0.65, 5.25],
    radius: 18.8,
    az: 0.72,
    elev: 0.76,
  },
  bedroom: {
    target: [1.9, 0.48, 2.42],
    radius: 9.5,
    az: 0.7,
    elev: 0.76,
  },
  home: {
    target: [1.9, 0.46, 6.72],
    radius: 9.1,
    az: 0.7,
    elev: 0.76,
  },
  living: {
    target: [6.8, 0.64, 4.6],
    radius: 9.8,
    az: 0.74,
    elev: 0.65,
  },
  kitchen: {
    target: [11.7, 0.46, 2.4],
    radius: 9.2,
    az: 0.74,
    elev: 0.72,
  },
  bathroom: {
    target: [11.7, 0.46, 6.7],
    radius: 9.3,
    az: 0.74,
    elev: 0.74,
  },
  balcony: {
    target: [6.8, 0.44, 9.85],
    radius: 8.8,
    az: 0.66,
    elev: 0.68,
  },
});

const ROOM_ORDER = ["bedroom", "home", "living", "kitchen", "bathroom", "balcony"];
const HOUSE_ROOM_IDS = new Set(ROOM_ORDER);
const FLOOR_GAME_BOUNDS = Object.freeze({
  x0: 62,
  y0: 112,
  width: 836,
  height: 386,
});
const CELL_SIZE = 0.22;
const CAT_RADIUS = 0.14;
const FURNITURE_GRID = 0.25;
const WALL_ATTACH_DISTANCE = 0.62;
const DOOR_CLEARANCE = 0.08;
const VERTICAL_TOUCH_EPSILON = 0.02;
const DEFAULT_FURNITURE_HEIGHT = 0.6;
const SURFACE_TEXTURES = new Map();
const WALL_TEXTURES = new Map();
let TOON_GRADIENT = null;
let FURNITURE_SHADOW_TEXTURE = null;
const NON_BLOCKING_FURNITURE = new Set(["soft_rug", "entry_mirror"]);
const TABLETOP_IDS = new Set([
  "microwave",
  "rice_cooker",
  "electric_kettle",
  "air_fryer",
  "coffee_machine",
  "hair_dryer",
  "table_lamp",
]);
const SUPPORT_HEIGHT = Object.freeze({
  kitchen_counter: 0.86,
  stove: 0.88,
  kitchen_sink: 0.9,
  dining_table: 0.76,
  desk: 0.82,
  bathroom_sink: 0.84,
});

// V2 uses a continuous house, so it cannot inherit every isolated-room
// coordinate from the old six-canvas renderer. These defaults leave doors and
// walking lanes clear while keeping furniture against the real V2 walls.
const V2_DEFAULT_LAYOUTS = Object.freeze({
  home: {
    shoe_cabinet: { x: 315, y: 163 },
    coat_rack: { x: 744, y: 203 },
    entry_mirror: { x: 546, y: 128 },
    umbrella_stand: { x: 678, y: 356 },
    entry_bench: { x: 282, y: 386 },
  },
  living: {
    bookshelf: { x: 107, y: 184, rotation: 1 },
    record_player: { x: 793, y: 130 },
    living_tv: { x: 480, y: 131 },
    fish_tank: { x: 849, y: 175, rotation: 1 },
    sofa: { x: 341, y: 435, rotation: 2 },
    tea_table: { x: 341, y: 388 },
    soft_rug: { x: 341, y: 397 },
    floor_lamp: { x: 132, y: 247 },
    living_plant: { x: 125, y: 458 },
    floor_cushion: { x: 578, y: 428 },
    air_purifier: { x: 835, y: 336 },
    robot_vacuum: { x: 696, y: 359 },
  },
  bedroom: {
    cat_bed: { x: 344, y: 200 },
    wardrobe: { x: 790, y: 221, rotation: 1 },
    mirror: { x: 856, y: 341, rotation: 1 },
    desk: { x: 273, y: 345 },
    table_lamp: { x: 273, y: 345, elevation: 0.82 },
    humidifier: { x: 168, y: 422 },
    yarn_basket: { x: 645, y: 458 },
    private_keepsake_box: { x: 326, y: 462 },
  },
  kitchen: {
    fridge: { x: 183, y: 397 },
    kitchen_counter: { x: 381, y: 151 },
    microwave: { x: 195, y: 151, elevation: 0.86 },
    rice_cooker: { x: 335, y: 151, elevation: 0.86 },
    coffee_machine: { x: 465, y: 151, elevation: 0.86 },
    electric_kettle: { x: 590, y: 151, elevation: 0.86 },
    stove: { x: 786, y: 249, rotation: 1 },
    kitchen_sink: { x: 767, y: 156 },
    pantry: { x: 447, y: 402, rotation: 1 },
    dining_table: { x: 762, y: 399, rotation: 1 },
    air_fryer: { x: 762, y: 399, elevation: 0.76 },
  },
  bathroom: {
    bathroom_sink: { x: 781, y: 205, rotation: 1 },
    hair_dryer: { x: 781, y: 205, elevation: 0.84 },
    bathroom_shower: { x: 722, y: 386 },
    bathtub: { x: 326, y: 214 },
    washing_machine: { x: 183, y: 432 },
    cleaning_cabinet: { x: 436, y: 458 },
  },
  balcony: {
    flower_box: { x: 139, y: 185 },
    drying_rack: { x: 327, y: 352 },
    balcony_chair: { x: 647, y: 374 },
    cat_tree: { x: 821, y: 192 },
    pet_cat: { x: 759, y: 309 },
    watering_can: { x: 173, y: 403 },
  },
});

const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

function materialCacheKey(source) {
  const color = source?.color?.getHexString?.() || "none";
  return [
    color,
    source?.map?.uuid || "nomap",
    source?.transparent ? "t" : "o",
    Number(source?.opacity ?? 1).toFixed(2),
    source?.side ?? THREE.FrontSide,
  ].join(":");
}

function surfaceKindFromColor(color) {
  const red = color.r * 255;
  const green = color.g * 255;
  const blue = color.b * 255;
  const high = Math.max(red, green, blue);
  const low = Math.min(red, green, blue);
  if (red > green * 1.22 && green > blue * 1.08) return "wood";
  if (high - low < 22) return high < 115 ? "painted" : "plaster";
  if (green > red && blue > red) return high > 164 ? "ceramic" : "painted";
  if (red > green && blue > green) return "fabric";
  return "plaster";
}

function toonGradient() {
  if (TOON_GRADIENT) return TOON_GRADIENT;
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 1;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(4, 1);
  for (let index = 0; index < 4; index += 1) {
    const shade = [92, 156, 218, 255][index];
    image.data[index * 4] = shade;
    image.data[index * 4 + 1] = shade;
    image.data[index * 4 + 2] = shade;
    image.data[index * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  TOON_GRADIENT = new THREE.CanvasTexture(canvas);
  TOON_GRADIENT.colorSpace = THREE.NoColorSpace;
  TOON_GRADIENT.magFilter = THREE.NearestFilter;
  TOON_GRADIENT.minFilter = THREE.NearestFilter;
  TOON_GRADIENT.generateMipmaps = false;
  return TOON_GRADIENT;
}

function makeWallSurfaceTexture(roomId) {
  if (WALL_TEXTURES.has(roomId)) return WALL_TEXTURES.get(roomId);
  const style = WALL_STYLES[roomId] || WALL_STYLES.living;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = style.base;
  ctx.fillRect(0, 0, 256, 256);

  if (style.pattern === "subway") {
    ctx.strokeStyle = style.accent;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 2;
    const rowHeight = 42;
    const brickWidth = 96;
    for (let row = 0; row <= 256 / rowHeight; row += 1) {
      const y = row * rowHeight;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = row % 2 ? brickWidth / 2 : 0;
      for (let x = -brickWidth + offset; x < 256; x += brickWidth) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + rowHeight);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = "#ffffff";
    for (let row = 0; row < 6; row += 1) {
      ctx.fillRect(8, row * rowHeight + 7, 240, 5);
    }
  } else if (style.pattern === "floral") {
    ctx.globalAlpha = 0.16;
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        const x = 24 + column * 67 + (row % 2) * 12;
        const y = 27 + row * 62;
        for (let petal = 0; petal < 5; petal += 1) {
          const angle = petal / 5 * Math.PI * 2;
          ctx.fillStyle = style.accent;
          ctx.beginPath();
          ctx.ellipse(
            x + Math.cos(angle) * 5,
            y + Math.sin(angle) * 5,
            3.7,
            2.1,
            angle,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.fillStyle = "#fff7eb";
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (style.pattern === "damask") {
    ctx.strokeStyle = style.accent;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1.5;
    for (let row = -1; row < 5; row += 1) {
      for (let column = -1; column < 4; column += 1) {
        const x = 32 + column * 78 + (row % 2) * 38;
        const y = 22 + row * 64;
        ctx.beginPath();
        ctx.moveTo(x, y + 17);
        ctx.quadraticCurveTo(x - 17, y + 3, x, y - 12);
        ctx.quadraticCurveTo(x + 17, y + 3, x, y + 17);
        ctx.moveTo(x - 11, y + 6);
        ctx.quadraticCurveTo(x, y - 2, x + 11, y + 6);
        ctx.stroke();
      }
    }
  } else if (style.pattern === "linen") {
    ctx.globalAlpha = 0.075;
    for (let x = 0; x < 256; x += 9) {
      ctx.fillStyle = x % 18 ? "#ffffff" : style.accent;
      ctx.fillRect(x, 0, 2, 256);
    }
    ctx.globalAlpha = 0.055;
    for (let y = 0; y < 256; y += 11) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, y, 256, 1);
    }
  } else {
    ctx.globalAlpha = 0.1;
    for (let index = 0; index < 320; index += 1) {
      const shade = 118 + (index * 37) % 74;
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.beginPath();
      ctx.arc((index * 83) % 256, (index * 47) % 256, 0.6 + index % 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.2, 1.8);
  texture.anisotropy = 4;
  WALL_TEXTURES.set(roomId, texture);
  return texture;
}

function surfaceTextureFor(color) {
  const hex = color?.getHexString?.() || "ffffff";
  const kind = surfaceKindFromColor(color || new THREE.Color(0xffffff));
  const cacheKey = `${kind}:${hex}`;
  if (SURFACE_TEXTURES.has(cacheKey)) return SURFACE_TEXTURES.get(cacheKey);

  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 192, 192);
  let seed = Number.parseInt(hex.slice(0, 6), 16) || 1;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  if (kind === "wood") {
    for (let index = 0; index < 150; index += 1) {
      const y = random() * 192;
      const alpha = 0.025 + random() * 0.065;
      ctx.strokeStyle = `rgba(92,56,34,${alpha})`;
      ctx.lineWidth = 0.5 + random() * 1.4;
      ctx.beginPath();
      ctx.moveTo(-8, y);
      ctx.bezierCurveTo(48, y + random() * 5 - 2.5, 132, y + random() * 5 - 2.5, 200, y);
      ctx.stroke();
    }
  } else if (kind === "fabric") {
    for (let value = 0; value < 192; value += 3) {
      ctx.fillStyle = `rgba(72,58,62,${0.018 + (value % 6 ? 0 : 0.018)})`;
      ctx.fillRect(value, 0, 1, 192);
      ctx.fillRect(0, value, 192, 1);
    }
    for (let index = 0; index < 70; index += 1) {
      ctx.fillStyle = `rgba(255,255,255,${0.025 + random() * 0.03})`;
      ctx.fillRect(random() * 192, random() * 192, 1, 5 + random() * 10);
    }
  } else if (kind === "painted") {
    for (let index = 0; index < 220; index += 1) {
      const shade = 130 + Math.floor(random() * 80);
      ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.018 + random() * 0.045})`;
      ctx.fillRect(random() * 192, random() * 192, 1 + random() * 2.5, 1 + random() * 2.5);
    }
  } else if (kind === "ceramic") {
    for (let index = 0; index < 180; index += 1) {
      ctx.fillStyle = `rgba(54,88,92,${0.018 + random() * 0.03})`;
      ctx.beginPath();
      ctx.arc(random() * 192, random() * 192, 0.4 + random() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    for (let index = 0; index < 320; index += 1) {
      const shade = 155 + Math.floor(random() * 70);
      ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.02 + random() * 0.035})`;
      ctx.beginPath();
      ctx.arc(random() * 192, random() * 192, 0.4 + random() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(kind === "fabric" ? 3.2 : 2.4, kind === "fabric" ? 3.2 : 2.4);
  texture.anisotropy = 2;
  SURFACE_TEXTURES.set(cacheKey, texture);
  return texture;
}

function makeFastMaterial(source, cache, quality = "balanced") {
  if (!source) return source;
  if (source.isMeshBasicMaterial && !source.map) return source;
  const key = `${quality}:${materialCacheKey(source)}`;
  if (cache.has(key)) return cache.get(key);
  let material;
  if (source.transparent || source.opacity < 0.98) {
    material = new THREE.MeshBasicMaterial({
      color: source.color?.clone?.() || new THREE.Color(0xffffff),
      map: source.map || null,
      transparent: true,
      opacity: clamp(source.opacity ?? 1, 0.04, 0.82),
      depthWrite: false,
      side: source.side ?? THREE.FrontSide,
      toneMapped: false,
    });
  } else if (quality === "high") {
    const detail = surfaceTextureFor(source.color || new THREE.Color(0xffffff));
    material = new THREE.MeshToonMaterial({
      color: source.color?.clone?.() || new THREE.Color(0xffffff),
      map: source.map || detail,
      gradientMap: toonGradient(),
      emissive: source.emissive?.clone?.() || new THREE.Color(0x000000),
      emissiveIntensity: Math.min(0.35, source.emissiveIntensity || 0),
      side: source.side ?? THREE.FrontSide,
    });
  } else {
    const detail = surfaceTextureFor(source.color || new THREE.Color(0xffffff));
    material = new THREE.MeshLambertMaterial({
      color: source.color?.clone?.() || new THREE.Color(0xffffff),
      map: source.map || detail,
      emissive: source.emissive?.clone?.() || new THREE.Color(0x000000),
      emissiveIntensity: Math.min(0.35, source.emissiveIntensity || 0),
      side: source.side ?? THREE.FrontSide,
      flatShading: Boolean(source.flatShading),
    });
  }
  cache.set(key, material);
  return material;
}

function stableGeometry(geometry) {
  let stable = geometry.clone();
  if (stable.index) {
    stable = stable.toNonIndexed();
  }
  for (const name of Object.keys(stable.attributes)) {
    if (!["position", "normal", "uv"].includes(name)) stable.deleteAttribute(name);
  }
  if (!stable.attributes.normal && stable.attributes.position) stable.computeVertexNormals();
  stable.morphAttributes = {};
  return stable;
}

function mergeFurnitureGeometry(group, materialCache = new Map(), quality = "balanced") {
  group.updateMatrixWorld(true);
  const inverseRoot = group.matrixWorld.clone().invert();
  const buckets = new Map();
  const meshes = [];
  const removals = [];
  group.traverse((entry) => {
    if (entry.isLine || entry.isLineSegments || entry.isSprite) {
      removals.push(entry);
      return;
    }
    if (!entry.isMesh || Array.isArray(entry.material)) return;
    meshes.push(entry);
  });
  for (const entry of meshes) {
    const material = makeFastMaterial(entry.material, materialCache, quality);
    const geometry = stableGeometry(entry.geometry);
    const relative = inverseRoot.clone().multiply(entry.matrixWorld);
    geometry.applyMatrix4(relative);
    const attributeKey = Object.keys(geometry.attributes).sort().join(",");
    const key = `${material.uuid}:${attributeKey}`;
    if (!buckets.has(key)) buckets.set(key, { material, geometries: [] });
    buckets.get(key).geometries.push(geometry);
  }
  removals.forEach((entry) => entry.removeFromParent());
  meshes.forEach((entry) => entry.removeFromParent());
  for (const bucket of buckets.values()) {
    const geometry = bucket.geometries.length === 1
      ? bucket.geometries[0]
      : mergeGeometries(bucket.geometries, false);
    bucket.geometries.forEach((entry) => {
      if (entry !== geometry) entry.dispose();
    });
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, bucket.material);
    mesh.castShadow = quality === "high";
    mesh.receiveShadow = quality !== "low";
    mesh.userData.ownerId = group.userData.objectId;
    group.add(mesh);
  }
}

function makeFloorTexture(kind, accent) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (kind === "tile") {
    ctx.fillStyle = "#e8e0d5";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(108,101,95,.24)";
    ctx.lineWidth = 2;
    for (let index = 0; index <= 256; index += 64) {
      ctx.beginPath();
      ctx.moveTo(index, 0);
      ctx.lineTo(index, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, index);
      ctx.lineTo(256, index);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(${(accent >> 16) & 255},${(accent >> 8) & 255},${accent & 255},.1)`;
    ctx.fillRect(8, 8, 112, 112);
    ctx.fillRect(136, 136, 112, 112);
  } else if (kind === "deck") {
    ctx.fillStyle = "#a58f7b";
    ctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 8; row += 1) {
      ctx.fillStyle = row % 2 ? "#b29b86" : "#9a8370";
      ctx.fillRect(0, row * 32, 256, 32);
      ctx.strokeStyle = "rgba(60,43,34,.32)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, row * 32);
      ctx.lineTo(256, row * 32);
      ctx.stroke();
      for (let index = 0; index < 8; index += 1) {
        ctx.strokeStyle = `rgba(255,232,202,${0.02 + (index % 3) * 0.012})`;
        ctx.beginPath();
        ctx.moveTo(5 + index * 27, row * 32 + 5);
        ctx.lineTo(18 + index * 27, row * 32 + 27);
        ctx.stroke();
      }
    }
  } else if (kind === "stone") {
    const gradient = ctx.createLinearGradient(0, 0, 256, 256);
    gradient.addColorStop(0, "#d7ddce");
    gradient.addColorStop(1, "#c3cdbb");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    for (let index = 0; index < 95; index += 1) {
      const shade = 118 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgba(${shade},${shade + 10},${shade},.09)`;
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = "#d5a879";
    ctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 16; row += 1) {
      ctx.strokeStyle = "rgba(93,59,42,.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, row * 16);
      ctx.lineTo(256, row * 16);
      ctx.stroke();
      for (let column = row % 2 ? -4 : 0; column < 16; column += 8) {
        ctx.beginPath();
        ctx.moveTo(column * 16, row * 16);
        ctx.lineTo(column * 16, row * 16 + 16);
        ctx.stroke();
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 2;
  return texture;
}

function makeSunPatchTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
  gradient.addColorStop(0, "rgba(255,244,206,.95)");
  gradient.addColorStop(0.46, "rgba(255,226,166,.5)");
  gradient.addColorStop(1, "rgba(255,220,150,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeFurnitureShadowTexture() {
  if (FURNITURE_SHADOW_TEXTURE) return FURNITURE_SHADOW_TEXTURE;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(64, 64, 6, 64, 64, 61);
  gradient.addColorStop(0, "rgba(55,39,34,0.34)");
  gradient.addColorStop(0.42, "rgba(55,39,34,0.16)");
  gradient.addColorStop(0.78, "rgba(55,39,34,0.045)");
  gradient.addColorStop(1, "rgba(55,39,34,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  FURNITURE_SHADOW_TEXTURE = new THREE.CanvasTexture(canvas);
  FURNITURE_SHADOW_TEXTURE.colorSpace = THREE.SRGBColorSpace;
  return FURNITURE_SHADOW_TEXTURE;
}

function roomAt(x, z) {
  return ROOM_ORDER
    .map((id) => HOUSE_ROOMS[id])
    .find((room) => x >= room.x0 && x <= room.x1 && z >= room.z0 && z <= room.z1) || null;
}

function placementFor(room, object) {
  const v2Layout = V2_DEFAULT_LAYOUTS[room.id]?.[object.id] || {};
  const layout = TOPDOWN_LAYOUTS[room.id]?.objects?.[object.id] || {};
  return {
    x: Number(v2Layout.x ?? layout.x ?? object.x ?? 480),
    y: Number(v2Layout.y ?? layout.y ?? object.y ?? 440),
    rotation: Number(v2Layout.rotation ?? layout.rotation ?? object.rotation ?? 0) % 4,
    elevation: Number(v2Layout.elevation ?? layout.elevation ?? object.elevation ?? 0),
  };
}

function objectPixelSize(object) {
  return {
    width: Math.max(34, Number(object.topdown_width || object.collision?.width || 78)),
    height: Math.max(32, Number(object.topdown_height || object.collision?.height || 58)),
  };
}

function gameToWorld(room, object, x, y, elevation = 0) {
  const localX = clamp((Number(x) - FLOOR_GAME_BOUNDS.x0) / FLOOR_GAME_BOUNDS.width, 0, 1);
  const localZ = clamp((Number(y) - FLOOR_GAME_BOUNDS.y0) / FLOOR_GAME_BOUNDS.height, 0, 1);
  return new THREE.Vector3(
    room.x0 + localX * (room.x1 - room.x0),
    Number(elevation) || 0,
    room.z0 + localZ * (room.z1 - room.z0),
  );
}

function worldToGame(room, x, z) {
  return {
    x: FLOOR_GAME_BOUNDS.x0
      + clamp((x - room.x0) / (room.x1 - room.x0), 0, 1) * FLOOR_GAME_BOUNDS.width,
    y: FLOOR_GAME_BOUNDS.y0
      + clamp((z - room.z0) / (room.z1 - room.z0), 0, 1) * FLOOR_GAME_BOUNDS.height,
  };
}

function rotatedSize(room, width, height, rotation) {
  const scaleX = (room.x1 - room.x0) / FLOOR_GAME_BOUNDS.width;
  const scaleZ = (room.z1 - room.z0) / FLOOR_GAME_BOUNDS.height;
  // The old room layouts intentionally let soft furniture corners touch.
  // Collision uses the hard base, not the full sprite/cushion silhouette.
  const localWidth = width * scaleX * 0.72;
  const localDepth = height * scaleZ * 0.72;
  return ((Number(rotation) || 0) % 2)
    ? { width: localDepth, depth: localWidth }
    : { width: localWidth, depth: localDepth };
}

function intersectsAabb(left, right) {
  return left.minX < right.maxX
    && left.maxX > right.minX
    && left.minZ < right.maxZ
    && left.maxZ > right.minZ;
}

export class CabinHouseWorld {
  constructor(renderer, worldData, { quality = "balanced" } = {}) {
    this.renderer = renderer;
    this.worldData = worldData;
    this.quality = quality;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeadfd6);
    this.root = new THREE.Group();
    this.root.name = "neko-cabin-world";
    this.architecture = new THREE.Group();
    this.furnitureRoot = new THREE.Group();
    this.wallRoot = new THREE.Group();
    this.scene.add(this.root);
    this.root.add(this.architecture, this.furnitureRoot, this.wallRoot);
    this.bakedFurniture = new THREE.Group();
    this.bakedFurniture.name = "baked-furniture";
    this.bakedFurniture.raycast = () => {};
    this.root.add(this.bakedFurniture);
    this.contactShadows = new THREE.Group();
    this.contactShadows.name = "furniture-contact-shadows";
    this.contactShadows.raycast = () => {};
    this.root.add(this.contactShadows);
    this.furnitureBuilt = false;
    this.editMode = false;
    this.furnitureVisible = true;
    this.wallCapMaterial = new THREE.MeshLambertMaterial({
      color: PALETTE.wallDeep,
      transparent: false,
    });
    this.baseboardMaterial = new THREE.MeshLambertMaterial({
      color: 0xf3e9d9,
    });
    this.wallTrimMaterials = new Map();
    this.wallTextureSets = new Map();
    const textureLoader = new THREE.TextureLoader();
    for (const style of Object.values(WALL_STYLES)) {
      const map = textureLoader.load(
        `../assets/materials/walls/${style.material}.webp`,
      );
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.MirroredRepeatWrapping;
      map.wrapT = THREE.MirroredRepeatWrapping;
      map.repeat.set(1.45, 1.45);
      map.anisotropy = 4;
      const normalMap = textureLoader.load(
        `../assets/materials/walls/${style.material}-normal.webp`,
      );
      const roughnessMap = textureLoader.load(
        `../assets/materials/walls/${style.material}-roughness.webp`,
      );
      for (const texture of [normalMap, roughnessMap]) {
        texture.colorSpace = THREE.NoColorSpace;
        texture.wrapS = THREE.MirroredRepeatWrapping;
        texture.wrapT = THREE.MirroredRepeatWrapping;
        texture.repeat.copy(map.repeat);
        texture.anisotropy = 4;
      }
      this.wallTextureSets.set(style.material, { map, normalMap, roughnessMap });
    }
    this.floorTextures = new Map();
    for (const asset of Object.values(FLOOR_MATERIALS)) {
      const texture = textureLoader.load(
        `../assets/materials/floors/${asset}.webp`,
      );
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      this.floorTextures.set(asset, texture);
    }
    this.wallArtTexture = this.wallTextureSets.get("living-wallpaper-gpt-v1").map;
    this.wallArtNormalTexture = this.wallTextureSets.get(
      "living-wallpaper-gpt-v1",
    ).normalMap;
    this.wallArtRoughnessTexture = this.wallTextureSets.get(
      "living-wallpaper-gpt-v1",
    ).roughnessMap;
    this.walls = [];
    this.doorNavZones = [];
    this.warmBulbMaterials = [];
    this.furniture = new Map();
    this.navigationObstacles = [];
    this.layout = {};
    this.roomData = new Map(
      (worldData.rooms || [])
        .filter((room) => HOUSE_ROOM_IDS.has(room.id))
        .map((room) => [room.id, room]),
    );
    this.materialCache = new Map();
    this.buildLighting();
    this.buildSite();
    this.buildHouseShell();
    this.buildWindows();
    this.buildWallDetails();
    this.buildStringLights();
    this.buildLightPatches();
    this.buildBalcony();
    this.buildFurniture();
    this.buildContactShadows();
    this.buildCat();
    this.catActor = new YuiActor(this.scene, {
      quality: this.quality,
      url: "../assets/models/yui.vrm",
    });
    this.buildSelection();
    this.buildNavigation();
    this.upgradeMaterialsForQuality();
    this.configureShadowCasters();
    this.markShadowDirty();
  }

  buildLighting() {
    const hemisphere = new THREE.HemisphereLight(
      0xfff7e8,
      0x776960,
      this.quality === "high" ? 1.3 : 1.28,
    );
    this.scene.add(hemisphere);
    this.hemisphere = hemisphere;
    const sun = new THREE.DirectionalLight(
      0xffe0b2,
      this.quality === "high" ? 1.68 : 1.8,
    );
    sun.position.set(-7.8, 15.5, 8.2);
    sun.target.position.set(6.7, 0, 5.2);
    sun.castShadow = this.quality !== "low";
    if (sun.castShadow) {
      const shadowSize = this.quality === "high" ? 2048 : 1024;
      sun.shadow.mapSize.set(shadowSize, shadowSize);
      sun.shadow.camera.left = -10;
      sun.shadow.camera.right = 10;
      sun.shadow.camera.top = 10;
      sun.shadow.camera.bottom = -10;
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = 38;
      sun.shadow.bias = -0.00035;
      sun.shadow.normalBias = 0.018;
      sun.shadow.radius = this.quality === "high" ? 2.8 : 1.2;
    }
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
    const fill = new THREE.DirectionalLight(0xc6e3ff, 0.44);
    fill.position.set(8, 6, -6);
    this.scene.add(fill);
    this.fill = fill;
    this.roomLights = [];
    for (const [x, z, distance] of [
      [1.95, 2.45, 4.8],
      [6.75, 5.55, 6.2],
      [11.7, 3.6, 4.5],
      [11.7, 6.7, 4.2],
    ]) {
      const light = new THREE.PointLight(0xffcf95, 0, distance, 2);
      light.position.set(x, 2.2, z);
      light.castShadow = false;
      light.visible = false;
      this.scene.add(light);
      this.roomLights.push(light);
    }
  }

  buildSite() {
    const groundTexture = makeFloorTexture("stone", 0xb7c9b2);
    groundTexture.repeat.set(2.2, 2.2);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 22),
      new THREE.MeshLambertMaterial({ color: 0xd7dfcd, map: groundTexture }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(6.7, -0.18, 5.45);
    ground.receiveShadow = this.quality !== "low";
    ground.userData.noShadow = true;
    this.architecture.add(ground);

    const apron = new THREE.Mesh(
      new THREE.CircleGeometry(9.2, 64),
      new THREE.MeshBasicMaterial({
        color: 0x6f8271,
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      }),
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(6.8, -0.16, 5.5);
    this.architecture.add(apron);

    for (const [x, z, scale, color] of [
      [-1.2, 1.5, 0.82, 0x79916f],
      [-1.4, 6.8, 0.98, 0x678464],
      [1.3, 12.0, 0.72, 0x739069],
    ]) {
      const plant = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 0.8, 7),
        new THREE.MeshLambertMaterial({ color: PALETTE.woodDark }),
      );
      trunk.position.y = 0.4;
      plant.add(trunk);
      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.72, 0),
        new THREE.MeshLambertMaterial({ color }),
      );
      crown.position.y = 1.1;
      plant.add(crown);
      plant.position.set(x, -0.1, z);
      plant.scale.setScalar(scale);
      this.architecture.add(plant);
    }
  }

  floorMaterial(room) {
    const asset = FLOOR_MATERIALS[room.id];
    const texture = asset
      ? this.floorTextures.get(asset)
      : makeFloorTexture(room.floor, room.accent);
    texture.repeat.set(
      Math.max(1.2, (room.x1 - room.x0) / (asset ? 2.2 : 2.6)),
      Math.max(1.2, (room.z1 - room.z0) / (asset ? 2.2 : 2.6)),
    );
    if (this.quality === "high") {
      return new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: texture,
        roughness: room.id === "bathroom" ? 0.72 : 0.84,
        metalness: 0,
      });
    }
    return new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: texture,
    });
  }

  wallSideRooms(axis, x, z) {
    return axis === "x"
      ? {
        positive: roomAt(x, z + 0.11),
        negative: roomAt(x, z - 0.11),
      }
      : {
        positive: roomAt(x + 0.11, z),
        negative: roomAt(x - 0.11, z),
      };
  }

  wallSurfaceMaterial(roomId) {
    const style = WALL_STYLES[roomId] || WALL_STYLES.balcony;
    const textureSet = this.wallTextureSets.get(style.material);
    const map = textureSet?.map || makeWallSurfaceTexture(roomId);
    const common = {
      color: new THREE.Color(style.base),
      map,
      transparent: true,
      opacity: 1,
    };
    if (this.quality === "high") {
      const material = new THREE.MeshStandardMaterial({
        ...common,
        roughness: roomId === "bathroom" ? 0.66 : roomId === "balcony" ? 0.96 : 0.84,
        metalness: 0,
      });
      if (textureSet) {
        material.normalMap = textureSet.normalMap;
        material.normalScale.set(
          roomId === "kitchen" || roomId === "bathroom" ? 0.26 : 0.18,
          roomId === "kitchen" || roomId === "bathroom" ? 0.26 : 0.18,
        );
        material.roughnessMap = textureSet.roughnessMap;
      }
      return material;
    }
    return new THREE.MeshLambertMaterial(common);
  }

  wallTrimMaterial(roomId) {
    const style = WALL_STYLES[roomId] || WALL_STYLES.balcony;
    if (!this.wallTrimMaterials.has(roomId)) {
      this.wallTrimMaterials.set(
        roomId,
        new THREE.MeshLambertMaterial({ color: new THREE.Color(style.trim) }),
      );
    }
    return this.wallTrimMaterials.get(roomId);
  }

  addWallTrim(axis, width, depth, x, y, z, room, sideSign) {
    if (!room) return;
    const style = WALL_STYLES[room.id];
    if (!style) return;
    const along = axis === "x" ? width - 0.12 : depth - 0.12;
    if (along < 0.36) return;
    const offset = 0.087;
    const trimMaterial = this.wallTrimMaterial(room.id);
    const pieces = [];
    if (style.panel) {
      const lower = new THREE.Mesh(
        axis === "x"
          ? new THREE.BoxGeometry(along, 0.66, 0.016)
          : new THREE.BoxGeometry(0.016, 0.66, along),
        trimMaterial,
      );
      lower.position.set(
        x + (axis === "z" ? sideSign * offset : 0),
        0.49,
        z + (axis === "x" ? sideSign * offset : 0),
      );
      pieces.push(lower);

      const rail = new THREE.Mesh(
        axis === "x"
          ? new THREE.BoxGeometry(along + 0.08, 0.036, 0.045)
          : new THREE.BoxGeometry(0.045, 0.036, along + 0.08),
        trimMaterial,
      );
      rail.position.set(
        x + (axis === "z" ? sideSign * (offset + 0.012) : 0),
        0.91,
        z + (axis === "x" ? sideSign * (offset + 0.012) : 0),
      );
      pieces.push(rail);
    } else {
      const accentRail = new THREE.Mesh(
        axis === "x"
          ? new THREE.BoxGeometry(along, 0.026, 0.035)
          : new THREE.BoxGeometry(0.035, 0.026, along),
        trimMaterial,
      );
      accentRail.position.set(
        x + (axis === "z" ? sideSign * offset : 0),
        1.04,
        z + (axis === "x" ? sideSign * offset : 0),
      );
      pieces.push(accentRail);
    }
    for (const piece of pieces) {
      piece.castShadow = false;
      piece.receiveShadow = this.quality !== "low";
      this.wallRoot.add(piece);
    }
    return pieces;
  }

  addWallBox(width, height, depth, x, y, z, material, { exterior = false, axis = "", fixed = 0, inside = 1 } = {}) {
    const sides = this.wallSideRooms(axis, x, z);
    const edge = material;
    const positive = this.wallSurfaceMaterial(sides.positive?.id || "balcony");
    const negative = this.wallSurfaceMaterial(sides.negative?.id || "balcony");
    const faceMaterials = axis === "x"
      ? [edge, edge, edge, edge, positive, negative]
      : [positive, negative, edge, edge, edge, edge];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), faceMaterials);
    mesh.position.set(x, y, z);
    mesh.castShadow = this.quality !== "low";
    mesh.receiveShadow = this.quality !== "low";
    this.wallRoot.add(mesh);
    const cutaway = { axis, fixed, inside, exterior };
    mesh.userData.cutaway = cutaway;
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.025, 0.075, depth + 0.025),
      this.wallCapMaterial,
    );
    cap.position.set(x, height + 0.018, z);
    cap.castShadow = this.quality !== "low";
    cap.receiveShadow = this.quality !== "low";
    this.wallRoot.add(cap);
    const baseboard = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.035, 0.13, depth + 0.035),
      this.baseboardMaterial,
    );
    baseboard.position.set(x, 0.075, z);
    baseboard.castShadow = false;
    baseboard.receiveShadow = this.quality !== "low";
    this.wallRoot.add(baseboard);
    const trims = [
      ...(this.addWallTrim(axis, width, depth, x, 0, z, sides.positive, 1) || []),
      ...(this.addWallTrim(axis, width, depth, x, 0, z, sides.negative, -1) || []),
    ];
    this.walls.push({ mesh, cap, baseboard, trims, cutaway });
    return mesh;
  }

  addWallX(z, from, to, gaps, { height = 2.62, exterior = false, inside = 1 } = {}) {
    const material = exterior
      ? new THREE.MeshLambertMaterial({
        color: PALETTE.wallLight,
        transparent: true,
        opacity: 1,
      })
      : new THREE.MeshLambertMaterial({ color: PALETTE.wall });
    let cursor = from;
    for (const [gap0, gap1] of [...gaps].sort((left, right) => left[0] - right[0])) {
      if (gap0 > cursor) {
        const width = gap0 - cursor;
        this.addWallBox(width, height, 0.16, (cursor + gap0) / 2, height / 2, z, material, {
          exterior, axis: "x", fixed: z, inside,
        });
      }
      this.addDoorFrame("x", z, gap0, gap1);
      this.doorNavZones.push({ axis: "x", fixed: z, from: gap0, to: gap1 });
      cursor = Math.max(cursor, gap1);
    }
    if (cursor < to) {
      const width = to - cursor;
      this.addWallBox(width, height, 0.16, (cursor + to) / 2, height / 2, z, material, {
        exterior, axis: "x", fixed: z, inside,
      });
    }
  }

  addWallZ(x, from, to, gaps, { height = 2.62, exterior = false, inside = 1 } = {}) {
    const material = exterior
      ? new THREE.MeshLambertMaterial({
        color: PALETTE.wallLight,
        transparent: true,
        opacity: 1,
      })
      : new THREE.MeshLambertMaterial({ color: PALETTE.wall });
    let cursor = from;
    for (const [gap0, gap1] of [...gaps].sort((left, right) => left[0] - right[0])) {
      if (gap0 > cursor) {
        const depth = gap0 - cursor;
        this.addWallBox(0.16, height, depth, x, height / 2, (cursor + gap0) / 2, material, {
          exterior, axis: "z", fixed: x, inside,
        });
      }
      this.addDoorFrame("z", x, gap0, gap1);
      this.doorNavZones.push({ axis: "z", fixed: x, from: gap0, to: gap1 });
      cursor = Math.max(cursor, gap1);
    }
    if (cursor < to) {
      const depth = to - cursor;
      this.addWallBox(0.16, height, depth, x, height / 2, (cursor + to) / 2, material, {
        exterior, axis: "z", fixed: x, inside,
      });
    }
  }

  addDoorFrame(axis, fixed, from, to) {
    const trim = new THREE.MeshLambertMaterial({ color: PALETTE.woodDark });
    const width = to - from;
    if (axis === "x") {
      for (const x of [from, to]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.18, 0.24), trim);
        post.position.set(x, 1.09, fixed);
        this.architecture.add(post);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, 0.24), trim);
      lintel.position.set((from + to) / 2, 2.18, fixed);
      this.architecture.add(lintel);
    } else {
      for (const z of [from, to]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.18, 0.08), trim);
        post.position.set(fixed, 1.09, z);
        this.architecture.add(post);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, width), trim);
      lintel.position.set(fixed, 2.18, (from + to) / 2);
      this.architecture.add(lintel);
    }
  }

  buildHouseShell() {
    for (const id of ROOM_ORDER) {
      const room = HOUSE_ROOMS[id];
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(room.x1 - room.x0, room.z1 - room.z0),
        this.floorMaterial(room),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(
        (room.x0 + room.x1) / 2,
        0.005,
        (room.z0 + room.z1) / 2,
      );
      floor.receiveShadow = this.quality !== "low";
      floor.userData.noShadow = true;
      this.architecture.add(floor);
      const borderMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.wallDeep });
      this.addFloorBorder(room, borderMaterial);
    }

    // Outer shell: the camera-facing walls are faded by updateCutaway().
    this.addWallX(0, 0, 13.6, [], { exterior: true, inside: 1 });
    this.addWallZ(0, 0, 8.6, [], { exterior: true, inside: 1 });
    this.addWallZ(13.6, 0, 8.6, [], { exterior: true, inside: -1 });
    this.addWallX(8.6, 0, 3.8, [[1.55, 2.45]], { exterior: true, inside: -1 });
    this.addWallX(8.6, 9.8, 13.6, [], { exterior: true, inside: -1 });

    // Interior partitions, kept lower so a focused room remains readable.
    this.addWallZ(3.8, 0, 4.8, [[3.45, 4.18]], { height: 2.18 });
    this.addWallZ(3.8, 4.8, 8.6, [[6.35, 7.18]], { height: 2.18 });
    this.addWallZ(9.8, 0, 4.8, [[3.45, 4.18]], { height: 2.18 });
    this.addWallZ(9.8, 4.8, 8.6, [[6.35, 7.18]], { height: 2.18 });
    this.addWallX(4.8, 0, 3.8, [], { height: 2.18 });
    this.addWallX(8.6, 3.8, 9.8, [[5.9, 8.0]], { height: 2.18 });

    this.addRoomInlay("home", 0xb8d0bf);
    this.addRoomInlay("bedroom", 0xd6b5b1);
    this.addRoomInlay("kitchen", 0xd6b57d);
    this.addRoomInlay("bathroom", 0x95baba);
  }

  addFloorBorder(room, material) {
    const thickness = 0.055;
    const width = room.x1 - room.x0;
    const depth = room.z1 - room.z0;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.12, 0.075, depth + 0.12), material);
    edge.position.set((room.x0 + room.x1) / 2, -0.04, (room.z0 + room.z1) / 2);
    this.architecture.add(edge);
  }

  addRoomInlay(id, color) {
    const room = HOUSE_ROOMS[id];
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    const inset = new THREE.Mesh(
      new THREE.PlaneGeometry((room.x1 - room.x0) * 0.72, (room.z1 - room.z0) * 0.64),
      mat,
    );
    inset.rotation.x = -Math.PI / 2;
    inset.position.set((room.x0 + room.x1) / 2, 0.017, (room.z0 + room.z1) / 2);
    this.architecture.add(inset);
  }

  buildWindows() {
    const glass = new THREE.MeshBasicMaterial({
      color: 0xcce9e7,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const frame = new THREE.MeshLambertMaterial({ color: PALETTE.woodDark });
    for (const [x0, x1, z, y] of [
      [1.05, 2.8, 0.095, 1.42],
      [10.65, 12.55, 0.095, 1.42],
      [5.8, 8.7, 0.095, 1.42],
    ]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.14, 1.08), glass);
      pane.position.set((x0 + x1) / 2, y, z);
      this.architecture.add(pane);
      const horizontal = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.07, 0.08), frame);
      horizontal.position.set((x0 + x1) / 2, y + 0.56, z + 0.015);
      this.architecture.add(horizontal);
      const lower = horizontal.clone();
      lower.position.y = y - 0.56;
      this.architecture.add(lower);
      for (const x of [x0, x1]) {
        const vertical = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.2, 0.08), frame);
        vertical.position.set(x, y, z + 0.015);
        this.architecture.add(vertical);
      }
      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(x1 - x0 + 0.24, 0.07, 0.24),
        frame,
      );
      sill.position.set((x0 + x1) / 2, y - 0.65, z + 0.08);
      this.architecture.add(sill);
    }

    for (const [x0, x1, z, y, color] of [
      [1.05, 2.8, 0.095, 1.42, 0xd6a7b0],
      [10.65, 12.55, 0.095, 1.42, 0xd6c19b],
      [5.8, 8.7, 0.095, 1.42, 0x9ebfab],
    ]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, x1 - x0 + 0.42, 8), frame);
      rod.rotation.z = Math.PI / 2;
      rod.position.set((x0 + x1) / 2, y + 0.7, z + 0.18);
      this.architecture.add(rod);
      const curtainMaterial = new THREE.MeshLambertMaterial({
        color,
        side: THREE.DoubleSide,
      });
      for (const x of [x0 + 0.27, x1 - 0.27]) {
        const curtain = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 1.62), curtainMaterial);
        curtain.position.set(x, y - 0.08, z + 0.18);
        this.architecture.add(curtain);
        for (let fold = -1; fold <= 1; fold += 1) {
          const strip = new THREE.Mesh(
            new THREE.PlaneGeometry(0.035, 1.62),
            new THREE.MeshLambertMaterial({
              color: new THREE.Color(color).multiplyScalar(fold === 0 ? 0.88 : 0.96),
              side: THREE.DoubleSide,
            }),
          );
          strip.position.set(x + fold * 0.105, y - 0.08, z + 0.19);
          this.architecture.add(strip);
        }
      }
    }

    const entryGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 1.12),
      new THREE.MeshPhysicalMaterial({
        color: 0xd8eee5,
        transparent: true,
        opacity: 0.62,
        roughness: 0.36,
        metalness: 0,
        depthWrite: false,
      }),
    );
    entryGlass.position.set(0.86, 1.5, 8.505);
    entryGlass.rotation.y = Math.PI;
    this.architecture.add(entryGlass);
    for (const [w, h, d, x, y, z] of [
      [0.8, 0.06, 0.07, 0.86, 2.11, 8.51],
      [0.8, 0.06, 0.07, 0.86, 0.89, 8.51],
      [0.06, 1.28, 0.07, 0.48, 1.5, 8.51],
      [0.06, 1.28, 0.07, 1.24, 1.5, 8.51],
    ]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frame);
      bar.position.set(x, y, z);
      this.architecture.add(bar);
    }

    const bathroomGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.48, 0.98),
      new THREE.MeshPhysicalMaterial({
        color: 0xc4e9e4,
        transparent: true,
        opacity: 0.58,
        roughness: 0.62,
        metalness: 0,
        depthWrite: false,
      }),
    );
    bathroomGlass.position.set(13.505, 1.64, 6.45);
    bathroomGlass.rotation.y = -Math.PI / 2;
    this.architecture.add(bathroomGlass);
    for (const [x, y, z, width, height, depth] of [
      [13.51, 2.17, 6.45, 0.07, 0.06, 1.62],
      [13.51, 1.11, 6.45, 0.07, 0.06, 1.62],
      [13.51, 1.64, 5.69, 0.07, 1.12, 0.06],
      [13.51, 1.64, 7.21, 0.07, 1.12, 0.06],
    ]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), frame);
      bar.position.set(x, y, z);
      this.architecture.add(bar);
    }
  }

  buildStringLights() {
    const wireMaterial = new THREE.MeshBasicMaterial({ color: 0x6d5543 });
    const bulbGeometry = new THREE.SphereGeometry(0.035, 10, 8);
    const bulbMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe4aa,
      emissive: 0xffb35e,
      emissiveIntensity: 1.45,
      roughness: 0.28,
    });
    this.warmBulbMaterials.push(bulbMaterial);

    const runs = [
      { from: 0.28, to: 13.3, fixed: 0.105, axis: "x" },
      { from: 4.9, to: 8.45, fixed: 11.1, axis: "x", sway: 0.04 },
    ];
    for (const run of runs) {
      const points = [];
      const length = run.to - run.from;
      for (let x = run.from; x <= run.to + 0.001; x += 0.16) {
        const local = ((x - run.from) % 2.4) / 2.4;
        const sag = Math.sin(local * Math.PI) * 0.12;
        points.push(
          run.axis === "x"
            ? new THREE.Vector3(x, 2.44 - sag, run.fixed)
            : new THREE.Vector3(run.fixed, 2.44 - sag, x),
        );
      }
      if (points.length > 2) {
        const curve = new THREE.CatmullRomCurve3(points);
        const wire = new THREE.Mesh(
          new THREE.TubeGeometry(curve, Math.max(18, Math.ceil(length * 8)), 0.008, 4, false),
          wireMaterial,
        );
        wire.castShadow = false;
        this.architecture.add(wire);
      }
      for (let x = run.from + 0.24; x < run.to; x += 0.52) {
        const local = ((x - run.from) % 2.4) / 2.4;
        const sag = Math.sin(local * Math.PI) * 0.12;
        const bulb = new THREE.Mesh(bulbGeometry, bulbMaterial);
        bulb.position.set(
          run.axis === "x" ? x : run.fixed,
          2.42 - sag,
          run.axis === "x" ? run.fixed : x,
        );
        bulb.castShadow = false;
        this.architecture.add(bulb);
      }
    }
  }

  buildWallDetails() {
    const walnut = new THREE.MeshLambertMaterial({ color: PALETTE.woodDark });
    const paper = new THREE.MeshLambertMaterial({ color: 0xf4e7ce });
    const mint = new THREE.MeshLambertMaterial({ color: 0x8db7a5 });
    const rose = new THREE.MeshLambertMaterial({ color: 0xc98f99 });
    const gold = new THREE.MeshLambertMaterial({ color: PALETTE.gold });

    const addFrame = (x, y, z, width, height, accent, axis = "x") => {
      const frame = new THREE.Mesh(
        axis === "x"
          ? new THREE.BoxGeometry(width, height, 0.045)
          : new THREE.BoxGeometry(0.045, height, width),
        walnut,
      );
      frame.position.set(x, y, z);
      frame.castShadow = this.quality !== "low";
      frame.receiveShadow = this.quality !== "low";
      this.architecture.add(frame);
      const art = new THREE.Mesh(
        axis === "x"
          ? new THREE.BoxGeometry(width - 0.11, height - 0.11, 0.055)
          : new THREE.BoxGeometry(0.055, height - 0.11, width - 0.11),
        accent,
      );
      art.position.set(
        x + (axis === "x" ? 0 : 0.005),
        y,
        z + (axis === "x" ? 0.005 : 0),
      );
      art.castShadow = false;
      this.architecture.add(art);
    };

    addFrame(1.55, 1.78, 0.095, 1.06, 0.72, rose);
    addFrame(6.95, 2.12, 0.095, 1.5, 0.64, mint);
    addFrame(1.05, 1.62, 4.895, 0.72, 0.88, mint);
    addFrame(13.505, 1.62, 5.72, 0.78, 0.92, paper, "z");

    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.07, 0.25), walnut);
    shelf.position.set(2.55, 1.48, 0.22);
    shelf.castShadow = this.quality !== "low";
    this.architecture.add(shelf);
    for (const [x, y, color] of [
      [2.25, 1.6, rose],
      [2.55, 1.62, mint],
      [2.85, 1.59, paper],
    ]) {
      const book = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.12), color);
      book.position.set(x, y, 0.22);
      this.architecture.add(book);
    }

    const backsplash = new THREE.Mesh(
      new THREE.BoxGeometry(2.82, 0.46, 0.045),
      new THREE.MeshLambertMaterial({ color: 0xf0dfc9 }),
    );
    backsplash.position.set(11.2, 1.1, 0.085);
    backsplash.receiveShadow = this.quality !== "low";
    this.architecture.add(backsplash);
    for (let index = 0; index <= 8; index += 1) {
      const seam = new THREE.Mesh(
        new THREE.BoxGeometry(0.012, 0.44, 0.012),
        new THREE.MeshBasicMaterial({ color: 0xd0b99e }),
      );
      seam.position.set(9.82 + index * 0.34, 1.1, 0.112);
      this.architecture.add(seam);
    }

    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.48, 10), gold);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(13.49, 1.08, 6.92);
    this.architecture.add(rail);
    for (const z of [6.36, 6.72, 7.08, 7.44]) {
      const towel = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.48, 0.24),
        z % 2 ? rose : paper,
      );
      towel.position.set(13.42, 0.87, z);
      towel.castShadow = this.quality !== "low";
      this.architecture.add(towel);
    }
  }

  buildContactShadows() {
    const texture = makeFurnitureShadowTexture();
    for (const [id, record] of this.furniture) {
      if (NON_BLOCKING_FURNITURE.has(id)) continue;
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          opacity: record.current.elevation > 0 ? 0.3 : 0.44,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = 2;
      shadow.raycast = () => {};
      record.contactShadow = shadow;
      this.contactShadows.add(shadow);
    }
    this.refreshContactShadows();
    this.contactShadows.visible = this.furnitureVisible;
  }

  refreshContactShadows() {
    if (!this.furnitureBuilt) return;
    for (const [id, record] of this.furniture) {
      const shadow = record.contactShadow;
      if (!shadow) continue;
      if (NON_BLOCKING_FURNITURE.has(id)) {
        shadow.visible = false;
        continue;
      }
      const bounds = this.furnitureBounds(record);
      const width = Math.max(0.2, bounds.maxX - bounds.minX);
      const depth = Math.max(0.2, bounds.maxZ - bounds.minZ);
      const elevation = Number(record.current?.elevation) || 0;
      shadow.visible = elevation < 1.02;
      shadow.position.set(
        (bounds.minX + bounds.maxX) / 2,
        elevation + 0.014,
        (bounds.minZ + bounds.maxZ) / 2,
      );
      shadow.scale.set(
        Math.max(0.24, width * 0.82),
        Math.max(0.2, depth * 0.82),
        1,
      );
    }
  }

  buildLightPatches() {
    const texture = makeSunPatchTexture();
    this.daylightPatches = [];
    for (const [x, z, width, depth, opacity] of [
      [2.1, 1.38, 2.7, 2.2, 0.18],
      [6.9, 4.28, 3.9, 2.6, 0.2],
      [11.7, 1.55, 2.8, 2.1, 0.16],
      [6.8, 9.82, 3.2, 1.9, 0.14],
    ]) {
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        color: 0xffe9bd,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(x, 0.028, z);
      patch.renderOrder = 2;
      patch.raycast = () => {};
      this.architecture.add(patch);
      this.daylightPatches.push({ mesh: patch, dayOpacity: opacity });
    }
  }

  buildBalcony() {
    const railMaterial = new THREE.MeshBasicMaterial({
      color: PALETTE.glass,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const metal = new THREE.MeshLambertMaterial({ color: PALETTE.plum });
    const glass = new THREE.MeshBasicMaterial({
      color: 0xb7e5e6,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let index = 0; index < 2; index += 1) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 2.02), glass);
      pane.position.set(6.4 + index, 1.05, 8.61 + index * 0.018);
      this.architecture.add(pane);
      const left = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.08, 0.055), metal);
      left.position.set(5.9 + index, 1.04, 8.61);
      this.architecture.add(left);
      const right = left.clone();
      right.position.x += 1;
      this.architecture.add(right);
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.035, 0.055), metal);
      lower.position.set(6.4 + index, 0.06, 8.61);
      this.architecture.add(lower);
      const upper = lower.clone();
      upper.position.y = 2.03;
      this.architecture.add(upper);
    }
    const track = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.06, 0.18), metal);
    track.position.set(6.96, 2.08, 8.61);
    this.architecture.add(track);
    const threshold = new THREE.Mesh(
      new THREE.BoxGeometry(2.16, 0.055, 0.34),
      new THREE.MeshLambertMaterial({ color: PALETTE.woodDark }),
    );
    threshold.position.set(6.96, 0.028, 8.72);
    this.architecture.add(threshold);

    const rail = new THREE.Mesh(new THREE.PlaneGeometry(5.92, 1.05), railMaterial);
    rail.position.set(6.8, 0.66, 11.18);
    this.architecture.add(rail);
    for (let x = 3.85; x <= 9.76; x += 0.99) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 7), metal);
      post.position.set(x, 0.58, 11.18);
      this.architecture.add(post);
    }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 6.05, 8), metal);
    top.rotation.z = Math.PI / 2;
    top.position.set(6.8, 1.16, 11.18);
    this.architecture.add(top);

    for (const x of [3.84, 9.76]) {
      const sideRail = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 1.05), railMaterial);
      sideRail.rotation.y = Math.PI / 2;
      sideRail.position.set(x, 0.66, 9.9);
      this.architecture.add(sideRail);
      for (let z = 8.75; z <= 11.1; z += 0.78) {
        const sidePost = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 7), metal);
        sidePost.position.set(x, 0.58, z);
        this.architecture.add(sidePost);
      }
      const sideTop = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.58, 8), metal);
      sideTop.rotation.x = Math.PI / 2;
      sideTop.position.set(x, 1.16, 9.9);
      this.architecture.add(sideTop);
    }

    const planter = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.34, 0.42),
      new THREE.MeshLambertMaterial({ color: PALETTE.wood }),
    );
    planter.position.set(4.8, 0.18, 10.96);
    this.architecture.add(planter);
    const green = new THREE.MeshLambertMaterial({ color: PALETTE.mintDeep });
    for (let index = 0; index < 7; index += 1) {
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 5), green);
      bloom.position.set(4.1 + index * 0.24, 0.45 + (index % 2) * 0.12, 10.96);
      this.architecture.add(bloom);
    }
  }

  buildFurniture() {
    const furnitureMaterials = new Map();
    for (const id of ROOM_ORDER) {
      const room = HOUSE_ROOMS[id];
      const data = this.roomData.get(id);
      if (!data) continue;
      for (const object of data.objects || []) {
        if (object.portal || object.to_room || object.id === "home_window") continue;
        const group = createFurnitureEntity(THREE, object);
        group.userData.roomId = id;
        group.userData.objectId = object.id;
        group.userData.baseObject = object;
        mergeFurnitureGeometry(group, furnitureMaterials, this.quality);
        group.traverse((entry) => {
          entry.userData.ownerId = object.id;
          entry.userData.roomId = id;
        });
        const localBounds = new THREE.Box3().setFromObject(group);
        const localSize = localBounds.getSize(new THREE.Vector3());
        const renderSize = {
          width: Math.max(0.08, localSize.x),
          depth: Math.max(0.08, localSize.z),
          height: Math.max(0.08, localSize.y),
        };
        this.furnitureRoot.add(group);
        this.furniture.set(object.id, { object, room, group, renderSize });
      }
    }
    this.furnitureBuilt = true;
    this.applyLayout(this.layout);
    this.bakeFurnitureForPlay();
  }

  buildSelection() {
    this.selection = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.43, 32),
      new THREE.MeshBasicMaterial({
        color: PALETTE.gold,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.selection.rotation.x = -Math.PI / 2;
    this.selection.visible = false;
    this.selection.renderOrder = 8;
    this.selection.raycast = () => {};
    this.scene.add(this.selection);
  }

  buildCat() {
    const walk = new Image();
    walk.decoding = "async";
    walk.src = "../assets/cat/cat-walk-fourdir-v1.png";
    const idle = new Image();
    idle.decoding = "async";
    idle.src = "../assets/cat/cat-idle-v2.png";
    this.catImages = { walk, idle };
    this.catTextures = {};
    this.catMaterial = new THREE.SpriteMaterial({
      map: null,
      transparent: true,
      alphaTest: 0.06,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    this.cat = new THREE.Sprite(this.catMaterial);
    this.cat.scale.set(0.88, 1.82, 1);
    this.cat.center.set(0.5, 0.03);
    this.cat.renderOrder = 12;
    this.cat.position.set(6.7, 0.02, 7.25);
    this.scene.add(this.cat);

    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const context = shadowCanvas.getContext("2d");
    const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 58);
    gradient.addColorStop(0, "rgba(42,31,31,.35)");
    gradient.addColorStop(0.45, "rgba(42,31,31,.15)");
    gradient.addColorStop(1, "rgba(42,31,31,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(shadowCanvas);
    this.catShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.55),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.catShadow.rotation.x = -Math.PI / 2;
    this.catShadow.position.set(6.7, 0.025, 7.25);
    this.catShadow.renderOrder = 3;
    this.scene.add(this.catShadow);
    this.catTextureMode = "";
  }

  ensureCatTexture(mode) {
    if (this.catTextureMode === mode) return this.catTextures[mode];
    const image = this.catImages[mode];
    if (!image?.complete || !image.naturalWidth) return null;
    if (!this.catTextures[mode]) {
      const texture = new THREE.CanvasTexture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      this.catTextures[mode] = texture;
    }
    const texture = this.catTextures[mode];
    texture.repeat.set(mode === "walk" ? 1 / 12 : 1 / 4, mode === "walk" ? 1 / 4 : 1);
    this.catMaterial.map = texture;
    this.catMaterial.needsUpdate = true;
    this.catTextureMode = mode;
    return texture;
  }

  async loadCharacter() {
    await this.catActor.load();
    this.cat.visible = false;
    this.catShadow.scale.set(1.1, 0.68, 1);
    return true;
  }

  setCat({
    x,
    z,
    direction = "down",
    moving = false,
    speed = 0,
    time = 0,
    dt = 0,
  }) {
    const mode = moving ? "walk" : "idle";
    const texture = this.ensureCatTexture(mode);
    this.cat.position.set(x, 0.025, z);
    this.catShadow.position.set(x, 0.025, z);
    this.cat.scale.set(moving ? 0.88 : 0.92, moving ? 1.82 : 1.74, 1);
    this.catActor?.setPose({
      x,
      z,
      direction,
      moving,
      speed: moving ? speed || 1.08 : 0,
      dt,
      time,
    });
    if (this.catActor?.loaded) this.cat.visible = false;
    if (!texture) return;
    const rows = { down: 0, up: 1, left: 2, right: 3 };
    if (moving) {
      const frame = Math.floor(time * 10) % 12;
      texture.offset.set(frame / 12, 1 - ((rows[direction] ?? 0) + 1) / 4);
    } else {
      const frame = Math.floor(time * 3.2) % 4;
      texture.offset.set(frame / 4, 0);
    }
  }

  playCharacterAction(action, duration = 0) {
    this.catActor?.setAction(action, duration);
  }

  playCharacterHeadGesture(name, duration = 1.4) {
    this.catActor?.playHeadGesture(name, duration);
  }

  setCharacterExpression(expression) {
    this.catActor?.setExpression(expression);
  }

  speakCharacter(text, duration = 2200) {
    this.catActor?.speak(text, duration);
  }

  setLayout(layout) {
    this.layout = layout && typeof layout === "object" ? layout : {};
    this.applyLayout(this.layout);
    if (!this.editMode) this.bakeFurnitureForPlay();
    this.markShadowDirty();
  }

  applyLayout(layout) {
    this.layout = layout || {};
    for (const [id, record] of this.furniture) {
      const stored = this.layout[id] || {};
      const fallback = placementFor(record.room, record.object);
      const x = Number(stored.x ?? fallback.x);
      const y = Number(stored.y ?? fallback.y);
      const rotation = Number(stored.rotation ?? fallback.rotation) % 4;
      record.group.position.copy(gameToWorld(record.room, record.object, x, y, 0));
      record.group.rotation.y = rotation * Math.PI / 2;
      record.current = { x, y, rotation, elevation: 0 };
      const size = objectPixelSize(record.object);
      record.footprint = rotatedSize(record.room, size.width, size.height, rotation);
    }
    // Resolve tabletop height after every support has its final position.
    for (const [id, record] of this.furniture) {
      const elevation = this.furnitureElevation(id, record.current.x, record.current.y);
      record.current.elevation = elevation;
      record.group.position.y = elevation;
    }
    this.refreshContactShadows();
    this.rebuildNavigation();
  }

  furnitureElevation(id, x, y) {
    if (!TABLETOP_IDS.has(id)) return 0;
    return this.supportElevationAt(id, x, y);
  }

  refreshTabletopElevations(roomId) {
    for (const [id, record] of this.furniture) {
      if (record.room.id !== roomId || !TABLETOP_IDS.has(id)) continue;
      const elevation = this.supportElevationAt(id, record.current.x, record.current.y);
      if (Math.abs(elevation - (Number(record.current.elevation) || 0)) < 0.0001) continue;
      record.current.elevation = elevation;
      record.group.position.y = elevation;
    }
  }

  setFurnitureTransform(id, x, y, rotation = 0) {
    const record = this.furniture.get(id);
    if (!record) return null;
    const elevation = this.furnitureElevation(id, x, y);
    const position = gameToWorld(record.room, record.object, x, y, elevation);
    record.group.position.copy(position);
    record.group.rotation.y = rotation * Math.PI / 2;
    record.current = { x, y, rotation, elevation };
    const size = objectPixelSize(record.object);
    record.footprint = rotatedSize(record.room, size.width, size.height, rotation);
    this.refreshTabletopElevations(record.room.id);
    this.refreshContactShadows();
    return position;
  }

  setEditMode(enabled) {
    this.editMode = Boolean(enabled);
    this.furnitureRoot.visible = this.furnitureVisible && this.editMode;
    this.bakedFurniture.visible = this.furnitureVisible && !this.editMode;
    if (!this.editMode) this.bakeFurnitureForPlay();
    this.markShadowDirty();
  }

  setFurnitureVisible(visible) {
    this.furnitureVisible = Boolean(visible);
    this.furnitureRoot.visible = this.furnitureVisible && this.editMode;
    this.bakedFurniture.visible = this.furnitureVisible && !this.editMode;
    this.contactShadows.visible = this.furnitureVisible;
    this.markShadowDirty();
  }

  bakeFurnitureForPlay() {
    if (!this.furnitureBuilt) return;
    for (const child of [...this.bakedFurniture.children]) {
      this.bakedFurniture.remove(child);
      child.traverse?.((entry) => entry.geometry?.dispose?.());
    }
    this.root.updateMatrixWorld(true);
    const inverseRoot = this.root.matrixWorld.clone().invert();
    const buckets = new Map();
    for (const record of this.furniture.values()) {
      record.group.updateMatrixWorld(true);
      record.group.traverse((entry) => {
        if (!entry.isMesh || Array.isArray(entry.material)) return;
        const geometry = stableGeometry(entry.geometry);
        const relative = inverseRoot.clone()
          .multiply(this.furnitureRoot.matrixWorld)
          .multiply(entry.matrixWorld);
        geometry.applyMatrix4(relative);
        const attributeKey = Object.keys(geometry.attributes).sort().join(",");
        const key = `${entry.material.uuid}:${attributeKey}`;
        if (!buckets.has(key)) {
          buckets.set(key, {
            material: entry.material,
            geometries: [],
          });
        }
        buckets.get(key).geometries.push(geometry);
      });
    }
    for (const bucket of buckets.values()) {
      const geometry = bucket.geometries.length === 1
        ? bucket.geometries[0]
        : mergeGeometries(bucket.geometries, false);
      bucket.geometries.forEach((entry) => {
        if (entry !== geometry) entry.dispose();
      });
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, bucket.material);
      mesh.castShadow = this.quality !== "low";
      mesh.receiveShadow = this.quality !== "low";
      mesh.raycast = () => {};
      this.bakedFurniture.add(mesh);
    }
    this.furnitureRoot.visible = this.furnitureVisible && this.editMode;
    this.bakedFurniture.visible = this.furnitureVisible && !this.editMode;
    this.markShadowDirty();
  }

  furnitureBounds(record, x = record.current.x, y = record.current.y, rotation = record.current.rotation) {
    let footprint;
    if (record.renderSize) {
      footprint = ((Number(rotation) || 0) % 2)
        ? { width: record.renderSize.depth, depth: record.renderSize.width }
        : { width: record.renderSize.width, depth: record.renderSize.depth };
    } else {
      const size = objectPixelSize(record.object);
      footprint = rotatedSize(record.room, size.width, size.height, rotation);
    }
    const center = gameToWorld(record.room, record.object, x, y, 0);
    return {
      minX: center.x - footprint.width / 2,
      maxX: center.x + footprint.width / 2,
      minZ: center.z - footprint.depth / 2,
      maxZ: center.z + footprint.depth / 2,
    };
  }

  furnitureHeight(record) {
    return Math.max(
      0.08,
      Number(record.renderSize?.height) || DEFAULT_FURNITURE_HEIGHT,
    );
  }

  placementBlocksDoorway(bounds) {
    const halfWall = 0.08 + CAT_RADIUS;
    for (const doorway of this.doorNavZones) {
      const door = doorway.axis === "x"
        ? {
            minX: doorway.from - DOOR_CLEARANCE,
            maxX: doorway.to + DOOR_CLEARANCE,
            minZ: doorway.fixed - halfWall - DOOR_CLEARANCE,
            maxZ: doorway.fixed + halfWall + DOOR_CLEARANCE,
          }
        : {
            minX: doorway.fixed - halfWall - DOOR_CLEARANCE,
            maxX: doorway.fixed + halfWall + DOOR_CLEARANCE,
            minZ: doorway.from - DOOR_CLEARANCE,
            maxZ: doorway.to + DOOR_CLEARANCE,
          };
      if (intersectsAabb(bounds, door)) return true;
    }
    return false;
  }

  placementIsFree(id, x, y, rotation) {
    const record = this.furniture.get(id);
    if (!record) return false;
    const room = record.room;
    if (NON_BLOCKING_FURNITURE.has(id)) return true;
    const candidate = this.furnitureBounds(record, x, y, rotation);
    const margin = 0.09;
    if (
      candidate.minX < room.x0 + margin
      || candidate.maxX > room.x1 - margin
      || candidate.minZ < room.z0 + margin
      || candidate.maxZ > room.z1 - margin
    ) return false;
    if (this.placementBlocksDoorway(candidate)) return false;
    const candidateElevation = this.furnitureElevation(id, x, y);
    const candidateHeight = this.furnitureHeight(record);
    const candidateTop = candidateElevation + candidateHeight;
    for (const [otherId, other] of this.furniture) {
      if (otherId === id || other.room.id !== room.id) continue;
      if (NON_BLOCKING_FURNITURE.has(otherId)) continue;
      const otherElevation = Number(other.current?.elevation) || 0;
      const otherTop = otherElevation + this.furnitureHeight(other);
      if (candidateTop <= otherElevation + VERTICAL_TOUCH_EPSILON) continue;
      if (candidateElevation >= otherTop - VERTICAL_TOUCH_EPSILON) continue;
      const otherBounds = this.furnitureBounds(other);
      const padded = {
        minX: otherBounds.minX - 0.03,
        maxX: otherBounds.maxX + 0.03,
        minZ: otherBounds.minZ - 0.03,
        maxZ: otherBounds.maxZ + 0.03,
      };
      if (intersectsAabb(candidate, padded)) return false;
    }
    return true;
  }

  defaultPlacementFor(id) {
    const record = this.furniture.get(id);
    if (!record) return null;
    return placementFor(record.room, record.object);
  }

  supportElevationAt(id, x, y) {
    if (!TABLETOP_IDS.has(id)) return 0;
    const record = this.furniture.get(id);
    if (!record) return 0;
    const point = gameToWorld(record.room, record.object, x, y, 0);
    for (const [otherId, other] of this.furniture) {
      if (otherId === id || other.room.id !== record.room.id) continue;
      if (!SUPPORT_HEIGHT[otherId]) continue;
      const bounds = this.furnitureBounds(other);
      const pad = 0.08;
      if (
        point.x >= bounds.minX - pad
        && point.x <= bounds.maxX + pad
        && point.z >= bounds.minZ - pad
        && point.z <= bounds.maxZ + pad
      ) {
        return SUPPORT_HEIGHT[otherId];
      }
    }
    return 0;
  }

  snapFurniturePlacement(id, x, y, rotation = 0) {
    const record = this.furniture.get(id);
    if (!record) return { x, y, rotation, elevation: 0, edge: "" };
    const cleanRotation = ((Number(rotation) || 0) % 4 + 4) % 4;
    if (TABLETOP_IDS.has(id)) {
      return {
        x,
        y,
        rotation: cleanRotation,
        elevation: this.supportElevationAt(id, x, y),
        edge: "surface",
      };
    }
    const footprint = record.renderSize
      ? ((Number(cleanRotation) || 0) % 2
        ? { width: record.renderSize.depth, depth: record.renderSize.width }
        : { width: record.renderSize.width, depth: record.renderSize.depth })
      : rotatedSize(
        record.room,
        objectPixelSize(record.object).width,
        objectPixelSize(record.object).height,
        cleanRotation,
      );
    const room = record.room;
    const halfWidth = footprint.width / 2;
    const halfDepth = footprint.depth / 2;
    const margin = 0.09;
    const point = gameToWorld(room, record.object, x, y, 0);
    const edgeDistances = [
      { edge: "left", distance: point.x - room.x0, axis: "x", value: room.x0 + halfWidth + margin },
      { edge: "right", distance: room.x1 - point.x, axis: "x", value: room.x1 - halfWidth - margin },
      { edge: "back", distance: point.z - room.z0, axis: "z", value: room.z0 + halfDepth + margin },
      { edge: "front", distance: room.z1 - point.z, axis: "z", value: room.z1 - halfDepth - margin },
    ].sort((left, right) => left.distance - right.distance);
    const nearestWall = edgeDistances[0];
    let worldX = Math.round(point.x / FURNITURE_GRID) * FURNITURE_GRID;
    let worldZ = Math.round(point.z / FURNITURE_GRID) * FURNITURE_GRID;
    let edge = "";
    if (nearestWall.distance <= WALL_ATTACH_DISTANCE) {
      edge = nearestWall.edge;
      if (nearestWall.axis === "x") worldX = nearestWall.value;
      else worldZ = nearestWall.value;
    }
    worldX = clamp(worldX, room.x0 + halfWidth + margin, room.x1 - halfWidth - margin);
    worldZ = clamp(worldZ, room.z0 + halfDepth + margin, room.z1 - halfDepth - margin);
    const game = worldToGame(room, worldX, worldZ);
    return {
      x: Math.round(game.x),
      y: Math.round(game.y),
      rotation: cleanRotation,
      elevation: 0,
      edge,
    };
  }

  selectObject(id) {
    const record = this.furniture.get(id);
    if (!record) {
      this.selection.visible = false;
      return;
    }
    const bounds = this.furnitureBounds(record);
    this.selection.visible = true;
    this.selection.position.set(
      (bounds.minX + bounds.maxX) / 2,
      0.035,
      (bounds.minZ + bounds.maxZ) / 2,
    );
    const width = Math.max(0.36, bounds.maxX - bounds.minX + 0.22);
    const depth = Math.max(0.36, bounds.maxZ - bounds.minZ + 0.22);
    this.selection.scale.set(width / 0.86, depth / 0.86, 1);
  }

  clearSelection() {
    this.selection.visible = false;
  }

  buildNavigation() {
    this.navWidth = Math.ceil(13.6 / CELL_SIZE);
    this.navDepth = Math.ceil(
      Math.max(...Object.values(HOUSE_ROOMS).map((room) => room.z1)) / CELL_SIZE,
    );
    this.baseBlocked = new Uint8Array(this.navWidth * this.navDepth);

    for (let row = 0; row < this.navDepth; row += 1) {
      for (let column = 0; column < this.navWidth; column += 1) {
        const x = (column + 0.5) * CELL_SIZE;
        const z = (row + 0.5) * CELL_SIZE;
        if (!roomAt(x, z)) this.baseBlocked[row * this.navWidth + column] = 1;
      }
    }

    for (const wall of this.walls) {
      const box = new THREE.Box3().setFromObject(wall.mesh);
      this.blockNavigationAabb({
        minX: box.min.x - CAT_RADIUS,
        maxX: box.max.x + CAT_RADIUS,
        minZ: box.min.z - CAT_RADIUS,
        maxZ: box.max.z + CAT_RADIUS,
      }, this.baseBlocked);
    }
    this.carveDoorwayNavigation(this.baseBlocked);
    this.navBlocked = this.baseBlocked.slice();
    this.rebuildNavigation();
  }

  carveDoorwayNavigation(target) {
    const halfWall = 0.08 + CAT_RADIUS;
    for (const doorway of this.doorNavZones) {
      const along0 = doorway.from + CAT_RADIUS;
      const along1 = doorway.to - CAT_RADIUS;
      if (along1 <= along0) continue;
      if (doorway.axis === "z") {
        const minColumn = clamp(
          Math.floor((doorway.fixed - halfWall) / CELL_SIZE),
          0,
          this.navWidth - 1,
        );
        const maxColumn = clamp(
          Math.floor((doorway.fixed + halfWall) / CELL_SIZE),
          0,
          this.navWidth - 1,
        );
        const minRow = clamp(Math.floor(along0 / CELL_SIZE), 0, this.navDepth - 1);
        const maxRow = clamp(Math.floor(along1 / CELL_SIZE), 0, this.navDepth - 1);
        for (let row = minRow; row <= maxRow; row += 1) {
          for (let column = minColumn; column <= maxColumn; column += 1) {
            const point = this.cellCenter(column, row);
            if (roomAt(point.x, point.z)) target[row * this.navWidth + column] = 0;
          }
        }
      } else {
        const minRow = clamp(
          Math.floor((doorway.fixed - halfWall) / CELL_SIZE),
          0,
          this.navDepth - 1,
        );
        const maxRow = clamp(
          Math.floor((doorway.fixed + halfWall) / CELL_SIZE),
          0,
          this.navDepth - 1,
        );
        const minColumn = clamp(Math.floor(along0 / CELL_SIZE), 0, this.navWidth - 1);
        const maxColumn = clamp(Math.floor(along1 / CELL_SIZE), 0, this.navWidth - 1);
        for (let row = minRow; row <= maxRow; row += 1) {
          for (let column = minColumn; column <= maxColumn; column += 1) {
            const point = this.cellCenter(column, row);
            if (roomAt(point.x, point.z)) target[row * this.navWidth + column] = 0;
          }
        }
      }
    }
  }

  rebuildNavigation() {
    if (!this.baseBlocked) return;
    this.navBlocked = this.baseBlocked.slice();
    for (const record of this.furniture.values()) {
      if (NON_BLOCKING_FURNITURE.has(record.object.id)) continue;
      const bounds = this.furnitureBounds(record);
      this.blockNavigationAabb({
        minX: bounds.minX - CAT_RADIUS,
        maxX: bounds.maxX + CAT_RADIUS,
        minZ: bounds.minZ - CAT_RADIUS,
        maxZ: bounds.maxZ + CAT_RADIUS,
      });
    }
  }

  blockNavigationAabb(box, target = this.navBlocked) {
    const minColumn = clamp(
      Math.ceil(box.minX / CELL_SIZE - 0.5),
      0,
      this.navWidth - 1,
    );
    const maxColumn = clamp(
      Math.floor(box.maxX / CELL_SIZE - 0.5),
      0,
      this.navWidth - 1,
    );
    const minRow = clamp(
      Math.ceil(box.minZ / CELL_SIZE - 0.5),
      0,
      this.navDepth - 1,
    );
    const maxRow = clamp(
      Math.floor(box.maxZ / CELL_SIZE - 0.5),
      0,
      this.navDepth - 1,
    );
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let column = minColumn; column <= maxColumn; column += 1) {
        target[row * this.navWidth + column] = 1;
      }
    }
  }

  cellAt(x, z) {
    return {
      column: clamp(Math.floor(x / CELL_SIZE), 0, this.navWidth - 1),
      row: clamp(Math.floor(z / CELL_SIZE), 0, this.navDepth - 1),
    };
  }

  cellCenter(column, row) {
    return {
      x: (column + 0.5) * CELL_SIZE,
      z: (row + 0.5) * CELL_SIZE,
    };
  }

  cellWalkable(column, row) {
    if (column < 0 || row < 0 || column >= this.navWidth || row >= this.navDepth) return false;
    return this.navBlocked[row * this.navWidth + column] === 0;
  }

  nearestWalkable(column, row) {
    if (this.cellWalkable(column, row)) return { column, row };
    for (let radius = 1; radius <= 12; radius += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
          if (this.cellWalkable(column + dx, row + dz)) {
            return { column: column + dx, row: row + dz };
          }
        }
      }
    }
    return null;
  }

  lineOfSight(start, end) {
    const distance = Math.hypot(end.x - start.x, end.z - start.z);
    const steps = Math.ceil(distance / (CELL_SIZE * 0.55));
    for (let index = 1; index < steps; index += 1) {
      const t = index / steps;
      const cell = this.cellAt(
        start.x + (end.x - start.x) * t,
        start.z + (end.z - start.z) * t,
      );
      if (!this.cellWalkable(cell.column, cell.row)) return false;
    }
    return true;
  }

  findPath(from, to) {
    const startCell = this.nearestWalkable(
      this.cellAt(from.x, from.z).column,
      this.cellAt(from.x, from.z).row,
    );
    const targetCell = this.nearestWalkable(
      this.cellAt(to.x, to.z).column,
      this.cellAt(to.x, to.z).row,
    );
    if (!startCell || !targetCell) return [];
    const startIndex = startCell.row * this.navWidth + startCell.column;
    const targetIndex = targetCell.row * this.navWidth + targetCell.column;
    if (startIndex === targetIndex) {
      return [this.cellCenter(targetCell.column, targetCell.row)];
    }
    const size = this.navWidth * this.navDepth;
    const costs = new Float32Array(size);
    costs.fill(Infinity);
    costs[startIndex] = 0;
    const previous = new Int32Array(size);
    previous.fill(-1);
    const open = [startIndex];
    const closed = new Uint8Array(size);
    const heuristics = (index) => {
      const column = index % this.navWidth;
      const row = Math.floor(index / this.navWidth);
      const dx = Math.abs(column - targetCell.column);
      const dz = Math.abs(row - targetCell.row);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };

    while (open.length) {
      let bestPosition = 0;
      let bestScore = Infinity;
      for (let index = 0; index < open.length; index += 1) {
        const candidate = open[index];
        const score = costs[candidate] + heuristics(candidate);
        if (score < bestScore) {
          bestScore = score;
          bestPosition = index;
        }
      }
      const current = open.splice(bestPosition, 1)[0];
      if (current === targetIndex) break;
      if (closed[current]) continue;
      closed[current] = 1;
      const column = current % this.navWidth;
      const row = Math.floor(current / this.navWidth);
      for (const [dx, dz, extra] of [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, Math.SQRT2], [1, -1, Math.SQRT2],
        [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
      ]) {
        const nextColumn = column + dx;
        const nextRow = row + dz;
        if (!this.cellWalkable(nextColumn, nextRow)) continue;
        if (dx && dz && (!this.cellWalkable(column + dx, row) || !this.cellWalkable(column, row + dz))) {
          continue;
        }
        const next = nextRow * this.navWidth + nextColumn;
        const candidateCost = costs[current] + extra;
        if (candidateCost >= costs[next]) continue;
        costs[next] = candidateCost;
        previous[next] = current;
        open.push(next);
      }
    }
    if (previous[targetIndex] === -1 && startIndex !== targetIndex) return [];
    const cells = [];
    let cursor = targetIndex;
    while (cursor >= 0 && cursor !== startIndex) {
      const column = cursor % this.navWidth;
      const row = Math.floor(cursor / this.navWidth);
      cells.push(this.cellCenter(column, row));
      cursor = previous[cursor];
    }
    cells.reverse();
    if (!cells.length) return [];
    cells[cells.length - 1] = { x: to.x, z: to.z };
    const simplified = [];
    let anchor = { x: from.x, z: from.z };
    let index = 0;
    while (index < cells.length) {
      let furthest = index;
      for (let scan = index; scan < cells.length; scan += 1) {
        if (this.lineOfSight(anchor, cells[scan])) furthest = scan;
        else break;
      }
      simplified.push(cells[furthest]);
      anchor = cells[furthest];
      index = furthest + 1;
    }
    return simplified;
  }

  approachPoint(id, from) {
    const record = this.furniture.get(id);
    if (!record) return null;
    const bounds = this.furnitureBounds(record);
    const candidates = [];
    for (const pad of [0.55, 0.8, 1.05, 1.3]) {
      const stepsX = Math.max(3, Math.ceil((bounds.maxX - bounds.minX + pad * 2) / CELL_SIZE));
      const stepsZ = Math.max(3, Math.ceil((bounds.maxZ - bounds.minZ + pad * 2) / CELL_SIZE));
      for (let index = 0; index <= stepsX; index += 1) {
        const x = bounds.minX - pad + (bounds.maxX - bounds.minX + pad * 2) * index / stepsX;
        candidates.push({ x, z: bounds.minZ - pad, pad });
        candidates.push({ x, z: bounds.maxZ + pad, pad });
      }
      for (let index = 0; index <= stepsZ; index += 1) {
        const z = bounds.minZ - pad + (bounds.maxZ - bounds.minZ + pad * 2) * index / stepsZ;
        candidates.push({ x: bounds.minX - pad, z, pad });
        candidates.push({ x: bounds.maxX + pad, z, pad });
      }
    }
    const walkable = candidates
      .map((point) => {
        const cell = this.cellAt(point.x, point.z);
        return roomAt(point.x, point.z)?.id === record.room.id
          && this.cellWalkable(cell.column, cell.row)
          ? {
            ...point,
            distance: Math.hypot(point.x - from.x, point.z - from.z),
            rankedDistance: Math.hypot(point.x - from.x, point.z - from.z)
              + Math.abs(point.x - (bounds.minX + bounds.maxX) / 2) * 1.25,
            front: ((TABLETOP_IDS.has(id) || id === "air_fryer")
              && point.z > bounds.maxZ),
          }
          : null;
      })
      .filter(Boolean)
      .sort((left, right) => (
        Number(right.front) - Number(left.front)
        || left.pad - right.pad
        || left.rankedDistance - right.rankedDistance
      ));
    return walkable[0] || null;
  }

  interactionPose(id) {
    const record = this.furniture.get(id);
    if (!record) return null;
    const directions = {
      cat_bed: "down",
      sofa: "up",
      floor_cushion: "down",
      entry_bench: "down",
      balcony_chair: "down",
      bathtub: "down",
    };
    const direction = directions[id];
    if (!direction) return null;
    const bounds = this.furnitureBounds(record);
    return {
      x: (bounds.minX + bounds.maxX) / 2,
      z: (bounds.minZ + bounds.maxZ) / 2,
      direction,
    };
  }

  hitFurniture(raycaster) {
    if (!this.furnitureVisible) return null;
    const hits = raycaster.intersectObjects([...this.furniture.values()].map((entry) => entry.group), true);
    for (const hit of hits) {
      let cursor = hit.object;
      while (cursor) {
        if (cursor.userData?.objectId && cursor.parent === this.furnitureRoot) {
          return this.furniture.get(cursor.userData.objectId) || null;
        }
        cursor = cursor.parent;
      }
    }
    return null;
  }

  updateCutaway(camera, target) {
    for (const wall of this.walls) {
      const { mesh, cap, baseboard, trims } = wall;
      const { axis, fixed } = wall.cutaway;
      const cameraSide = axis === "x" ? camera.position.z - fixed : camera.position.x - fixed;
      const targetSide = axis === "x" ? target.z - fixed : target.x - fixed;
      const betweenCameraAndTarget = cameraSide * targetSide < -0.001;
      const nearCamera = betweenCameraAndTarget && Math.abs(cameraSide) < 6.8;
      mesh.visible = true;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        material.transparent = nearCamera;
        material.opacity = nearCamera ? 0.14 : 1;
        material.depthWrite = !nearCamera;
      }
      cap.visible = !nearCamera;
      baseboard.visible = !nearCamera;
      for (const trim of trims || []) trim.visible = !nearCamera;
    }
  }

  upgradeMaterialsForQuality() {
    if (this.quality !== "high") return;
    const upgraded = new Map();
    this.scene.traverse((entry) => {
      if (!entry.isMesh || Array.isArray(entry.material)) return;
      const source = entry.material;
      if (!source?.isMeshLambertMaterial) return;
      let material = upgraded.get(source.uuid);
      if (!material) {
        const transparent = source.transparent || source.opacity < 1;
        const baseColor = source.color?.clone?.() || new THREE.Color(0xffffff);
        const detail = source.map || surfaceTextureFor(baseColor);
        material = new THREE.MeshToonMaterial({
          color: baseColor,
          map: detail,
          gradientMap: toonGradient(),
          emissive: source.emissive?.clone?.() || new THREE.Color(0x000000),
          emissiveIntensity: source.emissiveIntensity || 0,
          transparent,
          opacity: source.opacity ?? 1,
          depthWrite: source.depthWrite,
          side: source.side,
        });
        upgraded.set(source.uuid, material);
      }
      entry.material = material;
    });
  }

  configureShadowCasters() {
    const enabled = this.quality !== "low";
    this.scene.traverse((entry) => {
      if (!entry.isMesh || entry.isSprite) return;
      const material = Array.isArray(entry.material) ? entry.material[0] : entry.material;
      const transparent = entry.userData?.cutaway
        ? false
        : Boolean(material?.transparent || (material?.opacity ?? 1) < 0.98);
      entry.receiveShadow = enabled && !transparent;
      entry.castShadow = enabled
        && !transparent
        && !entry.userData?.noShadow
        && entry !== this.selection;
    });
    if (this.catShadow) this.catShadow.receiveShadow = false;
  }

  markShadowDirty() {
    if (!this.renderer?.shadowMap?.enabled) return;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setNight(night) {
    this.scene.background.set(night ? 0x283449 : 0xeadfd6);
    if (this.hemisphere) {
      this.hemisphere.intensity = night ? 0.76 : (this.quality === "high" ? 1.3 : 1.28);
      this.hemisphere.color.set(night ? 0x9cb8de : 0xfff7e8);
      this.hemisphere.groundColor.set(night ? 0x293345 : 0x776960);
    }
    if (this.sun) this.sun.intensity = night ? 0.2 : (this.quality === "high" ? 1.68 : 1.8);
    if (this.fill) this.fill.intensity = night ? 0.24 : 0.44;
    for (const light of this.roomLights || []) {
      light.visible = night;
      light.intensity = night ? 2.25 : 0;
    }
    for (const patch of this.daylightPatches || []) {
      patch.mesh.material.opacity = night ? patch.dayOpacity * 0.16 : patch.dayOpacity;
    }
    for (const material of this.warmBulbMaterials) {
      material.emissiveIntensity = night ? 2.3 : 1.1;
    }
    this.markShadowDirty();
  }

  roomAtPoint(x, z) {
    return roomAt(x, z);
  }

  furnitureGamePosition(id) {
    const record = this.furniture.get(id);
    if (!record) return null;
    return worldToGame(record.room, record.group.position.x, record.group.position.z);
  }

  roomForPoint(x, z) {
    return roomAt(x, z)?.id || "";
  }
}
