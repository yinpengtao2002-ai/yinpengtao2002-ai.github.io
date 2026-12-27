import * as THREE from "three";
import { dorsalPrint, paddedPanel, rolledFinger, sweptThumb } from "./glove-padding.js";
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { MAX_CONCEDED, ROUND_SECONDS } from "../config/game-config.js";
import {
  GLOVE_ANATOMY,
  GLOVE_REST_POSE,
  getGloveFingerLayout,
  getGloveThumbLayout,
} from "../config/glove-anatomy.js";
import { LAUNCHER_GEOMETRY } from "../game/launcher-geometry.js";
import { GOAL_FRAME_SEGMENTS } from "../physics/goal-net-geometry.js";
import { RAPIER_GOAL } from "../physics/rapier-world.js";
import { createCourtGeometry, createCourtPaint, createFrameShadow, createContactShadowGeometry } from "./training-ground.js";

export const STADIUM_SCOREBOARD_DISPLAY_SYSTEM = "live-stadium-scoreboard-display";
export const MATCHDAY_ASSET_POLISH_SYSTEM = "broadcast-matchday-polish-kit";
export const ROUNDED_BOX_BEVELED_PROP_SYSTEM = "three-rounded-box-beveled-prop-kit";
export const ROUNDED_BOX_GEOMETRY_SOURCE = "three/addons/geometries/RoundedBoxGeometry";
const GLOVE_PBR_MATERIAL_SYSTEM = "pbr-latex-textile-match-glove-materials";
const GLOVE_LATEX_TEXTURE_SYSTEM = "procedural-latex-micrograin-glove-texture";
const GLOVE_TEXTILE_TEXTURE_SYSTEM = "procedural-woven-cuff-glove-texture";
const GLOVE_WEAR_DETAIL_SYSTEM = "subtle-match-use-glove-wear";
const GLOVE_TEXTURE_SIZE = 512;
const GLOVE_TEXEL_DENSITY_SYSTEM = "retina-close-up-512";
const gloveSurfaceTextureCache = new Map();
const LAUNCHER_PBR_MATERIAL_SYSTEM = "pbr-painted-metal-rubber-launcher-materials";
const LAUNCHER_DECAL_SYSTEM = "three-decalgeometry-launcher-label-wear-kit";
const LAUNCHER_PAINT_TEXTURE_SYSTEM = "procedural-painted-metal-launcher-texture";
const LAUNCHER_GUNMETAL_TEXTURE_SYSTEM = "procedural-gunmetal-launcher-texture";
const LAUNCHER_RUBBER_TEXTURE_SYSTEM = "procedural-rubber-tire-launcher-texture";
const LAUNCHER_DISTANCE_CLARITY_SYSTEM = "distance-clarity-silhouette-kit";
const FOOTBALL_PRIMARY_COLOR = "#071a36";
const FOOTBALL_SIGNAL_COLOR = "#e31b23";
const FOOTBALL_HIGHLIGHT_COLOR = "#f7f9ff";
const FOOTBALL_ASSET_SYSTEM = "psg-midnight-match-ball-texture";
const FOOTBALL_PALETTE_SYSTEM = "psg-midnight-navy-university-red-white";
const FOOTBALL_READABILITY_SYSTEM = "dark-navy-red-white-flight-contrast";

export function getMatchdayAssetPolishProfile() {
  return {
    system: MATCHDAY_ASSET_POLISH_SYSTEM,
    reusableTechnique: "procedural-threejs-matchday-assets",
    assetFamilies: [
      "training-floor",
      "goal-net",
      "ball",
      "gloves",
      "launcher",
      "lighting",
      "broadcast-dressing",
    ],
    renderingBudget: "mobile-safe-transparent-mesh-layers",
  };
}

function pad2(value) {
  return String(Math.max(0, Math.floor(value))).padStart(2, "0");
}

function formatScoreboardTime(seconds) {
  var safeSeconds = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : ROUND_SECONDS));
  return pad2(safeSeconds / 60) + ":" + pad2(safeSeconds % 60);
}

export function getStadiumScoreboardPlan(state = {}, context = {}) {
  var secondsLeft = Math.max(0, Math.ceil(Number.isFinite(state.timeLeft) ? state.timeLeft : ROUND_SECONDS));
  var running = Boolean(state.running);
  var paused = Boolean(state.paused);
  var ended = Boolean(state.ended);
  var conceded = Math.max(0, state.conceded || 0);
  var saves = Math.max(0, state.saves || 0);
  var streak = Math.max(0, state.streak || 0);
  var scoreText = String(Math.max(0, state.score || 0));
  var lowTime = running && !paused && !ended && secondsLeft <= 10;
  var matchPoint = running && !paused && !ended && conceded >= MAX_CONCEDED - 1;
  var pressure = lowTime || matchPoint;
  var status = ended ? "FULL TIME" : paused ? "PAUSED" : running ? (pressure ? "HOLD" : "LIVE") : "READY";
  var difficulty = String(context.difficulty || "medium").toUpperCase();
  var detailText = streak >= 3 ? "STREAK " + String(streak) + "  LOST " + String(conceded) : "SAVES " + String(saves) + "  LOST " + String(conceded);
  var accentColor =
    ended
      ? "#f6f1df"
      : pressure || state.message === "goal"
        ? "#ff7846"
        : state.message === "save" || streak > 0
          ? "#61f0ff"
          : "#fff1a8";

  return {
    system: STADIUM_SCOREBOARD_DISPLAY_SYSTEM,
    status,
    scoreText,
    timeText: formatScoreboardTime(secondsLeft),
    detailText,
    difficultyText: difficulty,
    accentColor,
    pressure,
    signature: [status, scoreText, formatScoreboardTime(secondsLeft), detailText, difficulty, accentColor].join("|"),
  };
}

function createSurfaceDetailTexture(size, sample, repeatX = 1, repeatY = 1) {
  var data = new Uint8Array(size * size * 4);
  for (var y = 0; y < size; y += 1) {
    for (var x = 0; x < size; x += 1) {
      var value = Math.max(0, Math.min(255, Math.round(sample(x, y, size))));
      var index = (y * size + x) * 4;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
      data[index + 3] = 255;
    }
  }
  var texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function createAcademyCourtSurfaceMap(kind) {
  var size = 256;
  if (kind !== "albedo") {
    var detailTexture = createSurfaceDetailTexture(size, (x, y) => {
      var aggregate = Math.sin(x * 1.91 + y * 0.73) * 0.5 + 0.5;
      var crossAggregate = Math.sin(x * 0.37 - y * 2.17) * 0.5 + 0.5;
      var fineSpeckle = Math.sin((x + y) * 3.83) * 0.5 + 0.5;
      if (kind === "bump") return 112 + aggregate * 74 + crossAggregate * 34 + fineSpeckle * 18;
      return 184 + (1 - aggregate) * 36 + crossAggregate * 18 + fineSpeckle * 10;
    }, 50, 20);
    detailTexture.generateMipmaps = true;
    detailTexture.minFilter = THREE.LinearMipmapLinearFilter;
    detailTexture.userData.assetSystem = "micro-speckled-academy-polymer-surface";
    detailTexture.userData.surfaceKind = kind;
    return detailTexture;
  }

  var data = new Uint8Array(size * size * 4);
  for (var y = 0; y < size; y += 1) {
    for (var x = 0; x < size; x += 1) {
      var seed = Math.imul(y * size + x + 1, 0x45d9f3b);
      seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
      var grain = ((seed ^ (seed >>> 16)) >>> 0) / 0xffffffff;
      var base = 228 + grain * 19;
      var index = (y * size + x) * 4;
      data[index] = Math.max(0, Math.min(255, Math.round(base - 9)));
      data[index + 1] = Math.max(0, Math.min(255, Math.round(base - 2)));
      data[index + 2] = Math.max(0, Math.min(255, Math.round(base + 3)));
      data[index + 3] = 255;
    }
  }
  var texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(50, 20);
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  texture.userData.assetSystem = "micro-speckled-academy-polymer-surface";
  texture.userData.surfaceKind = kind;
  return texture;
}

function createLauncherSurfaceMap(kind, surface) {
  var textureSystem = surface === "rubber"
    ? LAUNCHER_RUBBER_TEXTURE_SYSTEM
    : surface === "gunmetal"
      ? LAUNCHER_GUNMETAL_TEXTURE_SYSTEM
      : LAUNCHER_PAINT_TEXTURE_SYSTEM;
  var repeat = surface === "rubber" ? 2.8 : surface === "gunmetal" ? 4.2 : 3.4;
  var texture = createSurfaceDetailTexture(256, (x, y, size) => {
    var nx = x / size;
    var ny = y / size;
    var grain = Math.sin(x * 17.17 + y * 37.31) * 0.5 + 0.5;
    var brushed = Math.sin((nx * repeat * 8 + Math.sin(ny * 18) * 0.16) * Math.PI * 2) * 0.5 + 0.5;
    var speckle = Math.sin(x * 91.7 + y * 43.3) * 0.5 + 0.5;
    var tread = Math.sin((nx * 18 + ny * 2.4) * Math.PI * 2) * 0.5 + 0.5;

    if (surface === "rubber") {
      if (kind === "roughness") return 194 + tread * 36 + grain * 18;
      if (kind === "bump") return 104 + tread * 84 + speckle * 18;
      return 44 + grain * 26;
    }

    if (surface === "gunmetal") {
      if (kind === "roughness") return 150 + brushed * 54 + grain * 20;
      if (kind === "bump") return 118 + brushed * 48 + speckle * 22;
      return 72 + brushed * 22 + grain * 12;
    }

    if (kind === "roughness") return 148 + (1 - brushed) * 44 + grain * 28;
    if (kind === "bump") return 116 + brushed * 42 + speckle * 24;
    return 154 + brushed * 20 + grain * 10;
  }, repeat, surface === "rubber" ? 1.2 : 2.1);
  texture.userData.assetSystem = textureSystem;
  texture.userData.surfaceKind = kind;
  texture.userData.launcherMaterialSystem = LAUNCHER_PBR_MATERIAL_SYSTEM;
  texture.anisotropy = 4;
  return texture;
}

function applyLauncherMaterialMaps(material, surface, bumpScale) {
  material.bumpMap = createLauncherSurfaceMap("bump", surface);
  material.roughnessMap = createLauncherSurfaceMap("roughness", surface);
  material.bumpScale = bumpScale;
  material.userData.launcherMaterialSystem = LAUNCHER_PBR_MATERIAL_SYSTEM;
  material.userData.launcherSurfaceTextureSystem = surface === "rubber"
    ? LAUNCHER_RUBBER_TEXTURE_SYSTEM
    : surface === "gunmetal"
      ? LAUNCHER_GUNMETAL_TEXTURE_SYSTEM
      : LAUNCHER_PAINT_TEXTURE_SYSTEM;
  return material;
}

function createFootballSurfaceMap(kind) {
  return createSurfaceDetailTexture(512, (x, y, size) => {
    var nx = (x - size / 2) / (size / 2);
    var ny = (y - size / 2) / (size / 2);
    var radius = Math.hypot(nx, ny);
    var angle = Math.atan2(ny, nx);
    var seam = Math.abs(Math.sin(angle * 6 + radius * 7.5)) < 0.045 || Math.abs((radius * 5.2) % 1 - 0.5) < 0.03;
    var panel = Math.sin(angle * 3 - radius * 5.4) * 0.5 + 0.5;
    var grain = Math.sin(x * 43.17 + y * 19.31) * 31415.9;
    var noise = grain - Math.floor(grain);
    if (kind === "roughness") return seam ? 238 : 158 + panel * 44 + noise * 22;
    return seam ? 228 : 118 + panel * 46 + noise * 32;
  });
}

function createGloveLatexSurfaceMap(kind) {
  var cacheKey = "latex-" + kind;
  if (gloveSurfaceTextureCache.has(cacheKey)) return gloveSurfaceTextureCache.get(cacheKey);
  var texture = createSurfaceDetailTexture(GLOVE_TEXTURE_SIZE, (x, y, size) => {
    var nx = x / size;
    var ny = y / size;
    var grain = Math.sin(x * 17.13 + y * 31.71) * 0.5 + 0.5;
    var pore = Math.sin((nx * 42 + Math.sin(ny * 8) * 0.35) * Math.PI * 2) * 0.5 + 0.5;
    var gripWave = Math.sin((ny * 18 + Math.sin(nx * 6) * 0.28) * Math.PI * 2) * 0.5 + 0.5;
    if (kind === "roughness") return 156 + grain * 34 + pore * 28;
    if (kind === "bump") return 118 + gripWave * 72 + grain * 24;
    return 208 + grain * 22 + pore * 18;
  }, 3.2, 3.2);
  texture.userData.assetSystem = GLOVE_LATEX_TEXTURE_SYSTEM;
  texture.userData.surfaceKind = kind;
  texture.userData.texelDensitySystem = GLOVE_TEXEL_DENSITY_SYSTEM;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  gloveSurfaceTextureCache.set(cacheKey, texture);
  return texture;
}

function createGloveTextileSurfaceMap(kind) {
  var cacheKey = "textile-" + kind;
  if (gloveSurfaceTextureCache.has(cacheKey)) return gloveSurfaceTextureCache.get(cacheKey);
  var texture = createSurfaceDetailTexture(GLOVE_TEXTURE_SIZE, (x, y, size) => {
    var nx = x / size;
    var ny = y / size;
    var warp = Math.sin(nx * Math.PI * 2 * 20) * 0.5 + 0.5;
    var weft = Math.sin(ny * Math.PI * 2 * 14) * 0.5 + 0.5;
    var twill = Math.sin((nx * 10 + ny * 10) * Math.PI * 2) * 0.5 + 0.5;
    if (kind === "roughness") return 182 + (1 - twill) * 38 + weft * 22;
    if (kind === "bump") return 104 + Math.max(warp, weft) * 86 + twill * 20;
    const loop = Math.cos(nx * Math.PI * 88 + Math.sin(ny * Math.PI * 56)*1.8);
    const fiber = Math.sin(x*41.9 + y*13.7) * 10941.5;
    return 213 + 14 * loop + 11 * warp + 9 * (fiber - Math.floor(fiber));
  }, 2.4, 1.8);
  texture.userData.assetSystem = GLOVE_TEXTILE_TEXTURE_SYSTEM;
  texture.userData.surfaceKind = kind;
  texture.userData.texelDensitySystem = GLOVE_TEXEL_DENSITY_SYSTEM;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  gloveSurfaceTextureCache.set(cacheKey, texture);
  return texture;
}

function applyGloveMaterialMaps(material, surface, bumpScale) {
  var latex = surface === "latex";
  material.bumpMap = latex ? createGloveLatexSurfaceMap("bump") : createGloveTextileSurfaceMap("bump");
  material.roughnessMap = latex ? createGloveLatexSurfaceMap("roughness") : createGloveTextileSurfaceMap("roughness");
  material.bumpScale = bumpScale;
  material.map = latex ? createGloveLatexSurfaceMap("albedo") : createGloveTextileSurfaceMap("albedo");
  material.map.colorSpace = THREE.SRGBColorSpace;
  material.userData.gloveMaterialSystem = GLOVE_PBR_MATERIAL_SYSTEM;
  material.userData.gloveSurfaceTextureSystem = latex ? GLOVE_LATEX_TEXTURE_SYSTEM : GLOVE_TEXTILE_TEXTURE_SYSTEM;
  return material;
}

function createFallbackScoreboardTexture(plan) {
  var data = new Uint8Array([
    18, 30, 31, 255,
    28, 53, 50, 255,
    255, 241, 168, 255,
    17, 25, 24, 255,
  ]);
  var texture = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  texture.userData.scoreboardSystem = STADIUM_SCOREBOARD_DISPLAY_SYSTEM;
  texture.userData.signature = plan.signature;
  texture.userData.plan = plan;
  return texture;
}

function drawScoreboardTexture(canvas, plan) {
  var ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111d1e";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  var gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, "rgba(31, 67, 62, 0.96)");
  gradient.addColorStop(0.56, "rgba(18, 35, 34, 0.98)");
  gradient.addColorStop(1, "rgba(10, 18, 18, 1)");
  ctx.fillStyle = gradient;
  ctx.fillRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.fillStyle = plan.accentColor;
  ctx.fillRect(10, 10, canvas.width - 20, 10);
  ctx.globalAlpha = plan.pressure ? 0.34 : 0.18;
  ctx.fillRect(26, 34, canvas.width - 52, canvas.height - 66);
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#f8fff0";
  ctx.font = "900 34px Inter, Arial, sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText(plan.status, 28, 32);

  ctx.fillStyle = plan.accentColor;
  ctx.font = "950 76px Inter, Arial, sans-serif";
  ctx.fillText(plan.scoreText, 28, 78);

  ctx.fillStyle = "#f8fff0";
  ctx.textAlign = "right";
  ctx.font = "900 40px Inter, Arial, sans-serif";
  ctx.fillText(plan.timeText, canvas.width - 28, 44);

  ctx.fillStyle = "rgba(248,255,240,0.82)";
  ctx.font = "800 22px Inter, Arial, sans-serif";
  ctx.fillText(plan.difficultyText, canvas.width - 30, 92);

  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(248,255,240,0.86)";
  ctx.font = "850 24px Inter, Arial, sans-serif";
  ctx.fillText(plan.detailText, 30, 154);
}

export function createStadiumScoreboardTexture(plan = getStadiumScoreboardPlan()) {
  var scoreboardPlan = plan?.system === STADIUM_SCOREBOARD_DISPLAY_SYSTEM ? plan : getStadiumScoreboardPlan(plan);
  if (typeof document === "undefined" || !document.createElement) {
    return createFallbackScoreboardTexture(scoreboardPlan);
  }

  var canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  var texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.userData.scoreboardSystem = STADIUM_SCOREBOARD_DISPLAY_SYSTEM;
  updateStadiumScoreboardTexture(texture, scoreboardPlan);
  return texture;
}

export function updateStadiumScoreboardTexture(texture, plan = getStadiumScoreboardPlan()) {
  var scoreboardPlan = plan?.system === STADIUM_SCOREBOARD_DISPLAY_SYSTEM ? plan : getStadiumScoreboardPlan(plan);
  if (!texture) return scoreboardPlan;
  if (texture.userData.signature === scoreboardPlan.signature) return scoreboardPlan;

  texture.userData.scoreboardSystem = STADIUM_SCOREBOARD_DISPLAY_SYSTEM;
  texture.userData.signature = scoreboardPlan.signature;
  texture.userData.plan = scoreboardPlan;

  if (texture.image?.getContext) {
    drawScoreboardTexture(texture.image, scoreboardPlan);
  }
  texture.needsUpdate = true;
  return scoreboardPlan;
}

function createTrainingSurfaceMaterial() {
  var material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    ior: 1.36,
    specularIntensity: 0.28,
    map: createAcademyCourtSurfaceMap("albedo"),
    bumpMap: createAcademyCourtSurfaceMap("bump"),
    bumpScale: 0.009,
    roughnessMap: createAcademyCourtSurfaceMap("roughness"),
    roughness: 0.88,
    metalness: 0,
  });
  material.userData.materialPipelineSystem = "academy-polymer-training-surface-pbr";
  material.userData.surfacePaletteSystem = "blue-green-academy-court-no-grass";
  material.userData.grassReadabilityGuard = "synthetic-polymer-floor-no-turf-blades";
  return material;
}

