import * as THREE from "./vendor/three.module.js";
import { TOPDOWN_LAYOUTS } from "../topdown.js";
import { CabinHouseWorld, HOUSE_ROOMS, ROOM_CAMERAS } from "./cabin-house.js?v=house-walk-1";
import { HousePostPipeline } from "./post-pipeline.js?v=house-post-3";

const PLUGIN_ID = "neko_cabinworld";
const RUNS_URL = "/runs";
const POLL_MS = 220;
const HOST_TIMEOUT_MS = 9000;
const LOCAL_LAYOUT_KEY = "neko-cabin-v2-layout-v1";
const LOCAL_CAT_KEY = "neko-cabin-v2-cat-v1";
const GAME_BOUNDS = Object.freeze({ x0: 62, y0: 112, width: 836, height: 386 });
const CAT_SPEED = 1.08;
const CAT_TURN_RATE = 7.2;
const CAT_ACCEL = 9;
const CAT_ARRIVE_RADIUS = 0.42;
const CAT_MIN_SPEED = 0.18;
const DIRECTION_YAW = Object.freeze({
  up: 0,
  right: -Math.PI / 2,
  down: Math.PI,
  left: Math.PI / 2,
});
const requestedQuality = new URLSearchParams(location.search).get("q");
const QUALITY = ["high", "balanced", "low"].includes(requestedQuality)
  ? requestedQuality
  : "high";

const canvas = document.querySelector("#scene");
const roomName = document.querySelector("#room-name");
const roomNote = document.querySelector("#room-note");
const hoverName = document.querySelector("#hover-name");
const actionPanel = document.querySelector("#object-actions");
const actionList = document.querySelector("#action-list");
const actionTitle = document.querySelector("#object-action-title");
const actionMeta = document.querySelector("#object-action-meta");
const toastNode = document.querySelector("#toast");
const bubble = document.querySelector("#world-bubble");
const layoutTools = document.querySelector("#layout-tools");
const layoutLabel = document.querySelector("#layout-selection");
const loading = document.querySelector("#loading");
const nightButton = document.querySelector("#light-toggle");
const layoutButton = document.querySelector("#layout-toggle");
const furnitureButton = document.querySelector("#furniture-toggle");

async function loadFurnitureLibrary() {
  // The reference library is a classic script and expects a global THREE.
  // Point it at this module instance to avoid loading a second renderer copy.
  window.THREE = THREE;
  if (window.PR?.builders) return window.PR;
  try {
    await import("../vendor/furniture/assets.js?v=furniture-models-1");
    return window.PR || null;
  } catch (error) {
    console.warn("furniture model library unavailable", error);
    return null;
  }
}

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: QUALITY === "high",
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(
  window.devicePixelRatio || 1,
  QUALITY === "high" ? 1.25 : QUALITY === "balanced" ? 0.98 : 0.82,
));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = QUALITY !== "low";
renderer.shadowMap.type = QUALITY === "high"
  ? THREE.PCFSoftShadowMap
  : THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
const usePostPipeline = QUALITY === "high" && renderer.capabilities.isWebGL2;
const postPipeline = new HousePostPipeline(renderer, { enabled: usePostPipeline });
postPipeline.setSize(
  window.innerWidth,
  window.innerHeight,
  renderer.getPixelRatio(),
);
renderer.outputColorSpace = usePostPipeline
  ? THREE.LinearSRGBColorSpace
  : THREE.SRGBColorSpace;
renderer.toneMapping = usePostPipeline
  ? THREE.NoToneMapping
  : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = QUALITY === "high" ? 1.1 : 1.02;

const camera = new THREE.PerspectiveCamera(
  37,
  window.innerWidth / window.innerHeight,
  0.08,
  90,
);

const view = {
  room: "overview",
  target: new THREE.Vector3(),
  desiredTarget: new THREE.Vector3(),
  az: ROOM_CAMERAS.overview.az,
  desiredAz: ROOM_CAMERAS.overview.az,
  elev: ROOM_CAMERAS.overview.elev,
  desiredElev: ROOM_CAMERAS.overview.elev,
  radius: ROOM_CAMERAS.overview.radius,
  desiredRadius: ROOM_CAMERAS.overview.radius,
};

let world = null;
let worldData = null;
let hostReady = false;
let hostState = null;
let layout = loadLocalLayout();
let editMode = false;
let furnitureVisible = true;
let selectedId = "";
let hoveredId = "";
let night = false;
let lastFrame = performance.now();
let lastRender = 0;
let needsRender = true;
let fpsStarted = performance.now();
let fpsFrames = 0;
let lastAdapt = performance.now();
let idleUntil = 0;

const cat = {
  x: 6.75,
  z: 7.15,
  yaw: DIRECTION_YAW.down,
  direction: "down",
  speed: 0,
  distance: 0,
  mode: "idle",
  moving: false,
  goal: null,
  path: [],
  pathIndex: 0,
  pathVersion: 0,
  pendingObjectId: "",
  busyUntil: 0,
  pose: null,
  poseSession: 0,
};

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03);
const floorPoint = new THREE.Vector3();
let pointerSession = null;
let furnitureDrag = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function shortestAngle(value) {
  return Math.atan2(Math.sin(value), Math.cos(value));
}

