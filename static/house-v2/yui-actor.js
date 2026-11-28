import * as THREE from "./vendor/three.module.js";
import { GLTFLoader } from "./vendor/GLTFLoader.js";

const DIRECTION_YAW = Object.freeze({
  up: 0,
  right: -Math.PI / 2,
  down: Math.PI,
  left: Math.PI / 2,
});

const BONE_NAMES = Object.freeze({
  hips: "Hips",
  spine: "Spine",
  chest: "Chest",
  neck: "Neck",
  head: "Head",
  upperArmL: "UpperArmL",
  upperArmR: "UpperArmR",
  lowerArmL: "LowerArmL",
  lowerArmR: "LowerArmR",
  handL: "HandL",
  handR: "HandR",
  upperLegL: "UpperLegL",
  upperLegR: "UpperLegR",
  lowerLegL: "LowerLegL",
  lowerLegR: "LowerLegR",
  footL: "FootL",
  footR: "FootR",
});

const FINGER_GROUPS = Object.freeze([
  "thumb",
  "index",
  "middle",
  "ring",
  "little",
]);

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function normalizeYaw(yaw) {
  return Math.atan2(Math.sin(yaw), Math.cos(yaw));
}

function directionForYaw(yaw) {
  const step = Math.round(normalizeYaw(yaw) / (Math.PI / 2));
  return {
    0: "up",
    1: "left",
    2: "down",
    "-1": "right",
    "-2": "down",
  }[step] || "down";
}

function expressionWeights(name) {
  switch (name) {
    case "smile":
      return {
        EYE_Smile: 0.82,
        MTH_Smile: 0.86,
        ALL_Joy: 0.28,
        BRW_Joy: 0.7,
      };
    case "happy":
      return {
        EYE_Smile: 1,
        MTH_Smile: 0.9,
        ALL_Joy: 0.55,
        BRW_Joy: 0.9,
      };
    case "surprised":
      return {
        EYE_Surprised: 1,
        BRW_Surprised: 0.9,
        MTH_O: 0.58,
      };
    case "sad":
      return {
        BRW_Sorrow: 0.9,
        ALL_Sorrow: 0.45,
        EYE_LookDown: 0.35,
      };
    case "angry":
      return {
        BRW_Angry: 0.95,
        MTH_Angry: 0.7,
        ALL_Angry: 0.35,
      };
    case "starry":
      return {
        EYE_Star: 1,
        EYE_Heart: 0.35,
        MTH_Smile: 0.72,
        ALL_Joy: 0.35,
      };
    default:
      return {};
  }
}

export class YuiActor {
  constructor(scene, {
    quality = "high",
    url = "../assets/models/yui.vrm",
  } = {}) {
    this.scene = scene;
    this.quality = quality;
    this.url = url;
    this.root = new THREE.Group();
    this.root.name = "yui-actor";
    this.root.visible = false;
    this.scene.add(this.root);
    this.model = null;
    this.loaded = false;
    this.loading = null;
    this.bones = new Map();
    this.restQuaternions = new Map();
    this.secondaryBones = [];
    this.legChains = [];
    this.armChains = [];
    this.fingerJoints = [];
    this.morphs = new Map();
    this.morphValues = new Map();
    this.blinkUntil = 0;
    this.nextBlink = 2.4;
    this.expression = "neutral";
    this.speech = null;
    this.action = null;
    this.direction = "down";
    this.moving = false;
    this.speed = 0;
    this.distance = 0;
    this.phase = 0;
    this.time = 0;
    this.lastX = null;
    this.lastZ = null;
    this.lastYaw = null;
    this.localVelocity = new THREE.Vector3();
    this.turnVelocity = 0;
    this.targetYaw = DIRECTION_YAW.down;
    this.baseModelY = 0;
    this.lastMorphUpdate = 0;
    this.gaitDuration = 0.92;
    this.headYaw = 0;
    this.headPitch = 0;
    this.headRoll = 0;
    this.headTargetYaw = 0;
    this.headTargetPitch = 0;
    this.headTargetRoll = 0;
    this.nextGazeAt = 1.2;
    this.headGesture = null;
    this.visemes = Object.fromEntries(
      ["A", "I", "U", "E", "O"].map((name) => [name, 0]),
    );
  }