function createBeveledBoxGeometry(width, height, depth, radius = 0.04, segments = 3) {
  var safeRadius = Math.max(0.001, Math.min(radius, width * 0.48, height * 0.48, depth * 0.48));
  var geometry = new RoundedBoxGeometry(width, height, depth, segments, safeRadius);
  geometry.userData.beveledAssetSystem = ROUNDED_BOX_BEVELED_PROP_SYSTEM;
  geometry.userData.geometrySource = ROUNDED_BOX_GEOMETRY_SOURCE;
  return geometry;
}

function markBeveledProp(mesh) {
  mesh.userData.beveledAssetSystem = ROUNDED_BOX_BEVELED_PROP_SYSTEM;
  mesh.userData.geometrySource = ROUNDED_BOX_GEOMETRY_SOURCE;
  return mesh;
}

function makeBeveledBox(name, width, height, depth, radius, material, x, y, z, segments = 3) {
  var mesh = new THREE.Mesh(createBeveledBoxGeometry(width, height, depth, radius, segments), material);
  mesh.name = name;
  mesh.position.set(x || 0, y || 0, z || 0);
  return markBeveledProp(mesh);
}

function makeRoundedPart(name, width, height, radius, depth, material, x, y, z) {
  return makeBeveledBox(name, width, height, depth, radius, material, x, y, z, 4);
}

export function getClassicFootballPanelLayout(width = 1024, height = 512) {
  var panelRows = [
    { y: 0.12, xs: [0.03, 0.36, 0.69], rotation: -Math.PI / 2 },
    { y: 0.36, xs: [0.18, 0.51, 0.84], rotation: -Math.PI / 2 + 0.18 },
    { y: 0.64, xs: [0.02, 0.35, 0.68], rotation: -Math.PI / 2 - 0.12 },
    { y: 0.88, xs: [0.31, 0.64, 0.97], rotation: -Math.PI / 2 + 0.08 },
  ];
  var radius = Math.max(22, height * 0.092);
  var darkPanels = panelRows.flatMap((row, rowIndex) =>
    row.xs.map((x, columnIndex) => ({
      x: x * width,
      y: row.y * height,
      radius: radius * (rowIndex === 0 || rowIndex === panelRows.length - 1 ? 0.86 : 1),
      rotation: row.rotation + columnIndex * 0.08,
      signalAccent: columnIndex === rowIndex % row.xs.length,
    })),
  );

  return {
    width,
    height,
    darkPanels,
    system: "dense-classic-32-panel-readability",
  };
}