function yawForDirection(direction) {
  return DIRECTION_YAW[direction] ?? DIRECTION_YAW.down;
}

function directionForYaw(yaw) {
  const step = Math.round(shortestAngle(yaw) / (Math.PI / 2));
  return {
    0: "up",
    1: "left",
    2: "down",
    "-1": "right",
    "-2": "down",
  }[step] || "down";
}

function showToast(message, error = false) {
  toastNode.textContent = String(message || "");
  toastNode.classList.toggle("error", Boolean(error));
  toastNode.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toastNode.classList.remove("show"), 2600);
}

function showBubble(message, duration = 2200) {
  bubble.textContent = String(message || "");
  bubble.classList.add("show");
  clearTimeout(showBubble.timer);
  showBubble.timer = setTimeout(() => bubble.classList.remove("show"), duration);
}

function loadLocalLayout() {
  try {
    const value = JSON.parse(localStorage.getItem(LOCAL_LAYOUT_KEY) || "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function saveLocalLayout() {
  localStorage.setItem(LOCAL_LAYOUT_KEY, JSON.stringify(layout));
}

function flattenLayout(source) {
  if (!source || typeof source !== "object") return {};
  const result = {};
  const values = Object.values(source);
  if (values.every((entry) => entry && typeof entry === "object" && "x" in entry)) {
    return { ...source };
  }
  for (const entries of values) {
    if (!entries || typeof entries !== "object") continue;
    Object.assign(result, entries);
  }
  return result;
}

function gameToWorld(room, x, y) {
  return {
    x: room.x0 + clamp((Number(x) - GAME_BOUNDS.x0) / GAME_BOUNDS.width, 0, 1) * (room.x1 - room.x0),
    z: room.z0 + clamp((Number(y) - GAME_BOUNDS.y0) / GAME_BOUNDS.height, 0, 1) * (room.z1 - room.z0),
  };
}

function worldToGame(room, x, z) {
  return {
    x: GAME_BOUNDS.x0 + clamp((x - room.x0) / (room.x1 - room.x0), 0, 1) * GAME_BOUNDS.width,
    y: GAME_BOUNDS.y0 + clamp((z - room.z0) / (room.z1 - room.z0), 0, 1) * GAME_BOUNDS.height,
  };
}

function restoreCatPosition(state) {
  try {
    const local = JSON.parse(localStorage.getItem(LOCAL_CAT_KEY) || "null");
    if (local && Number.isFinite(local.x) && Number.isFinite(local.z)) {
      cat.x = local.x;
      cat.z = local.z;
      cat.yaw = yawForDirection(cat.direction);
      return;
    }
  } catch {
    // Ignore malformed local preview state.
  }
  const roomId = String(state?.room || "living");
  const room = HOUSE_ROOMS[roomId] || HOUSE_ROOMS.living;
  const position = state?.position || { x: 480, y: 450 };
  const point = gameToWorld(room, position.x, position.y);
  cat.x = point.x;
  cat.z = point.z;
  cat.yaw = yawForDirection(cat.direction);
}

function saveCatPosition() {
  localStorage.setItem(LOCAL_CAT_KEY, JSON.stringify({ x: cat.x, z: cat.z }));
}

async function unwrapRunResponse(response) {
  const data = await response.json();
  const runId = data.run_id;
  if (!runId) throw new Error("no run_id");
  const deadline = Date.now() + HOST_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const statusResponse = await fetch(`${RUNS_URL}/${runId}`);
    if (!statusResponse.ok) {
      await sleep(POLL_MS);
      continue;
    }
    const record = await statusResponse.json();
    if (record.status === "succeeded") {
      const exportedResponse = await fetch(`${RUNS_URL}/${runId}/export`);
      if (!exportedResponse.ok) {
        await sleep(POLL_MS);
        continue;
      }
      const exported = await exportedResponse.json();
      const item = (exported.items || []).find((entry) => entry.label === "trigger_response")
        || (exported.items || []).find((entry) => entry.type === "json" && entry.json)
        || (exported.items || [])[0]
        || {};
      const jsonData = item.json || {};
      const pluginResponse = jsonData.plugin_response || jsonData;
      if (pluginResponse?.success) {
        let value = pluginResponse.data;
        while (
          value
          && typeof value === "object"
          && !Array.isArray(value)
          && Object.keys(value).length === 1
          && value.value !== undefined
        ) {
          value = value.value;
        }
        return value;
      }
      if (pluginResponse?.success === false) {
        throw new Error(pluginResponse.error || pluginResponse.message || "插件错误");
      }
      return pluginResponse;
    }
    if (["failed", "canceled", "timeout"].includes(record.status)) {
      throw new Error(record.error?.message || record.status);
    }
    await sleep(POLL_MS);
  }
  throw new Error("timeout");
}

async function callHostEntry(entryId, args) {
  const response = await fetch(RUNS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plugin_id: PLUGIN_ID, entry_id: entryId, args }),
  });
  if (!response.ok) throw new Error(`runs ${response.status}`);
  return unwrapRunResponse(response);
}