  async load() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(this.url);
      this.model = gltf.scene;
      this.model.name = "Yui";
      this.root.add(this.model);
      this.prepareModel();
      this.root.visible = true;
      this.loaded = true;
      return this;
    })().catch((error) => {
      this.loading = null;
      console.warn("Yui 3D model failed to load; keeping sprite fallback", error);
      throw error;
    });
    return this.loading;
  }

  prepareModel() {
    this.model.updateMatrixWorld(true);
    const sourceBounds = new THREE.Box3().setFromObject(this.model);
    const height = Math.max(0.01, sourceBounds.max.y - sourceBounds.min.y);
    const scale = 1.62 / height;
    this.model.scale.setScalar(scale);
    this.model.updateMatrixWorld(true);
    const scaledBounds = new THREE.Box3().setFromObject(this.model);
    const center = scaledBounds.getCenter(new THREE.Vector3());
    this.model.position.x -= center.x;
    this.model.position.z -= center.z;
    this.model.position.y -= scaledBounds.min.y;
    this.baseModelY = this.model.position.y;
    this.model.traverse((object) => {
      if (object.isBone && object.name) {
        this.bones.set(object.name, object);
        this.restQuaternions.set(object.name, object.quaternion.clone());
        if (/^(Hair|HairBang|Qun|Weiba|Tuowei)/.test(object.name)) {
          const kind = /^Hair/.test(object.name)
            ? "hair"
            : /^Qun/.test(object.name)
              ? "skirt"
              : "tail";
          this.secondaryBones.push({
            bone: object,
            rest: object.quaternion.clone(),
            phase: this.secondaryBones.length * 0.37,
            kind,
            factor: kind === "hair" ? 0.9 : kind === "tail" ? 1.15 : 0.92,
            x: 0,
            z: 0,
            vx: 0,
            vz: 0,
          });
        }
      }
      if (object.isMesh) {
        object.castShadow = false;
        object.receiveShadow = false;
        object.frustumCulled = false;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material?.map) material.map.anisotropy = 4;
        }
        if (object.morphTargetDictionary) {
          for (const [name, index] of Object.entries(object.morphTargetDictionary)) {
            if (!this.morphs.has(name)) this.morphs.set(name, []);
            this.morphs.get(name).push({ mesh: object, index });
          }
        }
      }
    });

    this.kf = Object.fromEntries(
      Object.entries(BONE_NAMES)
        .map(([key, boneName]) => [key, this.bones.get(boneName)])
        .filter(([, bone]) => Boolean(bone)),
    );
    this.model.updateMatrixWorld(true);
    for (const [upperName, lowerName, footName, toeName] of [
      ["UpperLegL", "LowerLegL", "FootL", "ToesL"],
      ["UpperLegR", "LowerLegR", "FootR", "ToesR"],
    ]) {
      const upper = this.bones.get(upperName);
      const lower = this.bones.get(lowerName);
      const foot = this.bones.get(footName);
      const toe = this.bones.get(toeName);
      if (!upper || !lower || !foot) continue;
      const hip = upper.getWorldPosition(new THREE.Vector3());
      const knee = lower.getWorldPosition(new THREE.Vector3());
      const ankle = foot.getWorldPosition(new THREE.Vector3());
      const rootWorldQuaternion = this.root.getWorldQuaternion(new THREE.Quaternion());
      const footWorldQuaternion = foot.getWorldQuaternion(new THREE.Quaternion());
      this.legChains.push({
        upper,
        lower,
        foot,
        toe,
        upperLength: hip.distanceTo(knee),
        lowerLength: knee.distanceTo(ankle),
        hipLocal: this.root.worldToLocal(hip.clone()),
        ankleLocal: this.root.worldToLocal(ankle.clone()),
        footRootQuaternion: rootWorldQuaternion.invert().multiply(footWorldQuaternion),
        phaseOffset: upperName.endsWith("L") ? 0 : Math.PI,
        side: upperName.endsWith("L") ? -1 : 1,
      });
    }
    for (const [side, upperName, lowerName, handName] of [
      [-1, "UpperArmL", "LowerArmL", "HandL"],
      [1, "UpperArmR", "LowerArmR", "HandR"],
    ]) {
      const upper = this.bones.get(upperName);
      const lower = this.bones.get(lowerName);
      const hand = this.bones.get(handName);
      if (!upper || !lower || !hand) continue;
      const shoulder = upper.getWorldPosition(new THREE.Vector3());
      const elbow = lower.getWorldPosition(new THREE.Vector3());
      const wrist = hand.getWorldPosition(new THREE.Vector3());
      const shoulderLocal = this.root.worldToLocal(shoulder.clone());
      this.armChains.push({
        side,
        upper,
        lower,
        hand,
        upperLength: shoulder.distanceTo(elbow),
        lowerLength: elbow.distanceTo(wrist),
        targetLocal: new THREE.Vector3(
          Math.sign(shoulderLocal.x || side) * Math.max(0.29, Math.abs(shoulderLocal.x) + 0.17),
          shoulderLocal.y - 0.3,
          -0.055,
        ),
      });
    }
    if (this.legChains.length < 2 || this.armChains.length < 2) {
      throw new Error("Yui 绑定不完整：缺少左右腿或左右手臂骨链");
    }
    if (!this.morphs.has("EYE_Blink") || !this.morphs.has("MTH_A")) {
      throw new Error("Yui 表情绑定不完整：缺少眨眼或口型形态键");
    }
    for (const [name, bone] of this.bones) {
      const match = /^(Thumb|Index|Middle|Ring|Little)(Proximal|Intermediate|Distal)([LR])$/.exec(name);
      if (!match) continue;
      this.fingerJoints.push({
        bone,
        rest: this.restQuaternions.get(name).clone(),
        group: FINGER_GROUPS.indexOf(match[1].toLowerCase()),
        joint: match[2],
        side: match[3] === "L" ? -1 : 1,
        thumb: match[1] === "Thumb",
      });
    }
    this.root.visible = true;
  }

  setDirection(direction, yaw = null) {
    const hasYaw = Number.isFinite(yaw);
    const next = hasYaw ? normalizeYaw(yaw) : (DIRECTION_YAW[direction] ?? DIRECTION_YAW.down);
    this.direction = hasYaw ? directionForYaw(next) : direction;
    this.targetYaw = next;
    if (this.lastYaw === null) this.root.rotation.y = next;
  }

  updateFacing(dt) {
    const delta = Math.atan2(
      Math.sin(this.targetYaw - this.root.rotation.y),
      Math.cos(this.targetYaw - this.root.rotation.y),
    );
    if (Math.abs(delta) < 0.0005) {
      this.root.rotation.y = this.targetYaw;
      return;
    }
    const step = 1 - Math.exp(-Math.max(dt, 0.001) * 12);
    this.root.rotation.y += delta * step;
  }

  setPose({
    x,
    z,
    direction = "down",
    yaw = null,
    moving = false,
    speed = 0,
    distance = 0,
    dt = 0,
    time = 0,
    action = "",
    expression = null,
  }) {
    if (!this.loaded) return;
    const previousYaw = this.lastYaw ?? this.root.rotation.y;
    this.root.position.set(x, 0, z);
    this.setDirection(direction, yaw);
    this.updateFacing(dt);
    this.root.updateMatrixWorld(true);
    if (dt > 0 && this.lastX !== null) {
      const velocity = new THREE.Vector3(x - this.lastX, 0, z - this.lastZ)
        .applyQuaternion(this.root.quaternion.clone().invert())
        .divideScalar(Math.max(0.001, dt));
      this.localVelocity.lerp(velocity, 0.2).clampLength(0, 3.2);
      let yawDelta = this.root.rotation.y - previousYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      this.turnVelocity = clamp(
        this.turnVelocity + (
          yawDelta / Math.max(0.001, dt) - this.turnVelocity
        ) * 0.2,
        -14,
        14,
      );
    }
    this.lastX = x;
    this.lastZ = z;
    this.lastYaw = this.root.rotation.y;
    this.moving = Boolean(moving);
    this.speed = Math.max(0, speed);
    this.distance = Math.max(0, Number(distance) || 0);
    this.time = time;
    if (expression) this.expression = expression;
    if (action) this.setAction(action);
    this.update(dt);
  }

  setAction(name, duration = 0) {
    this.action = name
      ? { name, started: this.time, duration: Math.max(0, duration) }
      : null;
    const gesture = {
      pickup: "look_down",
      reach: "look_down",
      sit: "rest",
      wave: "tilt",
      talk: "nod",
    }[name];
    if (gesture) this.playHeadGesture(gesture, Math.max(1.2, duration));
  }

  clearExpiredAction() {
    if (!this.action) return;
    if (this.action.duration > 0 && this.time - this.action.started >= this.action.duration) {
      this.action = null;
    }
  }

  applyBone(name, x = 0, y = 0, z = 0, target = this.boneTargets) {
    const bone = this.kf?.[name];
    if (!bone) return;
    const rest = this.restQuaternions.get(bone.name);
    const offset = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "XYZ"));
    target.set(bone, rest.clone().multiply(offset));
  }

  resetBoneTargets() {
    this.boneTargets = new Map();
    for (const [name, bone] of this.bones) {
      this.boneTargets.set(bone, this.restQuaternions.get(name).clone());
    }
  }

  update(dt) {
    if (!this.loaded) return;
    this.clearExpiredAction();
    if (this.moving && this.distance > 0) {
      this.phase += this.distance / this.gaitStride() * Math.PI * 2;
    }
    this.resetBoneTargets();

    const breathe = Math.sin(this.time * 1.65) * 0.015;
    this.applyBone("spine", breathe * 0.55, 0, 0);
    this.applyBone("chest", breathe, 0, 0);
    this.applyBone("neck", -breathe * 0.55, 0, 0);
    this.applyBone("head", Math.sin(this.time * 0.7) * 0.018, Math.sin(this.time * 0.34) * 0.02, 0);

    let hipDrop = 0;
    if (this.moving) {
      const counter = Math.sin(this.phase + Math.PI) * 0.38;
      this.applyBone("lowerArmL", -0.16 - Math.max(0, counter) * 0.18, 0, 0);
      this.applyBone("lowerArmR", -0.16 - Math.max(0, -counter) * 0.18, 0, 0);
      this.applyBone("spine", 0.04, Math.sin(this.phase) * 0.025, 0);
      hipDrop = 0.008 + Math.abs(Math.sin(this.phase * 2)) * 0.012;
    }

    if (this.action?.name === "sit") {
      hipDrop = 0.34;
      this.applyBone("hips", 0.08, 0, 0);
      this.applyBone("upperLegL", -1.2, 0.04, 0);
      this.applyBone("upperLegR", -1.2, -0.04, 0);
      this.applyBone("lowerLegL", 1.35, 0, 0);
      this.applyBone("lowerLegR", 1.35, 0, 0);
      this.applyBone("spine", 0.08, 0, 0);
      this.applyBone("upperArmL", -0.18, 0, -0.1);
      this.applyBone("upperArmR", -0.18, 0, 0.1);
    } else if (this.action?.name === "pickup" || this.action?.name === "reach") {
      const bend = this.action.name === "pickup" ? 0.52 : 0.2;
      this.applyBone("spine", bend, 0, 0);
      this.applyBone("chest", bend * 0.5, 0, 0);
      this.applyBone("upperArmR", -0.82, -0.14, 0.25);
      this.applyBone("lowerArmR", -0.72, 0, 0);
      this.applyBone("handR", 0.2, 0, 0);
    } else if (this.action?.name === "wave") {
      this.applyBone("upperArmR", -0.28, 0, -1.26);
      this.applyBone("lowerArmR", -0.32, 0, -0.34);
      this.applyBone("handR", 0, Math.sin(this.time * 8) * 0.34, 0);
      this.applyBone("head", 0, 0, -0.08);
    } else if (this.action?.name === "talk") {
      this.applyBone("head", Math.sin(this.time * 4.5) * 0.025, Math.sin(this.time * 2.7) * 0.08, 0);
      this.applyBone("upperArmR", -0.32, 0.1, 0.18);
      this.applyBone("lowerArmR", -0.52, 0, 0);
    }

    const smoothing = 1 - Math.exp(-dt * 18);
    for (const [bone, target] of this.boneTargets) {
      bone.quaternion.slerp(target, smoothing);
    }

    this.model.position.y = this.baseModelY - hipDrop;
    this.updateUpperBodyMotion(dt);
    this.model.updateMatrixWorld(true);
    if (this.action?.name !== "sit") this.applyLegIk();
    this.applyArmIk();
    this.applyFingerPose(dt);
    this.updateSecondaryMotion(dt);
    this.updateFace(dt);
  }

  smoothBone(name, x, y, z, amount) {
    const bone = this.bones.get(name);
    if (!bone) return;
    const rest = this.restQuaternions.get(name);
    const target = rest.clone().multiply(
      new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "XYZ")),
    );
    bone.quaternion.slerp(target, amount);
  }

  playHeadGesture(name, duration = 1.4) {
    this.headGesture = {
      name,
      started: this.time,
      duration: Math.max(0.25, duration),
    };
  }

  updateUpperBodyMotion(dt) {
    const now = this.time;
    const smoothing = 1 - Math.exp(-dt * 7.5);
    const headSmoothing = 1 - Math.exp(-dt * 4.8);
    const breath = Math.sin(now * 1.55) * 0.018;
    const stride = this.moving ? Math.sin(this.phase) : 0;
    const hipSway = this.moving ? -stride * 0.018 : 0;

    if (!this.moving && now >= this.nextGazeAt) {
      const glances = [
        [0.2, -0.02, -0.025],
        [-0.16, 0.035, 0.035],
        [0.04, -0.085, -0.02],
        [-0.26, 0.02, -0.035],
        [0.13, 0.07, 0.025],
      ];
      const glance = glances[Math.floor(now / 3.4) % glances.length];
      this.headTargetYaw = glance[0];
      this.headTargetPitch = glance[1];
      this.headTargetRoll = glance[2];
      this.nextGazeAt = now + 3.3 + (Math.floor(now / 3.4) % 3) * 0.7;
    }
    if (this.moving) {
      this.headTargetYaw = Math.sin(this.phase * 0.5) * 0.018;
      this.headTargetPitch = -0.012 + Math.sin(this.phase * 2) * 0.012;
      this.headTargetRoll = Math.sin(this.phase) * 0.018;
    }

    let gestureYaw = 0;
    let gesturePitch = 0;
    let gestureRoll = 0;
    if (this.headGesture) {
      const age = now - this.headGesture.started;
      const duration = this.headGesture.duration;
      if (age >= duration) {
        this.headGesture = null;
      } else {
        const t = age / duration;
        const envelope = Math.sin(Math.PI * clamp(t, 0, 1));
        switch (this.headGesture.name) {
          case "look_up":
            gesturePitch = 0.26 * envelope;
            break;
          case "look_down":
            gesturePitch = -0.25 * envelope;
            break;
          case "nod":
            gesturePitch = -0.18 * Math.sin(Math.PI * clamp(t * 3, 0, 1));
            break;
          case "tilt":
            gestureRoll = 0.16 * envelope;
            break;
          case "rest":
            gesturePitch = 0.13 * envelope;
            gestureRoll = -0.045 * envelope;
            break;
          default:
            break;
        }
      }
    }

    let speechNod = 0;
    if (this.speech && now < this.speech.end) {
      const mouth = Math.max(...Object.values(this.visemes));
      speechNod = Math.sin((now - this.speech.start) * 11) * mouth * 0.018;
    }
    const yawTarget = clamp(this.headTargetYaw + gestureYaw, -0.34, 0.34);
    const pitchTarget = clamp(this.headTargetPitch + gesturePitch + speechNod, -0.3, 0.3);
    const rollTarget = clamp(this.headTargetRoll + gestureRoll, -0.2, 0.2);
    this.headYaw += (yawTarget - this.headYaw) * headSmoothing;
    this.headPitch += (pitchTarget - this.headPitch) * headSmoothing;
    this.headRoll += (rollTarget - this.headRoll) * headSmoothing;

    const action = this.action?.name || "";
    const actionBend = action === "pickup" ? 0.2 : action === "reach" ? 0.09 : 0;
    this.smoothBone(
      "Hips",
      this.moving ? 0.008 : 0,
      hipSway,
      this.moving ? Math.cos(this.phase) * 0.014 : 0,
      smoothing,
    );
    this.smoothBone(
      "Spine",
      breath * 0.45 + actionBend * 0.5,
      -hipSway * 0.52 + this.headYaw * 0.03,
      stride * 0.018,
      smoothing,
    );
    this.smoothBone(
      "Chest",
      breath + actionBend * 0.34,
      -hipSway * 0.38 + this.headYaw * 0.04,
      stride * 0.022,
      smoothing,
    );
    this.smoothBone(
      "Neck",
      this.headPitch * 0.3 - breath * 0.18,
      this.headYaw * 0.34,
      this.headRoll * 0.3,
      headSmoothing,
    );
    this.smoothBone(
      "Head",
      this.headPitch * 0.7 + breath * 0.12,
      this.headYaw * 0.66,
      this.headRoll * 0.7,
      headSmoothing,
    );
  }

  updateSecondaryMotion(dt) {
    if (!this.secondaryBones.length) return;
    const speed = this.moving
      ? Math.hypot(this.localVelocity.x, this.localVelocity.z)
      : 0;
    const trail = clamp(-this.localVelocity.z * 0.068, -0.2, 0.2);
    const drift = clamp(-this.localVelocity.x * 0.045, -0.12, 0.12);
    const turn = clamp(this.turnVelocity * 0.045, -0.19, 0.19);
    for (const entry of this.secondaryBones) {
      const harmonic = Math.sin(this.time * (1.7 + speed * 1.8) + entry.phase);
      const spring = entry.kind === "skirt" ? 29 : 34;
      const damping = entry.kind === "skirt" ? 7.2 : 8.4;
      const strideKick = entry.kind === "skirt"
        ? Math.sin(this.phase * 2 + entry.phase) * speed * 0.014
        : 0;
      const targetX = trail * entry.factor + drift * (entry.kind === "skirt" ? 0.48 : 0.28)
        + strideKick + harmonic * (0.006 + speed * 0.009);
      const strideSwing = entry.kind === "skirt"
        ? Math.sin(this.phase * 2 + entry.phase) * speed * 0.038
        : 0;
      const targetZ = turn * entry.factor + strideSwing + drift * 0.18
        + Math.cos(this.time * (2.1 + speed * 1.4) + entry.phase)
        * (0.004 + speed * 0.006);
      entry.vx += (targetX - entry.x) * spring * dt;
      entry.vz += (targetZ - entry.z) * spring * dt;
      entry.vx *= Math.exp(-damping * dt);
      entry.vz *= Math.exp(-damping * dt);
      const limit = entry.kind === "skirt" ? 0.2 : 0.22;
      entry.x = clamp(entry.x + entry.vx * dt, -limit, limit);
      entry.z = clamp(entry.z + entry.vz * dt, -limit, limit);
      const offset = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(entry.x, 0, entry.z),
      );
      entry.bone.quaternion.copy(entry.rest).multiply(offset);
    }
  }

  applyArmIk() {
    if (!this.armChains.length) return;
    const action = this.action?.name || "";
    for (const arm of this.armChains) {
      const target = arm.targetLocal.clone();
      if (this.moving) {
        const swing = Math.cos(this.phase + (arm.side < 0 ? 0 : Math.PI));
        target.z += swing * 0.06;
        target.y += Math.abs(swing) * 0.008;
        target.x += Math.sin(this.phase * 0.5) * arm.side * 0.006;
      } else {
        target.x += Math.sin(this.time * 0.72 + arm.side * 1.7) * 0.007;
        target.y += Math.cos(this.time * 1.05 + arm.side) * 0.005;
      }
      if (action === "sit") {
        target.y += 0.025;
        target.z += 0.13;
      } else if (action === "pickup" || action === "reach") {
        if (arm.side > 0) {
          target.y += 0.13;
          target.z += action === "pickup" ? 0.27 : 0.2;
        }
      } else if (action === "wave" && arm.side > 0) {
        target.x += 0.08;
        target.y += 0.34;
        target.z += 0.1;
      } else if (action === "talk" && arm.side > 0) {
        target.y += 0.2;
        target.z += 0.2;
      }
      const targetWorld = this.root.localToWorld(target.clone());
      const pole = new THREE.Vector3(arm.side * 0.25, -0.08, 0.92)
        .applyQuaternion(this.root.quaternion)
        .normalize();
      this.solveLimb(arm, targetWorld, pole);
      this.orientHandToForearm(arm);
    }
  }

  orientHandToForearm(arm) {
    const finger = arm.hand.children.find((child) => (
      child.isBone && /(Middle|Index)Proximal/.test(child.name)
    ));
    if (!finger) return;
    const wrist = arm.hand.getWorldPosition(new THREE.Vector3());
    const elbow = arm.lower.getWorldPosition(new THREE.Vector3());
    const palm = finger.getWorldPosition(new THREE.Vector3());
    const forearm = wrist.clone().sub(elbow).normalize();
    const fingerLength = Math.max(0.04, wrist.distanceTo(palm));
    const targetWorld = wrist.addScaledVector(forearm, fingerLength);
    this.orientBoneAt(arm.hand, finger, targetWorld);
  }

  applyFingerPose(dt) {
    if (!this.fingerJoints.length) return;
    const action = this.action?.name || "";
    const baseCurl = action === "pickup" || action === "reach"
      ? 0.5
      : action === "wave"
        ? 0.08
        : this.moving
          ? 0.2
          : 0.13;
    const settle = 1 - Math.exp(-dt * 18);
    for (const joint of this.fingerJoints) {
      const strideCurl = this.moving
        ? Math.sin(this.phase * 2 + joint.group * 0.42 + joint.side * 0.8) * 0.035
        : Math.sin(this.time * 1.4 + joint.group * 0.55 + joint.side) * 0.018;
      const jointScale = joint.joint === "Proximal"
        ? 1
        : joint.joint === "Intermediate"
          ? 1.06
          : 0.72;
      const thumbScale = joint.thumb ? 0.55 : 1;
      const angle = -joint.side * (
        baseCurl + strideCurl + (joint.thumb ? 0.05 : 0)
      ) * jointScale * thumbScale;
      const target = joint.rest.clone().multiply(
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(0, joint.thumb ? angle * 0.22 : 0, angle, "XYZ"),
        ),
      );
      joint.bone.quaternion.slerp(target, settle);
    }
  }

  solveLimb(limb, targetWorld, pole) {
    const rootJoint = limb.upper.getWorldPosition(new THREE.Vector3());
    const toTarget = targetWorld.clone().sub(rootJoint);
    const distance = clamp(
      toTarget.length(),
      0.06,
      limb.upperLength + limb.lowerLength - 0.004,
    );
    const direction = toTarget.normalize();
    const bend = pole.clone()
      .sub(direction.clone().multiplyScalar(pole.dot(direction)));
    if (bend.lengthSq() < 1e-6) {
      bend.set(0, 0, -1).applyQuaternion(this.root.quaternion);
    }
    bend.normalize();
    const along = (
      limb.upperLength * limb.upperLength
      - limb.lowerLength * limb.lowerLength
      + distance * distance
    ) / (2 * distance);
    const height = Math.sqrt(Math.max(0, limb.upperLength ** 2 - along ** 2));
    const joint = rootJoint.clone()
      .addScaledVector(direction, along)
      .addScaledVector(bend, height);
    this.orientBoneAt(limb.upper, limb.lower, joint);
    this.orientBoneAt(limb.lower, limb.hand || limb.foot, targetWorld);
  }

  legHalfStride() {
    const stance = 0.62;
    return this.moving
      ? clamp(this.speed * this.gaitDuration * stance * 0.5, 0.08, 0.31)
      : 0;
  }

  gaitStride() {
    const stance = 0.62;
    return Math.max(0.08, (2 * this.legHalfStride()) / stance);
  }

  applyLegIk() {
    if (!this.legChains.length) return;
    const stance = 0.62;
    const halfStride = this.legHalfStride();
    for (const leg of this.legChains) {
      const cycle = this.moving
        ? ((this.phase / (Math.PI * 2)) + leg.phaseOffset / (Math.PI * 2)) % 1
        : leg.phaseOffset ? 0.5 : 0;
      let z = 0;
      let lift = 0;
      if (this.moving) {
        if (cycle < stance) {
          const t = cycle / stance;
          z = -halfStride + halfStride * 2 * t;
        } else {
          const t = (cycle - stance) / (1 - stance);
          const eased = t * t * (3 - 2 * t);
          z = halfStride - halfStride * 2 * eased;
          lift = Math.sin(t * Math.PI) * clamp(halfStride * 0.23, 0.018, 0.072);
        }
      }
      const target = new THREE.Vector3(
        leg.hipLocal.x * 1.38,
        leg.ankleLocal.y + lift,
        leg.ankleLocal.z + z,
      );
      const targetWorld = this.root.localToWorld(target.clone());
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.quaternion);
      const kneeOut = new THREE.Vector3(leg.side * 0.16, 0, 0)
        .applyQuaternion(this.root.quaternion);
      const pole = forward.add(kneeOut).normalize();
      this.solveLimb(leg, targetWorld, pole);
      const rootWorldQuaternion = this.root.getWorldQuaternion(new THREE.Quaternion());
      const desiredFootWorld = rootWorldQuaternion.clone().multiply(leg.footRootQuaternion);
      const lowerWorld = leg.lower.getWorldQuaternion(new THREE.Quaternion());
      leg.foot.quaternion.copy(lowerWorld.invert().multiply(desiredFootWorld));
      leg.foot.updateWorldMatrix(false, true);
    }
  }

  orientBoneAt(bone, child, targetWorld) {
    bone.updateWorldMatrix(true, false);
    const head = bone.getWorldPosition(new THREE.Vector3());
    const childHead = child.getWorldPosition(new THREE.Vector3());
    const current = childHead.sub(head);
    const desired = targetWorld.clone().sub(head);
    if (current.lengthSq() < 1e-8 || desired.lengthSq() < 1e-8) return;
    const delta = new THREE.Quaternion().setFromUnitVectors(
      current.normalize(),
      desired.normalize(),
    );
    const currentWorld = bone.getWorldQuaternion(new THREE.Quaternion());
    const desiredWorld = delta.multiply(currentWorld);
    const parentWorld = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parentWorld.invert().multiply(desiredWorld));
    bone.updateWorldMatrix(false, true);
  }

  updateFace(dt = 0) {
    const now = this.time;
    if (now >= this.nextBlink) {
      this.blinkUntil = now + 0.15;
      this.nextBlink = now + 2.4 + Math.random() * 3.2;
    }
    const blink = now < this.blinkUntil
      ? Math.sin(clamp((this.blinkUntil - now) / 0.15, 0, 1) * Math.PI)
      : 0;
    const weights = { ...expressionWeights(this.expression) };
    if (blink > 0) weights.EYE_Blink = Math.max(weights.EYE_Blink || 0, blink);

    const targetVisemes = { A: 0, I: 0, U: 0, E: 0, O: 0 };
    if (this.speech && now >= this.speech.start && now < this.speech.end) {
      const chars = this.speech.chars;
      const duration = Math.max(0.4, this.speech.end - this.speech.start);
      const unitDuration = clamp(duration / Math.max(1, chars.length), 0.09, 0.15);
      const speechAge = now - this.speech.start;
      const cursor = Math.floor(speechAge / unitDuration);
      if (cursor < chars.length) {
        const unitProgress = (speechAge - cursor * unitDuration) / unitDuration;
        const character = chars[cursor] || "";
        const silent = /[\s。！？，、,.!?;；:：]/u.test(character);
        if (!silent) {
          const envelope = Math.sin(Math.PI * clamp(unitProgress, 0, 1)) ** 0.78;
          const vowels = ["A", "I", "U", "E", "O"];
          const vowel = vowels[(character.codePointAt(0) + cursor * 3) % vowels.length];
          targetVisemes[vowel] = envelope * 0.86;
          targetVisemes.A = Math.max(targetVisemes.A, envelope * 0.16);
          weights.MTH_A = Math.max(weights.MTH_A || 0, targetVisemes.A);
        }
      }
    } else if (this.speech && now >= this.speech.end) {
      this.speech = null;
    }
    const faceSmoothing = 1 - Math.exp(-Math.max(dt, 0.001) * 24);
    for (const [vowel, target] of Object.entries(targetVisemes)) {
      this.visemes[vowel] += (target - this.visemes[vowel]) * faceSmoothing;
      weights[`MTH_${vowel}`] = Math.max(
        weights[`MTH_${vowel}`] || 0,
        this.visemes[vowel],
      );
    }
    if (this.headYaw > 0.05) {
      weights.EYE_LookLeft = clamp(this.headYaw * 1.8, 0, 0.62);
    } else if (this.headYaw < -0.05) {
      weights.EYE_LookRight = clamp(-this.headYaw * 1.8, 0, 0.62);
    }

    if (now - this.lastMorphUpdate < 0.03) return;
    this.lastMorphUpdate = now;
    const names = new Set([...this.morphValues.keys(), ...Object.keys(weights)]);
    for (const name of names) {
      const value = weights[name] || 0;
      this.morphValues.set(name, value);
      for (const entry of this.morphs.get(name) || []) {
        if (entry.mesh.morphTargetInfluences) {
          entry.mesh.morphTargetInfluences[entry.index] = value;
        }
      }
    }
  }

  setExpression(name) {
    this.expression = name || "neutral";
  }

  speak(text, duration = 2200) {
    const chars = Array.from(String(text || "啊"));
    this.speech = {
      text: String(text || ""),
      chars,
      start: this.time,
      end: this.time + Math.max(0.5, duration / 1000),
    };
  }
}