export function createFootballTexture() {
  if (typeof document === "undefined" || !document.createElement) {
    return createFallbackFootballTexture();
  }

  var canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  var ctx = canvas.getContext("2d");
  var layout = getClassicFootballPanelLayout(canvas.width, canvas.height);
  void layout;
  var W = canvas.width;
  var H = canvas.height;
  // Modern thermo-bonded match ball: white shell, curved graphic bands.
  var base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#f7f8fb");
  base.addColorStop(0.5, "#ffffff");
  base.addColorStop(1, "#e9ecf2");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  function band(offset, amp, freq, thickness, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (var copy = -1; copy <= 1; copy += 1) {
      ctx.beginPath();
      for (var x = 0; x <= W; x += 8) {
        var y = H * 0.5 + Math.sin((x / W) * Math.PI * 2 * freq + offset) * amp;
        if (x === 0) ctx.moveTo(x + copy * W, y - thickness);
        else ctx.lineTo(x + copy * W, y - thickness * (0.55 + 0.45 * Math.sin((x / W) * Math.PI * 4 + offset)));
      }
      for (var x2 = W; x2 >= 0; x2 -= 8) {
        var y2 = H * 0.5 + Math.sin((x2 / W) * Math.PI * 2 * freq + offset) * amp;
        ctx.lineTo(x2 + copy * W, y2 + thickness * (0.55 + 0.45 * Math.sin((x2 / W) * Math.PI * 4 + offset)));
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  band(0.3, H * 0.28, 3, 15, "#10204a", 0.95);
  band(2.4, H * 0.3, 3, 9, "#e8412c", 0.95);
  band(4.1, H * 0.22, 3, 6, "#f2b705", 0.9);
  // Panel seams.
  ctx.strokeStyle = "rgba(120,130,150,0.55)";
  ctx.lineWidth = 2;
  for (var seam = 0; seam < 4; seam += 1) {
    ctx.beginPath();
    for (var sx2 = 0; sx2 <= W; sx2 += 6) {
      var sy2 = H * (0.2 + seam * 0.2) + Math.sin((sx2 / W) * Math.PI * 4 + seam * 1.7) * H * 0.07;
      if (sx2 === 0) ctx.moveTo(sx2, sy2);
      else ctx.lineTo(sx2, sy2);
    }
    ctx.stroke();
  }
  for (var meridian = 0; meridian < 6; meridian += 1) {
    var mx = (meridian / 6) * W;
    ctx.beginPath();
    ctx.moveTo(mx, H * 0.08);
    ctx.bezierCurveTo(mx + 40, H * 0.35, mx - 40, H * 0.65, mx, H * 0.92);
    ctx.stroke();
  }
  // Light scuffing.
  ctx.globalAlpha = 0.12;
  ctx.strokeStyle = "#7d8696";
  ctx.lineWidth = 1.2;
  for (var scuff = 0; scuff < 34; scuff += 1) {
    var scx = 44 + ((scuff * 83) % 930);
    var scy = 38 + ((scuff * 97) % 430);
    var len = 10 + (scuff % 5) * 5;
    ctx.beginPath();
    ctx.moveTo(scx, scy);
    ctx.quadraticCurveTo(scx + len * 0.38, scy - 5 + (scuff % 4) * 3, scx + len, scy + (scuff % 3) * 3);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.font = "900 28px 'Arial Black', Arial, sans-serif";
  ctx.fillStyle = "#10204a";
  ctx.fillText("MATCH", 600, 150);
  ctx.beginPath();
  ctx.arc(300, 256, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#c9ced8";
  ctx.fill();

  var texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.RepeatWrapping;
  texture.userData.assetSystem = FOOTBALL_ASSET_SYSTEM;
  texture.userData.panelSystem = "midnight-navy-red-pentagon-panel-layout";
  texture.userData.panelCoverageSystem = layout.system;
  texture.userData.paletteSystem = FOOTBALL_PALETTE_SYSTEM;
  texture.userData.readabilitySystem = FOOTBALL_READABILITY_SYSTEM;
  texture.userData.primaryColor = FOOTBALL_PRIMARY_COLOR;
  texture.userData.signalAccentColor = FOOTBALL_SIGNAL_COLOR;
  texture.userData.highlightColor = FOOTBALL_HIGHLIGHT_COLOR;
  texture.userData.materialSystem = "stitched-classic-match-ball";
  texture.userData.finishSystem = "micro-scuffed-satin-panels";
  texture.userData.surfaceDetailSystem = "micro-scuffs-valve-and-panel-depth";
  texture.userData.valveSystem = "painted-rubber-air-valve";
  texture.userData.polishSystem = MATCHDAY_ASSET_POLISH_SYSTEM;
  return texture;
}

export function createFootballMaterial() {
  var material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: createFootballTexture(),
    bumpMap: createFootballSurfaceMap("bump"),
    bumpScale: 0.018,
    roughnessMap: createFootballSurfaceMap("roughness"),
    roughness: 0.34,
    metalness: 0.0,
    emissive: "#000000",
    emissiveIntensity: 0,
  });
  material.userData.materialPipelineSystem = "procedural-match-ball-pbr";
  material.userData.paletteSystem = FOOTBALL_PALETTE_SYSTEM;
  material.userData.readabilitySystem = FOOTBALL_READABILITY_SYSTEM;
  material.userData.signalAccentColor = FOOTBALL_SIGNAL_COLOR;
  material.userData.surfaceDetailSystem = "raised-seam-and-scuffed-panel-relief";
  material.userData.polishSystem = MATCHDAY_ASSET_POLISH_SYSTEM;
  return material;
}

export function createFootballReadabilityOutline(geometry) {
  var outline = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: "#11191d",
      transparent: true,
      opacity: 0.32,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  outline.name = "football-readability-outline";
  outline.scale.setScalar(1.03);
  outline.renderOrder = 11;
  outline.userData.readabilitySystem = "thin-charcoal-ball-silhouette";
  outline.userData.visualPurpose = "separate-ball-from-light-net-sky-and-goal-frame";
  return outline;
}

function createFallbackFootballTexture() {
  var width = 1024;
  var height = 512;
  var layout = getClassicFootballPanelLayout(width, height);
  var data = new Uint8Array(width * height * 4);
  for (var y = 0; y < height; y += 1) {
    for (var x = 0; x < width; x += 1) {
      var index = (y * width + x) * 4;
      var nearestPanel = layout.darkPanels.reduce((nearest, panel) => {
        var wrappedDx = Math.min(Math.abs(x - panel.x), width - Math.abs(x - panel.x));
        var distance = Math.hypot(wrappedDx, y - panel.y) / panel.radius;
        return distance < nearest.distance ? { distance, signalAccent: panel.signalAccent } : nearest;
      }, { distance: Number.POSITIVE_INFINITY, signalAccent: false });
      var panel = nearestPanel.distance < 0.78;
      var signalPanel = panel && nearestPanel.signalAccent;
      var signalRing = nearestPanel.signalAccent && nearestPanel.distance >= 0.86 && nearestPanel.distance < 0.94;
      var seam = nearestPanel.distance >= 0.78 && nearestPanel.distance < 0.86;
      var verticalShade = Math.floor((y / height) * 9);
      var baseRed = 11 - Math.floor(verticalShade * 0.55);
      var baseGreen = 36 - verticalShade;
      var baseBlue = 72 - verticalShade * 2;
      data[index] = signalRing ? 227 : seam ? 247 : signalPanel ? 227 : panel ? 15 : baseRed;
      data[index + 1] = signalRing ? 27 : seam ? 249 : signalPanel ? 27 : panel ? 49 : baseGreen;
      data[index + 2] = signalRing ? 35 : seam ? 255 : signalPanel ? 35 : panel ? 91 : baseBlue;
      data[index + 3] = 255;
    }
  }
  var texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  texture.userData.assetSystem = FOOTBALL_ASSET_SYSTEM;
  texture.userData.panelSystem = "midnight-navy-red-pentagon-panel-layout";
  texture.userData.panelCoverageSystem = layout.system;
  texture.userData.paletteSystem = FOOTBALL_PALETTE_SYSTEM;
  texture.userData.readabilitySystem = FOOTBALL_READABILITY_SYSTEM;
  texture.userData.primaryColor = FOOTBALL_PRIMARY_COLOR;
  texture.userData.signalAccentColor = FOOTBALL_SIGNAL_COLOR;
  texture.userData.highlightColor = FOOTBALL_HIGHLIGHT_COLOR;
  texture.userData.materialSystem = "stitched-classic-match-ball";
  texture.userData.finishSystem = "micro-scuffed-satin-panels";
  texture.userData.surfaceDetailSystem = "micro-scuffs-valve-and-panel-depth";
  texture.userData.valveSystem = "painted-rubber-air-valve";
  texture.userData.polishSystem = MATCHDAY_ASSET_POLISH_SYSTEM;
  return texture;
}

export function createFieldGroup() {
  var group = new THREE.Group();
  group.userData.visualStyle = "professional-goalkeeper-academy-court";
  group.userData.polishSystem = MATCHDAY_ASSET_POLISH_SYSTEM;
  group.userData.geometryPolishSystem = ROUNDED_BOX_BEVELED_PROP_SYSTEM;
  group.userData.assetSystem = "stylized-reusable-matchday-kit";
  group.userData.materialPipelineSystem = "procedural-pbr-material-stack";
  group.userData.markingSystem = "clear-academy-court-no-pitch-stripes";
  group.userData.surfaceDetailSystem = "micro-speckled-polymer-floor-goalmouth-shadows";
  group.userData.surfaceFinishSystem = "micro-speckled-polymer-court-no-grass";
  group.userData.stadiumDressingSystem = "floodlit-terrace-training-ground";
  group.userData.broadcastDressingSystem = "open-sided-training-court";
  group.userData.stadiumScoreboardSystem = STADIUM_SCOREBOARD_DISPLAY_SYSTEM;
  group.userData.stadiumLightingFinishSystem = "floodlight-lens-and-glare-halo-kit";
  group.userData.reusableAssetTechnique = "procedural-pbr-academy-court-kit";
  group.userData.matchUseDetailSystem = "plain-field-no-grass-clutter";
  group.userData.trainingFacilitySystem = "purpose-built-launcher-service-zone";
  group.userData.trainingLaneSystem = "cohesive-goalkeeper-training-lane";
  group.userData.sideSafetySystem = "flush-court-runoff";
  var surface = new THREE.Mesh(
    createCourtGeometry(),
    createTrainingSurfaceMaterial(),
  );
  surface.name = "field-training-surface";
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(0, -0.025, -21);
  group.add(surface, createCourtPaint(RAPIER_GOAL.netPlaneZ));
  group.add(createFrameShadow(GOAL_FRAME_SEGMENTS));

  var mouthShadowMaterial = new THREE.MeshBasicMaterial({
    color: "#283b40",
    vertexColors: true,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  [
    ["left", -RAPIER_GOAL.halfWidth],
    ["right", RAPIER_GOAL.halfWidth],
  ].forEach(function addGoalmouthShadow(item) {
    var shadow = new THREE.Mesh(createContactShadowGeometry(1), mouthShadowMaterial);
    shadow.name = "field-goalmouth-depth-shadow-" + item[0];
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(0.29, 0.38, 1);
    shadow.position.set(item[1], -0.008, RAPIER_GOAL.netPlaneZ);
    group.add(shadow);
  });


  var scoreboardMat = new THREE.MeshStandardMaterial({ color: "#172326", roughness: 0.38, metalness: 0.04 });
  var scoreboardGlow = new THREE.MeshBasicMaterial({ color: "#fff1a8", transparent: true, opacity: 0.78 });
  var scoreboard = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.62, 0.08), scoreboardMat);
  scoreboard.name = "stadium-scoreboard-panel";
  scoreboard.position.set(-5.4, 1.78, -24.72);
  group.add(scoreboard);
  var scoreboardDisplayTexture = createStadiumScoreboardTexture();
  var scoreboardDisplay = new THREE.Mesh(
    new THREE.PlaneGeometry(1.46, 0.48),
    new THREE.MeshBasicMaterial({
      map: scoreboardDisplayTexture,
      toneMapped: false,
    }),
  );
  scoreboardDisplay.name = "stadium-scoreboard-display";
  scoreboardDisplay.userData.scoreboardSystem = STADIUM_SCOREBOARD_DISPLAY_SYSTEM;
  scoreboardDisplay.position.set(-5.4, 1.78, -24.655);
  group.add(scoreboardDisplay);
  for (var digit = 0; digit < 6; digit += 1) {
    var tile = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.012), scoreboardGlow.clone());
    tile.name = "stadium-scoreboard-light-tile-" + digit;
    tile.position.set(-5.95 + digit * 0.22, 1.82 + (digit % 2) * 0.12, -24.66);
    group.add(tile);
  }

  for (const x of [-5.99, -4.81]) {
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.52, 0.08), scoreboardMat);
    support.position.set(x, 0.76, -24.76);
    group.add(support);
  }
  var flagPoleMat = new THREE.MeshStandardMaterial({ color: "#f9fff3", roughness: 0.42, metalness: 0.03 });
  var flagMat = new THREE.MeshBasicMaterial({ color: "#f0782f", side: THREE.DoubleSide });
  [
    ["left", -7.28, RAPIER_GOAL.netPlaneZ - 0.18, 1],
    ["right", 7.28, RAPIER_GOAL.netPlaneZ - 0.18, -1],
    ["far-left", -7.28, -21.9, 1],
    ["far-right", 7.28, -21.9, -1],
  ].forEach(function addCornerFlag(item) {
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.62, 10), flagPoleMat);
    pole.name = "stadium-corner-flag-pole-" + item[0];
    pole.position.set(item[1], 0.31, item[2]);
    group.add(pole);

    var flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(0.34 * item[3], 0.08);
    flagShape.lineTo(0, 0.18);
    flagShape.lineTo(0, 0);
    var flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), flagMat.clone());
    flag.name = "stadium-corner-flag-banner-" + item[0];
    flag.position.set(item[1], 0.58, item[2]);
    flag.rotation.y = item[3] > 0 ? -0.32 : 0.32;
    group.add(flag);
  });

  var boardMaterials = ["#f0782f", "#203f52", "#f6f1df", "#6d7478"].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.02 }),
  );
  for (var b = 0; b < 8; b += 1) {
    var board = makeBeveledBox("stadium-ad-board-" + b, 1.25, 0.34, 0.055, 0.035, boardMaterials[b % boardMaterials.length]);
    var side = b % 2 === 0 ? -1 : 1;
    board.position.set(side * 7.08, 0.22, -8.8 + Math.floor(b / 2) * 3.6);
    board.rotation.y = side > 0 ? -Math.PI / 2 + 0.04 : Math.PI / 2 - 0.04;
    group.add(board);
  }

  var poleMat = new THREE.MeshStandardMaterial({ color: "#263538", roughness: 0.42, metalness: 0.12 });
  var lampMat = new THREE.MeshBasicMaterial({ color: "#fff4c8", transparent: true, opacity: 0.84 });
  var lensCellMaterial = new THREE.MeshBasicMaterial({
    color: "#fff8d6",
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  var glareCoreMaterial = new THREE.MeshBasicMaterial({
    color: "#fff1a8",
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  var glareRingMaterial = new THREE.MeshBasicMaterial({
    color: "#e7ffff",
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  [
    ["left-back", -7.2, -22.0],
    ["right-back", 7.2, -22.0],
    ["left-mid", -7.4, -8.0],
    ["right-mid", 7.4, -8.0],
  ].forEach(function addFloodlight(item, floodlightIndex) {
    var mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.052, 2.6, 10), poleMat);
    mast.name = "stadium-floodlight-mast-" + item[0];
    mast.position.set(item[1], 1.28, item[2]);
    group.add(mast);

    var head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.07), lampMat);
    head.name = "stadium-floodlight-head-" + item[0];
    head.position.set(item[1], 2.62, item[2] + 0.08);
    head.rotation.y = item[1] < 0 ? -0.32 : 0.32;
    group.add(head);

    [-0.13, 0.13].forEach(function addLensColumn(offsetX, columnIndex) {
      [-0.045, 0.045].forEach(function addLensRow(offsetY, rowIndex) {
        var cell = new THREE.Mesh(new THREE.CircleGeometry(0.046, 16), lensCellMaterial.clone());
        cell.name = "stadium-floodlight-lens-cell-" + item[0] + "-" + columnIndex + "-" + rowIndex;
        cell.position.set(item[1] + offsetX, 2.62 + offsetY, item[2] + 0.121);
        cell.rotation.y = head.rotation.y;
        cell.userData.lightingFinishSystem = "floodlight-lens-and-glare-halo-kit";
        group.add(cell);
      });
    });

    var glareCore = new THREE.Mesh(new THREE.CircleGeometry(0.34, 28), glareCoreMaterial.clone());
    glareCore.name = "stadium-floodlight-glare-core-" + item[0];
    glareCore.position.set(item[1], 2.62, item[2] + 0.136);
    glareCore.rotation.y = head.rotation.y;
    glareCore.renderOrder = 2 + floodlightIndex;
    glareCore.userData.lightingFinishSystem = "floodlight-lens-and-glare-halo-kit";
    group.add(glareCore);

    var glareRing = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.48, 36), glareRingMaterial.clone());
    glareRing.name = "stadium-floodlight-glare-ring-" + item[0];
    glareRing.position.set(item[1], 2.62, item[2] + 0.142);
    glareRing.rotation.y = head.rotation.y;
    glareRing.renderOrder = 6 + floodlightIndex;
    glareRing.userData.lightingFinishSystem = "floodlight-lens-and-glare-halo-kit";
    group.add(glareRing);
  });

  var broadcastPadMaterial = new THREE.MeshStandardMaterial({ color: "#1f3435", roughness: 0.58, metalness: 0.02 });
  for (var padIndex = 0; padIndex < 4; padIndex += 1) {
    var padSide = padIndex % 2 === 0 ? -1 : 1;
    var pad = makeBeveledBox("broadcast-sideline-safety-pad-" + padIndex, 0.22, 0.18, 1.35, 0.045, broadcastPadMaterial.clone());
    pad.position.set(padSide * 7.52, 0.11, -4.8 - Math.floor(padIndex / 2) * 4.2);
    pad.rotation.y = padSide > 0 ? -0.05 : 0.05;
    group.add(pad);
  }

  ["left", "right"].forEach(function addBroadcastCameraPod(side, index) {
    var sign = side === "left" ? -1 : 1;
    var pod = new THREE.Group();
    pod.name = "broadcast-camera-pod-" + side;
    pod.position.set(sign * 7.62, 0.18, -1.4 - index * 1.8);
    pod.rotation.y = sign > 0 ? -Math.PI / 2 + 0.16 : Math.PI / 2 - 0.16;

    var base = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.28), new THREE.MeshStandardMaterial({ color: "#18262a", roughness: 0.5, metalness: 0.08 }));
    base.name = "broadcast-camera-pod-base-" + side;
    var lens = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.062, 0.18, 14), new THREE.MeshStandardMaterial({ color: "#0e171a", roughness: 0.32, metalness: 0.16 }));
    lens.name = "broadcast-camera-pod-lens-" + side;
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.02, 0.18);
    var tally = new THREE.Mesh(new THREE.CircleGeometry(0.018, 12), new THREE.MeshBasicMaterial({ color: "#ff7846", transparent: true, opacity: 0.8 }));
    tally.name = "broadcast-camera-pod-tally-" + side;
    tally.position.set(0.07 * sign, 0.055, 0.145);
    pod.add(base, lens, tally);
    group.add(pod);
  });

  var lightConeMaterial = new THREE.MeshBasicMaterial({
    color: "#fff1a8",
    transparent: true,
    opacity: 0.004,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  [
    ["left-back", -5.9, 1.46, -20.2, -0.22],
    ["right-back", 5.9, 1.46, -20.2, 0.22],
    ["left-mid", -5.8, 1.18, -9.8, -0.16],
    ["right-mid", 5.8, 1.18, -9.8, 0.16],
  ].forEach(function addLightCone(item) {
    var cone = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.4, 4, 1, true), lightConeMaterial.clone());
    cone.name = "stadium-light-cone-" + item[0];
    cone.position.set(item[1], item[2], item[3]);
    cone.rotation.set(Math.PI / 2.9, item[4], Math.PI / 4);
    group.add(cone);
  });

  var vignetteMaterial = new THREE.MeshBasicMaterial({
    color: "#111b21",
    transparent: true,
    opacity: 0.018,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  ["left", "right"].forEach(function addDepthVignette(side) {
    var sign = side === "left" ? -1 : 1;
    var vignette = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 13.4), vignetteMaterial.clone());
    vignette.name = "stadium-depth-vignette-" + side;
    vignette.position.set(sign * 8.05, 0.62, -11.8);
    vignette.rotation.y = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(vignette);
  });

  var facilityMat = new THREE.MeshStandardMaterial({ color: "#22343b", roughness: 0.58, metalness: 0.04 });
  var facilityPanelMat = new THREE.MeshStandardMaterial({ color: "#f4f1dc", roughness: 0.62, metalness: 0.01 });
  var facilityAccentMat = new THREE.MeshBasicMaterial({ color: "#ff8b3d", transparent: true, opacity: 0.88 });
  var facilityGlowMat = new THREE.MeshBasicMaterial({ color: "#61f0ff", transparent: true, opacity: 0.28, depthWrite: false });
  [
    ["left", -1.05, 0.72, -24.36, 0.12, 1.42, 0.12],
    ["right", 1.05, 0.72, -24.36, 0.12, 1.42, 0.12],
    ["header", 0, 1.46, -24.36, 2.32, 0.18, 0.12],
  ].forEach(function addTunnelPart(item) {
    var part = new THREE.Mesh(new THREE.BoxGeometry(item[4], item[5], item[6]), facilityMat);
    part.name = "training-ground-tunnel-" + item[0];
    part.position.set(item[1], item[2], item[3]);
    group.add(part);
  });
  var tunnelGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.82, 1.08), facilityGlowMat);
  tunnelGlow.name = "training-ground-tunnel-glow";
  tunnelGlow.position.set(0, 0.86, -24.28);
  group.add(tunnelGlow);

  var equipmentCart = new THREE.Group();
  equipmentCart.name = "training-ground-equipment-cart";
  equipmentCart.position.set(-6.28, 0.12, -5.6);
  equipmentCart.rotation.y = 0.18;
  var cartBase = makeBeveledBox("training-ground-equipment-cart-base", 0.74, 0.16, 0.44, 0.055, facilityMat);
  cartBase.position.set(0, 0.18, 0);
  var cartBasket = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.32, 0.36), new THREE.MeshBasicMaterial({
    color: "#f8fff0",
    transparent: true,
    opacity: 0.22,
    wireframe: true,
  }));
  cartBasket.name = "training-ground-equipment-cart-basket";
  cartBasket.position.set(0, 0.43, 0);
  equipmentCart.add(cartBase, cartBasket);
  [-0.28, 0.28].forEach(function addCartWheel(x, index) {
    var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.045, 14), new THREE.MeshStandardMaterial({ color: "#11191e", roughness: 0.52 }));
    wheel.name = "training-ground-equipment-cart-wheel-" + index;
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, 0.05, 0.22);
    equipmentCart.add(wheel);
  });
  group.add(equipmentCart);

  var spareBallMat = new THREE.MeshStandardMaterial({ color: "#f8f4e7", roughness: 0.42, metalness: 0.01 });
  for (var spareBallIndex = 0; spareBallIndex < 5; spareBallIndex += 1) {
    var spareBall = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 14), spareBallMat.clone());
    spareBall.name = "training-ground-spare-ball-" + spareBallIndex;
    spareBall.position.set(-6.55 + (spareBallIndex % 3) * 0.24, 0.28 + Math.floor(spareBallIndex / 3) * 0.13, -5.72 + (spareBallIndex % 2) * 0.18);
    group.add(spareBall);
  }

  var benchSeat = makeBeveledBox("training-ground-coach-bench-seat", 1.18, 0.08, 0.24, 0.035, facilityPanelMat);
  benchSeat.position.set(6.1, 0.32, -4.35);
  var benchBack = makeBeveledBox("training-ground-coach-bench-back", 1.18, 0.32, 0.07, 0.032, facilityMat);
  benchBack.position.set(6.1, 0.56, -4.48);
  var benchShadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({
    color: "#182226",
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  }));
  benchShadow.name = "training-ground-coach-bench-shadow";
  benchShadow.rotation.x = -Math.PI / 2;
  benchShadow.scale.set(0.78, 0.18, 1);
  benchShadow.position.set(6.1, 0.01, -4.28);
  group.add(benchSeat, benchBack, benchShadow);

  var cooler = makeBeveledBox("training-ground-hydration-cooler", 0.32, 0.34, 0.28, 0.052, new THREE.MeshStandardMaterial({ color: "#61f0ff", roughness: 0.46, metalness: 0.01 }));
  cooler.position.set(5.32, 0.22, -3.82);
  var coolerLid = makeBeveledBox("training-ground-hydration-cooler-lid", 0.34, 0.055, 0.3, 0.026, facilityPanelMat);
  coolerLid.position.set(5.32, 0.42, -3.82);
  group.add(cooler, coolerLid);

  var tacticBoard = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.46), new THREE.MeshBasicMaterial({
    color: "#f8fff0",
    transparent: true,
    opacity: 0.76,
    side: THREE.DoubleSide,
  }));
  tacticBoard.name = "training-ground-tactic-board";
  tacticBoard.position.set(6.6, 0.76, -3.72);
  tacticBoard.rotation.y = -0.62;
  group.add(tacticBoard);
  for (var tacticDot = 0; tacticDot < 5; tacticDot += 1) {
    var dot = new THREE.Mesh(new THREE.CircleGeometry(0.025, 12), tacticDot % 2 ? facilityAccentMat.clone() : new THREE.MeshBasicMaterial({ color: "#203f52" }));
    dot.name = "training-ground-tactic-board-marker-" + tacticDot;
    dot.position.set(6.6 - 0.23 + tacticDot * 0.095, 0.77 + (tacticDot % 2 ? 0.07 : -0.06), -3.715);
    dot.rotation.y = -0.62;
    group.add(dot);
  }

  [
    ["left", -4.4],
    ["right", 4.4],
  ].forEach(function addIdentityBanner(item) {
    var banner = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.28), facilityAccentMat.clone());
    banner.name = "training-ground-identity-banner-" + item[0];
    banner.position.set(item[1], 1.36, -24.18);
    banner.material.opacity = 0.66;
    group.add(banner);
  });

  var retiredDecorationPatterns = [
    /^stadium-corner-flag-/,
    /^stadium-ad-board-/,
    /^broadcast-camera-pod-/,
    /^broadcast-sideline-safety-pad-/,
    /^stadium-light-cone-/,
    /^stadium-depth-vignette-/,
    /^training-ground-tunnel-/,
    /^training-ground-equipment-cart/,
    /^training-ground-spare-ball-/,
    /^training-ground-coach-bench-/,
    /^training-ground-hydration-cooler/,
    /^training-ground-tactic-board/,
    /^training-ground-identity-banner-/,
    /^stadium-floodlight-(mast|head|glare-core|glare-ring)-(left|right)-mid$/,
    /^stadium-floodlight-lens-cell-(left|right)-mid-/,
  ];
  var retiredDecorations = [];
  group.traverse(function collectRetiredDecoration(node) {
    if (retiredDecorationPatterns.some((pattern) => pattern.test(node.name || ""))) {
      retiredDecorations.push(node);
    }
  });
  retiredDecorations.forEach(function removeRetiredDecoration(node) {
    node.parent?.remove(node);
  });
  group.userData.retiredDecorationCount = retiredDecorations.length;

  var laneFrameMaterial = new THREE.MeshStandardMaterial({
    color: "#21383d",
    roughness: 0.58,
    metalness: 0.06,
  });
  var lanePadMaterial = new THREE.MeshStandardMaterial({
    color: "#aebfbf",
    roughness: 0.72,
    metalness: 0.01,
  });
  var laneAccentMaterial = new THREE.MeshStandardMaterial({
    color: "#e77932",
    roughness: 0.54,
    metalness: 0.02,
  });

  var servicePad = makeBeveledBox(
    "training-lane-launcher-service-pad",
    5.4,
    0.08,
    2.9,
    0.16,
    laneFrameMaterial.clone(),
    0,
    0.015,
    -19.1,
  );
  servicePad.userData.visualPurpose = "stabilize-launcher-and-organize-service-zone";
  group.add(servicePad);

  [-2.48, 2.48].forEach(function addServicePadEdge(x, index) {
    var edge = makeBeveledBox(
      "training-lane-service-pad-edge-" + index,
      0.16,
      0.035,
      2.42,
      0.03,
      laneAccentMaterial.clone(),
      x,
      0.072,
      -19.1,
    );
    group.add(edge);
  });

  var ballRack = new THREE.Group();
  ballRack.name = "training-lane-ball-rack";
  ballRack.position.set(-2.05, 0.16, -19.05);
  ballRack.userData.visualPurpose = "store-ready-balls-for-continuous-drills";
  var rackBase = makeBeveledBox(
    "training-lane-ball-rack-base",
    1.05,
    0.18,
    0.58,
    0.075,
    laneFrameMaterial.clone(),
  );
  rackBase.position.y = 0.12;
  ballRack.add(rackBase);
  [-0.46, 0.46].forEach(function addRackUpright(x, index) {
    var upright = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.72, 12), lanePadMaterial.clone());
    upright.name = "training-lane-ball-rack-upright-" + index;
    upright.position.set(x, 0.48, 0);
    ballRack.add(upright);
  });
  var rackBallMaterial = createFootballMaterial();
  [
    [-0.3, 0.37, 0],
    [0, 0.37, 0],
    [0.3, 0.37, 0],
    [0, 0.64, 0],
  ].forEach(function addRackBall(position, index) {
    var ball = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 18), rackBallMaterial.clone());
    ball.name = "training-lane-rack-ball-" + index;
    ball.position.set(position[0], position[1], position[2]);
    ball.rotation.set(index * 0.42, index * 0.68, 0);
    ballRack.add(ball);
  });
  group.add(ballRack);

  var controlCabinet = makeBeveledBox(
    "training-lane-control-cabinet",
    0.86,
    1.08,
    0.58,
    0.11,
    laneFrameMaterial.clone(),
    2.02,
    0.58,
    -19.18,
  );
  controlCabinet.userData.visualPurpose = "control-shot-speed-spin-and-drill-mode";
  var controlDisplay = makeBeveledBox(
    "training-lane-control-display",
    0.58,
    0.35,
    0.035,
    0.045,
    new THREE.MeshBasicMaterial({ color: "#a8d6cf", toneMapped: false }),
    2.02,
    0.72,
    -18.87,
  );
  controlDisplay.userData.visualPurpose = "show-launcher-status-and-current-drill";
  group.add(controlCabinet, controlDisplay);

  [-2.86, 2.86].forEach(function addSafetyBollard(x, index) {
    var bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.64, 14), lanePadMaterial.clone());
    bollard.name = "training-lane-safety-bollard-" + index;
    bollard.position.set(x, 0.33, -17.78);
    bollard.userData.visualPurpose = "mark-no-entry-zone-around-launcher";
    var band = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.12, 14), laneAccentMaterial.clone());
    band.name = "training-lane-safety-bollard-band-" + index;
    band.position.y = 0.12;
    bollard.add(band);
    group.add(bollard);
  });

  return group;
}