async function loadHostState() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const response = await fetch(RUNS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plugin_id: PLUGIN_ID, entry_id: "get_cabin_state", args: {} }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await unwrapRunResponse(response);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callHostAction(action, payload = {}) {
  if (!hostReady) return null;
  try {
    const result = await callHostEntry("cabin_action", { action, ...payload });
    if (result?.state) hostState = result.state;
    return result;
  } catch (error) {
    hostReady = false;
    console.warn("house-v2 host action unavailable", error);
    return null;
  }
}

function syncHostPosition() {
  const room = world.roomForPoint(cat.x, cat.z);
  if (!room) return;
  const game = worldToGame(HOUSE_ROOMS[room], cat.x, cat.z);
  void callHostAction("sync_house_position", {
    room,
    x: Math.round(game.x),
    y: Math.round(game.y),
  });
}

function applyRoomCamera(roomId, immediate = false) {
  const config = ROOM_CAMERAS[roomId] || ROOM_CAMERAS.overview;
  view.room = roomId;
  view.desiredTarget.set(...config.target);
  view.desiredAz = config.az;
  view.desiredElev = config.elev;
  view.desiredRadius = config.radius;
  if (immediate) {
    view.target.copy(view.desiredTarget);
    view.az = config.az;
    view.elev = config.elev;
    view.radius = config.radius;
    updateCamera(1);
    camera.updateMatrixWorld(true);
  }
  const room = HOUSE_ROOMS[roomId];
  roomName.textContent = room?.name || "整屋";
  roomNote.textContent = room?.note || "拖拽旋转，滚轮缩放；点击地面让猫娘沿门走过去。";
  document.querySelectorAll("[data-room]").forEach((button) => {
    button.classList.toggle("active", button.dataset.room === roomId);
  });
  needsRender = true;
}

function setRay(clientX, clientY) {
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
}

function hitFloor(clientX, clientY) {
  setRay(clientX, clientY);
  return raycaster.ray.intersectPlane(floorPlane, floorPoint)
    ? floorPoint.clone()
    : null;
}

function closeObjectActions() {
  actionPanel.hidden = true;
  actionList.replaceChildren();
}

function showObjectActions(id) {
  const record = world?.furniture.get(id);
  if (!record) return;
  actionTitle.textContent = record.object.name || "家具";
  actionMeta.textContent = record.object.uses?.length
    ? "她已经站在旁边，选择一个生活动作"
    : "这是一件摆设，可以在布置模式里调整位置";
  actionList.replaceChildren();
  for (const use of record.object.uses || []) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-choice";
    button.innerHTML = `<strong>${escapeHtml(use.label || "互动")}</strong><small>${Number(use.duration) || 3} 秒</small>`;
    button.addEventListener("click", () => performObjectUse(record, use));
    actionList.append(button);
  }
  actionPanel.hidden = false;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function startCharacterPose(target, duration = 0.52) {
  cat.pose = {
    fromX: cat.x,
    fromZ: cat.z,
    toX: Number(target.x),
    toZ: Number(target.z),
    direction: target.direction || cat.direction,
    started: performance.now(),
    duration: Math.max(0.12, duration),
  };
  cat.mode = "posing";
  cat.moving = false;
  cat.speed = 0;
  cat.distance = 0;
  cat.path = [];
  cat.pathIndex = 0;
  cat.goal = null;
  needsRender = true;
}

function updateCharacterPose(now) {
  if (!cat.pose || cat.mode !== "posing") return;
  const elapsed = (now - cat.pose.started) / 1000;
  const t = clamp(elapsed / cat.pose.duration, 0, 1);
  const eased = t * t * (3 - 2 * t);
  cat.x = cat.pose.fromX + (cat.pose.toX - cat.pose.fromX) * eased;
  cat.z = cat.pose.fromZ + (cat.pose.toZ - cat.pose.fromZ) * eased;
  if (t > 0.42) {
    cat.direction = cat.pose.direction;
    cat.yaw = yawForDirection(cat.direction);
  }
  if (t >= 1) {
    cat.pose = null;
    cat.mode = now < cat.busyUntil ? "interacting" : "idle";
    cat.moving = false;
    cat.speed = 0;
    cat.distance = 0;
  }
  needsRender = true;
}

