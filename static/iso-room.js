const WIDTH = 960;
const HEIGHT = 540;
const FLOOR_WIDTH = 8;
const FLOOR_DEPTH = 6;
const WALL_HEIGHT = 3.2;
const WALL_THICKNESS = 0.22;

const PALETTE = {
  cream: 0xfff1da,
  creamDark: 0xe6cda9,
  paper: 0xf8e4c8,
  ink: 0x3d3345,
  plum: 0x565a7b,
  plumLight: 0x8f91ae,
  mint: 0xa9d6bd,
  mintDark: 0x6fa58e,
  rose: 0xe7a7ad,
  gold: 0xefc878,
  wood: 0xc58f63,
  woodDark: 0x84573f,
  white: 0xfffaf0,
  glass: 0xb9e0e6,
  water: 0x9fd9de,
  floorWood: 0xd9ae80,
  floorTile: 0xe7ddd1,
  floorStone: 0xc8d0c5,
};

let materialCache = new Map();
let shadowTextureCache = null;

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function mat(T, color, options = {}) {
  const safeColor = color ?? 0xffffff;
  const key = [
    safeColor,
    options.transparent ? "t" : "o",
    options.opacity ?? 1,
    options.emissive ?? 0,
    options.roughness ?? 0.82,
  ].join(":");
  if (materialCache.has(key) && !options.unique) return materialCache.get(key);
  const value = new T.MeshStandardMaterial({
    color: safeColor,
    roughness: options.roughness ?? 0.82,
    metalness: options.metalness ?? 0,
    transparent: Boolean(options.transparent),
    opacity: options.opacity ?? 1,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    depthWrite: options.depthWrite ?? !options.transparent,
    side: options.side ?? T.FrontSide,
    flatShading: true,
  });
  if (!options.unique) materialCache.set(key, value);
  return value;
}