function makeLimb(color, radius = 0.055) {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 1, 10),
    new THREE.MeshStandardMaterial({ color: color, roughness: 0.72 }),
  );
}

export function setLimb(mesh, start, end) {
  var a = new THREE.Vector3(start.x, start.y, start.z);
  var b = new THREE.Vector3(end.x, end.y, end.z);
  var direction = new THREE.Vector3().subVectors(b, a);
  var length = Math.max(0.001, direction.length());
  mesh.position.copy(a.add(b).multiplyScalar(0.5));
  mesh.scale.set(1, length, 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
}

export function createShooterModel() {
  var group = new THREE.Group();
  group.userData.visualStyle = "cohesive-autonomous-ball-launcher";
  group.userData.visualPurpose = "feed-aim-launch-without-operator-clutter";
  group.userData.geometryPolishSystem = ROUNDED_BOX_BEVELED_PROP_SYSTEM;
  group.userData.launcherStationSystem = "animated-launch-bay-with-ball-feed";
  group.userData.launcherRigSystem = "guarded-feed-aim-launch-rig";
  group.userData.launcherMechanismSystem = "hydraulic-recoil-aiming-cradle";
  group.userData.launcherReleaseFeedbackSystem = "recoil-exhaust-floor-shock-kit";
  group.userData.launcherFeedSystem = "indexed-rotary-ball-feed-servo";
  group.userData.launcherMaterialSystem = LAUNCHER_PBR_MATERIAL_SYSTEM;
  group.userData.launcherDecalSystem = LAUNCHER_DECAL_SYSTEM;
  group.userData.launcherReadabilitySystem = LAUNCHER_DISTANCE_CLARITY_SYSTEM;
  group.userData.matchUseDetailSystem = "clean-launcher-contact-shadow-layer";
  group.position.set(
    LAUNCHER_GEOMETRY.basePosition.x,
    LAUNCHER_GEOMETRY.basePosition.y,
    LAUNCHER_GEOMETRY.basePosition.z,
  );
  group.scale.setScalar(LAUNCHER_GEOMETRY.scale);

  var chassisMat = new THREE.MeshStandardMaterial({ color: "#365c66", roughness: 0.46, metalness: 0.08 });
  var panelMat = new THREE.MeshStandardMaterial({ color: "#f3fbf0", roughness: 0.42, metalness: 0.02 });
  var barrelMat = new THREE.MeshStandardMaterial({ color: "#19242a", roughness: 0.38, metalness: 0.16 });
  var wheelMat = new THREE.MeshStandardMaterial({ color: "#11191e", roughness: 0.5, metalness: 0.04 });
  var tireGrooveMat = new THREE.MeshStandardMaterial({ color: "#2f444d", roughness: 0.5 });
  applyLauncherMaterialMaps(chassisMat, "paint", 0.01);
  applyLauncherMaterialMaps(panelMat, "paint", 0.008);
  applyLauncherMaterialMaps(barrelMat, "gunmetal", 0.011);
  applyLauncherMaterialMaps(wheelMat, "rubber", 0.013);
  applyLauncherMaterialMaps(tireGrooveMat, "rubber", 0.011);
  var accentMat = new THREE.MeshBasicMaterial({ color: "#a8d6cf", transparent: true, opacity: 0.72 });
  var orangeAccentMat = new THREE.MeshBasicMaterial({ color: "#e77932", transparent: true, opacity: 0.82 });
  var ballMat = createFootballMaterial();
  var shadowMat = new THREE.MeshBasicMaterial({ color: "#1b252b", transparent: true, opacity: 0.2, depthWrite: false });
  var laneMat = new THREE.MeshBasicMaterial({ color: "#f8fff0", transparent: true, opacity: 0.18, depthWrite: false });
  var cableMat = new THREE.LineBasicMaterial({ color: "#20323a", transparent: true, opacity: 0.68 });
  var guardMat = new THREE.MeshBasicMaterial({ color: "#d8fbff", transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  var screenMat = new THREE.MeshBasicMaterial({ color: "#61f0ff", transparent: true, opacity: 0.42, depthWrite: false });
  var ledMat = new THREE.MeshBasicMaterial({ color: "#fff1a8", transparent: true, opacity: 0.42, depthWrite: false });
  var railMat = new THREE.MeshBasicMaterial({ color: "#dff8ff", transparent: true, opacity: 0.28, depthWrite: false });
  var feedChuteMat = new THREE.MeshBasicMaterial({ color: "#dff8ff", transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
  var operatorMat = new THREE.MeshStandardMaterial({ color: "#203039", roughness: 0.68, metalness: 0.02 });
  var operatorAccentMat = new THREE.MeshStandardMaterial({ color: "#ff8b3d", roughness: 0.46, metalness: 0.02 });
  var flashMat = new THREE.MeshBasicMaterial({
    color: "#fff1a8",
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  var exhaustPuffMat = new THREE.MeshBasicMaterial({
    color: "#dff8ff",
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  var floorShockMat = new THREE.MeshBasicMaterial({
    color: "#fff1a8",
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  var releaseDustMat = new THREE.MeshBasicMaterial({
    color: "#e7d5a7",
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  var readabilityFrameMaterial = new THREE.MeshStandardMaterial({
    color: "#edf2ed",
    emissive: "#263b3d",
    emissiveIntensity: 0.08,
    roughness: 0.48,
    metalness: 0.04,
  });
  var readabilityFrame = [
    ["left", { x: -0.5, y: 0.28, z: -0.04 }, { x: -0.54, y: 1.76, z: -0.08 }],
    ["right", { x: 0.5, y: 0.28, z: -0.04 }, { x: 0.54, y: 1.76, z: -0.08 }],
    ["top", { x: -0.54, y: 1.76, z: -0.08 }, { x: 0.54, y: 1.76, z: -0.08 }],
  ].map(function createReadabilityFramePart(item) {
    var part = makeLimb("#edf2ed", 0.028);
    part.name = "launcher-protective-roll-frame-" + item[0];
    part.material = readabilityFrameMaterial.clone();
    part.userData.launcherReadabilitySystem = LAUNCHER_DISTANCE_CLARITY_SYSTEM;
    part.userData.visualPurpose = "protect-launcher-and-clarify-silhouette";
    setLimb(part, item[1], item[2]);
    return part;
  });

  var kickPad = makeBeveledBox("launcher-kick-pad", 1.22, 0.018, 0.52, 0.12, laneMat.clone(), 0, 0.012, 0.42, 8);

  var aimRailLeft = makeLimb("#f8fff0", 0.012);
  aimRailLeft.name = "launcher-aim-rail-left";
  aimRailLeft.material.transparent = true;
  aimRailLeft.material.opacity = 0.46;
  setLimb(aimRailLeft, { x: -0.19, y: 0.035, z: 0.28 }, { x: -0.34, y: 0.035, z: 1.35 });
  var aimRailRight = makeLimb("#f8fff0", 0.012);
  aimRailRight.name = "launcher-aim-rail-right";
  aimRailRight.material.transparent = true;
  aimRailRight.material.opacity = 0.46;
  setLimb(aimRailRight, { x: 0.19, y: 0.035, z: 0.28 }, { x: 0.34, y: 0.035, z: 1.35 });

  var chevronShape = new THREE.Shape();
  chevronShape.moveTo(0, 0.09);
  chevronShape.lineTo(0.18, -0.08);
  chevronShape.lineTo(0.08, -0.08);
  chevronShape.lineTo(0, -0.005);
  chevronShape.lineTo(-0.08, -0.08);
  chevronShape.lineTo(-0.18, -0.08);
  chevronShape.lineTo(0, 0.09);
  var chevronGeometry = new THREE.ShapeGeometry(chevronShape);
  var laneChevrons = Array.from({ length: 3 }, (_, index) => {
    var chevron = new THREE.Mesh(chevronGeometry, orangeAccentMat.clone());
    chevron.name = "launcher-lane-chevron-" + index;
    chevron.rotation.x = -Math.PI / 2;
    chevron.position.set(0, 0.02, 0.58 + index * 0.34);
    chevron.scale.setScalar(0.72 + index * 0.1);
    chevron.material.opacity = 0.36 + index * 0.1;
    return chevron;
  });

  var shadow = new THREE.Mesh(new THREE.CircleGeometry(0.58, 32), shadowMat);
  shadow.name = "launcher-shadow";
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.5, 0.48, 1);
  shadow.position.set(0, 0.01, 0.12);

  var treadShadowMat = new THREE.MeshBasicMaterial({
    color: "#182226",
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  var wheelTreadShadows = [
    ["left", -0.34],
    ["right", 0.34],
  ].map((item) => {
    var treadShadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28), treadShadowMat.clone());
    treadShadow.name = "launcher-wheel-tread-shadow-" + item[0];
    treadShadow.rotation.x = -Math.PI / 2;
    treadShadow.scale.set(0.2, 0.055, 1);
    treadShadow.position.set(item[1], 0.014, 0.08);
    return treadShadow;
  });

  var serviceMat = makeBeveledBox("launcher-service-mat", 0.82, 0.018, 0.42, 0.06, new THREE.MeshBasicMaterial({
    color: "#2f3d44",
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), -0.72, 0.012, 0.42, 6);
  serviceMat.rotation.z = -0.08;

  var footprintScuffMat = new THREE.MeshBasicMaterial({
    color: "#756a42",
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  var footprintScuffs = [
    [-1.02, 0.16, -0.16],
    [-0.72, 0.72, 0.12],
    [0.84, -0.12, 0.2],
    [1.08, 0.24, -0.08],
    [0.78, -0.42, -0.2],
  ].map((item, index) => {
    var footprint = new THREE.Mesh(new THREE.CircleGeometry(1, 20), footprintScuffMat.clone());
    footprint.name = "launcher-footprint-scuff-" + index;
    footprint.rotation.x = -Math.PI / 2;
    footprint.rotation.z = item[2];
    footprint.scale.set(0.18, 0.06, 1);
    footprint.material.opacity = 0.11 + (index % 3) * 0.025;
    footprint.position.set(item[0], 0.018, item[1]);
    return footprint;
  });

  var body = makeRoundedPart("launcher-body", 0.82, 0.5, 0.09, 0.38, chassisMat, 0, 0.84, 0);
  body.rotation.x = -0.05;
  var facePanel = makeRoundedPart("launcher-accent-face-panel", 0.48, 0.28, 0.045, 0.025, panelMat, 0, 0.86, 0.2);
  var statusLight = new THREE.Mesh(new THREE.CircleGeometry(0.045, 18), accentMat);
  statusLight.name = "launcher-accent-status-light";
  statusLight.position.set(-0.18, 0.92, 0.218);
  var powerLight = new THREE.Mesh(new THREE.CircleGeometry(0.035, 18), orangeAccentMat);
  powerLight.name = "launcher-accent-power-light";
  powerLight.position.set(0.2, 0.91, 0.219);

  var turret = new THREE.Group();
  turret.name = "launcher-turret";
  turret.position.set(
    LAUNCHER_GEOMETRY.turretPivot.x,
    LAUNCHER_GEOMETRY.turretPivot.y,
    LAUNCHER_GEOMETRY.turretPivot.z,
  );
  var yawBearing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 8, 36), barrelMat.clone());
  yawBearing.name = "launcher-turret-yaw-bearing";
  yawBearing.rotation.x = Math.PI / 2;
  yawBearing.position.set(0, 1.055, 0.12);
  var recoilSled = new THREE.Group();
  recoilSled.name = "launcher-recoil-sled";
  var recoilRails = [-1, 1].map((sign) => {
    var rail = makeLimb("#dff8ff", 0.011);
    rail.name = "launcher-recoil-rail-" + (sign < 0 ? "left" : "right");
    rail.material = railMat.clone();
    setLimb(rail, { x: sign * 0.14, y: -0.052, z: 0.08 }, { x: sign * 0.14, y: -0.052, z: 0.75 });
    return rail;
  });
  var recoilBuffers = [-1, 1].map((sign) => {
    var buffer = makeRoundedPart("launcher-recoil-buffer-" + (sign < 0 ? "left" : "right"), 0.064, 0.055, 0.012, 0.05, wheelMat, sign * 0.14, -0.052, 0.04);
    buffer.rotation.x = Math.PI / 2;
    return buffer;
  });
  var barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.72, 20), barrelMat);
  barrel.name = "launcher-barrel";
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, 0.34);
  var heatSleeves = [0.2, 0.38, 0.56].map((z, index) => {
    var sleeve = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.0045, 6, 24), panelMat.clone());
    sleeve.name = "launcher-heat-sleeve-" + index;
    sleeve.position.set(0, 0, z);
    return sleeve;
  });
  var muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 24), orangeAccentMat);
  muzzle.name = "launcher-accent-muzzle-ring";
  muzzle.position.set(
    LAUNCHER_GEOMETRY.muzzleOffset.x,
    LAUNCHER_GEOMETRY.muzzleOffset.y,
    LAUNCHER_GEOMETRY.muzzleOffset.z,
  );
  var chargeRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.01, 8, 28), accentMat.clone());
  chargeRing.name = "launcher-charge-ring";
  chargeRing.position.set(0, 0, 0.735);
  var muzzleFlash = new THREE.Mesh(new THREE.CircleGeometry(0.19, 28), flashMat);
  muzzleFlash.name = "launcher-muzzle-flash";
  muzzleFlash.position.set(0, 0, 0.765);
  muzzleFlash.visible = false;
  recoilSled.add(barrel, ...heatSleeves, muzzle, chargeRing, muzzleFlash);
  turret.add(...recoilRails, ...recoilBuffers, recoilSled);

  var exhaustPuffs = [-1, 1].map((sign) => {
    var puff = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), exhaustPuffMat.clone());
    puff.name = "launcher-exhaust-puff-" + (sign < 0 ? "left" : "right");
    puff.position.set(sign * 0.24, 1.02, 0.68);
    puff.rotation.y = sign * 0.28;
    puff.visible = false;
    return puff;
  });
  var floorShockRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.34, 36), floorShockMat.clone());
  floorShockRing.name = "launcher-floor-shock-ring";
  floorShockRing.rotation.x = -Math.PI / 2;
  floorShockRing.position.set(0, 0.026, 0.8);
  floorShockRing.visible = false;
  var releaseDustFlecks = [
    [-0.46, 0.54, -0.08],
    [-0.26, 0.84, 0.18],
    [-0.08, 0.62, -0.18],
    [0.16, 0.86, 0.1],
    [0.34, 0.58, 0.22],
    [0.48, 0.76, -0.12],
  ].map((item, index) => {
    var fleck = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), releaseDustMat.clone());
    fleck.name = "launcher-release-dust-fleck-" + index;
    fleck.rotation.x = -Math.PI / 2;
    fleck.rotation.z = item[2];
    fleck.position.set(item[0], 0.032, item[1]);
    fleck.scale.set(1.1 + (index % 2) * 0.32, 0.42 + (index % 3) * 0.08, 1);
    fleck.visible = false;
    return fleck;
  });

  var wheelLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.105, 28), wheelMat);
  wheelLeft.name = "launcher-wheel-left";
  wheelLeft.rotation.z = Math.PI / 2;
  wheelLeft.position.set(-0.34, 1.05, 0.08);
  var wheelRight = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.105, 28), wheelMat);
  wheelRight.name = "launcher-wheel-right";
  wheelRight.rotation.z = Math.PI / 2;
  wheelRight.position.set(0.34, 1.05, 0.08);
  [wheelLeft, wheelRight].forEach(function addGrooves(wheel, index) {
    var groove = new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.008, 8, 24), tireGrooveMat);
    groove.name = "launcher-accent-wheel-groove-" + index;
    groove.rotation.y = Math.PI / 2;
    wheel.add(groove);
  });

  var hopper = makeBeveledBox("launcher-hopper", 0.48, 0.34, 0.36, 0.075, panelMat);
  hopper.position.set(0, 1.38, -0.16);
  hopper.rotation.x = -0.16;
  var feedRack = makeRoundedPart("launcher-feed-rack", 0.72, 0.08, 0.024, 0.08, chassisMat, 0, 1.55, -0.22);
  feedRack.rotation.x = -0.1;
  var feedCarousel = new THREE.Group();
  feedCarousel.name = "launcher-feed-carousel";
  feedCarousel.position.set(0, 1.5, -0.43);
  feedCarousel.rotation.x = -0.16;
  var feedCarouselHub = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 8, 32), barrelMat.clone());
  feedCarouselHub.name = "launcher-feed-carousel-hub";
  var feedCarouselSpokes = Array.from({ length: 4 }, (_, index) => {
    var angle = (index / 4) * Math.PI * 2;
    var spoke = makeLimb(index % 2 === 0 ? "#dff8ff" : "#fff1a8", 0.006);
    spoke.name = "launcher-feed-carousel-spoke-" + index;
    spoke.material.transparent = true;
    spoke.material.opacity = index % 2 === 0 ? 0.48 : 0.36;
    setLimb(spoke, { x: 0, y: 0, z: 0 }, { x: Math.cos(angle) * 0.21, y: Math.sin(angle) * 0.21, z: 0 });
    return spoke;
  });
  feedCarousel.add(feedCarouselHub, ...feedCarouselSpokes);
  var feedServoArm = makeLimb("#ff8b3d", 0.012);
  feedServoArm.name = "launcher-feed-servo-arm";
  feedServoArm.material.transparent = true;
  feedServoArm.material.opacity = 0.78;
  setLimb(feedServoArm, { x: 0.22, y: 1.46, z: -0.38 }, { x: 0.42, y: 1.34, z: -0.08 });
  feedServoArm.userData.baseRotationZ = feedServoArm.rotation.z;
  var feedGuideChute = makeBeveledBox("launcher-feed-guide-chute", 0.54, 0.045, 0.11, 0.026, feedChuteMat.clone(), 0, 1.31, -0.02, 5);
  feedGuideChute.rotation.x = -0.16;
  feedGuideChute.rotation.z = 0.04;
  var feedIndexMarkers = [-0.18, 0, 0.18].map((x, index) => {
    var marker = new THREE.Mesh(new THREE.CircleGeometry(0.027, 16), index === 1 ? accentMat.clone() : orangeAccentMat.clone());
    marker.name = "launcher-feed-index-marker-" + index;
    marker.material.opacity = 0.28 + index * 0.035;
    marker.position.set(x, 1.39, -0.002);
    marker.rotation.x = -0.16;
    return marker;
  });
  var queueBalls = [-0.24, 0, 0.24].map((x, index) => {
    var queueBall = new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 12), ballMat);
    queueBall.name = "launcher-feed-queue-ball-" + index;
    queueBall.position.set(x, 1.6 + (index % 2) * 0.015, -0.23 - index * 0.035);
    return queueBall;
  });
  var feedBall = new THREE.Mesh(new THREE.SphereGeometry(0.11, 22, 16), ballMat);
  feedBall.name = "launcher-feed-ball";
  feedBall.position.set(0, 1.2, -0.12);

  var standHub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.18, 16), chassisMat);
  standHub.name = "launcher-stand-hub";
  standHub.position.set(0, 0.52, -0.04);
  var standLeft = makeLimb("#223139", 0.035);
  standLeft.name = "launcher-stand-left";
  var standRight = makeLimb("#223139", 0.035);
  standRight.name = "launcher-stand-right";
  var standBack = makeLimb("#223139", 0.035);
  standBack.name = "launcher-stand-back";
  setLimb(standLeft, { x: -0.08, y: 0.5, z: -0.02 }, { x: -0.44, y: 0.06, z: 0.22 });
  setLimb(standRight, { x: 0.08, y: 0.5, z: -0.02 }, { x: 0.44, y: 0.06, z: 0.22 });
  setLimb(standBack, { x: 0, y: 0.5, z: -0.06 }, { x: 0, y: 0.06, z: -0.44 });

  var baseFootLeft = makeRoundedPart("launcher-stand-foot-left", 0.28, 0.055, 0.018, 0.1, chassisMat, -0.44, 0.045, 0.22);
  var baseFootRight = makeRoundedPart("launcher-stand-foot-right", 0.28, 0.055, 0.018, 0.1, chassisMat, 0.44, 0.045, 0.22);
  var baseFootBack = makeRoundedPart("launcher-stand-foot-back", 0.3, 0.055, 0.018, 0.1, chassisMat, 0, 0.045, -0.44);
  var powerCable = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.28, 0.14, -0.26),
      new THREE.Vector3(-0.6, 0.055, -0.42),
      new THREE.Vector3(-0.82, 0.035, -0.18),
    ]),
    cableMat,
  );
  powerCable.name = "launcher-cable-power";
  var controlCable = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0.28, 0.13, -0.24),
      new THREE.Vector3(0.58, 0.05, -0.38),
      new THREE.Vector3(0.76, 0.035, 0.05),
    ]),
    cableMat.clone(),
  );
  controlCable.name = "launcher-cable-control";

  var controlConsole = makeRoundedPart("launcher-control-console", 0.36, 0.24, 0.045, 0.22, chassisMat, -0.82, 0.34, 0.58);
  controlConsole.rotation.x = -0.18;
  controlConsole.rotation.y = 0.28;
  var controlScreen = makeRoundedPart("launcher-control-screen", 0.25, 0.12, 0.024, 0.012, screenMat, -0.82, 0.39, 0.7);
  controlScreen.rotation.x = -0.18;
  controlScreen.rotation.y = 0.28;
  var statusLeds = Array.from({ length: 4 }, (_, index) => {
    var led = new THREE.Mesh(new THREE.CircleGeometry(0.026, 16), ledMat.clone());
    led.name = "launcher-status-led-" + index;
    led.position.set(-0.94 + index * 0.075, 0.295, 0.702);
    led.rotation.x = -0.18;
    led.rotation.y = 0.28;
    return led;
  });

  var safetyGuards = [-1, 1].map((sign) => {
    var guard = makeRoundedPart("launcher-safety-guard-" + (sign < 0 ? "left" : "right"), 0.12, 0.42, 0.035, 0.012, guardMat.clone(), sign * 0.42, 0.82, 0.52);
    guard.rotation.y = sign * 0.12;
    return guard;
  });

  var calibrationBeams = [-1, 1].map((sign) => {
    var beam = makeLimb("#61f0ff", 0.008);
    beam.name = "launcher-calibration-beam-" + (sign < 0 ? "left" : "right");
    beam.material = new THREE.MeshBasicMaterial({ color: "#61f0ff", transparent: true, opacity: 0.2, depthWrite: false });
    setLimb(beam, { x: sign * 0.1, y: 1.1, z: 0.76 }, { x: sign * 0.58, y: 0.42, z: 1.58 });
    return beam;
  });

  var anchorPositions = [
    [-0.44, 0.035, 0.22],
    [0.44, 0.035, 0.22],
    [0, 0.035, -0.44],
    [-0.82, 0.032, -0.18],
  ];
  var groundAnchors = anchorPositions.map((position, index) => {
    var anchor = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 8, 18), barrelMat);
    anchor.name = "launcher-ground-anchor-" + index;
    anchor.rotation.x = -Math.PI / 2;
    anchor.position.set(position[0], position[1], position[2]);
    return anchor;
  });

  var pressureHoseLeft = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.18, 0.62, -0.12),
      new THREE.Vector3(-0.54, 0.28, 0.04),
      new THREE.Vector3(-0.82, 0.34, 0.56),
    ]),
    cableMat.clone(),
  );
  pressureHoseLeft.name = "launcher-pressure-hose-left";
  var pressureHoseRight = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0.22, 0.62, -0.12),
      new THREE.Vector3(0.56, 0.24, 0.08),
      new THREE.Vector3(0.78, 0.08, 0.32),
    ]),
    cableMat.clone(),
  );
  pressureHoseRight.name = "launcher-pressure-hose-right";

  var hydraulicPistons = [-1, 1].map((sign) => {
    var piston = makeLimb("#dfe6dc", 0.017);
    piston.name = "launcher-hydraulic-piston-" + (sign < 0 ? "left" : "right");
    piston.material = new THREE.MeshStandardMaterial({ color: "#dfe6dc", roughness: 0.34, metalness: 0.18 });
    setLimb(piston, { x: sign * 0.24, y: 0.82, z: -0.04 }, { x: sign * 0.15, y: 1.08, z: 0.46 });
    piston.userData.baseScaleY = piston.scale.y;
    return piston;
  });

  var serviceScrews = [
    [-0.26, 0.98],
    [0.26, 0.98],
    [-0.26, 0.74],
    [0.26, 0.74],
  ].map((position, index) => {
    var screw = new THREE.Mesh(new THREE.CircleGeometry(0.024, 14), barrelMat);
    screw.name = "launcher-service-panel-screw-" + index;
    screw.position.set(position[0], position[1], 0.218);
    return screw;
  });

  var numberPlate = makeRoundedPart("launcher-number-plate", 0.22, 0.095, 0.018, 0.012, orangeAccentMat.clone(), 0, 0.7, 0.218);
  numberPlate.material.opacity = 0.82;

  var operator = new THREE.Group();
  operator.name = "launcher-operator-context";
  operator.position.set(1.04, 0, -0.18);
  operator.scale.setScalar(0.72);
  var operatorShadow = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), shadowMat.clone());
  operatorShadow.name = "launcher-operator-shadow";
  operatorShadow.rotation.x = -Math.PI / 2;
  operatorShadow.scale.set(1, 0.44, 1);
  operatorShadow.position.set(0, 0.012, 0);
  var operatorTorso = makeRoundedPart("launcher-operator-torso", 0.24, 0.5, 0.06, 0.13, operatorMat, 0, 0.84, 0);
  var operatorHead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 12), new THREE.MeshStandardMaterial({ color: "#d6b18a", roughness: 0.58 }));
  operatorHead.name = "launcher-operator-head";
  operatorHead.position.set(0, 1.18, 0);
  var operatorCap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.055, 18), operatorAccentMat);
  operatorCap.name = "launcher-operator-cap";
  operatorCap.position.set(0, 1.29, 0);
  var operatorLegLeft = makeLimb("#182226", 0.04);
  operatorLegLeft.name = "launcher-operator-leg-left";
  setLimb(operatorLegLeft, { x: -0.055, y: 0.58, z: 0 }, { x: -0.14, y: 0.08, z: 0.07 });
  var operatorLegRight = makeLimb("#182226", 0.04);
  operatorLegRight.name = "launcher-operator-leg-right";
  setLimb(operatorLegRight, { x: 0.055, y: 0.58, z: 0 }, { x: 0.14, y: 0.08, z: -0.04 });
  var operatorArm = makeLimb("#203039", 0.032);
  operatorArm.name = "launcher-operator-arm-tablet";
  setLimb(operatorArm, { x: -0.09, y: 0.94, z: 0.03 }, { x: -0.3, y: 0.78, z: 0.14 });
  var operatorTablet = makeRoundedPart("launcher-operator-tablet", 0.18, 0.13, 0.02, 0.012, screenMat.clone(), -0.35, 0.76, 0.16);
  operatorTablet.rotation.y = -0.35;
  operator.add(operatorShadow, operatorTorso, operatorHead, operatorCap, operatorLegLeft, operatorLegRight, operatorArm, operatorTablet);

  group.add(
    kickPad,
    ...readabilityFrame,
    aimRailLeft,
    aimRailRight,
    ...laneChevrons,
    floorShockRing,
    ...releaseDustFlecks,
    powerCable,
    controlCable,
    shadow,
    standLeft,
    standRight,
    standBack,
    baseFootLeft,
    baseFootRight,
    baseFootBack,
    ...groundAnchors,
    ...safetyGuards,
    ...calibrationBeams,
    ...wheelTreadShadows,
    serviceMat,
    ...footprintScuffs,
    standHub,
    body,
    facePanel,
    statusLight,
    powerLight,
    numberPlate,
    ...serviceScrews,
    yawBearing,
    turret,
    ...exhaustPuffs,
    wheelLeft,
    wheelRight,
    hopper,
    feedRack,
    feedCarousel,
    feedServoArm,
    feedGuideChute,
    ...feedIndexMarkers,
    ...queueBalls,
    feedBall,
    controlConsole,
    controlScreen,
    ...statusLeds,
    pressureHoseLeft,
    pressureHoseRight,
    ...hydraulicPistons,
    operator,
  );
  group.updateMatrixWorld(true);

  function makeLauncherDecal(targetMesh, name, localPosition, localOrientation, localSize, color, opacity) {
    targetMesh.updateMatrixWorld(true);
    var worldPosition = targetMesh.localToWorld(new THREE.Vector3(localPosition[0], localPosition[1], localPosition[2]));
    var targetWorldQuaternion = targetMesh.getWorldQuaternion(new THREE.Quaternion());
    var localQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      localOrientation[0],
      localOrientation[1],
      localOrientation[2],
    ));
    var worldOrientation = new THREE.Euler().setFromQuaternion(targetWorldQuaternion.multiply(localQuaternion));
    var worldScale = group.getWorldScale(new THREE.Vector3());
    var decalSize = new THREE.Vector3(
      localSize[0] * worldScale.x,
      localSize[1] * worldScale.y,
      localSize[2] * worldScale.z,
    );
    var geometry = new DecalGeometry(targetMesh, worldPosition, worldOrientation, decalSize);
    geometry.type = "DecalGeometry";
    geometry.userData.geometrySource = "three/addons/geometries/DecalGeometry";
    geometry.applyMatrix4(new THREE.Matrix4().copy(group.matrixWorld).invert());
    var material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      side: THREE.DoubleSide,
    });
    material.userData.launcherDecalSystem = LAUNCHER_DECAL_SYSTEM;
    var decal = new THREE.Mesh(geometry, material);
    decal.name = name;
    decal.renderOrder = 7;
    decal.userData.geometrySource = "three/addons/geometries/DecalGeometry";
    decal.userData.launcherDecalSystem = LAUNCHER_DECAL_SYSTEM;
    return decal;
  }

  var decals = [
    makeLauncherDecal(facePanel, "launcher-decal-serial-plate-main", [0, -0.02, 0.016], [0, 0, 0], [0.28, 0.075, 0.045], "#10191c", 0.42),
    makeLauncherDecal(body, "launcher-decal-caution-stripe-left", [-0.24, 0.12, 0.196], [0, 0, -0.18], [0.2, 0.055, 0.045], "#ffb23d", 0.46),
    makeLauncherDecal(body, "launcher-decal-caution-stripe-right", [0.24, 0.12, 0.196], [0, 0, 0.18], [0.2, 0.055, 0.045], "#ffb23d", 0.46),
    makeLauncherDecal(body, "launcher-decal-paint-wear-body-left", [-0.29, -0.12, 0.198], [0, 0, -0.12], [0.24, 0.04, 0.04], "#f3fbf0", 0.18),
    makeLauncherDecal(body, "launcher-decal-paint-wear-body-right", [0.28, -0.08, 0.198], [0, 0, 0.12], [0.22, 0.038, 0.04], "#f3fbf0", 0.16),
    makeLauncherDecal(hopper, "launcher-decal-service-arrow-hopper", [0.08, -0.04, 0.186], [0, 0, 0.08], [0.16, 0.052, 0.04], "#61f0ff", 0.34),
    makeLauncherDecal(barrel, "launcher-decal-muzzle-index-ring", [0, 0.09, 0.42], [Math.PI / 2, 0, 0], [0.18, 0.028, 0.035], "#fff1a8", 0.28),
    makeLauncherDecal(wheelLeft, "launcher-decal-wheel-sidewall-left", [0, 0.058, 0], [Math.PI / 2, 0, 0], [0.15, 0.15, 0.035], "#2f444d", 0.36),
    makeLauncherDecal(wheelRight, "launcher-decal-wheel-sidewall-right", [0, 0.058, 0], [Math.PI / 2, 0, 0], [0.15, 0.15, 0.035], "#2f444d", 0.36),
  ];
  group.add(...decals);

  var retiredLauncherPatterns = [
    /^launcher-aim-rail-/,
    /^launcher-lane-chevron-/,
    /^launcher-cable-/,
    /^launcher-calibration-beam-/,
    /^launcher-ground-anchor-/,
    /^launcher-pressure-hose-/,
    /^launcher-service-panel-screw-/,
    /^launcher-operator-/,
    /^launcher-footprint-scuff-/,
  ];
  var retiredLauncherDetails = [];
  group.traverse(function collectRetiredLauncherDetail(node) {
    if (retiredLauncherPatterns.some((pattern) => pattern.test(node.name || ""))) {
      retiredLauncherDetails.push(node);
    }
  });
  retiredLauncherDetails.forEach(function removeRetiredLauncherDetail(node) {
    node.parent?.remove(node);
  });
  group.userData.retiredLauncherDetailCount = retiredLauncherDetails.length;

  return {
    group,
    body,
    turret,
    recoilSled,
    recoilRails,
    recoilBuffers,
    hydraulicPistons,
    yawBearing,
    barrel,
    muzzle,
    wheelLeft,
    wheelRight,
    hopper,
    feedCarousel,
    feedServoArm,
    feedGuideChute,
    feedIndexMarkers,
    feedBall,
    queueBalls,
    laneChevrons: [],
    aimRails: [],
    kickPad,
    chargeRing,
    muzzleFlash,
    exhaustPuffs,
    floorShockRing,
    releaseDustFlecks,
    statusLight,
    powerLight,
    controlScreen,
    statusLeds,
    calibrationBeams: [],
    safetyGuards,
    operatorTablet: null,
    shadow,
    decals,
    readabilityFrame,
  };
}