async function performObjectUse(record, use) {
  closeObjectActions();
  const duration = Math.max(1.2, Number(use.duration) || 3);
  cat.busyUntil = performance.now() + duration * 1000;
  cat.mode = "interacting";
  cat.moving = false;
  cat.speed = 0;
  cat.distance = 0;
  cat.pose = null;
  cat.path = [];
  cat.pathIndex = 0;
  cat.goal = null;
  showBubble(use.label || "开始互动", 2400);
  showToast(`${record.object.name} · ${use.label || "互动"}`);
  const useText = `${record.object.id} ${use.id} ${use.label || ""}`;
  const action = /sit|sink|rest|nap|lounge|soak/.test(useText)
    ? "sit"
    : /pick|pet|water|clean|open|cook|brew|feed|tidy|organize/.test(useText)
      ? "pickup"
      : /talk|greet/.test(useText)
        ? "talk"
        : "reach";
  const headGesture = /window|sky|cloud|lamp|light|star|sun|look/.test(useText)
    ? "look_up"
    : /bed|nap|rest|bathe|wash|clean|cook|food|table|pick|water|read/.test(useText)
      ? "look_down"
      : /greet|talk|pet|hug|hello/.test(useText)
        ? "nod"
        : "tilt";
  world.playCharacterAction(action, duration);
  world.playCharacterHeadGesture(headGesture, duration);
  world.setCharacterExpression(/joy|hug|play|tea|watch/.test(useText) ? "smile" : "neutral");
  world.speakCharacter(
    use.label || "嗯",
    Math.min(2600, Math.max(900, duration * 700)),
  );
  const pose = /sit|sink|rest|nap|lounge|soak/.test(useText)
    ? world.interactionPose(record.object.id)
    : null;
  const returnPoint = { x: cat.x, z: cat.z, direction: cat.direction };
  cat.poseSession += 1;
  const session = cat.poseSession;
  if (pose) {
    startCharacterPose(pose, 0.58);
    setTimeout(() => {
      if (cat.poseSession !== session) return;
      startCharacterPose(returnPoint, 0.46);
    }, duration * 1000);
  }
  if (record.object.activity_effect === "steam") {
    document.body.dataset.effect = "steam";
  } else if (record.object.activity_effect === "breeze") {
    document.body.dataset.effect = "breeze";
  }
  const result = await callHostAction("use", {
    object: record.object.id,
    use: use.id,
  });
  if (result?.summary) showBubble(result.summary, 2800);
  setTimeout(() => {
    delete document.body.dataset.effect;
  }, cat.busyUntil - performance.now());
  needsRender = true;
}

function selectFurniture(id) {
  selectedId = world?.furniture.has(id) ? id : "";
  if (selectedId) {
    world.selectObject(selectedId);
    const record = world.furniture.get(selectedId);
    layoutLabel.textContent = record?.object.name || "家具";
  } else {
    world?.clearSelection();
    layoutLabel.textContent = "选择家具";
  }
  hoverName.textContent = world?.furniture.get(selectedId)?.object.name || roomName.textContent;
  needsRender = true;
}

function enterEditMode(enabled) {
  if (enabled && !furnitureVisible) {
    setFurnitureVisible(true, false);
  }
  editMode = Boolean(enabled);
  world?.setEditMode(editMode);
  document.body.classList.toggle("editing", editMode);
  layoutButton.classList.toggle("active", editMode);
  layoutButton.textContent = editMode ? "完成布置" : "布置";
  layoutTools.hidden = !editMode;
  closeObjectActions();
  if (!editMode) selectFurniture("");
  showToast(editMode ? "选择家具拖动；R 旋转，Esc 完成布置" : "家具位置已保留");
}

function setFurnitureVisible(visible, notify = true) {
  furnitureVisible = Boolean(visible);
  world?.setFurnitureVisible(furnitureVisible);
  furnitureButton.textContent = furnitureVisible ? "收起家具" : "显示家具";
  furnitureButton.classList.toggle("active", furnitureVisible);
  if (!furnitureVisible) {
    closeObjectActions();
    if (editMode) enterEditMode(false);
    selectFurniture("");
  }
  if (notify) showToast(furnitureVisible ? "家具已显示" : "家具已收起，可查看完整房间");
  needsRender = true;
}

function setPath(target, pendingObjectId = "") {
  if (!world) return false;
  if (cat.mode === "interacting" && performance.now() >= cat.busyUntil) {
    cat.mode = "idle";
  }
  if (cat.mode === "interacting" || cat.mode === "posing") {
    showToast("她正在互动，先等动作结束", true);
    return false;
  }
  const path = world.findPath({ x: cat.x, z: cat.z }, target);
  if (!path.length) {
    showToast("这条路被家具或墙挡住了", true);
    return false;
  }
  cat.goal = { x: target.x, z: target.z };
  cat.path = path;
  cat.pathIndex = 0;
  cat.pathVersion = world.navVersion ?? 0;
  cat.pendingObjectId = pendingObjectId;
  cat.mode = "walking";
  cat.pose = null;
  cat.busyUntil = 0;
  cat.speed = 0;
  cat.distance = 0;
  cat.moving = false;
  cat.poseSession += 1;
  closeObjectActions();
  needsRender = true;
  return true;
}

function approachObject(id) {
  const record = world?.furniture.get(id);
  if (!record) return;
  selectFurniture(id);
  const point = world.approachPoint(id, { x: cat.x, z: cat.z });
  if (!point) {
    showToast("她找不到能站到这件家具旁边的位置", true);
    return;
  }
  if (Math.hypot(cat.x - point.x, cat.z - point.z) < 0.38) {
    showObjectActions(id);
    return;
  }
  if (!setPath(point, id)) return;
  hoverName.textContent = `正在走向${record.object.name}`;
}

