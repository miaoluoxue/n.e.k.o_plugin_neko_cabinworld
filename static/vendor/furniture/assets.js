import * as THREE from "../three/three.module.js";
import { GLTFLoader } from "../three/GLTFLoader.js";

const SOURCE = Object.freeze({
  name: "Kenney Furniture Kit",
  version: "2.0",
  license: "CC0-1.0",
  url: "https://kenney.nl/assets/furniture-kit",
});

const COLORS = Object.freeze({
  cream: 0xfff1da,
  creamDark: 0xe6cda9,
  white: 0xfffaf0,
  ink: 0x3d3345,
  plum: 0x565a7b,
  plumLight: 0x8f91ae,
  mint: 0xa9d6bd,
  mintDark: 0x6fa58e,
  rose: 0xe7a7ad,
  gold: 0xefc878,
  wood: 0xc58f63,
  woodDark: 0x84573f,
  glass: 0xb9e0e6,
});

const part = (model, size, position = [0, 0, 0], rotation = 0, colors = {}) => ({
  model,
  size,
  position,
  rotation,
  colors,
});

// Sizes are in scene metres. Countertop heights intentionally match
// SUPPORT_HEIGHT in house-v2/cabin-house.js.
export const FURNITURE_CATALOG = Object.freeze({
  bed: {
    parts: [part("bedDouble", [2.18, 0.85, 1.68], [0, 0, 0], 0, { carpet: COLORS.mint })],
  },
  wardrobe: {
    parts: [part("bookcaseClosedDoors", [1.5, 2.25, 0.67], [0, 0, 0], 0, {
      wood: COLORS.plumLight,
    })],
  },
  desk: { parts: [part("desk", [1.7, 0.82, 0.78])] },
  shelf: { parts: [part("bookcaseOpen", [1.55, 2.18, 0.42])] },
  sofa: {
    parts: [part("loungeSofaLong", [2.18, 1.03, 0.9], [0, 0, 0], 0, {
      carpet: COLORS.mint,
      wood: COLORS.woodDark,
    })],
  },
  tv: {
    parts: [
      part("cabinetTelevision", [1.35, 0.48, 0.4], [0, 0, 0], 0, { wood: COLORS.plum }),
      part("televisionModern", [1.08, 0.72, 0.16], [0, 0.48, 0], 0, {
        metal: COLORS.plumLight,
        metalDark: 0x40566d,
      }),
    ],
  },
  table: { parts: [part("tableCoffee", [1.4, 0.48, 0.8])] },
  lamp: {
    parts: [part("lampRoundFloor", [0.55, 1.85, 0.55], [0, 0, 0], 0, {
      metal: COLORS.woodDark,
    })],
  },
  plant: { parts: [part("pottedPlant", [0.62, 0.9, 0.62])] },
  chair: {
    parts: [part("loungeChair", [0.72, 1.12, 0.72], [0, 0, 0], 0, {
      carpet: COLORS.rose,
    })],
  },
  fridge: {
    parts: [part("kitchenFridgeLarge", [0.86, 1.78, 0.72], [0, 0, 0], 0, {
      metalLight: COLORS.cream,
      metalMedium: COLORS.creamDark,
    })],
  },
  kitchenCounter: {
    parts: [-0.88125, -0.29375, 0.29375, 0.88125].map((x) => part(
      "kitchenCabinet",
      [0.5875, 0.86, 0.78],
      [x, 0, 0],
      0,
      { wood: COLORS.plumLight, woodDark: COLORS.plum },
    )),
  },
  stove: {
    parts: [part("kitchenStoveElectric", [1.1, 0.88, 0.78], [0, 0, 0], 0, {
      metal: COLORS.creamDark,
      metalMedium: COLORS.plumLight,
    })],
  },
  kitchenSink: {
    parts: [part("kitchenSink", [0.9, 0.98, 0.78], [0, 0, 0], 0, {
      wood: COLORS.plumLight,
      woodDark: COLORS.plum,
    })],
  },
  diningTable: {
    parts: [part("tableCrossCloth", [1.75, 0.76, 1.05], [0, 0, 0], 0, {
      carpet: COLORS.cream,
    })],
  },
  bathroomSink: {
    parts: [part("bathroomSink", [0.95, 0.9, 0.72])],
  },
  bathtub: { parts: [part("bathtub", [2.13, 0.85, 1.12])] },
  washer: {
    parts: [part("washer", [0.85, 0.95, 0.82], [0, 0, 0], 0, {
      metalLight: COLORS.cream,
      metalMedium: COLORS.plumLight,
    })],
  },
  bench: {
    parts: [part("benchCushion", [1.45, 0.57, 0.6], [0, 0, 0], 0, {
      carpet: COLORS.mint,
    })],
  },
  coatRack: {
    parts: [part("coatRackStanding", [0.6, 1.75, 0.6], [0, 0, 0], 0, {
      wood: COLORS.woodDark,
    })],
  },
  microwave: {
    parts: [part("kitchenMicrowave", [0.64, 0.34, 0.46], [0, 0, 0], 0, {
      metalMedium: COLORS.cream,
    })],
  },
  coffeeMachine: {
    parts: [part("kitchenCoffeeMachine", [0.5, 0.5, 0.5], [0, 0, 0], 0, {
      metalMedium: COLORS.cream,
      metal: COLORS.plumLight,
    })],
  },
  tableLamp: {
    parts: [part("lampRoundTable", [0.58, 0.93, 0.58], [0, 0, 0], 0, {
      metal: COLORS.gold,
    })],
  },
  rug: {
    parts: [part("rugRounded", [2.25, 0.025, 1.4], [0, 0, 0], 0, {
      carpet: COLORS.cream,
      carpetDarker: COLORS.mint,
    })],
  },
});