export function updateShooterModel(model, director) {
  var shot = director.currentShot || { cue: { side: 1 }, cueDuration: 1 };
  var side = shot.cue?.side || 1;
  var cueProgress = director.phase === "cue" ? Math.min(1, director.phaseTime / Math.max(0.01, shot.cueDuration)) : 1;
  var liveProgress = director.phase === "live" ? Math.min(1, director.phaseTime / 0.65) : 0;
  var activeProgress = director.phase === "live" ? Math.max(0, 1 - liveProgress) : cueProgress;
  var charge = Math.sin(activeProgress * Math.PI);
  var muzzlePulse = director.phase === "live" ? Math.max(0, 1 - liveProgress / 0.2) : 0;
  var releasePulse = director.phase === "live" ? Math.max(0, 1 - liveProgress / 0.28) : 0;
  var aimYaw = side * (LAUNCHER_GEOMETRY.releaseYaw + charge * 0.045);
  var aimPitch = LAUNCHER_GEOMETRY.releasePitch - charge * 0.04;
  var spin = director.phaseTime * (director.phase === "live" ? 32 : 18) + cueProgress * 12;

  model.turret.rotation.set(aimPitch, aimYaw, 0);
  model.body.rotation.set(-0.05 + charge * 0.025, 0, side * charge * 0.025);
  if (model.recoilSled) {
    model.recoilSled.position.z = charge * 0.012 + muzzlePulse * LAUNCHER_GEOMETRY.releaseRecoilZ;
  }
  model.recoilRails?.forEach((rail, index) => {
    rail.material.opacity = 0.24 + charge * 0.1 + muzzlePulse * 0.36 - index * 0.015;
  });
  model.recoilBuffers?.forEach((buffer, index) => {
    buffer.scale.setScalar(1 + muzzlePulse * (0.12 + index * 0.025));
  });
  model.hydraulicPistons?.forEach((piston, index) => {
    var asymmetry = index === 0 ? 0.11 : -0.075;
    piston.scale.y = (piston.userData.baseScaleY || piston.scale.y || 1) * (1 + charge * 0.025 + muzzlePulse * asymmetry);
  });
  model.feedBall.visible = director.phase !== "live" || liveProgress > 0.35;
  model.feedBall.position.set(side * charge * 0.025, 1.2 - cueProgress * 0.02, -0.12 + cueProgress * 0.17);
  model.feedBall.scale.setScalar(1 - (director.phase === "live" && liveProgress < 0.22 ? liveProgress * 2.8 : 0));
  model.queueBalls?.forEach((ball, index) => {
    var readyOffset = director.phase === "cue" ? cueProgress * 0.025 : Math.max(0, 0.05 - liveProgress * 0.04);
    ball.position.x = -0.24 + index * 0.24 + side * charge * 0.006;
    ball.position.z = -0.23 - index * 0.035 + readyOffset;
    ball.rotation.y += 0.01 + index * 0.002;
  });
  if (model.feedCarousel) {
    var indexAdvance = director.phase === "live" ? 0.42 + muzzlePulse * 0.36 : cueProgress * 0.34;
    model.feedCarousel.rotation.z = side * (indexAdvance * Math.PI * 2 + charge * 0.18);
  }
  if (model.feedServoArm) {
    var servoBaseRotation = Number.isFinite(model.feedServoArm.userData.baseRotationZ) ? model.feedServoArm.userData.baseRotationZ : 0;
    var servoDirection = Math.sign(servoBaseRotation || -side || 1);
    model.feedServoArm.rotation.z = servoBaseRotation + servoDirection * (0.12 + charge * 0.18 + muzzlePulse * 0.32);
    model.feedServoArm.material.opacity = 0.58 + charge * 0.18 + muzzlePulse * 0.16;
  }
  if (model.feedGuideChute) {
    model.feedGuideChute.material.opacity = Math.min(0.5, 0.18 + charge * 0.18 + muzzlePulse * 0.12);
  }
  model.feedIndexMarkers?.forEach((marker, index) => {
    var markerPulse = Math.max(0, Math.sin((activeProgress + index * 0.16) * Math.PI));
    marker.material.opacity = 0.22 + markerPulse * 0.28 + (director.phase === "live" && index === 2 ? muzzlePulse * 0.12 : 0);
    marker.scale.setScalar(1 + markerPulse * 0.16 + muzzlePulse * 0.06);
  });
  model.laneChevrons?.forEach((chevron, index) => {
    chevron.material.opacity = 0.24 + charge * 0.18 + (index / Math.max(1, model.laneChevrons.length - 1)) * 0.12;
    chevron.scale.setScalar(0.72 + index * 0.1 + muzzlePulse * 0.08);
  });
  model.wheelLeft.rotation.y = spin;
  model.wheelRight.rotation.y = -spin;
  model.statusLight.material.opacity = 0.52 + charge * 0.42;
  model.powerLight.material.opacity = director.phase === "live" ? 0.95 : 0.58 + cueProgress * 0.28;
  if (model.controlScreen) {
    model.controlScreen.material.opacity = 0.36 + charge * 0.18 + muzzlePulse * 0.34;
  }
  model.statusLeds?.forEach((led, index) => {
    var phaseOffset = (index / Math.max(1, model.statusLeds.length - 1)) * 0.4;
    var ledPulse = Math.max(0, Math.sin((activeProgress + phaseOffset) * Math.PI));
    led.material.opacity = 0.24 + ledPulse * 0.4 + (director.phase === "live" && index === 0 ? muzzlePulse * 0.95 : 0);
    led.scale.setScalar(1 + ledPulse * 0.16 + muzzlePulse * (index === 0 ? 0.26 : 0.08));
  });
  model.calibrationBeams?.forEach((beam, index) => {
    var beamPulse = director.phase === "live" ? muzzlePulse : charge;
    beam.visible = beamPulse > 0.04;
    beam.material.opacity = Math.min(0.52, 0.12 + beamPulse * 0.34 - index * 0.03);
  });
  model.safetyGuards?.forEach((guard, index) => {
    var sign = index === 0 ? -1 : 1;
    guard.rotation.y = sign * (0.12 + charge * 0.055 + muzzlePulse * 0.045);
    guard.material.opacity = 0.14 + charge * 0.08 + muzzlePulse * 0.06;
  });
  if (model.operatorTablet) {
    model.operatorTablet.material.opacity = 0.34 + charge * 0.18 + muzzlePulse * 0.12;
  }
  model.chargeRing.material.opacity = 0.26 + charge * 0.36 + muzzlePulse * 0.28;
  model.chargeRing.scale.setScalar(1 + charge * 0.08 + muzzlePulse * 0.22);
  model.muzzleFlash.visible = muzzlePulse > 0.02;
  model.muzzleFlash.material.opacity = model.muzzleFlash.visible ? muzzlePulse * 0.78 : 0;
  model.muzzleFlash.scale.setScalar(0.85 + muzzlePulse * 0.8);
  if (model.floorShockRing) {
    model.floorShockRing.visible = releasePulse > 0.03;
    model.floorShockRing.material.opacity = model.floorShockRing.visible ? releasePulse * 0.22 : 0;
    model.floorShockRing.scale.setScalar(1 + (1 - releasePulse) * 0.72 + releasePulse * 0.16);
  }
  model.exhaustPuffs?.forEach((puff, index) => {
    var puffPulse = releasePulse * (1 - index * 0.08);
    puff.visible = puffPulse > 0.03;
    puff.material.opacity = puff.visible ? Math.min(0.3, puffPulse * 0.28) : 0;
    puff.scale.setScalar(0.7 + (1 - puffPulse) * 0.46 + puffPulse * 0.36);
    puff.position.z = 0.68 - (1 - puffPulse) * 0.08;
  });
  model.releaseDustFlecks?.forEach((fleck, index) => {
    var fleckPulse = Math.max(0, releasePulse - index * 0.018);
    fleck.visible = fleckPulse > 0.025;
    fleck.material.opacity = fleck.visible ? Math.min(0.18, fleckPulse * (0.14 + (index % 3) * 0.018)) : 0;
    fleck.scale.x = 1.1 + (index % 2) * 0.32 + (1 - fleckPulse) * 0.45;
    fleck.scale.y = 0.42 + (index % 3) * 0.08 + (1 - fleckPulse) * 0.2;
  });
  model.shadow.scale.set(1.5 + charge * 0.08, 0.48 + charge * 0.04, 1);
}