function finishPath() {
  cat.mode = "idle";
  cat.moving = false;
  cat.speed = 0;
  cat.distance = 0;
  cat.path = [];
  cat.pathIndex = 0;
  cat.goal = null;
  needsRender = true;
  const pending = cat.pendingObjectId;
  cat.pendingObjectId = "";
  saveCatPosition();
  syncHostPosition();
  if (pending) showObjectActions(pending);
}

function updateCat(dt, now) {
  if (cat.mode === "interacting" && now >= cat.busyUntil) cat.mode = "idle";
  if (cat.mode !== "walking") return;

  const navVersion = world?.navVersion ?? cat.pathVersion;
  if (cat.pathVersion !== navVersion) {
    const goal = cat.goal;
    const path = goal ? world.findPath({ x: cat.x, z: cat.z }, goal) : [];
    cat.pathVersion = navVersion;
    if (!path.length) {
      cat.mode = "idle";
      cat.moving = false;
      cat.speed = 0;
      cat.distance = 0;
      cat.path = [];
      cat.pathIndex = 0;
      cat.goal = null;
      cat.pendingObjectId = "";
      showToast("家具移动后这条路走不通了", true);
      return;
    }
    cat.path = path;
    cat.pathIndex = 0;
  }

  while (cat.pathIndex < cat.path.length) {
    const node = cat.path[cat.pathIndex];
    if (Math.hypot(node.x - cat.x, node.z - cat.z) > 0.06) break;
    cat.pathIndex += 1;
  }

  const target = cat.path[cat.pathIndex];
  if (!target) {
    finishPath();
    return;
  }

  const dx = target.x - cat.x;
  const dz = target.z - cat.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= 0.04) {
    cat.pathIndex += 1;
    if (cat.pathIndex >= cat.path.length) {
      finishPath();
    } else {
      cat.distance = 0;
      cat.moving = false;
    }
    needsRender = true;
    return;
  }

  const desiredYaw = Math.atan2(-dx, -dz);
  const yawDelta = shortestAngle(desiredYaw - cat.yaw);
  const maxTurn = CAT_TURN_RATE * dt;
  cat.yaw = shortestAngle(cat.yaw + clamp(yawDelta, -maxTurn, maxTurn));

  const facing = Math.max(0, Math.cos(yawDelta));
  let desiredSpeed = CAT_SPEED * (0.25 + 0.75 * facing);
  if (cat.pathIndex === cat.path.length - 1) {
    desiredSpeed *= clamp(distance / CAT_ARRIVE_RADIUS, CAT_MIN_SPEED, 1);
  }
  if (Math.abs(yawDelta) > 2.2) desiredSpeed = 0;

  const acceleration = 1 - Math.exp(-dt * CAT_ACCEL);
  cat.speed += (desiredSpeed - cat.speed) * acceleration;
  const step = Math.min(distance, Math.max(0, cat.speed) * dt);
  cat.distance = step;
  if (step > 0) {
    cat.x += dx / distance * step;
    cat.z += dz / distance * step;
  }
  cat.moving = step > 0;
  cat.direction = directionForYaw(cat.yaw);
  if (distance <= step + 0.02) cat.pathIndex += 1;
  needsRender = true;
}

function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 7.2);
  view.target.lerp(view.desiredTarget, k);
  view.az += (view.desiredAz - view.az) * k;
  view.elev += (view.desiredElev - view.elev) * k;
  view.radius += (view.desiredRadius - view.radius) * k;
  const horizontal = Math.cos(view.elev) * view.radius;
  camera.position.set(
    view.target.x + Math.sin(view.az) * horizontal,
    view.target.y + Math.sin(view.elev) * view.radius,
    view.target.z + Math.cos(view.az) * horizontal,
  );
  camera.lookAt(view.target);
}

function persistFurniture(record, next) {
  layout[record.object.id] = {
    x: Math.round(next.x),
    y: Math.round(next.y),
    rotation: ((Number(next.rotation) || 0) % 4 + 4) % 4,
    elevation: Number(next.elevation) || 0,
  };
  saveLocalLayout();
  void callHostAction("save_layout", {
    room: record.room.id,
    object: record.object.id,
    x: layout[record.object.id].x,
    y: layout[record.object.id].y,
    rotation: layout[record.object.id].rotation,
    elevation: layout[record.object.id].elevation,
  });
}

function rotateSelected() {
  const record = world?.furniture.get(selectedId);
  if (!record) return;
  const baseRotation = Number(record.current.rotation) || 0;
  let placed = null;
  for (const delta of [1, 2]) {
    const rotation = (baseRotation + delta) % 4;
    const snapped = world.snapFurniturePlacement(
      selectedId,
      record.current.x,
      record.current.y,
      rotation,
    );
    if (world.placementIsFree(
      selectedId,
      snapped.x,
      snapped.y,
      snapped.rotation,
      snapped.elevation,
    )) {
      placed = { ...snapped, requestedRotation: rotation };
      if (delta === 2) showToast("90° 放不下，已改为 180°");
      break;
    }
  }
  if (!placed) {
    showToast("这里转不开，先把旁边家具挪开", true);
    return;
  }
  world.setFurnitureTransform(
    selectedId,
    placed.x,
    placed.y,
    placed.rotation,
    placed.elevation,
  );
  persistFurniture(record, placed);
  world.selectObject(selectedId);
  world.rebuildNavigation();
  needsRender = true;
}