export const MODEL_FILES = Object.freeze([...new Set(
  Object.values(FURNITURE_CATALOG).flatMap((entry) => entry.parts.map((item) => item.model)),
)].sort());

function tuneMaterial(material, name, colors) {
  const tuned = material.clone();
  const color = colors[name] ?? {
    _defaultMat: COLORS.cream,
    wood: COLORS.wood,
    woodDark: COLORS.woodDark,
    metal: COLORS.gold,
    metalDark: COLORS.ink,
    metalMedium: COLORS.plumLight,
    metalLight: COLORS.cream,
    carpet: COLORS.plumLight,
    carpetDarker: COLORS.plum,
    carpetWhite: COLORS.white,
    glass: COLORS.glass,
    lamp: 0xffe9bf,
    plant: COLORS.mintDark,
  }[name];
  if (color !== undefined && tuned.color) tuned.color.setHex(color);
  tuned.roughness = name === "glass" ? 0.25 : 0.82;
  tuned.metalness = name.startsWith("metal") ? 0.08 : 0;
  if (name === "glass") {
    tuned.transparent = true;
    tuned.opacity = 0.72;
    tuned.depthWrite = false;
  }
  if (name === "lamp" && tuned.emissive) {
    tuned.emissive.setHex(0xffc97a);
    tuned.emissiveIntensity = 0.38;
  }
  if (name === "metalDark" && colors.metalDark === 0x40566d && tuned.emissive) {
    tuned.emissive.setHex(0x213c58);
    tuned.emissiveIntensity = 0.28;
  }
  tuned.needsUpdate = true;
  return tuned;
}

function instantiatePart(spec) {
  const source = loadedModels.get(spec.model);
  if (!source) throw new Error(`Kenney model is not loaded: ${spec.model}`);
  const model = source.clone(true);
  model.rotation.y = spec.rotation;
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = spec.model !== "rugRounded";
    object.receiveShadow = true;
    const colors = spec.colors;
    object.material = Array.isArray(object.material)
      ? object.material.map((material) => tuneMaterial(material, material.name, colors))
      : tuneMaterial(object.material, object.material.name, colors);
  });
  model.scale.set(1, 1, 1);
  model.updateMatrixWorld(true);
  const sourceBounds = new THREE.Box3().setFromObject(model);
  const sourceSize = sourceBounds.getSize(new THREE.Vector3());
  model.scale.set(
    spec.size[0] / Math.max(sourceSize.x, 0.0001),
    spec.size[1] / Math.max(sourceSize.y, 0.0001),
    spec.size[2] / Math.max(sourceSize.z, 0.0001),
  );
  model.updateMatrixWorld(true);
  const scaledBounds = new THREE.Box3().setFromObject(model);
  const center = scaledBounds.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.y -= scaledBounds.min.y;
  model.position.z -= center.z;
  model.position.add(new THREE.Vector3(...spec.position));
  return model;
}

function buildFurniture(id) {
  const spec = FURNITURE_CATALOG[id];
  const group = new THREE.Group();
  group.name = `kenney-${id}`;
  for (const item of spec.parts) group.add(instantiatePart(item));
  group.userData.catalogId = id;
  group.userData.assetSource = `${SOURCE.name} ${SOURCE.version} (${SOURCE.license})`;
  return group;
}

const loadedModels = new Map();
const failures = [];
const loader = new GLTFLoader();
await Promise.all(MODEL_FILES.map(async (model) => {
  try {
    const url = new URL(`./models/${model}.glb`, import.meta.url).href;
    const gltf = await loader.loadAsync(url);
    loadedModels.set(model, gltf.scene);
  } catch (error) {
    failures.push({ model, message: String(error?.message || error) });
    console.warn(`Kenney model failed to load: ${model}`, error);
  }
}));

const builders = {};
for (const id of Object.keys(FURNITURE_CATALOG)) {
  if (FURNITURE_CATALOG[id].parts.every((item) => loadedModels.has(item.model))) {
    builders[id] = () => buildFurniture(id);
  }
}

const api = Object.freeze({
  builders: Object.freeze(builders),
  catalog: FURNITURE_CATALOG,
  models: MODEL_FILES,
  source: SOURCE,
  failures: Object.freeze(failures),
});

// iso-room.js deliberately keeps this synchronous builder contract. The dynamic
// import in main.js waits for the preload above before any furniture is built.
window.PR = api;
export default api;