const DEFAULT_GLOVE_VISUAL_PROFILE = {
  authentic: true,
  id: "default",
  label: "Hybrid Claw",
  visualStyle: "authentic-negative-roll-hybrid-goalkeeper-glove",
  cutSystem: "negative-roll-hybrid",
  // Matches the player's own keeper kit (KITS.homeKeeper) seen in replays.
  backhandColor: "#ffd23f",
  backhandSecondaryColor: "#f4b92a",
  latexColor: "#fff8ec",
  gussetColor: "#2b2358",
  strikeColor: "#7b5cff",
  seamColor: "#b98a2a",
  cuffColor: "#2b2358",
  strapColor: "#7b5cff",
  palmWidth: GLOVE_ANATOMY.palmWidth,
  palmHeight: GLOVE_ANATOMY.palmHeight,
  palmTopWidth: GLOVE_ANATOMY.palmTopWidth,
  fingerWidths: GLOVE_ANATOMY.fingers.map((finger) => finger.width),
  fingerLengths: GLOVE_ANATOMY.fingers.map((finger) => finger.length),
  fingerGap: GLOVE_ANATOMY.fingerGap,
  fingerTaper: 0.86,
  latexWrap: GLOVE_ANATOMY.latexWrap,
  thumbWidth: GLOVE_ANATOMY.thumb.width,
  thumbLength: GLOVE_ANATOMY.thumb.proximalLength + GLOVE_ANATOMY.thumb.distalLength,
  thumbRotation: GLOVE_ANATOMY.thumb.proximalAngle,
  thumbCurl: GLOVE_ANATOMY.thumb.proximalAngle - GLOVE_ANATOMY.thumb.distalAngle,
  cuffWidth: GLOVE_ANATOMY.cuffWidth,
  cuffLength: GLOVE_ANATOMY.cuffLength,
  preCurve: 0.12,
  pose: GLOVE_REST_POSE,
};