function resetSelected() {
  const record = world?.furniture.get(selectedId);
  if (!record) return;
  const fallback = world.defaultPlacementFor(selectedId)
    || TOPDOWN_LAYOUTS[record.room.id]?.objects?.[record.object.id]
    || {};
  const next = {
    x: Number(fallback.x ?? record.object.x ?? 480),
    y: Number(fallback.y ?? record.object.y ?? 440),
    rotation: 0,
    elevation: Number(fallback.elevation ?? record.object.elevation ?? 0),
  };
  const snapped = world.snapFurniturePlacement(
    selectedId,
    next.x,
    next.y,
    next.rotation,
  );
  next.x = snapped.x;
  next.y = snapped.y;
  next.rotation = snapped.rotation;
  next.elevation = snapped.elevation || next.elevation;
  if (!world.placementIsFree(
    selectedId,
    next.x,
    next.y,
    next.rotation,
    next.elevation,
  )) {
    showToast("默认位置被其他家具挡住了", true);
    return;
  }
  world.setFurnitureTransform(selectedId, next.x, next.y, next.rotation, next.elevation);
  persistFurniture(record, next);
  world.selectObject(selectedId);
  world.rebuildNavigation();
  needsRender = true;
  showToast("已恢复这件家具的默认位置");
}

function resetRoom() {
  const roomId = view.room === "overview" ? world.roomForPoint(cat.x, cat.z) : view.room;
  if (!HOUSE_ROOMS[roomId]) {
    showToast("先点选一个房间", true);
    return;
  }
  for (const [id, record] of world.furniture) {
    if (record.room.id !== roomId) continue;
    delete layout[id];
  }
  world.setLayout(layout);
  saveLocalLayout();
  selectFurniture("");
  void callHostAction("reset_layout", { room: roomId });
  showToast(`${HOUSE_ROOMS[roomId].name}已恢复初始布置`);
  needsRender = true;
}

function startFurnitureDrag(record, event) {
  const floor = hitFloor(event.clientX, event.clientY);
  if (!floor) return false;
  furnitureDrag = {
    id: record.object.id,
    record,
    original: { ...record.current },
    startPoint: floor,
    startGame: { x: record.current.x, y: record.current.y },
    moved: false,
  };
  selectFurniture(record.object.id);
  canvas.setPointerCapture?.(event.pointerId);
  return true;
}

function moveFurniture(event) {
  if (!furnitureDrag) return;
  const point = hitFloor(event.clientX, event.clientY);
  if (!point) return;
  const deltaX = point.x - furnitureDrag.startPoint.x;
  const deltaZ = point.z - furnitureDrag.startPoint.z;
  if (Math.hypot(deltaX, deltaZ) > 0.035) furnitureDrag.moved = true;
  const room = furnitureDrag.record.room;
  const rawX = Math.round(
    furnitureDrag.startGame.x
      + deltaX / (room.x1 - room.x0) * GAME_BOUNDS.width,
  );
  const rawY = Math.round(
    furnitureDrag.startGame.y
      + deltaZ / (room.z1 - room.z0) * GAME_BOUNDS.height,
  );
  const snapped = world.snapFurniturePlacement(
    furnitureDrag.id,
    rawX,
    rawY,
    furnitureDrag.original.rotation,
  );
  if (world.placementIsFree(
    furnitureDrag.id,
    snapped.x,
    snapped.y,
    snapped.rotation,
    snapped.elevation,
  )) {
    world.setFurnitureTransform(
      furnitureDrag.id,
      snapped.x,
      snapped.y,
      snapped.rotation,
      snapped.elevation,
    );
    world.selectObject(furnitureDrag.id);
    needsRender = true;
  }
}

function finishFurnitureDrag() {
  if (!furnitureDrag) return;
  const { record, id, original, moved } = furnitureDrag;
  const current = record.current;
  if (!moved) {
    furnitureDrag = null;
    return;
  }
  if (!world.placementIsFree(
    id,
    current.x,
    current.y,
    current.rotation,
    current.elevation,
  )) {
    world.setFurnitureTransform(
      id,
      original.x,
      original.y,
      original.rotation,
      original.elevation,
    );
    world.selectObject(id);
    showToast("这里和其他家具重叠了，位置没有保存", true);
  } else {
    persistFurniture(record, current);
    world.rebuildNavigation();
    showToast(`${record.object.name}的位置已保存`);
  }
  furnitureDrag = null;
  needsRender = true;
}

canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  setRay(event.clientX, event.clientY);
  const record = world?.hitFurniture(raycaster);
  pointerSession = {
    x: event.clientX,
    y: event.clientY,
    az: view.desiredAz,
    elev: view.desiredElev,
    moved: false,
    recordId: record?.object.id || "",
  };
  canvas.setPointerCapture?.(event.pointerId);
  canvas.classList.add("dragging");
  if (editMode && record) {
    startFurnitureDrag(record, event);
  }
});