function addOutline(T, mesh, scale = 1.015) {
  if (!mesh.geometry || mesh.userData.isOutline) return mesh;
  const edge = new T.LineSegments(
    new T.EdgesGeometry(mesh.geometry, 28),
    new T.LineBasicMaterial({
      color: 0x514552,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  edge.scale.setScalar(scale);
  edge.userData.isOutline = true;
  edge.raycast = () => {};
  mesh.add(edge);
  return mesh;
}

function box(T, parent, width, height, depth, color, x = 0, y = 0, z = 0, options = {}) {
  const mesh = new T.Mesh(
    new T.BoxGeometry(width, height, depth),
    mat(T, color, options),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  if (options.outline !== false) addOutline(T, mesh);
  parent.add(mesh);
  return mesh;
}

function roundedBox(
  T,
  parent,
  width,
  height,
  depth,
  color,
  x = 0,
  y = 0,
  z = 0,
  radius = 0.08,
  options = {},
) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const corner = Math.min(radius, halfWidth * 0.9, halfHeight * 0.9);
  const shape = new T.Shape();
  shape.moveTo(-halfWidth + corner, -halfHeight);
  shape.lineTo(halfWidth - corner, -halfHeight);
  shape.quadraticCurveTo(halfWidth, -halfHeight, halfWidth, -halfHeight + corner);
  shape.lineTo(halfWidth, halfHeight - corner);
  shape.quadraticCurveTo(halfWidth, halfHeight, halfWidth - corner, halfHeight);
  shape.lineTo(-halfWidth + corner, halfHeight);
  shape.quadraticCurveTo(-halfWidth, halfHeight, -halfWidth, halfHeight - corner);
  shape.lineTo(-halfWidth, -halfHeight + corner);
  shape.quadraticCurveTo(-halfWidth, -halfHeight, -halfWidth + corner, -halfHeight);
  const geometry = new T.ExtrudeGeometry(shape, {
    depth,
    curveSegments: 4,
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: Math.min(0.018, corner * 0.15),
    bevelThickness: Math.min(0.018, corner * 0.15),
  });
  geometry.translate(0, 0, -depth / 2);
  const mesh = new T.Mesh(geometry, mat(T, color, options));
  mesh.position.set(x, y, z);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  parent.add(mesh);
  return mesh;
}

function cylinder(
  T,
  parent,
  radiusTop,
  radiusBottom,
  height,
  color,
  x = 0,
  y = 0,
  z = 0,
  segments = 18,
  options = {},
) {
  const mesh = new T.Mesh(
    new T.CylinderGeometry(radiusTop, radiusBottom, height, segments),
    mat(T, color, options),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  if (options.outline) addOutline(T, mesh);
  parent.add(mesh);
  return mesh;
}

function sphere(T, parent, radius, color, x = 0, y = 0, z = 0, options = {}) {
  const mesh = new T.Mesh(
    new T.SphereGeometry(radius, options.widthSegments ?? 12, options.heightSegments ?? 8),
    mat(T, color, options),
  );
  mesh.position.set(x, y, z);
  mesh.scale.set(options.sx ?? 1, options.sy ?? 1, options.sz ?? 1);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  parent.add(mesh);
  return mesh;
}

function plane(T, parent, width, height, color, x, y, z, rotation, options = {}) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(width, height),
    mat(T, color, options),
  );
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(rotation.x || 0, rotation.y || 0, rotation.z || 0);
  mesh.castShadow = false;
  mesh.receiveShadow = Boolean(options.receiveShadow);
  parent.add(mesh);
  return mesh;
}

function radialShadowTexture(T) {
  if (shadowTextureCache) return shadowTextureCache;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  gradient.addColorStop(0, "rgba(42,32,34,.34)");
  gradient.addColorStop(0.48, "rgba(42,32,34,.18)");
  gradient.addColorStop(1, "rgba(42,32,34,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  shadowTextureCache = texture;
  return texture;
}

function addGroundShadow(T, group, width, depth) {
  const shadow = new T.Mesh(
    new T.PlaneGeometry(width * 1.38, depth * 1.45),
    new T.MeshBasicMaterial({
      map: radialShadowTexture(T),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.022;
  shadow.renderOrder = 1;
  shadow.raycast = () => {};
  group.add(shadow);
  return shadow;
}

function makeFloorTexture(T, kind) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (kind === "tile") {
    ctx.fillStyle = "#e5ddd2";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(134,119,109,.28)";
    ctx.lineWidth = 2;
    for (let index = 0; index <= 256; index += 64) {
      ctx.beginPath();
      ctx.moveTo(index, 0);
      ctx.lineTo(index, 256);
      ctx.moveTo(0, index);
      ctx.lineTo(256, index);
      ctx.stroke();
    }
  } else if (kind === "stone") {
    const gradient = ctx.createLinearGradient(0, 0, 256, 256);
    gradient.addColorStop(0, "#c7d4c8");
    gradient.addColorStop(1, "#aebdaf");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    for (let index = 0; index < 180; index += 1) {
      ctx.fillStyle = `rgba(255,255,255,${0.025 + Math.random() * 0.045})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 18);
    }
  } else {
    ctx.fillStyle = "#d9ad7f";
    ctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 8; row += 1) {
      const y = row * 32;
      ctx.fillStyle = row % 2 ? "#deB486" : "#d2a476";
      ctx.fillRect(0, y, 256, 32);
      ctx.strokeStyle = "rgba(110,72,50,.36)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = row % 2 ? 64 : 0;
      for (let x = offset; x < 256; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 32);
        ctx.stroke();
      }
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = T.RepeatWrapping;
  texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(kind === "tile" ? 4 : 2.3, kind === "tile" ? 3 : 1.7);
  texture.anisotropy = 4;
  return texture;
}

function makeWallTexture(T, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  for (let index = 0; index < 900; index += 1) {
    const alpha = 0.018 + Math.random() * 0.035;
    ctx.fillStyle = `rgba(102,78,68,${alpha})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = T.RepeatWrapping;
  texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(3, 2);
  return texture;
}

function makeWindowTexture(T) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const sky = ctx.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, "#9fd9f4");
  sky.addColorStop(0.62, "#dff6f8");
  sky.addColorStop(1, "#f9efcf");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "rgba(255,255,255,.82)";
  for (const [x, y, radius] of [[48, 66, 24], [76, 58, 18], [187, 92, 28], [217, 88, 19]]) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#a8cfad";
  ctx.beginPath();
  ctx.moveTo(0, 200);
  ctx.lineTo(0, 160);
  ctx.lineTo(52, 134);
  ctx.lineTo(102, 166);
  ctx.lineTo(154, 142);
  ctx.lineTo(206, 174);
  ctx.lineTo(256, 150);
  ctx.lineTo(256, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#7eaf90";
  ctx.fillRect(0, 214, 256, 42);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function addRoomShell(T, scene, room, theme, resources) {
  const floorKind = ["kitchen", "bathroom"].includes(room.id)
    ? "tile"
    : room.id === "balcony"
      ? "stone"
      : "wood";
  const slab = box(
    T,
    scene,
    FLOOR_WIDTH + 0.34,
    0.26,
    FLOOR_DEPTH + 0.34,
    PALETTE.woodDark,
    4,
    -0.14,
    3,
    { outline: false, castShadow: false },
  );
  slab.receiveShadow = true;
  const floorMaterial = new T.MeshStandardMaterial({
    map: resources.floorTexture,
    roughness: 0.95,
    metalness: 0,
  });
  const floor = new T.Mesh(new T.PlaneGeometry(FLOOR_WIDTH, FLOOR_DEPTH), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(4, 0.005, 3);
  floor.receiveShadow = true;
  scene.add(floor);

  const wallMaterial = new T.MeshStandardMaterial({
    map: resources.wallTexture,
    roughness: 0.96,
  });
  const backLeft = new T.Mesh(
    new T.BoxGeometry(4.25, WALL_HEIGHT, WALL_THICKNESS),
    wallMaterial,
  );
  backLeft.position.set(2, WALL_HEIGHT / 2, -WALL_THICKNESS / 2);
  backLeft.castShadow = false;
  backLeft.receiveShadow = true;
  scene.add(backLeft);
  const backRight = backLeft.clone();
  backRight.position.x = 6.05;
  scene.add(backRight);
  const backTop = new T.Mesh(
    new T.BoxGeometry(1.55, WALL_HEIGHT - 2.2, WALL_THICKNESS),
    wallMaterial,
  );
  backTop.position.set(4.05, 2.1 + (WALL_HEIGHT - 2.2) / 2, -WALL_THICKNESS / 2);
  backTop.receiveShadow = true;
  scene.add(backTop);

  const sideWall = new T.Mesh(
    new T.BoxGeometry(WALL_THICKNESS, WALL_HEIGHT, FLOOR_DEPTH + 0.24),
    wallMaterial,
  );
  sideWall.position.set(-WALL_THICKNESS / 2, WALL_HEIGHT / 2, 3);
  sideWall.receiveShadow = true;
  scene.add(sideWall);

  const sill = box(
    T,
    scene,
    FLOOR_WIDTH,
    0.12,
    0.07,
    PALETTE.cream,
    4,
    0.07,
    0.01,
    { outline: false },
  );
  sill.rotation.y = 0;
  const sideBase = box(
    T,
    scene,
    0.07,
    0.12,
    FLOOR_DEPTH,
    PALETTE.cream,
    0.005,
    0.07,
    3,
    { outline: false },
  );
  sideBase.rotation.y = 0;
  const backCap = box(
    T,
    scene,
    FLOOR_WIDTH + 0.28,
    0.06,
    WALL_THICKNESS + 0.08,
    PALETTE.creamDark,
    4,
    WALL_HEIGHT + 0.02,
    -WALL_THICKNESS / 2,
    { outline: false, castShadow: false },
  );
  const sideCap = box(
    T,
    scene,
    0.06,
    WALL_THICKNESS + 0.08,
    FLOOR_DEPTH + 0.28,
    PALETTE.creamDark,
    0,
    WALL_HEIGHT + 0.02,
    3,
    { outline: false, castShadow: false },
  );
  backCap.rotation.z = 0;
  sideCap.rotation.x = Math.PI / 2;
  sideCap.rotation.z = Math.PI / 2;

  const windowTexture = resources.windowTexture;
  const pane = new T.Mesh(
    new T.PlaneGeometry(1.55, 1.26),
    new T.MeshBasicMaterial({ map: windowTexture, toneMapped: false }),
  );
  pane.position.set(4.05, 1.83, 0.015);
  scene.add(pane);
  box(T, scene, 0.07, 1.36, 0.07, PALETTE.cream, 3.28, 1.83, 0.025, { outline: false });
  box(T, scene, 0.07, 1.36, 0.07, PALETTE.cream, 4.82, 1.83, 0.025, { outline: false });
  box(T, scene, 1.6, 0.07, 0.07, PALETTE.cream, 4.05, 2.5, 0.025, { outline: false });
  box(T, scene, 1.6, 0.07, 0.07, PALETTE.cream, 4.05, 1.16, 0.025, { outline: false });
  box(T, scene, 0.045, 1.28, 0.045, PALETTE.cream, 4.05, 1.83, 0.03, { outline: false });
  box(T, scene, 1.5, 0.045, 0.045, PALETTE.cream, 4.05, 1.83, 0.03, { outline: false });

  const curtainColor = new T.Color(theme.curtain || "#839c96");
  for (const x of [3.18, 4.92]) {
    const curtain = box(
      T,
      scene,
      0.28,
      1.66,
      0.08,
      curtainColor.getHex(),
      x,
      1.8,
      0.06,
      { roughness: 1, outline: false },
    );
    curtain.rotation.z = x < 4 ? 0.035 : -0.035;
  }

  const picture = new T.Group();
  box(T, picture, 0.72, 0.88, 0.06, PALETTE.gold, 0, 0, 0, { castShadow: false });
  box(T, picture, 0.58, 0.72, 0.03, PALETTE.cream, 0, 0, 0.045, { castShadow: false });
  sphere(T, picture, 0.17, PALETTE.mintDark, 0, 0.04, 0.07, {
    sx: 1.1,
    sy: 0.86,
    castShadow: false,
  });
  for (const earX of [-0.14, 0.14]) {
    const ear = new T.Mesh(
      new T.ConeGeometry(0.07, 0.15, 3),
      mat(T, PALETTE.mintDark),
    );
    ear.position.set(earX, 0.23, 0.07);
    picture.add(ear);
  }
  picture.position.set(1.65, 2.38, 0.05);
  scene.add(picture);

  const smallFrame = new T.Group();
  box(T, smallFrame, 0.62, 0.52, 0.05, PALETTE.wood, 0, 0, 0, { castShadow: false });
  box(T, smallFrame, 0.5, 0.4, 0.025, 0xf5e3c9, 0, 0, 0.04, { castShadow: false });
  sphere(T, smallFrame, 0.08, PALETTE.rose, 0, 0, 0.06, { castShadow: false });
  smallFrame.position.set(6.55, 2.45, 0.05);
  scene.add(smallFrame);

  const wallShelf = new T.Group();
  box(T, wallShelf, 1.05, 0.07, 0.22, PALETTE.wood, 0, 0, 0);
  for (let index = 0; index < 4; index += 1) {
    box(
      T,
      wallShelf,
      0.07,
      0.24 + (index % 2) * 0.06,
      0.14,
      [PALETTE.rose, PALETTE.mint, PALETTE.gold, PALETTE.plum][index],
      -0.34 + index * 0.15,
      0.15,
      0.02,
      { outline: false },
    );
  }
  wallShelf.position.set(6.55, 2.08, 0.17);
  scene.add(wallShelf);

  for (let index = 0; index <= 10; index += 1) {
    const x = 0.9 + index * 0.3;
    const y = 2.82 - Math.sin((index / 10) * Math.PI) * 0.14;
    sphere(
      T,
      scene,
      0.04,
      index % 2 ? 0xffdf9a : 0xfff0ca,
      x,
      y,
      0.08,
      { emissive: 0xffc76f, emissiveIntensity: 0.5, castShadow: false },
    );
  }

  if (room.id === "kitchen") {
    box(T, scene, 3.8, 1.16, 0.035, 0xf1e7da, 4.1, 1.4, 0.045, {
      outline: false,
      castShadow: false,
    });
    for (let x = 2.25; x < 5.95; x += 0.46) {
      box(T, scene, 0.018, 1.12, 0.018, 0xd6c7b8, x, 1.4, 0.07, {
        outline: false,
        castShadow: false,
      });
    }
    for (let y = 0.96; y < 1.98; y += 0.28) {
      box(T, scene, 3.7, 0.012, 0.018, 0xd6c7b8, 4.1, y, 0.07, {
        outline: false,
        castShadow: false,
      });
    }
    for (const x of [2.5, 3.12, 3.74]) {
      box(T, scene, 0.58, 0.5, 0.3, PALETTE.cream, x, 2.42, 0.18);
      box(T, scene, 0.48, 0.36, 0.02, PALETTE.creamDark, x, 2.42, 0.345, {
        outline: false,
      });
    }
    box(T, scene, 0.78, 0.34, 0.28, PALETTE.creamDark, 5.0, 2.5, 0.18);
    box(T, scene, 0.68, 0.12, 0.6, PALETTE.plum, 4.95, 2.24, 0.3);
  }

  if (room.id === "bathroom") {
    box(T, scene, 5.5, 1.55, 0.035, 0xe5eeeb, 4.1, 1.32, 0.045, {
      outline: false,
      castShadow: false,
    });
    for (let x = 1.5; x <= 6.7; x += 0.42) {
      box(T, scene, 0.014, 1.5, 0.018, 0xb8c9c6, x, 1.32, 0.07, {
        outline: false,
        castShadow: false,
      });
    }
    for (let y = 0.58; y <= 2.08; y += 0.3) {
      box(T, scene, 5.38, 0.012, 0.018, 0xb8c9c6, 4.1, y, 0.07, {
        outline: false,
        castShadow: false,
      });
    }
    cylinder(T, scene, 0.025, 0.025, 1.2, PALETTE.gold, 6.65, 1.35, 0.11, 10).rotation.z = Math.PI / 2;
    box(T, scene, 0.54, 0.9, 0.04, PALETTE.cream, 6.4, 1.35, 0.1, { outline: false });
  }

  if (room.id === "bedroom") {
    box(T, scene, 1.75, 1.5, 0.045, theme.curtain, 2.18, 1.52, 0.06, {
      outline: false,
      castShadow: false,
    });
    box(T, scene, 0.08, 1.64, 0.08, PALETTE.gold, 1.27, 1.54, 0.1, { outline: false });
    box(T, scene, 0.08, 1.64, 0.08, PALETTE.gold, 3.09, 1.54, 0.1, { outline: false });
    for (let index = 0; index < 3; index += 1) {
      cylinder(T, scene, 0.035, 0.035, 0.08, PALETTE.gold, 1.55 + index * 0.62, 2.02, 0.16, 10);
    }
  }

  if (room.id === "home" || room.id === "bedroom") {
    const door = new T.Group();
    box(T, door, 0.04, 2.1, 1.25, PALETTE.cream, 0.02, 1.05, 0);
    box(T, door, 0.055, 2.18, 0.08, PALETTE.gold, 0.04, 1.09, -0.65, { outline: false });
    box(T, door, 0.055, 2.18, 0.08, PALETTE.gold, 0.04, 1.09, 0.65, { outline: false });
    box(T, door, 0.055, 0.08, 1.36, PALETTE.gold, 0.04, 2.16, 0, { outline: false });
    sphere(T, door, 0.045, PALETTE.gold, 0.075, 1.02, 0.46, { castShadow: false });
    door.position.set(0.02, 0, room.id === "home" ? 4.7 : 4.95);
    scene.add(door);
  }

  if (room.id === "balcony") {
    for (const z of [5.88, 6.0]) {
      const rail = cylinder(T, scene, 0.025, 0.025, 7.4, PALETTE.gold, 4, z === 5.88 ? 0.78 : 1.1, z, 10);
      rail.rotation.z = Math.PI / 2;
    }
    for (let x = 0.35; x <= 7.65; x += 0.72) {
      cylinder(T, scene, 0.022, 0.022, 1.05, PALETTE.gold, x, 0.53, 5.94, 8);
    }
    const glass = box(
      T,
      scene,
      7.3,
      0.72,
      0.025,
      PALETTE.glass,
      4,
      0.55,
      5.92,
      { transparent: true, opacity: 0.18, outline: false, castShadow: false },
    );
    glass.rotation.y = 0;
    const sideRailTop = cylinder(T, scene, 0.025, 0.025, 5.6, PALETTE.gold, 7.82, 1.1, 3.1, 10);
    sideRailTop.rotation.x = Math.PI / 2;
    const sideRailLow = cylinder(T, scene, 0.025, 0.025, 5.6, PALETTE.gold, 7.82, 0.76, 3.1, 10);
    sideRailLow.rotation.x = Math.PI / 2;
    for (let z = 0.55; z <= 5.65; z += 0.72) {
      cylinder(T, scene, 0.022, 0.022, 1.05, PALETTE.gold, 7.82, 0.53, z, 8);
    }
    box(
      T,
      scene,
      0.025,
      0.72,
      5.4,
      PALETTE.glass,
      7.8,
      0.55,
      3.1,
      { transparent: true, opacity: 0.16, outline: false, castShadow: false },
    );
  }

  let rug = null;
  if (room.id !== "living") {
    const rugColor = room.id === "bedroom" ? 0xc8d7c9 : 0xd8cdbb;
    rug = new T.Mesh(
      new T.PlaneGeometry(2.1, 1.45),
      new T.MeshStandardMaterial({ color: rugColor, roughness: 1 }),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(3.55, 0.012, 3.8);
    rug.receiveShadow = true;
    scene.add(rug);
    const border = new T.Mesh(
      new T.PlaneGeometry(2.28, 1.63),
      new T.MeshBasicMaterial({ color: 0xf8e9d7, transparent: true, opacity: 0.48 }),
    );
    border.rotation.x = -Math.PI / 2;
    border.position.set(rug.position.x, 0.009, rug.position.z);
    scene.add(border);
  }

  return {
    floor,
    walls: [backLeft, backRight, backTop, sideWall],
    window: pane,
  };
}

function buildPlant(T, group, size = 1, flowering = false) {
  cylinder(T, group, 0.2 * size, 0.16 * size, 0.32 * size, 0xd28f6f, 0, 0.16 * size, 0);
  cylinder(T, group, 0.17 * size, 0.17 * size, 0.025, 0x45352c, 0, 0.33 * size, 0);
  for (let index = 0; index < 7; index += 1) {
    const angle = index * 1.8;
    const radius = 0.12 + (index % 3) * 0.05;
    const leaf = sphere(
      T,
      group,
      0.12 * size,
      index % 2 ? PALETTE.mint : PALETTE.mintDark,
      Math.cos(angle) * radius * size,
      (0.48 + index * 0.045) * size,
      Math.sin(angle) * radius * size,
      { sx: 1.25, sy: 0.48, sz: 0.8, castShadow: false },
    );
    leaf.rotation.y = angle;
  }
  if (flowering) {
    const colors = [PALETTE.white, PALETTE.rose, PALETTE.gold];
    for (let index = 0; index < 9; index += 1) {
      const angle = index * 2.18;
      const radius = 0.1 + (index % 3) * 0.08;
      sphere(
        T,
        group,
        0.1 * size,
        colors[index % colors.length],
        Math.cos(angle) * radius * size,
        (0.72 + (index % 4) * 0.06) * size,
        Math.sin(angle) * radius * size,
        { sy: 0.75, castShadow: false },
      );
    }
  }
}

function buildLamp(T, group, table = false) {
  const baseColor = table ? PALETTE.gold : PALETTE.woodDark;
  cylinder(T, group, table ? 0.17 : 0.24, table ? 0.22 : 0.3, 0.08, baseColor, 0, 0.04, 0);
  cylinder(T, group, 0.025, 0.025, table ? 0.58 : 1.45, baseColor, 0, table ? 0.34 : 0.77, 0);
  const shadeY = table ? 0.76 : 1.62;
  const shade = cylinder(
    T,
    group,
    0.21,
    0.36,
    0.34,
    0xffe9bf,
    0,
    shadeY,
    0,
    18,
    { emissive: 0xffc97a, emissiveIntensity: 0.38, transparent: true, opacity: 0.92 },
  );
  shade.castShadow = false;
  sphere(
    T,
    group,
    0.09,
    0xfff6dd,
    0,
    shadeY - 0.02,
    0,
    { emissive: 0xffdd9c, emissiveIntensity: 0.8, castShadow: false },
  );
}

function buildFromFurnitureLibrary(T, group, id) {
  const builders = window.PR?.builders;
  if (!builders) return false;
  if (id === "pet_cat" && typeof window.PR?.makeCat === "function") {
    const pet = window.PR.makeCat();
    pet.rotation.y = -0.42;
    group.add(pet);
    return true;
  }
  const mapping = {
    cat_bed: "bed",
    wardrobe: "wardrobe",
    desk: "desk",
    bookshelf: "shelf",
    sofa: "sofa",
    living_tv: "tv",
    tea_table: "table",
    floor_lamp: "lamp",
    living_plant: "plant",
    balcony_chair: "chair",
    fridge: "fridge",
    kitchen_counter: "kitchenCounter",
    stove: "stove",
    kitchen_sink: "kitchenSink",
    dining_table: "diningTable",
    bathroom_sink: "bathroomSink",
    bathtub: "bathtub",
    washing_machine: "washer",
    entry_bench: "bench",
    coat_rack: "coatRack",
    microwave: "microwave",
    coffee_machine: "coffeeMachine",
    table_lamp: "tableLamp",
    soft_rug: "rug",
  };
  const builderName = mapping[id];
  if (!builderName || typeof builders[builderName] !== "function") return false;
  try {
    const entity = builders[builderName]();
    if (!entity) return false;
    group.add(entity);
    return true;
  } catch (error) {
    console.warn(`Furniture model failed: ${id}; using procedural fallback`, error);
    return false;
  }
}

function buildSofa(T, group, color = PALETTE.mint) {
  roundedBox(T, group, 2.18, 0.2, 0.9, PALETTE.woodDark, 0, 0.2, 0, 0.16);
  roundedBox(T, group, 2.1, 0.23, 0.82, color, 0, 0.43, 0.02, 0.18);
  for (const [x, rotation] of [[-0.68, -0.05], [0, 0], [0.68, 0.05]]) {
    const cushion = roundedBox(
      T,
      group,
      0.68,
      0.18,
      0.68,
      PALETTE.cream,
      x,
      0.58,
      0.02,
      0.14,
    );
    cushion.rotation.y = rotation;
    roundedBox(T, group, 0.67, 0.4, 0.16, PALETTE.cream, x, 0.83, -0.27, 0.15);
  }
  roundedBox(T, group, 0.2, 0.5, 0.78, color, -1.0, 0.51, 0.02, 0.1);
  roundedBox(T, group, 0.2, 0.5, 0.78, color, 1.0, 0.51, 0.02, 0.1);
  roundedBox(T, group, 0.46, 0.09, 0.56, PALETTE.rose, -0.7, 0.7, 0.08, 0.08);
  roundedBox(T, group, 0.34, 0.24, 0.14, PALETTE.gold, 0.5, 0.78, -0.18, 0.09);
  const earMaterial = mat(T, PALETTE.creamDark);
  for (const side of [-1, 1]) {
    const ear = new T.Mesh(new T.ConeGeometry(0.075, 0.15, 3), earMaterial);
    ear.position.set(0.5 + side * 0.095, 1.0, -0.18);
    ear.rotation.y = Math.PI / 4;
    ear.castShadow = true;
    group.add(ear);
  }
  for (const x of [-0.93, 0.93]) {
    for (const z of [-0.3, 0.3]) {
      cylinder(T, group, 0.04, 0.05, 0.18, PALETTE.woodDark, x, 0.09, z, 10);
    }
  }
}

function buildBed(T, group, catTheme = false) {
  roundedBox(T, group, 2.32, 0.22, 1.68, PALETTE.woodDark, 0, 0.16, 0, 0.13);
  roundedBox(T, group, 2.18, 0.28, 1.56, PALETTE.cream, 0, 0.39, 0, 0.18);
  roundedBox(T, group, 2.02, 0.12, 1.34, PALETTE.mint, 0, 0.57, 0.08, 0.15);
  roundedBox(T, group, 2.26, 0.76, 0.2, PALETTE.wood, 0, 0.71, -0.8, 0.2);
  for (const x of [-0.55, 0.55]) {
    const pillow = sphere(T, group, 0.32, PALETTE.white, x, 0.73, -0.45, {
      sx: 1.12,
      sy: 0.42,
      sz: 0.72,
    });
    pillow.rotation.y = x < 0 ? -0.08 : 0.08;
  }
  roundedBox(T, group, 1.5, 0.1, 0.78, PALETTE.rose, 0.08, 0.7, 0.28, 0.12);
  if (catTheme) {
    for (const x of [-0.72, 0.72]) {
      const ear = new T.Mesh(
        new T.ConeGeometry(0.24, 0.42, 3),
        mat(T, PALETTE.creamDark),
      );
      ear.position.set(x, 1.18, -0.84);
      ear.rotation.y = Math.PI / 4;
      ear.castShadow = true;
      group.add(ear);
    }
    const pad = cylinder(T, group, 0.2, 0.2, 0.012, PALETTE.cream, 0.28, 0.765, 0.38, 20, {
      castShadow: false,
    });
    pad.scale.z = 0.75;
    for (const [dx, dz] of [[-0.16, -0.18], [0, -0.24], [0.16, -0.18]]) {
      const toe = sphere(T, group, 0.055, PALETTE.cream, 0.28 + dx, 0.775, 0.38 + dz, {
        sy: 0.16,
        castShadow: false,
      });
      toe.rotation.x = -Math.PI / 2;
    }
  }
}

function buildDesk(T, group, withComputer = false) {
  roundedBox(T, group, 1.7, 0.1, 0.78, PALETTE.wood, 0, 0.72, 0, 0.08);
  for (const x of [-0.74, 0.74]) {
    for (const z of [-0.3, 0.3]) {
      cylinder(T, group, 0.035, 0.045, 0.72, PALETTE.woodDark, x, 0.36, z, 10);
    }
  }
  roundedBox(T, group, 0.56, 0.12, 0.54, PALETTE.creamDark, -0.42, 0.62, 0.02, 0.07);
  if (withComputer) {
    box(T, group, 0.08, 0.44, 0.34, PALETTE.ink, 0.35, 0.96, -0.17);
    box(T, group, 0.62, 0.4, 0.05, PALETTE.ink, 0.35, 1.16, -0.16);
    plane(
      T,
      group,
      0.54,
      0.32,
      0x8bc2d3,
      0.35,
      1.16,
      -0.13,
      { x: 0 },
      { emissive: 0x447f92, emissiveIntensity: 0.35 },
    );
    box(T, group, 0.46, 0.035, 0.16, PALETTE.white, 0.35, 0.79, 0.18);
  } else {
    cylinder(T, group, 0.08, 0.1, 0.16, PALETTE.terracotta || 0xd28f6f, 0.4, 0.86, -0.02);
    sphere(T, group, 0.13, PALETTE.mint, 0.4, 1.02, -0.02, { sy: 0.8, castShadow: false });
  }
}

function buildWardrobe(T, group, tall = 2.25) {
  roundedBox(T, group, 1.5, tall, 0.67, PALETTE.plum, 0, tall / 2, 0, 0.12);
  roundedBox(T, group, 1.53, 0.1, 0.72, PALETTE.wood, 0, tall - 0.03, 0, 0.05);
  box(T, group, 0.035, tall - 0.25, 0.025, PALETTE.creamDark, 0, tall / 2, 0.35, { outline: false });
  for (const x of [-0.37, 0.37]) {
    roundedBox(
      T,
      group,
      0.58,
      tall * 0.58,
      0.025,
      PALETTE.plumLight,
      x,
      tall * 0.48,
      0.35,
      0.08,
      { outline: false },
    );
  }
  for (const x of [-0.1, 0.1]) {
    sphere(T, group, 0.035, PALETTE.gold, x, tall * 0.55, 0.37, { castShadow: false });
  }
}

function buildShelf(T, group, width = 1.45, height = 2.15) {
  box(T, group, width, 0.08, 0.42, PALETTE.wood, 0, height, 0);
  for (const x of [-width / 2 + 0.05, width / 2 - 0.05]) {
    box(T, group, 0.08, height, 0.42, PALETTE.wood, x, height / 2, 0);
  }
  const levels = 4;
  for (let index = 1; index <= levels; index += 1) {
    const y = (height / (levels + 1)) * index;
    box(T, group, width - 0.1, 0.055, 0.39, PALETTE.creamDark, 0, y, 0);
    const colors = [PALETTE.rose, PALETTE.mintDark, PALETTE.gold, PALETTE.plumLight, PALETTE.cream];
    let cursor = -width / 2 + 0.14;
    let book = 0;
    while (cursor < width / 2 - 0.18) {
      const bookWidth = 0.07 + (book % 3) * 0.018;
      const bookHeight = 0.23 + (book % 4) * 0.025;
      box(
        T,
        group,
        bookWidth,
        bookHeight,
        0.14,
        colors[book % colors.length],
        cursor + bookWidth / 2,
        y + bookHeight / 2 + 0.05,
        0.04,
        { outline: false },
      );
      cursor += bookWidth + 0.018;
      book += 1;
    }
  }
}

function buildTable(T, group, width = 1.35, depth = 0.78, height = 0.5, decor = false) {
  const top = cylinder(
    T,
    group,
    Math.max(width, depth) / 2,
    Math.max(width, depth) / 2,
    0.1,
    PALETTE.wood,
    0,
    height,
    0,
    32,
  );
  top.scale.set(1, 1, Math.min(width, depth) / Math.max(width, depth));
  cylinder(T, group, 0.12, 0.18, height - 0.05, PALETTE.woodDark, 0, (height - 0.05) / 2, 0, 16);
  const foot = cylinder(T, group, 0.32, 0.38, 0.08, PALETTE.woodDark, 0, 0.04, 0, 20);
  foot.scale.z = 0.72;
  if (decor) {
    cylinder(T, group, 0.08, 0.07, 0.12, PALETTE.terracotta || 0xd28f6f, -0.24, height + 0.1, 0.03);
    sphere(T, group, 0.11, PALETTE.mint, -0.24, height + 0.23, 0.03, { sy: 0.65, castShadow: false });
    roundedBox(T, group, 0.24, 0.035, 0.18, PALETTE.rose, 0.22, height + 0.06, -0.05, 0.03);
  }
}

function buildChair(T, group, rattan = false) {
  const color = rattan ? PALETTE.wood : PALETTE.mint;
  cylinder(T, group, 0.34, 0.34, 0.12, color, 0, 0.48, 0, 20);
  for (let index = 0; index < 4; index += 1) {
    const angle = index * Math.PI / 2 + Math.PI / 4;
    const leg = cylinder(T, group, 0.035, 0.035, 0.46, PALETTE.woodDark, Math.cos(angle) * 0.24, 0.23, Math.sin(angle) * 0.24, 8);
    leg.rotation.z = Math.cos(angle) * 0.18;
    leg.rotation.x = -Math.sin(angle) * 0.18;
  }
  roundedBox(T, group, 0.62, 0.66, 0.12, color, 0, 0.82, -0.29, 0.16);
  sphere(T, group, 0.07, PALETTE.gold, 0, 0.82, -0.24, { castShadow: false });
}

function buildDiningTable(T, group) {
  buildTable(T, group, 1.75, 1.05, 0.68, false);
  box(T, group, 1.45, 0.05, 0.72, PALETTE.cream, -0.05, 0.74, 0);
  for (const x of [-0.82, 0.82]) {
    const chair = new T.Group();
    buildChair(T, chair, false);
    chair.position.set(x, 0, 0.1);
    chair.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    chair.scale.setScalar(0.82);
    group.add(chair);
  }
}

function buildKitchenCounter(T, group, kind, width = 2.55) {
  box(T, group, width, 0.72, 0.7, PALETTE.plum, 0, 0.4, 0);
  box(T, group, width + 0.08, 0.08, 0.78, PALETTE.cream, 0, 0.8, 0);
  box(T, group, width - 0.05, 0.08, 0.63, PALETTE.woodDark, 0, 0.05, 0, {
    outline: false,
  });
  const panelCount = Math.max(2, Math.round(width / 0.55));
  for (let index = 0; index < panelCount; index += 1) {
    const panelWidth = (width - 0.12) / panelCount - 0.035;
    const x = -width / 2 + 0.06 + panelWidth / 2 + index * ((width - 0.12) / panelCount);
    roundedBox(T, group, panelWidth, 0.55, 0.025, PALETTE.plumLight, x, 0.4, 0.36, 0.035, {
      outline: false,
    });
    box(T, group, 0.12, 0.025, 0.025, PALETTE.gold, x, 0.55, 0.387, {
      outline: false,
    });
  }
  if (kind === "stove") {
    for (const x of [-0.38, 0.38]) {
      for (const z of [-0.18, 0.18]) {
        const burner = cylinder(T, group, 0.13, 0.13, 0.025, 0x3e3d46, x, 0.85, z, 20, { castShadow: false });
        burner.rotation.x = 0;
        cylinder(T, group, 0.1, 0.1, 0.028, 0x77717b, x, 0.862, z, 20, { castShadow: false });
      }
    }
    box(T, group, Math.max(0.42, width - 0.24), 0.36, 0.025, PALETTE.ink, 0, 0.38, 0.385, {
      outline: false,
    });
    for (const x of [-0.32, 0, 0.32]) {
      cylinder(T, group, 0.035, 0.035, 0.025, PALETTE.gold, x, 0.68, 0.4, 12, {
        castShadow: false,
      });
    }
  } else if (kind === "sink") {
    roundedBox(T, group, Math.min(0.76, width - 0.12), 0.1, 0.43, 0xb4b3b0, 0, 0.84, 0.02, 0.05);
    roundedBox(T, group, Math.min(0.6, width - 0.24), 0.04, 0.31, 0x858d90, 0, 0.865, 0.02, 0.045, {
      outline: false,
    });
    const faucet = cylinder(T, group, 0.028, 0.028, 0.42, PALETTE.gold, Math.min(0.31, width / 2 - 0.12), 1.01, -0.08, 10);
    faucet.rotation.z = -0.6;
    box(T, group, 0.24, 0.04, 0.04, PALETTE.gold, Math.min(0.22, width / 2 - 0.2), 1.16, -0.08);
  } else {
    roundedBox(T, group, width - 0.15, 0.05, 0.55, PALETTE.creamDark, 0, 0.85, 0, 0.03);
  }
}

function buildSmallAppliance(T, group, id) {
  if (id === "microwave") {
    roundedBox(T, group, 0.64, 0.34, 0.46, PALETTE.cream, 0, 0.17, 0, 0.045);
    roundedBox(T, group, 0.43, 0.26, 0.018, 0x424953, -0.06, 0.17, 0.237, 0.025, {
      outline: false,
    });
    box(T, group, 0.31, 0.17, 0.012, 0x91aeb0, -0.07, 0.17, 0.249, {
      outline: false,
      emissive: 0x314d50,
      emissiveIntensity: 0.12,
    });
    box(T, group, 0.105, 0.27, 0.02, PALETTE.plum, 0.255, 0.17, 0.242, {
      outline: false,
    });
    for (const y of [0.08, 0.17, 0.26]) {
      sphere(T, group, 0.015, PALETTE.gold, 0.255, y, 0.257, { castShadow: false });
    }
    box(T, group, 0.025, 0.18, 0.025, PALETTE.gold, 0.195, 0.17, 0.263, {
      outline: false,
    });
    for (const [x, z] of [[-0.25, -0.17], [0.25, -0.17], [-0.25, 0.17], [0.25, 0.17]]) {
      cylinder(T, group, 0.022, 0.026, 0.035, PALETTE.woodDark, x, 0.018, z, 10);
    }
    return;
  }
  if (id === "rice_cooker") {
    const body = cylinder(T, group, 0.23, 0.27, 0.29, PALETTE.cream, 0, 0.15, 0, 24);
    body.scale.z = 0.92;
    const lid = cylinder(T, group, 0.25, 0.25, 0.055, PALETTE.creamDark, 0, 0.32, 0, 24);
    lid.scale.z = 0.92;
    cylinder(T, group, 0.16, 0.16, 0.025, PALETTE.gold, 0, 0.36, 0, 20, {
      castShadow: false,
    });
    const handle = new T.Mesh(
      new T.TorusGeometry(0.11, 0.022, 7, 16, Math.PI),
      mat(T, PALETTE.woodDark),
    );
    handle.position.set(0, 0.39, 0);
    handle.rotation.x = Math.PI / 2;
    group.add(handle);
    sphere(T, group, 0.022, PALETTE.rose, 0.15, 0.2, 0.235, { castShadow: false });
    box(T, group, 0.12, 0.045, 0.02, PALETTE.plum, -0.02, 0.21, 0.252, {
      outline: false,
      emissive: 0x7e6172,
      emissiveIntensity: 0.12,
    });
    return;
  }
  if (id === "electric_kettle") {
    cylinder(T, group, 0.22, 0.24, 0.035, PALETTE.plum, 0, 0.018, 0, 20);
    const body = cylinder(T, group, 0.17, 0.22, 0.29, PALETTE.cream, 0, 0.18, 0, 22);
    body.scale.z = 0.9;
    cylinder(T, group, 0.15, 0.18, 0.035, PALETTE.creamDark, 0, 0.34, 0, 20);
    const spout = cylinder(T, group, 0.035, 0.06, 0.2, PALETTE.creamDark, 0.21, 0.25, 0, 10);
    spout.rotation.z = -0.95;
    const handle = new T.Mesh(
      new T.TorusGeometry(0.14, 0.022, 8, 18, Math.PI),
      mat(T, PALETTE.woodDark),
    );
    handle.position.set(0, 0.35, 0);
    handle.rotation.x = Math.PI / 2;
    handle.castShadow = true;
    group.add(handle);
    box(T, group, 0.055, 0.14, 0.012, 0x89c4c8, -0.08, 0.18, 0.205, {
      outline: false,
      emissive: 0x477d80,
      emissiveIntensity: 0.08,
    });
    sphere(T, group, 0.018, PALETTE.rose, 0.08, 0.34, 0.11, { castShadow: false });
    return;
  }
  if (id === "air_fryer") {
    roundedBox(T, group, 0.5, 0.4, 0.43, PALETTE.cream, 0, 0.2, 0, 0.07);
    roundedBox(T, group, 0.42, 0.07, 0.38, PALETTE.creamDark, 0, 0.43, -0.01, 0.035);
    roundedBox(T, group, 0.4, 0.24, 0.045, 0x4e5661, 0, 0.14, 0.226, 0.04, {
      outline: false,
    });
    box(T, group, 0.28, 0.15, 0.013, 0x7e9299, 0, 0.14, 0.251, {
      outline: false,
      emissive: 0x2b474d,
      emissiveIntensity: 0.1,
    });
    roundedBox(T, group, 0.22, 0.045, 0.065, PALETTE.gold, 0, 0.26, 0.27, 0.025, {
      outline: false,
    });
    box(T, group, 0.12, 0.055, 0.014, PALETTE.plum, 0, 0.35, 0.226, { outline: false });
    return;
  }
  if (id === "coffee_machine") {
    roundedBox(T, group, 0.46, 0.42, 0.38, PALETTE.cream, 0, 0.21, 0, 0.05);
    roundedBox(T, group, 0.5, 0.09, 0.42, PALETTE.plum, 0, 0.46, 0, 0.035);
    box(T, group, 0.13, 0.18, 0.13, 0x4d5561, 0, 0.37, 0.18, { outline: false });
    box(T, group, 0.2, 0.03, 0.19, PALETTE.gold, 0, 0.3, 0.2, { outline: false });
    const cup = cylinder(T, group, 0.083, 0.072, 0.11, PALETTE.white, 0.04, 0.24, 0.25, 18);
    cup.scale.z = 0.9;
    const mugHandle = new T.Mesh(
      new T.TorusGeometry(0.052, 0.012, 6, 14, Math.PI * 1.3),
      mat(T, PALETTE.white),
    );
    mugHandle.position.set(0.125, 0.24, 0.25);
    mugHandle.rotation.set(Math.PI / 2, 0, -0.3);
    group.add(mugHandle);
    box(T, group, 0.24, 0.026, 0.12, PALETTE.creamDark, 0.04, 0.035, 0.24, {
      outline: false,
    });
    box(T, group, 0.21, 0.2, 0.035, PALETTE.plumLight, 0, 0.22, 0.205, { outline: false });
    for (const y of [0.17, 0.24, 0.31]) {
      sphere(T, group, 0.014, PALETTE.gold, -0.16, y, 0.23, { castShadow: false });
    }
    return;
  }
  if (id === "air_purifier") {
    cylinder(T, group, 0.28, 0.3, 0.05, PALETTE.plum, 0, 0.025, 0, 24);
    const body = cylinder(T, group, 0.24, 0.28, 0.68, PALETTE.cream, 0, 0.39, 0, 26);
    body.scale.z = 0.9;
    for (let index = 0; index < 6; index += 1) {
      const ring = new T.Mesh(
        new T.TorusGeometry(0.205 - index * 0.004, 0.009, 5, 26),
        mat(T, PALETTE.creamDark),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.2 + index * 0.075, 0);
      ring.castShadow = false;
      group.add(ring);
    }
    cylinder(T, group, 0.18, 0.22, 0.06, PALETTE.mintDark, 0, 0.76, 0, 20, {
      castShadow: false,
    });
    sphere(T, group, 0.018, PALETTE.mint, 0.14, 0.71, 0.16, { castShadow: false });
    return;
  }
  if (id === "robot_vacuum") {
    cylinder(T, group, 0.35, 0.35, 0.055, PALETTE.creamDark, 0, 0.03, 0, 28);
    const shell = cylinder(T, group, 0.32, 0.34, 0.085, PALETTE.cream, 0, 0.095, 0, 28);
    shell.scale.z = 0.94;
    const bumper = new T.Mesh(
      new T.TorusGeometry(0.29, 0.018, 6, 28, Math.PI),
      mat(T, PALETTE.plum),
    );
    bumper.position.set(0, 0.1, 0);
    bumper.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    group.add(bumper);
    cylinder(T, group, 0.065, 0.08, 0.07, PALETTE.plumDark || PALETTE.plum, 0, 0.17, -0.05, 16);
    sphere(T, group, 0.025, PALETTE.mint, 0.12, 0.15, 0.04, { castShadow: false });
    for (const x of [-0.22, 0.22]) {
      box(T, group, 0.11, 0.035, 0.025, 0x404650, x, 0.04, 0.31, {
        outline: false,
      });
    }
    return;
  }
  if (id === "hair_dryer") {
    cylinder(T, group, 0.15, 0.18, 0.055, PALETTE.plum, 0, 0.028, 0, 18);
    const barrel = cylinder(T, group, 0.09, 0.13, 0.4, PALETTE.cream, 0, 0.25, 0, 18);
    barrel.rotation.z = Math.PI / 2;
    const nozzle = cylinder(T, group, 0.075, 0.11, 0.14, PALETTE.creamDark, 0.26, 0.25, 0, 16);
    nozzle.rotation.z = Math.PI / 2;
    const handle = box(T, group, 0.13, 0.31, 0.13, PALETTE.creamDark, 0.08, 0.11, 0);
    handle.rotation.z = 0.14;
    for (let index = 0; index < 4; index += 1) {
      const vent = new T.Mesh(
        new T.TorusGeometry(0.07 + index * 0.008, 0.006, 4, 16),
        mat(T, PALETTE.plum),
      );
      vent.position.set(-0.2, 0.25, 0);
      vent.rotation.y = Math.PI / 2;
      group.add(vent);
    }
    return;
  }
  if (id === "humidifier") {
    const body = cylinder(T, group, 0.24, 0.28, 0.48, PALETTE.cream, 0, 0.25, 0, 24);
    body.scale.z = 0.88;
    sphere(T, group, 0.22, PALETTE.cream, 0, 0.49, 0, { sy: 0.28, sz: 0.8 });
    cylinder(T, group, 0.075, 0.09, 0.12, PALETTE.mintDark, 0, 0.57, 0, 18);
    box(T, group, 0.09, 0.22, 0.012, 0x8bc3c5, -0.08, 0.25, 0.245, {
      outline: false,
      emissive: 0x3b777a,
      emissiveIntensity: 0.08,
    });
    sphere(T, group, 0.018, PALETTE.gold, 0.09, 0.36, 0.225, { castShadow: false });
    return;
  }
}

function buildRegistryItem(T, group, object) {
  const id = object.id;
  if (buildFromFurnitureLibrary(T, group, id)) return;
  if (id === "sofa") return buildSofa(T, group);
  if (id === "tea_table") return buildTable(T, group, 1.4, 0.8, 0.48, true);
  if (id === "dining_table") return buildDiningTable(T, group);
  if (id === "desk") return buildDesk(T, group, false);
  if (id === "cat_bed") return buildBed(T, group, true);
  if (id === "wardrobe") return buildWardrobe(T, group, 2.25);
  if (id === "bookshelf") return buildShelf(T, group, 1.55, 2.18);
  if (id === "pantry") return buildWardrobe(T, group, 2.1);
  if (id === "cleaning_cabinet") {
    roundedBox(T, group, 1.05, 1.02, 0.38, PALETTE.cream, 0, 0.51, 0, 0.08);
    for (const x of [-0.26, 0.26]) {
      roundedBox(T, group, 0.46, 0.82, 0.025, PALETTE.creamDark, x, 0.52, 0.2, 0.06, {
        outline: false,
      });
      sphere(T, group, 0.026, PALETTE.gold, x, 0.52, 0.225, { castShadow: false });
    }
    return;
  }
  if (id === "fridge") {
    roundedBox(T, group, 0.86, 1.78, 0.72, PALETTE.cream, 0, 0.89, 0, 0.055);
    roundedBox(T, group, 0.8, 0.86, 0.025, PALETTE.plumLight, 0, 1.35, 0.373, 0.04, {
      outline: false,
    });
    roundedBox(T, group, 0.8, 0.76, 0.025, PALETTE.plumLight, 0, 0.47, 0.373, 0.04, {
      outline: false,
    });
    box(T, group, 0.84, 0.025, 0.74, PALETTE.creamDark, 0, 0.91, 0, { outline: false });
    for (const y of [0.97, 1.48]) {
      roundedBox(T, group, 0.028, 0.25, 0.04, PALETTE.gold, 0.31, y, 0.397, 0.01, {
        outline: false,
      });
    }
    box(T, group, 0.44, 0.035, 0.035, PALETTE.mintDark, 0, 1.73, 0.39, {
      outline: false,
    });
    for (const [x, z] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.25], [0.3, 0.25]]) {
      cylinder(T, group, 0.035, 0.04, 0.06, PALETTE.woodDark, x, 0.03, z, 10);
    }
    const magnet = cylinder(T, group, 0.055, 0.055, 0.012, PALETTE.rose, -0.2, 1.55, 0.395, 16, {
      castShadow: false,
    });
    magnet.rotation.x = Math.PI / 2;
    return;
  }
  if (id === "kitchen_counter") return buildKitchenCounter(T, group, "counter", 2.35);
  if (id === "stove") return buildKitchenCounter(T, group, "stove", 1.1);
  if (id === "kitchen_sink") return buildKitchenCounter(T, group, "sink", 0.9);
  if (id === "bathroom_sink") return buildKitchenCounter(T, group, "sink", 1.5);
  if (id === "washing_machine") {
    roundedBox(T, group, 0.85, 0.95, 0.82, PALETTE.cream, 0, 0.48, 0, 0.055);
    box(T, group, 0.78, 0.08, 0.04, PALETTE.plumLight, 0, 0.85, 0.43, {
      outline: false,
    });
    const ring = new T.Mesh(
      new T.TorusGeometry(0.22, 0.04, 8, 24),
      mat(T, PALETTE.plum),
    );
    ring.position.set(0, 0.48, 0.43);
    group.add(ring);
    const glass = new T.Mesh(
      new T.CircleGeometry(0.18, 24),
      mat(T, PALETTE.glass, { transparent: true, opacity: 0.7 }),
    );
    glass.position.set(0, 0.48, 0.47);
    group.add(glass);
    for (const x of [-0.28, -0.18, -0.08]) {
      cylinder(T, group, 0.025, 0.025, 0.018, PALETTE.gold, x, 0.85, 0.455, 10, {
        castShadow: false,
      });
    }
    box(T, group, 0.2, 0.055, 0.014, 0x8fb9b5, 0.24, 0.85, 0.455, {
      outline: false,
      emissive: 0x2f6b67,
      emissiveIntensity: 0.09,
    });
    for (const [x, z] of [[-0.3, -0.28], [0.3, -0.28], [-0.3, 0.28], [0.3, 0.28]]) {
      cylinder(T, group, 0.035, 0.04, 0.05, PALETTE.woodDark, x, 0.025, z, 10);
    }
    return;
  }
  if (id === "bathtub") {
    const body = cylinder(T, group, 0.72, 0.62, 0.7, PALETTE.white, 0, 0.36, 0, 32);
    body.scale.set(1.48, 1, 0.78);
    const rim = new T.Mesh(
      new T.TorusGeometry(0.58, 0.055, 10, 32),
      mat(T, PALETTE.creamDark),
    );
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.55, 0.82, 1);
    rim.position.y = 0.71;
    group.add(rim);
    const water = cylinder(T, group, 0.56, 0.56, 0.025, PALETTE.water, 0, 0.705, 0, 32);
    water.scale.set(1.5, 1, 0.8);
    for (const x of [-0.58, 0.58]) {
      cylinder(T, group, 0.08, 0.08, 0.18, PALETTE.gold, x, 0.09, 0, 12);
    }
    const faucet = cylinder(T, group, 0.025, 0.025, 0.42, PALETTE.gold, 0.7, 0.91, 0, 10);
    faucet.rotation.z = -0.55;
    return;
  }
  if (id === "bathroom_shower") {
    box(T, group, 1.28, 0.08, 1.25, PALETTE.creamDark, 0, 0.045, 0);
    box(T, group, 1.22, 1.95, 0.035, PALETTE.glass, 0, 1.01, -0.58, { transparent: true, opacity: 0.24, outline: false, castShadow: false });
    box(T, group, 0.035, 1.95, 1.2, PALETTE.glass, 0.59, 1.01, 0, { transparent: true, opacity: 0.2, outline: false, castShadow: false });
    cylinder(T, group, 0.025, 0.025, 1.7, PALETTE.gold, -0.42, 1.05, -0.5, 10);
    sphere(T, group, 0.16, PALETTE.cream, -0.12, 1.87, -0.4, { sy: 0.42, castShadow: false });
    return;
  }
  if (id === "living_tv") {
    box(T, group, 1.35, 0.32, 0.4, PALETTE.plum, 0, 0.2, 0);
    box(T, group, 1.2, 0.72, 0.06, PALETTE.ink, 0, 0.92, -0.06);
    plane(T, group, 1.08, 0.6, 0x5f84b6, 0, 0.92, 0.0, {}, { emissive: 0x324a74, emissiveIntensity: 0.28 });
    return;
  }
  if (id === "record_player") {
    box(T, group, 1.3, 0.6, 0.48, PALETTE.wood, 0, 0.32, 0);
    box(T, group, 1.32, 0.06, 0.5, PALETTE.woodDark, 0, 0.65, 0);
    cylinder(T, group, 0.22, 0.22, 0.04, 0x353746, -0.22, 0.7, 0, 24);
    box(T, group, 0.02, 0.02, 0.26, PALETTE.cream, 0.05, 0.73, 0.1);
    return;
  }
  if (id === "fish_tank") {
    box(T, group, 1.0, 0.62, 0.48, PALETTE.plum, 0, 0.34, 0);
    box(T, group, 0.88, 0.56, 0.4, PALETTE.glass, 0, 0.86, 0, { transparent: true, opacity: 0.32, castShadow: false });
    box(T, group, 0.76, 0.36, 0.32, PALETTE.water, 0, 0.82, 0, { transparent: true, opacity: 0.46, castShadow: false });
    sphere(T, group, 0.07, PALETTE.gold, -0.18, 0.9, 0.05, { sx: 1.4, sy: 0.7, castShadow: false });
    sphere(T, group, 0.055, PALETTE.rose, 0.2, 1.0, 0.02, { sx: 1.3, sy: 0.65, castShadow: false });
    return;
  }
  if (id === "soft_rug") {
    roundedBox(T, group, 2.25, 0.02, 1.4, 0xc8d8cb, 0, 0.015, 0, 0.2, {
      castShadow: false,
    });
    roundedBox(T, group, 2.02, 0.012, 1.18, PALETTE.cream, 0, 0.03, 0, 0.17, {
      castShadow: false,
    });
    const pad = cylinder(T, group, 0.24, 0.24, 0.014, PALETTE.mint, 0, 0.042, 0.03, 24, {
      castShadow: false,
    });
    pad.scale.z = 0.82;
    for (const [dx, dz] of [[-0.18, -0.23], [0, -0.31], [0.18, -0.23]]) {
      cylinder(T, group, 0.064, 0.064, 0.014, PALETTE.mint, dx, 0.044, dz, 18, {
        castShadow: false,
      });
    }
    return;
  }
  if (id === "floor_lamp") return buildLamp(T, group, false);
  if (id === "table_lamp") return buildLamp(T, group, true);
  if (id === "living_plant" || id === "flower_box") {
    return buildPlant(T, group, id === "flower_box" ? 1.2 : 1, id === "flower_box");
  }
  if (id === "floor_cushion") {
    const cushion = cylinder(T, group, 0.47, 0.43, 0.22, PALETTE.plumLight, 0, 0.12, 0, 24);
    cushion.scale.z = 0.8;
    cylinder(T, group, 0.36, 0.36, 0.03, PALETTE.rose, 0, 0.24, 0, 24);
    for (const side of [-1, 1]) {
      const ear = new T.Mesh(new T.ConeGeometry(0.1, 0.2, 3), mat(T, PALETTE.plumLight));
      ear.position.set(side * 0.21, 0.3, -0.02);
      ear.rotation.y = Math.PI / 4;
      group.add(ear);
    }
    return;
  }
  if (id === "microwave" || id === "rice_cooker" || id === "electric_kettle"
      || id === "air_fryer" || id === "coffee_machine" || id === "air_purifier"
      || id === "robot_vacuum" || id === "hair_dryer" || id === "humidifier") {
    return buildSmallAppliance(T, group, id);
  }
  if (id === "shoe_cabinet") {
    roundedBox(T, group, 1.6, 0.7, 0.55, PALETTE.cream, 0, 0.35, 0, 0.1);
    roundedBox(T, group, 1.66, 0.08, 0.62, PALETTE.creamDark, 0, 0.73, 0, 0.06);
    for (const x of [-0.4, 0.4]) {
      roundedBox(T, group, 0.72, 0.55, 0.04, PALETTE.plumLight, x, 0.36, 0.29, 0.08);
      sphere(T, group, 0.03, PALETTE.gold, x, 0.36, 0.32, { castShadow: false });
    }
    return;
  }
  if (id === "entry_bench") {
    roundedBox(T, group, 1.45, 0.22, 0.55, PALETTE.cream, 0, 0.42, 0, 0.1);
    for (const x of [-0.55, 0.55]) {
      for (const z of [-0.19, 0.19]) {
        box(T, group, 0.08, 0.32, 0.08, PALETTE.woodDark, x, 0.16, z);
      }
    }
    box(T, group, 0.48, 0.05, 0.6, PALETTE.mint, -0.25, 0.55, 0);
    return;
  }
  if (id === "coat_rack") {
    cylinder(T, group, 0.18, 0.22, 0.12, PALETTE.woodDark, 0, 0.06, 0, 14);
    cylinder(T, group, 0.025, 0.025, 1.7, PALETTE.woodDark, 0, 0.9, 0, 10);
    for (const angle of [0.7, 2.3, 4]) {
      const hook = cylinder(T, group, 0.018, 0.018, 0.45, PALETTE.gold, Math.cos(angle) * 0.18, 1.45, Math.sin(angle) * 0.18, 8);
      hook.rotation.z = Math.cos(angle) * 0.7;
      hook.rotation.x = -Math.sin(angle) * 0.7;
    }
    box(T, group, 0.42, 0.56, 0.08, PALETTE.mint, -0.14, 1.15, 0.03);
    box(T, group, 0.34, 0.42, 0.07, PALETTE.rose, 0.16, 1.03, 0.02);
    return;
  }
  if (id === "umbrella_stand") {
    cylinder(T, group, 0.2, 0.24, 0.4, PALETTE.cream, 0, 0.2, 0, 18);
    for (const [x, z, color] of [
      [-0.08, 0.02, PALETTE.rose],
      [0.07, -0.04, PALETTE.mint],
      [0.02, 0.08, PALETTE.gold],
    ]) {
      const stem = cylinder(T, group, 0.012, 0.012, 0.85, PALETTE.woodDark, x, 0.67, z, 6);
      stem.rotation.z = x * 0.3;
      const canopy = new T.Mesh(
        new T.ConeGeometry(0.13, 0.35, 10, 1, true),
        mat(T, color, { side: T.DoubleSide }),
      );
      canopy.position.set(x, 0.92, z);
      canopy.castShadow = true;
      group.add(canopy);
    }
    return;
  }
  if (id === "entry_mirror" || id === "mirror" || id === "vanity") {
    box(T, group, 0.76, 1.55, 0.12, PALETTE.gold, 0, 0.88, 0);
    box(T, group, 0.62, 1.38, 0.06, PALETTE.glass, 0, 0.89, 0.06, { transparent: true, opacity: 0.72, outline: false });
    return;
  }
  if (id === "yarn_basket") {
    cylinder(T, group, 0.4, 0.33, 0.42, PALETTE.wood, 0, 0.21, 0, 18);
    for (const [x, z, color] of [[-0.12, -0.05, PALETTE.rose], [0.12, 0.02, PALETTE.mint], [0, 0.13, PALETTE.gold]]) {
      sphere(T, group, 0.12, color, x, 0.45, z, { castShadow: true });
    }
    return;
  }
  if (id === "private_keepsake_box") {
    box(T, group, 0.58, 0.3, 0.42, PALETTE.wood, 0, 0.16, 0);
    box(T, group, 0.6, 0.04, 0.44, PALETTE.gold, 0, 0.33, 0);
    return;
  }
  if (id === "drying_rack") {
    for (const x of [-0.78, 0.78]) {
      cylinder(T, group, 0.025, 0.025, 1.3, PALETTE.gold, x, 0.65, 0, 8);
    }
    for (const y of [0.65, 1.2]) {
      const bar = cylinder(T, group, 0.025, 0.025, 1.6, PALETTE.gold, 0, y, 0, 8);
      bar.rotation.z = Math.PI / 2;
    }
    box(T, group, 0.42, 0.54, 0.03, PALETTE.rose, -0.35, 0.9, 0.02, { outline: false });
    box(T, group, 0.38, 0.46, 0.03, PALETTE.mint, 0.28, 0.88, 0.02, { outline: false });
    return;
  }
  if (id === "balcony_chair") return buildChair(T, group, true);
  if (id === "cat_tree") {
    cylinder(T, group, 0.4, 0.4, 0.08, PALETTE.creamDark, 0, 0.04, 0, 18);
    cylinder(T, group, 0.06, 0.07, 1.5, PALETTE.wood, -0.12, 0.77, 0, 10);
    box(T, group, 0.8, 0.08, 0.6, PALETTE.mint, 0, 0.7, 0);
    box(T, group, 0.6, 0.08, 0.45, PALETTE.rose, 0.15, 1.2, 0.1);
    sphere(T, group, 0.11, PALETTE.cream, -0.35, 1.55, 0, { castShadow: false });
    return;
  }
  if (id === "watering_can") {
    cylinder(T, group, 0.23, 0.26, 0.35, PALETTE.mintDark, 0, 0.22, 0, 18);
    const spout = cylinder(T, group, 0.035, 0.05, 0.5, PALETTE.mintDark, -0.3, 0.31, 0, 10);
    spout.rotation.z = -0.9;
    return;
  }
  if (id === "pet_cat") {
    if (window.PR?.makeCat) {
      const pet = window.PR.makeCat();
      pet.scale.setScalar(0.82);
      group.add(pet);
      return;
    }
    sphere(T, group, 0.26, PALETTE.cream, 0, 0.2, 0, { sy: 0.65, sz: 1.1 });
    sphere(T, group, 0.16, PALETTE.cream, 0.08, 0.36, 0.22);
    for (const x of [-0.06, 0.06]) {
      const ear = new T.Mesh(new T.ConeGeometry(0.05, 0.12, 3), mat(T, PALETTE.rose));
      ear.position.set(0.08 + x, 0.5, 0.22);
      ear.castShadow = true;
      group.add(ear);
    }
    return;
  }
  if (id === "home_window") return;
  const defaultColor = object.render_layer === "floor" ? PALETTE.rose : PALETTE.cream;
  box(T, group, 0.8, 0.48, 0.55, defaultColor, 0, 0.24, 0);
}

export function createFurnitureEntity(T, object) {
  const group = new T.Group();
  buildRegistryItem(T, group, object);
  group.userData.objectId = object.id;
  group.userData.baseObject = object;
  group.traverse((entry) => {
    entry.userData.ownerId = object.id;
  });
  return group;
}

function gameToWorld(x, y) {
  return {
    x: clamp(0.42 + (Number(x) - 45) / 112, 0.42, 7.58),
    z: clamp(0.34 + (Number(y) - 110) / 67, 0.34, 5.66),
  };
}

function worldToGame(x, z) {
  return {
    x: clamp(45 + (Number(x) - 0.42) * 112, 60, 900),
    y: clamp(110 + (Number(z) - 0.34) * 67, 140, 480),
  };
}

function furnitureFootprint(object) {
  const width = clamp((Number(object.topdown_width) || 90) / 112, 0.48, 2.45);
  const depth = clamp((Number(object.topdown_height) || 60) / 67, 0.45, 1.85);
  return { width, depth };
}

function buildTheme(room, theme) {
  const floorKind = ["kitchen", "bathroom"].includes(room.id)
    ? "tile"
    : ["balcony", "home"].includes(room.id)
      ? "stone"
      : "wood";
  const wallColor = theme?.wallLight || "#f3e2c8";
  return {
    floorKind,
    wallColor,
    curtain: theme?.curtain || "#87a59c",
  };
}

export class IsometricRoomRenderer {
  constructor(canvas) {
    const T = window.THREE;
    if (!T) throw new Error("Three.js 未加载");
    this.T = T;
    this.logicalCanvas = canvas;
    this.canvas = document.createElement("canvas");
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.renderer = new T.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(WIDTH, HEIGHT, false);
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;

    this.scene = new T.Scene();
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
    this.camera.position.set(11.8, 10.4, 12.6);
    this.camera.lookAt(4.1, 1.25, 3.0);
    this.raycaster = new T.Raycaster();
    this.pointer = new T.Vector2();
    this.floorPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
    this.items = new Map();
    this.currentRoomId = "";
    this.currentSignature = "";
    this.resources = null;
    this.cat = null;
    this.catImages = {
      idle: this.loadImage("./assets/cat/cat-idle-v2.png"),
      walk: this.loadImage("./assets/cat/cat-walk-fourdir-v1.png"),
    };
    this.catTextures = new Map();
    this.setupLights();
    this.resize();
  }

  loadImage(source) {
    const image = new Image();
    image.decoding = "async";
    image.src = source;
    return image;
  }

  setupLights() {
    const T = this.T;
    this.scene.add(new T.HemisphereLight(0xfff4e4, 0x7e7188, 1.28));
    const key = new T.DirectionalLight(0xffdfb0, 2.15);
    key.position.set(2.5, 8, -4.5);
    key.target.position.set(4, 0, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -7;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 30;
    key.shadow.bias = -0.0008;
    this.scene.add(key);
    this.scene.add(key.target);
    const fill = new T.DirectionalLight(0xb8d6ff, 0.62);
    fill.position.set(-6, 5, 9);
    this.scene.add(fill);
    const windowGlow = new T.PointLight(0xffd399, 7, 8, 2);
    windowGlow.position.set(4.05, 2.15, 0.9);
    this.scene.add(windowGlow);
  }

  resize() {
    const T = this.T;
    const viewHeight = 8.6;
    const viewWidth = viewHeight * (WIDTH / HEIGHT);
    this.camera.left = -viewWidth / 2;
    this.camera.right = viewWidth / 2;
    this.camera.top = viewHeight / 2;
    this.camera.bottom = -viewHeight / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(WIDTH, HEIGHT, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (this.scene) this.scene.updateMatrixWorld(true);
    if (T) this.camera.updateMatrixWorld(true);
  }

  clearScene() {
    const old = [...this.scene.children];
    for (const child of old) {
      if (child.isLight) continue;
      if (child === this.cat || child === this.selectionRing) continue;
      this.scene.remove(child);
      child.traverse?.((entry) => {
        entry.geometry?.dispose?.();
      });
    }
    this.items.clear();
  }

  rebuild(room, objects) {
    const T = this.T;
    this.clearScene();
    const theme = buildTheme(room, room.themeData);
    this.resources = {
      floorTexture: makeFloorTexture(T, theme.floorKind),
      wallTexture: makeWallTexture(T, theme.wallColor),
      windowTexture: makeWindowTexture(T),
    };
    this.shell = addRoomShell(T, this.scene, room, theme, this.resources);
    for (const object of objects) {
      if (object.portal || object.to_room) continue;
      const group = new T.Group();
      buildRegistryItem(T, group, object);
      const footprint = furnitureFootprint(object);
      if (!["soft_rug", "pet_cat"].includes(object.id)) {
        addGroundShadow(T, group, footprint.width, footprint.depth);
      }
      group.userData.objectId = object.id;
      group.userData.baseObject = object;
      group.traverse((entry) => {
        entry.userData.ownerId = object.id;
      });
      this.scene.add(group);
      this.items.set(object.id, group);
    }
    this.ensureSelection();
    this.ensureCat();
    this.currentRoomId = room.id;
    this.currentSignature = this.signature(objects);
  }

  ensureCat() {
    if (this.cat) {
      this.scene.add(this.cat);
      return;
    }
    const T = this.T;
    this.catMaterial = new T.SpriteMaterial({
      map: null,
      transparent: true,
      alphaTest: 0.04,
      depthWrite: false,
      toneMapped: false,
    });
    this.cat = new T.Sprite(this.catMaterial);
    this.cat.scale.set(1.72, 1.55, 1);
    this.cat.renderOrder = 8;
    this.scene.add(this.cat);
  }

  ensureSelection() {
    if (this.selectionRing) {
      this.scene.add(this.selectionRing);
      return;
    }
    const T = this.T;
    this.selectionRing = new T.Mesh(
      new T.RingGeometry(0.48, 0.55, 28),
      new T.MeshBasicMaterial({
        color: 0xffd38c,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        side: T.DoubleSide,
        toneMapped: false,
      }),
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.renderOrder = 4;
    this.selectionRing.raycast = () => {};
    this.scene.add(this.selectionRing);
  }

  signature(objects) {
    return objects
      .filter((object) => !object.portal && !object.to_room)
      .map((object) => `${object.id}:${object.custom ? 1 : 0}`)
      .sort()
      .join("|");
  }

  setObjectTransforms(objects) {
    for (const object of objects) {
      if (object.portal || object.to_room) continue;
      const group = this.items.get(object.id);
      if (!group) continue;
      const position = gameToWorld(object.x, object.y);
      group.position.set(position.x, Number(object.elevation) || 0, position.z);
      group.rotation.y = (Number(object.rotation) || 0) * Math.PI / 2;
      group.userData.baseObject = object;
    }
  }

  updateSelection(objects, selectedId, hoveredId) {
    if (!this.selectionRing) return;
    const id = selectedId || hoveredId;
    const object = id ? objects.find((entry) => entry.id === id) : null;
    const group = object ? this.items.get(object.id) : null;
    if (!object || !group) {
      this.selectionRing.visible = false;
      return;
    }
    const footprint = furnitureFootprint(object);
    this.selectionRing.visible = true;
    this.selectionRing.position.set(group.position.x, 0.035, group.position.z);
    this.selectionRing.scale.set(footprint.width * 1.08, footprint.depth * 1.08, 1);
    this.selectionRing.material.color.set(selectedId ? 0xffc76f : 0xf8e4be);
    this.selectionRing.material.opacity = selectedId ? 0.95 : 0.55;
  }

  setCat(cat, time, moving) {
    if (!this.cat) return;
    const mode = moving ? "walk" : "idle";
    const image = this.catImages[mode];
    if (!image.complete || !image.naturalWidth) return;
    let texture = this.catTextures.get(mode);
    if (!texture) {
      texture = new this.T.CanvasTexture(image);
      texture.colorSpace = this.T.SRGBColorSpace;
      texture.magFilter = this.T.LinearFilter;
      texture.minFilter = this.T.LinearMipmapLinearFilter;
      texture.needsUpdate = true;
      this.catTextures.set(mode, texture);
    }
    if (this.catMaterial.map !== texture) {
      this.catMaterial.map = texture;
      this.catMaterial.needsUpdate = true;
    }
    if (moving) {
      const frame = Math.floor((cat.gaitCycle || 0) * 12) % 12;
      const rows = { down: 0, up: 1, left: 2, right: 3 };
      const row = rows[cat.direction] ?? 0;
      texture.repeat.set(1 / 12, 1 / 4);
      texture.offset.set(frame / 12, 1 - (row + 1) / 4);
    } else {
      texture.repeat.set(1 / 4, 1);
      texture.offset.set(0, 0);
    }
    const world = gameToWorld(cat.x, cat.y);
    this.cat.position.set(world.x, moving ? 1.0 : 0.78, world.z);
    this.cat.scale.set(moving ? 0.89 : 1.72, moving ? 2.0 : 1.55, 1);
    const bob = Math.sin(time / (moving ? 130 : 820)) * (moving ? 0.025 : 0.012);
    this.cat.position.y += bob;
    this.cat.material.rotation = (cat.turnLean || 0) * 0.35;
    this.cat.material.color.set(0xffffff);
  }

  render(room, objects, cat, time, themeData, selectedId = "", hoveredId = "") {
    room.themeData = themeData;
    const signature = this.signature(objects);
    if (this.currentRoomId !== room.id || this.currentSignature !== signature) {
      this.rebuild(room, objects);
    }
    this.setObjectTransforms(objects);
    this.updateSelection(objects, selectedId, hoveredId);
    this.setCat(cat, time, cat.moving);
    this.renderer.render(this.scene, this.camera);
    return this.canvas;
  }

  setRay(x, y) {
    this.pointer.x = (x / WIDTH) * 2 - 1;
    this.pointer.y = -(y / HEIGHT) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  ownerFor(entry) {
    let cursor = entry;
    while (cursor) {
      if (cursor.userData?.ownerId) return cursor.userData.ownerId;
      cursor = cursor.parent;
    }
    return "";
  }

  hitObject(x, y, objects) {
    this.setRay(x, y);
    const hits = this.raycaster.intersectObjects(
      [...this.items.values()],
      true,
    );
    for (const hit of hits) {
      const ownerId = this.ownerFor(hit.object);
      if (ownerId) {
        return objects.find((object) => object.id === ownerId) || null;
      }
    }
    return null;
  }

  floorPointAt(x, y) {
    this.setRay(x, y);
    const hit = new this.T.Vector3();
    const result = this.raycaster.ray.intersectPlane(this.floorPlane, hit);
    if (!result) return null;
    return worldToGame(hit.x, hit.z);
  }

  screenPointFor(object) {
    const group = this.items.get(object.id);
    if (!group) return null;
    const point = new this.T.Vector3(group.position.x, 1, group.position.z).project(this.camera);
    return {
      x: ((point.x + 1) / 2) * WIDTH,
      y: ((1 - point.y) / 2) * HEIGHT,
    };
  }
}

export const ISOMETRIC_SIZE = { width: WIDTH, height: HEIGHT };