function createAuthenticGloveMesh(side, profile) {
  var group = new THREE.Group();
  var thumbSide = side === "left" ? 1 : -1;
  group.userData.visualStyle = profile.visualStyle;
  group.userData.modelStyle = profile.id;
  group.userData.modelLabel = profile.label;
  group.userData.restPose = profile.pose;
  group.userData.cutSystem = profile.cutSystem;
  group.userData.realismReferenceSystem = "professional-negative-hybrid-roll-finger-construction";
  group.userData.polishSystem = MATCHDAY_ASSET_POLISH_SYSTEM;
  group.userData.materialSystem = "continuous-latex-palm-textile-backhand-silicone-strike-zones";
  group.userData.gripSystem = "wrapped-latex-palm-and-thumb";
  group.userData.thumbConstructionSystem = "continuous-wrap-through-thumb-joint";
  group.userData.pbrMaterialSystem = GLOVE_PBR_MATERIAL_SYSTEM;
  group.userData.wearDetailSystem = GLOVE_WEAR_DETAIL_SYSTEM;

  var latexMaterial = new THREE.MeshStandardMaterial({
    color: profile.latexColor,
    roughness: 0.56,
    metalness: 0,
  });
  var backhandMaterial = new THREE.MeshStandardMaterial({
    color: profile.backhandColor,
    roughness: 0.68,
    metalness: 0,
  });
  var secondaryMaterial = new THREE.MeshStandardMaterial({
    color: profile.backhandSecondaryColor,
    roughness: 0.7,
    metalness: 0,
  });
  var gussetMaterial = new THREE.MeshStandardMaterial({
    color: profile.gussetColor,
    roughness: 0.78,
    metalness: 0,
  });
  var strikeMaterial = new THREE.MeshStandardMaterial({
    color: profile.strikeColor,
    roughness: 0.46,
    metalness: 0,
  });
  var seamMaterial = new THREE.MeshStandardMaterial({
    color: profile.seamColor,
    roughness: 0.74,
    metalness: 0,
  });
  var cuffMaterial = new THREE.MeshStandardMaterial({
    color: profile.cuffColor,
    roughness: 0.8,
    metalness: 0,
  });
  var strapMaterial = new THREE.MeshStandardMaterial({
    color: profile.strapColor,
    roughness: 0.72,
    metalness: 0,
  });
  applyGloveMaterialMaps(latexMaterial, "latex", 0.009);
  applyGloveMaterialMaps(backhandMaterial, "textile", 0.012);
  applyGloveMaterialMaps(secondaryMaterial, "textile", 0.01);
  applyGloveMaterialMaps(gussetMaterial, "textile", 0.011);
  applyGloveMaterialMaps(cuffMaterial, "textile", 0.013);
  applyGloveMaterialMaps(strapMaterial, "textile", 0.009);

  var palmDepth = 0.072;
  var latexPalm = new THREE.Mesh(
    paddedPanel(profile.palmTopWidth, profile.palmHeight, palmDepth * 1.42),
    latexMaterial,
  );
  latexPalm.name = "glove-latex-palm-continuous";
  latexPalm.position.z = -0.025;
  group.add(latexPalm);

  var backhand = new THREE.Mesh(
    paddedPanel(profile.palmTopWidth * 0.95, profile.palmHeight, palmDepth * 1.36),
    backhandMaterial,
  );
  backhand.name = "glove-textile-backhand-contoured";
  backhand.position.set(0, 0.008, 0.035);
  group.add(backhand);

  const foamMaterial = new THREE.MeshStandardMaterial({color: "#e1e5df", roughness: 0.52});
  applyGloveMaterialMaps(foamMaterial, "latex", 0.0055);
  const fingerFoam = foamMaterial.clone();
  fingerFoam.vertexColors = true;
  const yokeMaterial = foamMaterial.clone();
  yokeMaterial.color.set(0xffffff);
  yokeMaterial.map = dorsalPrint();
  const yoke = new THREE.Mesh(paddedPanel(profile.palmWidth * 0.95, 0.30, 0.085, "yoke", thumbSide), yokeMaterial);
  yoke.name = "glove-moulded-backhand-yoke";
  yoke.position.set(0, 0.034, 0.06);
  group.add(yoke);

  var fingerLayout = getGloveFingerLayout(side);
  var fingerCenters = [];
  fingerLayout.forEach(function addAuthenticFinger(finger, index) {
    var width = finger.width;
    var length = finger.length;
    var centerX = finger.center.x;
    fingerCenters.push(centerX);

    var wrap = new THREE.Mesh(
      rolledFinger(
        width + profile.latexWrap * 2,
        width * profile.fingerTaper + profile.latexWrap * 1.2,
        length + 0.012,
        0.072,
      ),
      latexMaterial,
    );
    wrap.name = "glove-latex-finger-wrap-" + finger.name;
    wrap.position.set(centerX, profile.palmHeight * 0.5 + length * 0.5 - 0.024, -0.018);
    wrap.rotation.x = -profile.preCurve * (0.72 + index * 0.05);
    wrap.rotation.z = finger.rotation;
    group.add(wrap);

    var shell = new THREE.Mesh(
      rolledFinger(width, width * profile.fingerTaper, length, 0.066),
      finger.name === "index" || finger.name === "little" ? secondaryMaterial : backhandMaterial,
    );
    shell.name = "glove-finger-backhand-shell-" + finger.name;
    shell.position.set(centerX, profile.palmHeight * 0.5 + length * 0.5 - 0.021, 0.042);
    shell.rotation.x = -profile.preCurve * (0.72 + index * 0.05);
    shell.rotation.z = finger.rotation;
    shell.userData.cutSystem = profile.cutSystem;
    group.add(shell);

    var strikeZone = new THREE.Mesh(rolledFinger(width * 0.84, width * 0.79, length * 0.91, 0.040, true), fingerFoam);
    strikeZone.name = "glove-silicone-strike-zone-finger-" + finger.name;
    strikeZone.position.copy(shell.position);
    strikeZone.position.z += 0.025;
    strikeZone.rotation.copy(shell.rotation);
    group.add(strikeZone);
  });

  for (var gussetIndex = 0; gussetIndex < 3; gussetIndex += 1) {
    var gussetHeight = Math.min(profile.fingerLengths[gussetIndex], profile.fingerLengths[gussetIndex + 1]) * 0.72;
    var gussetX = (fingerCenters[gussetIndex] + fingerCenters[gussetIndex + 1]) * 0.5;
    var gusset = makeRoundedPart(
      "glove-finger-gusset-" + gussetIndex,
      Math.max(0.008, profile.fingerGap * 0.72),
      gussetHeight,
      0.005,
      0.024,
      gussetMaterial,
      gussetX,
      profile.palmHeight * 0.5 + gussetHeight * 0.5 - 0.01,
      0.025,
    );
    group.add(gusset);
  }

  var thumbLayout = getGloveThumbLayout(side);
  var thumbWeb = new THREE.Mesh(paddedPanel(0.125,0.20,0.09), secondaryMaterial);
  thumbWeb.name = "glove-thumb-web-bridge";
  thumbWeb.position.set(thumbLayout.root.x, thumbLayout.root.y + 0.012, 0.012);
  thumbWeb.rotation.z = -thumbSide * 0.42;
  group.add(thumbWeb);
  const thumb = new THREE.Mesh(sweptThumb(thumbLayout,profile.thumbWidth + profile.latexWrap,0.091),latexMaterial);
  thumb.name = "glove-thumb-wrap";
  const thumbPad = new THREE.Mesh(sweptThumb(thumbLayout,profile.thumbWidth * 0.78,0.040,true),foamMaterial);
  thumbPad.name = "glove-thumb-backhand-panel";
  group.add(thumb,thumbPad);

  for (const side of [-1,1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * .115,-.122,.052),
      new THREE.Vector3(side * .146,-.067,.064),
      new THREE.Vector3(side * .165,.011,.063),
      new THREE.Vector3(side * .170,.060,.061),
    ]);
    const seam = new THREE.Mesh(new THREE.TubeGeometry(curve,16,.0023,5,false),seamMaterial);
    seam.name = "glove-negative-seam-palm-side-" + side;
    group.add(seam);
  }

  var cuffY = -profile.palmHeight * 0.5 - profile.cuffLength * 0.5 + 0.018;
  var cuff = new THREE.Mesh(
    paddedPanel(profile.cuffWidth, profile.cuffLength, 0.104, "band"),
    cuffMaterial,
  );
  cuff.name = "glove-long-wrist-cuff";
  cuff.position.set(0, cuffY, 0.002);
  group.add(cuff);


  var strap = new THREE.Mesh(paddedPanel(profile.cuffWidth * 1.04,0.065,0.132,"band"),strapMaterial);
  strap.name = "glove-wrist-strap-main";
  strap.position.set(0,cuffY - profile.cuffLength * 0.14,0.002);
  strap.rotation.z = thumbSide * -0.025;
  group.add(strap);

  var closure = new THREE.Mesh(paddedPanel(.086,.049,.014,"band"),strikeMaterial);
  closure.name = "glove-wrist-closure-tab";
  closure.position.set(thumbSide * .095, cuffY - profile.cuffLength * .14, .059);
  closure.rotation.y = thumbSide * .29;
  closure.rotation.z = thumbSide * -0.04;
  for (const offset of [-.018,0,.018]) {
    const grip = new THREE.Mesh(paddedPanel(.005,.023,.005,"band"),strapMaterial);
    grip.position.set(offset, 0, .0068);
    grip.rotation.z = -.32 * thumbSide;
    closure.add(grip);
  }
  group.add(closure);

  return group;
}