canvas.addEventListener("pointermove", (event) => {
  if (furnitureDrag) {
    moveFurniture(event);
    return;
  }
  if (!pointerSession) return;
  const dx = event.clientX - pointerSession.x;
  const dy = event.clientY - pointerSession.y;
  if (Math.hypot(dx, dy) > 5) pointerSession.moved = true;
  if (!pointerSession.moved) return;
  view.desiredAz = pointerSession.az + dx * 0.006;
  view.desiredElev = clamp(pointerSession.elev + dy * 0.004, 0.2, 1.2);
  needsRender = true;
});

canvas.addEventListener("pointerup", (event) => {
  canvas.classList.remove("dragging");
  if (furnitureDrag) {
    finishFurnitureDrag();
    pointerSession = null;
    return;
  }
  const session = pointerSession;
  pointerSession = null;
  if (!session || session.moved) return;
  setRay(event.clientX, event.clientY);
  const record = world?.hitFurniture(raycaster);
  if (record) {
    if (editMode) {
      selectFurniture(record.object.id);
    } else {
      approachObject(record.object.id);
    }
    return;
  }
  const point = hitFloor(event.clientX, event.clientY);
  if (!point || !world.roomForPoint(point.x, point.z)) return;
  selectFurniture("");
  setPath({ x: point.x, z: point.z });
});

canvas.addEventListener("pointercancel", () => {
  furnitureDrag = null;
  pointerSession = null;
  canvas.classList.remove("dragging");
});

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  view.desiredRadius = clamp(view.desiredRadius + event.deltaY * 0.01, 4.2, 22);
  needsRender = true;
}, { passive: false });

canvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  if (editMode) rotateSelected();
});

document.querySelectorAll("[data-room]").forEach((button) => {
  button.addEventListener("click", () => applyRoomCamera(button.dataset.room));
});

document.querySelector("#camera-toggle").addEventListener("click", () => {
  applyRoomCamera(view.room === "overview" ? "living" : "overview");
});

document.querySelector("#focus-cat").addEventListener("click", () => {
  const roomId = world.roomForPoint(cat.x, cat.z) || "living";
  applyRoomCamera(roomId, false);
  view.desiredTarget.set(cat.x, 0.72, cat.z);
});

nightButton.addEventListener("click", () => {
  night = !night;
  nightButton.textContent = night ? "☾ 夜晚" : "☀ 白天";
  nightButton.classList.toggle("active", night);
  world.setNight(night);
  needsRender = true;
});

furnitureButton.addEventListener("click", () => setFurnitureVisible(!furnitureVisible));
layoutButton.addEventListener("click", () => enterEditMode(!editMode));
document.querySelector("#rotate-item").addEventListener("click", rotateSelected);
document.querySelector("#reset-item").addEventListener("click", resetSelected);
document.querySelector("#reset-room").addEventListener("click", resetRoom);
document.querySelector("#close-actions").addEventListener("click", closeObjectActions);

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (editMode) enterEditMode(false);
    else closeObjectActions();
  }
  if (editMode && selectedId && event.key.toLowerCase() === "r") {
    event.preventDefault();
    rotateSelected();
  }
});

window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  postPipeline.setSize(
    window.innerWidth,
    window.innerHeight,
    renderer.getPixelRatio(),
  );
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  needsRender = true;
});

canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  showToast("显卡上下文暂时丢失，正在等待恢复", true);
});

canvas.addEventListener("webglcontextrestored", () => {
  renderer.shadowMap.needsUpdate = true;
  needsRender = true;
  showToast("房间画面已恢复");
});

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  updateCamera(dt);
  updateCharacterPose(now);
  updateCat(dt, now);
  world.setCat({
    x: cat.x,
    z: cat.z,
    direction: cat.direction,
    yaw: cat.yaw,
    moving: cat.moving,
    speed: cat.speed,
    distance: cat.distance,
    time: now / 1000,
    dt,
  });
  world.updateCutaway(camera, view.target);

  const cameraSettled = Math.abs(view.az - view.desiredAz) < 0.001
    && Math.abs(view.elev - view.desiredElev) < 0.001
    && Math.abs(view.radius - view.desiredRadius) < 0.001
    && view.target.distanceToSquared(view.desiredTarget) < 0.00002;
  const shouldRender = needsRender || cat.moving || !cameraSettled || now > idleUntil;
  if (shouldRender) {
    postPipeline.render(world.scene, camera, night);
    lastRender = now;
    needsRender = false;
    idleUntil = now + 34;
  }

  fpsFrames += 1;
  if (now - fpsStarted >= 1000) {
    const fps = fpsFrames * 1000 / (now - fpsStarted);
    document.body.dataset.fps = fps.toFixed(1);
    document.body.dataset.drawCalls = String(renderer.info.render.calls);
    document.body.dataset.triangles = String(renderer.info.render.triangles);
    document.body.dataset.room = world.roomForPoint(cat.x, cat.z) || "outside";
    document.body.dataset.quality = QUALITY;
    document.body.dataset.shadows = String(renderer.shadowMap.enabled);
    fpsFrames = 0;
    fpsStarted = now;
    if (now - lastAdapt > 7000) {
      lastAdapt = now;
      const ratio = renderer.getPixelRatio();
      const floorRatio = QUALITY === "high" ? 0.82 : 0.7;
      const ceilingRatio = Math.min(
        window.devicePixelRatio || 1,
        QUALITY === "high" ? 1.25 : QUALITY === "balanced" ? 0.98 : 0.82,
      );
      if (fps < 40 && ratio > floorRatio) {
        renderer.setPixelRatio(Math.max(floorRatio, ratio - 0.1));
      } else if (fps > 56 && ratio < ceilingRatio) {
        renderer.setPixelRatio(Math.min(
          ceilingRatio,
          ratio + 0.06,
        ));
      }
      postPipeline.setSize(
        window.innerWidth,
        window.innerHeight,
        renderer.getPixelRatio(),
      );
    }
  }
}