export function createGloveMesh(side) {
  var profile = DEFAULT_GLOVE_VISUAL_PROFILE;
  if (profile.authentic) return createAuthenticGloveMesh(side, profile);
  var group = new THREE.Group();
  group.userData.visualStyle = profile.visualStyle;
  group.userData.modelStyle = profile.id;
  group.userData.modelLabel = profile.label;
  group.userData.restPose = profile.pose;
  group.userData.polishSystem = MATCHDAY_ASSET_POLISH_SYSTEM;
  group.userData.materialSystem = "stitched-padded-match-glove";
  group.userData.gripSystem = "latex-ridge-and-stitched-fingerback";
  group.userData.pbrMaterialSystem = GLOVE_PBR_MATERIAL_SYSTEM;
  group.userData.wearDetailSystem = GLOVE_WEAR_DETAIL_SYSTEM;
  var palmMat = new THREE.MeshStandardMaterial({
    color: side === "left" ? profile.leftColor : profile.rightColor,
    roughness: 0.42,
    metalness: 0.02,
  });
  var padMat = new THREE.MeshStandardMaterial({ color: profile.padColor, roughness: 0.46, metalness: 0.01 });
  var seamMat = new THREE.MeshStandardMaterial({ color: profile.seamColor, roughness: 0.5 });
  var highlightMat = new THREE.MeshBasicMaterial({ color: profile.highlightColor, transparent: true, opacity: 0.62 });
  var trimMat = new THREE.MeshStandardMaterial({ color: profile.trimColor, roughness: 0.5 });
  var cuffTrimMat = new THREE.MeshStandardMaterial({ color: profile.cuffColor, roughness: 0.44 });
  applyGloveMaterialMaps(palmMat, "latex", 0.008);
  applyGloveMaterialMaps(padMat, "latex", 0.006);
  applyGloveMaterialMaps(seamMat, "latex", 0.0045);
  applyGloveMaterialMaps(trimMat, "textile", 0.01);
  applyGloveMaterialMaps(cuffTrimMat, "textile", 0.007);

  var palm = makeRoundedPart(
    "glove-palm-shell",
    profile.palmWidth,
    profile.palmHeight,
    profile.palmDepth,
    profile.palmRadius,
    palmMat,
    0,
    0,
    0,
  );
  var pad = makeRoundedPart(
    "glove-palm-pad",
    profile.padWidth,
    profile.padHeight,
    profile.padDepth,
    0.026,
    padMat,
    0,
    -0.005,
    0.07,
  );
  group.add(palm, pad);

  var palmHalfWidth = profile.palmWidth * 0.5;
  var palmTop = profile.palmHeight * 0.55;
  [
    ["top", 0, palmTop, 0.093, profile.palmWidth * 0.82, 0.018],
    ["bottom", 0, -profile.palmHeight * 0.46, 0.094, profile.palmWidth * 0.76, 0.016],
    ["left", -palmHalfWidth - 0.004, 0.01, 0.092, 0.018, profile.palmHeight * 0.81],
    ["right", palmHalfWidth + 0.004, 0.01, 0.092, 0.018, profile.palmHeight * 0.81],
  ].forEach(function addRolledLatexEdge(item) {
    var edge = makeRoundedPart(
      "glove-latex-edge-rolled-seam-" + item[0],
      item[4],
      item[5],
      0.01,
      0.014,
      seamMat,
      item[1],
      item[2],
      item[3],
    );
    edge.userData.pbrMaterialSystem = GLOVE_PBR_MATERIAL_SYSTEM;
    group.add(edge);
  });

  for (var i = 0; i < 4; i += 1) {
    var finger = new THREE.Mesh(
      new THREE.CapsuleGeometry(profile.fingerRadius, profile.fingerLength, 8, 14),
      palmMat,
    );
    finger.name = "glove-finger-" + i;
    finger.position.set(
      (i - 1.5) * profile.fingerSpacing,
      profile.fingerRootY + (i === 1 || i === 2 ? profile.fingerCenterBoost : 0),
      0.008,
    );
    group.add(finger);

    var fingerSeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, profile.fingerLength + 0.01, 0.009),
      seamMat,
    );
    fingerSeam.name = "glove-seam-finger-" + i;
    fingerSeam.position.set(finger.position.x, finger.position.y - 0.018, 0.06);
    group.add(fingerSeam);

    var fingerHighlight = new THREE.Mesh(
      new THREE.BoxGeometry(profile.fingerRadius * 0.56, profile.fingerLength * 0.8, 0.006),
      highlightMat,
    );
    fingerHighlight.name = "glove-highlight-finger-" + i;
    fingerHighlight.position.set(finger.position.x - 0.012, finger.position.y + 0.006, 0.066);
    group.add(fingerHighlight);

    var fingerbackRidge = makeRoundedPart(
      "glove-fingerback-protection-ridge-" + i,
      profile.fingerRadius * 1.28,
      profile.fingerLength * 0.75,
      0.014,
      0.018,
      padMat,
      finger.position.x,
      finger.position.y + 0.006,
      0.09,
    );
    fingerbackRidge.rotation.z = (i - 1.5) * 0.035;
    group.add(fingerbackRidge);
  }

  var thumbSide = side === "left" ? 1 : -1;
  var thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(profile.thumbRadius, profile.thumbLength, 8, 14),
    palmMat,
  );
  thumb.name = "glove-thumb";
  thumb.position.set(thumbSide * profile.thumbX, 0.015, 0.012);
  thumb.rotation.z = thumbSide * -profile.thumbRotation;
  group.add(thumb);

  var thumbSeam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.12, 0.008), seamMat);
  thumbSeam.name = "glove-seam-thumb";
  thumbSeam.position.set(thumbSide * profile.thumbX * 0.93, 0.02, 0.066);
  thumbSeam.rotation.z = thumb.rotation.z;
  group.add(thumbSeam);

  [
    ["palm-left", -0.082],
    ["palm-center", 0],
    ["palm-right", 0.082],
  ].forEach(function addPalmSeam(item) {
    var seam = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.23, 0.008), seamMat);
    seam.name = "glove-seam-" + item[0];
    seam.position.set(item[1], 0.02, 0.086);
    group.add(seam);
  });

  for (var gripIndex = 0; gripIndex < 6; gripIndex += 1) {
    var grip = new THREE.Mesh(new THREE.BoxGeometry(0.23 - gripIndex * 0.012, 0.011, 0.01), seamMat);
    grip.name = "glove-latex-grip-ridge-" + gripIndex;
    grip.position.set(0, 0.118 - gripIndex * 0.047, 0.102);
    grip.rotation.z = (gripIndex % 2 ? 0.035 : -0.035) * (side === "left" ? 1 : -1);
    group.add(grip);
  }

  var scuffMaterial = new THREE.MeshBasicMaterial({
    color: profile.scuffColor,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  [
    [-0.11, 0.055, 0.082, 0.038, 0.012, -0.32],
    [0.055, 0.032, 0.104, 0.05, 0.012, 0.18],
    [0.108, -0.074, 0.092, 0.042, 0.01, -0.14],
    [-0.046, -0.128, 0.108, 0.052, 0.011, 0.28],
    [0.012, 0.17, 0.102, 0.045, 0.01, -0.08],
  ].forEach(function addLatexWearScuff(item, scuffIndex) {
    var scuff = new THREE.Mesh(new THREE.PlaneGeometry(item[3], item[4]), scuffMaterial.clone());
    scuff.name = "glove-latex-wear-scuff-" + scuffIndex;
    scuff.material.opacity = 0.09 + (scuffIndex % 3) * 0.025;
    scuff.position.set(item[0], item[1], item[2]);
    scuff.rotation.z = item[5];
    scuff.userData.wearDetailSystem = GLOVE_WEAR_DETAIL_SYSTEM;
    group.add(scuff);
  });

  [
    ["palm-sheen-a", -0.085, 0.07, 0.09],
    ["palm-sheen-b", 0.055, -0.055, 0.078],
  ].forEach(function addHighlight(item) {
    var sheen = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.006), highlightMat);
    sheen.name = "glove-highlight-" + item[0];
    sheen.position.set(item[1], item[2], item[3]);
    sheen.rotation.z = -0.28;
    group.add(sheen);
  });

  var wrist = makeRoundedPart(
    "glove-cuff",
    profile.cuffWidth,
    0.105,
    0.026,
    0.12,
    trimMat,
    0,
    -0.285,
    0.002,
  );
  group.add(wrist);

  if (profile.sleeveLength > 0) {
    var sleeveMaterial = new THREE.MeshStandardMaterial({
      color: profile.sleeveColor,
      roughness: 0.64,
      metalness: 0,
    });
    applyGloveMaterialMaps(sleeveMaterial, "textile", 0.012);
    var sleeve = makeRoundedPart(
      "glove-sleeve",
      profile.cuffWidth * 0.82,
      profile.sleeveLength,
      0.022,
      0.09,
      sleeveMaterial,
      0,
      -0.337 - profile.sleeveLength * 0.5,
      -0.004,
    );
    sleeve.userData.pbrMaterialSystem = GLOVE_PBR_MATERIAL_SYSTEM;
    group.add(sleeve);
  }

  for (var ribIndex = 0; ribIndex < 7; ribIndex += 1) {
    var rib = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.09, 0.008), cuffTrimMat);
    rib.name = "glove-textile-knit-rib-" + ribIndex;
    rib.position.set(-0.145 + ribIndex * 0.048, -0.286, 0.068);
    rib.rotation.z = (ribIndex - 3) * 0.018;
    rib.userData.pbrMaterialSystem = GLOVE_PBR_MATERIAL_SYSTEM;
    group.add(rib);
  }

  var cuffTrim = new THREE.Mesh(new THREE.BoxGeometry(profile.cuffTrimWidth, 0.018, 0.126), cuffTrimMat);
  cuffTrim.name = "glove-cuff-trim";
  cuffTrim.position.set(0, -0.23, 0.004);
  group.add(cuffTrim);

  var strap = makeRoundedPart(
    "glove-wrist-strap-main",
    profile.strapWidth,
    0.052,
    0.018,
    0.132,
    trimMat,
    0,
    -0.246,
    0.073,
  );
  strap.rotation.z = side === "left" ? -0.04 : 0.04;
  group.add(strap);

  var brandPatch = makeRoundedPart("glove-brand-patch-front", 0.1, 0.046, 0.012, 0.01, cuffTrimMat, side === "left" ? -0.055 : 0.055, -0.245, 0.145);
  brandPatch.rotation.z = side === "left" ? -0.08 : 0.08;
  group.add(brandPatch);

  var stitchBeadMaterial = new THREE.MeshStandardMaterial({
    color: profile.stitchColor,
    roughness: 0.52,
    metalness: 0.01,
  });
  for (var stitchIndex = 0; stitchIndex < 10; stitchIndex += 1) {
    var stitch = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), stitchBeadMaterial);
    stitch.name = "glove-stitch-bead-" + stitchIndex;
    stitch.position.set(-0.18 + (stitchIndex % 5) * 0.09, stitchIndex < 5 ? 0.205 : -0.185, 0.107);
    stitch.scale.set(1, 0.72, 0.56);
    group.add(stitch);
  }

  var ventMat = new THREE.MeshBasicMaterial({
    color: profile.ventColor,
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
  });
  for (var ventIndex = 0; ventIndex < 10; ventIndex += 1) {
    var vent = new THREE.Mesh(new THREE.CircleGeometry(0.012, 12), ventMat);
    vent.name = "glove-vent-perforation-" + ventIndex;
    vent.position.set(-0.115 + (ventIndex % 5) * 0.057, -0.105 + Math.floor(ventIndex / 5) * 0.058, 0.146);
    group.add(vent);
  }

  return group;
}