async function boot() {
  await loadFurnitureLibrary();
  worldData = await fetch("../world.json?v=house-v2-own-1", { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("world.json 加载失败");
      return response.json();
    });

  hostState = await loadHostState();
  hostReady = Boolean(hostState);
  if (hostState?.house_layout) {
    layout = flattenLayout(hostState.house_layout);
  } else if (hostState?.layout) {
    layout = { ...layout, ...flattenLayout(hostState.layout) };
  }
  saveLocalLayout();

  world = new CabinHouseWorld(renderer, worldData, { quality: QUALITY });
  world.setLayout(layout);
  setFurnitureVisible(true, false);
  restoreCatPosition(hostState);
  applyRoomCamera("overview", true);
  updateCamera(0.05);
  world.setCat({
    x: cat.x,
    z: cat.z,
    direction: cat.direction,
    yaw: cat.yaw,
    moving: false,
    speed: 0,
    distance: 0,
    time: 0,
    dt: 0,
  });
  world.updateCutaway(camera, view.target);
  postPipeline.render(world.scene, camera, night);
  loading.querySelector("span").textContent = "正在载入 Yui 3D 角色…";
  try {
    await world.loadCharacter();
    document.body.dataset.character = "yui3d";
  } catch {
    document.body.dataset.character = "sprite-fallback";
  }
  loading.classList.add("hide");
  document.body.dataset.ready = "1";
  document.body.dataset.mode = hostReady ? "host" : "preview";
  document.body.dataset.quality = QUALITY;
  document.body.dataset.shadows = String(renderer.shadowMap.enabled);
  requestAnimationFrame(frame);
}

window.__nekoHouseV2 = {
  inspect: () => ({
    ready: Boolean(world),
    mode: hostReady ? "host" : "preview",
    room: world?.roomForPoint(cat.x, cat.z),
    cat: {
      x: cat.x,
      z: cat.z,
      yaw: cat.yaw,
      speed: cat.speed,
      mode: cat.mode,
      moving: cat.moving,
    },
    selectedId,
    editMode,
    furniture: world?.furniture.size || 0,
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    character: {
      type: document.body.dataset.character || "loading",
      bones: world?.catActor?.bones.size || 0,
      morphTargets: world?.catActor?.morphs.size || 0,
      direction: cat.direction,
      moving: cat.moving,
      action: world?.catActor?.action?.name || "idle",
    },
    camera: camera.position.toArray(),
    target: view.target.toArray(),
    sceneBounds: world ? (() => {
      const bounds = new THREE.Box3().setFromObject(world.root);
      return {
        min: bounds.min.toArray(),
        max: bounds.max.toArray(),
      };
    })() : null,
    layout,
  }),
  focusRoom: (room, immediate = false) => applyRoomCamera(room, immediate),
  previewCharacter: (az = null, radius = 2.7, elev = 0.14) => {
    const frontAz = {
      up: Math.PI,
      right: Math.PI / 2,
      down: 0,
      left: -Math.PI / 2,
    }[cat.direction] ?? 0;
    view.room = "character";
    view.desiredTarget.set(cat.x, 0.82, cat.z);
    view.desiredAz = az ?? frontAz;
    view.desiredElev = elev;
    view.desiredRadius = radius;
    view.target.copy(view.desiredTarget);
    view.az = view.desiredAz;
    view.elev = view.desiredElev;
    view.radius = view.desiredRadius;
    updateCamera(1);
    camera.updateMatrixWorld(true);
    needsRender = true;
  },
  walkToFurniture: (id) => approachObject(id),
  walkTo: (x, z) => setPath({ x: Number(x), z: Number(z) }),
  resetLayout: () => resetRoom(),
  raw: () => ({ world, camera, renderer, scene: world?.scene, raycaster, THREE }),
};

boot().catch((error) => {
  console.error(error);
  loading.classList.add("error");
  loading.querySelector("strong").textContent = "全屋加载失败";
  loading.querySelector("span").textContent = error instanceof Error ? error.message : String(error);
});
