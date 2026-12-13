import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { buildGarments, reshapeBody } from "./athlete-garments.js";

// A skinned footballer built on the Quaternius Universal Base Characters mesh
// (CC0), re-proportioned to an athlete's build and dressed in real garment
// meshes (athlete-garments.js) that share its skeleton. Every frame the
// procedural rig's pose (IK, replays, physics all work on the rig) is copied
// onto the real skeleton bone by bone.

export const ATHLETE_ASSET_BASE = "/tools/goalkeeper-landscape/assets/athletes/";
const MODEL_HEIGHT = 1.81;
const BASE_SKIN = new THREE.Color("#ab7550");

let libraryPromise = null;

export function loadAthleteLibrary(base = ATHLETE_ASSET_BASE) {
  if (libraryPromise) return libraryPromise;
  if (typeof window === "undefined" || typeof document === "undefined") return Promise.reject(new Error("no browser"));
  const loader = new GLTFLoader();
  const load = (file) => new Promise((resolve, reject) => loader.load(base + file, resolve, undefined, reject));
  libraryPromise = Promise.all([
    load("athlete.gltf"),
    load("hair_simpleparted.gltf"),
    load("hair_buzzed.gltf"),
    load("hair_beard.gltf"),
  ]).then(([body, parted, buzzed, beard]) => {
    // One-time re-modelling of the shared body mesh: an athlete's build.
    body.scene.traverse((node) => {
      if (node.isSkinnedMesh && node.material?.name === "MI_Superhero_Male") reshapeBody(node.geometry);
    });
    return { body, hairs: { parted, buzzed, beard } };
  });
  libraryPromise.catch(() => {
    libraryPromise = null;
  });
  return libraryPromise;
}

// ---------------------------------------------------------------------------
// Kit shading. Regions are defined in the character's T-pose bind space; the
// shirt, shorts, boots and gloves are real garment meshes (athlete-garments.js)
// and the body hides what they cover, so cloth never shows skin through it.

const KIT_GLSL = /* glsl */ `
uniform float uLongSleeves;
uniform float uKeeper;
float kitBand(float v, float a, float b) { return smoothstep(a - 0.004, a + 0.004, v) * (1.0 - smoothstep(b - 0.004, b + 0.004, v)); }
float kitArm(vec3 p) { return step(1.33, p.y) * smoothstep(0.2, 0.235, abs(p.x)); }
// Crew neck: meets the base of the neck at the sides and back, dips at the front.
float kitCollarTop(vec3 p) { return 1.545 - 0.05 * smoothstep(-0.01, 0.045, p.z) * (1.0 - smoothstep(0.035, 0.085, abs(p.x))); }
float kitSleeveEnd() { return mix(0.405, 0.685, uLongSleeves); }
// x: shirt, y: shorts, z: socks, w: boots (matches athlete-garments.js)
vec4 kitRegions(vec3 p) {
  float ax = abs(p.x);
  float arm = kitArm(p);
  float torso = 1.0 - arm;
  float shirtTorso = torso * kitBand(p.y, 0.945, kitCollarTop(p));
  float shirtArm = arm * (1.0 - smoothstep(kitSleeveEnd() - 0.004, kitSleeveEnd() + 0.004, ax));
  float shirt = max(shirtTorso, shirtArm);
  float shorts = torso * kitBand(p.y, 0.69, 1.03);
  float socks = torso * kitBand(p.y, 0.125, 0.47);
  float boots = torso * (1.0 - smoothstep(0.124, 0.132, p.y));
  return vec4(shirt, shorts, socks, boots);
}
float kitGloves(vec3 p) { return uKeeper * kitArm(p) * smoothstep(0.676, 0.684, abs(p.x)); }
`;

const KIT_UNIFORM_GLSL = /* glsl */ `
// Bump-mapped normal from a procedural height (derivative based).
vec3 kitBump(vec3 surfPos, vec3 surfNorm, float h, float faceDirection) {
  vec2 dHdxy = vec2(dFdx(h), dFdy(h));
  vec3 sx = dFdx(surfPos);
  vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, surfNorm);
  vec3 r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDirection;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
uniform vec3 uJersey, uJerseyAccent, uJerseyPattern, uShorts, uShortsAccent, uSocks, uSockAccent;
uniform vec3 uBoots, uBootAccent, uSole, uGloveBack, uGlovePalm, uGloveAccent, uSkinTint;
uniform sampler2D uNumber;
`;

function numberTexture(text, color, outline) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 256, 256);
  ctx.font = "900 196px 'Arial Black', 'Helvetica Neue', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.save();
  ctx.translate(128, 136);
  ctx.scale(0.7, 1);
  ctx.lineWidth = 9;
  ctx.strokeStyle = outline;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function skinTintFor(hex) {
  const c = new THREE.Color(hex || "#ab7550");
  return new THREE.Color(
    Math.min(1.7, c.r / BASE_SKIN.r),
    Math.min(1.7, c.g / BASE_SKIN.g),
    Math.min(1.7, c.b / BASE_SKIN.b),
  );
}

function createKitUniforms(kit) {
  const c = (hex) => new THREE.Color(hex);
  return {
    uLongSleeves: { value: kit.sleeves === "long" ? 1 : 0 },
    uKeeper: { value: kit.role === "keeper" ? 1 : 0 },
    uJersey: { value: c(kit.jersey) },
    uJerseyAccent: { value: c(kit.jerseyAccent) },
    uJerseyPattern: { value: c(kit.pattern || kit.jersey) },
    uShorts: { value: c(kit.shorts) },
    uShortsAccent: { value: c(kit.shortsAccent || kit.jerseyAccent) },
    uSocks: { value: c(kit.socks) },
    uSockAccent: { value: c(kit.sockAccent) },
    uBoots: { value: c(kit.boots) },
    uBootAccent: { value: c(kit.bootAccent || "#111317") },
    uSole: { value: c(kit.bootSole || "#f1f1ec") },
    uGloveBack: { value: c(kit.gloves?.back || "#16181d") },
    uGlovePalm: { value: c(kit.gloves?.palm || "#f3f2ea") },
    uGloveAccent: { value: c(kit.gloves?.accent || kit.jersey) },
    uSkinTint: { value: skinTintFor(kit.skin) },
    uNumber: { value: numberTexture(kit.number || "1", kit.numberColor || "#ffffff", kit.numberOutline || "rgba(0,0,0,0.45)") },
  };
}

// The body: skin (tinted per player), socks with shin-pad volume, and soft
// contact shadow where the garments sit; everything under a garment is cut.
function createBodyMaterial(source, uniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    map: source.map,
    normalMap: source.normalMap,
    normalScale: new THREE.Vector2(1, 1),
    roughnessMap: source.roughnessMap,
    roughness: 1,
    metalness: 0,
    sheen: 0.3,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color("#ffb69a"),
  });
  material.userData.kitUniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + KIT_GLSL + "\nvarying vec3 vBindPos;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vBindPos = position;
        {
          vec4 r = kitRegions(position);
          // Socks over shin pads.
          float pad = r.z * smoothstep(0.2, 0.26, position.y) * (1.0 - smoothstep(0.4, 0.45, position.y)) * smoothstep(-0.02, 0.04, normal.z);
          transformed += normal * (r.z * 0.006 + pad * 0.006);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${KIT_GLSL}\n${KIT_UNIFORM_GLSL}\nvarying vec3 vBindPos;\nfloat kitCloth;`)
      .replace(
        "#include <map_fragment>",
        `{
          vec4 r0 = kitRegions(vBindPos);
          if (r0.x + r0.y + r0.w + kitGloves(vBindPos) > 0.5) discard;
        }
        #include <map_fragment>
        {
          vec3 p = vBindPos;
          float ax = abs(p.x);
          vec4 r = kitRegions(p);
          float arm = kitArm(p);
          diffuseColor.rgb *= uSkinTint;
          // Contact shadow below the sleeve hem, the shorts and the collar.
          float ao = 1.0;
          ao -= 0.32 * arm * (1.0 - smoothstep(kitSleeveEnd(), kitSleeveEnd() + 0.05, ax)) * step(kitSleeveEnd() - 0.01, ax);
          ao -= 0.3 * (1.0 - arm) * smoothstep(0.62, 0.69, p.y) * step(p.y, 0.7);
          ao -= 0.25 * (1.0 - arm) * smoothstep(kitCollarTop(p) + 0.04, kitCollarTop(p), p.y) * step(kitCollarTop(p) - 0.01, p.y);
          diffuseColor.rgb *= ao;
          vec3 socks = uSocks * mix(0.8, 1.0, smoothstep(0.13, 0.3, p.y));
          socks = mix(socks, uSockAccent, kitBand(p.y, 0.43, 0.448) + kitBand(p.y, 0.405, 0.414));
          // Ribbed knit.
          socks *= 0.94 + 0.06 * sin(atan(p.z + 0.05, abs(p.x) - 0.115) * 46.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, socks, r.z);
          kitCloth = r.z;
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.85, kitCloth);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, kitCloth * 0.85));`,
      );
  };
  material.customProgramCacheKey = () => "kit-body-v3";
  return material;
}

// The garments: knit fabric with folds where cloth gathers, sublimated shirt
// pattern, numbers, crest, shorts stripe, boots with sole and stripe, and
// latex-palmed keeper gloves.
function createGarmentMaterial(uniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.78,
    metalness: 0,
    sheen: 0.55,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color("#ffffff"),
    side: THREE.DoubleSide,
  });
  material.userData.kitUniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\n" + KIT_GLSL + "\nattribute vec3 aBody;\nattribute vec3 aBodyNormal;\nattribute float aGarment;\nvarying vec3 vBindPos;\nvarying vec3 vBindNormal;\nvarying float vGarment;\nvarying vec3 vShellPos;",
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBindPos = aBody;\nvBindNormal = aBodyNormal;\nvGarment = aGarment;\nvShellPos = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${KIT_GLSL}\n${KIT_UNIFORM_GLSL}\nvarying vec3 vBindPos;\nvarying vec3 vBindNormal;\nvarying float vGarment;\nvarying vec3 vShellPos;\nfloat kitGloss;\nfloat kitHeight;\nfloat kitInside;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          vec3 p = vBindPos;
          vec3 bn = vBindNormal;
          float ax = abs(p.x);
          float arm = kitArm(p);
          float g = floor(vGarment + 0.5);
          // Clean, straight garment edges (the shell extends a ring past them).
          // Trimmed on the garment's own surface so creases underneath never
          // punch holes in the cloth.
          vec3 sp = vShellPos;
          if (g < 0.5) {
            if (arm < 0.5 && (sp.y < 0.95 || p.y > kitCollarTop(p) + 0.004)) discard;
            if (arm >= 0.5 && abs(sp.x) > kitSleeveEnd() + 0.004) discard;
          } else if (g < 1.5) {
            if (sp.y < 0.69 || arm > 0.5) discard;
          } else if (g < 2.5) {
            if (sp.y > 0.132) discard;
          } else if (abs(sp.x) < 0.678) discard;
          vec3 col = vec3(1.0);
          kitGloss = 0.0;
          kitHeight = 0.0;
          // Fine knit (faded out before it can alias).
          float knitScale = fwidth(p.y * 520.0);
          float knit = sin(p.y * 520.0) * sin((p.x + p.z) * 260.0) * (1.0 - smoothstep(0.35, 0.9, knitScale));
          if (g < 0.5) {
            // Shirt.
            float stripe = smoothstep(0.82, 0.9, fract((p.x * 0.6 + p.y) * 22.0));
            col = mix(uJersey, uJerseyPattern, 0.4 * stripe);
            col *= mix(0.9, 1.04, smoothstep(0.95, 1.3, p.y));
            // Thin accent piping down each flank.
            float flank = (1.0 - arm) * (1.0 - smoothstep(0.012, 0.018, abs(p.z + 0.012))) * smoothstep(0.11, 0.125, ax) * kitBand(p.y, 0.95, 1.2);
            col = mix(col, uJerseyAccent, flank * 0.9);
            float collarTop = kitCollarTop(p);
            float nearNeck = 1.0 - smoothstep(0.085, 0.105, length(vec2(p.x, (p.z + 0.02) * 1.15)));
            float collar = (1.0 - arm) * nearNeck * smoothstep(collarTop - 0.016, collarTop - 0.008, p.y);
            col = mix(col, uJerseyAccent, collar);
            float cuff = arm * smoothstep(kitSleeveEnd() - 0.028, kitSleeveEnd() - 0.016, ax);
            col = mix(col, uJerseyAccent, cuff);
            float hem = (1.0 - arm) * (1.0 - smoothstep(0.955, 0.97, p.y));
            col *= 1.0 - 0.12 * hem;
            vec2 nuv = vec2((p.x + 0.15) / 0.3, (p.y - 1.1) / 0.3);
            if (bn.z < -0.25 && nuv.x > 0.0 && nuv.x < 1.0 && nuv.y > 0.0 && nuv.y < 1.0 && arm < 0.5) {
              vec4 n = texture2D(uNumber, vec2(1.0 - nuv.x, nuv.y));
              col = mix(col, n.rgb, n.a);
            }
            vec2 fuv = vec2((p.x + 0.13) / 0.075, (p.y - 1.335) / 0.075);
            if (bn.z > 0.3 && fuv.x > 0.0 && fuv.x < 1.0 && fuv.y > 0.0 && fuv.y < 1.0) {
              vec4 n = texture2D(uNumber, fuv);
              col = mix(col, n.rgb, n.a);
            }
            // Crest: a solid shield on the left chest.
            vec2 cp = vec2(p.x - 0.09, p.y - 1.37);
            float shield = step(abs(cp.x), 0.016 - max(0.0, -cp.y) * 0.45) * step(-0.024, cp.y) * step(cp.y, 0.016) * step(0.3, bn.z);
            col = mix(col, uJerseyAccent, shield);
            // Folds: the untucked shirt gathers above the hem and at the armpits.
            float waist = (1.0 - arm) * smoothstep(1.12, 0.95, p.y);
            float pit = arm * (1.0 - smoothstep(0.22, 0.3, ax));
            kitHeight = waist * 0.0035 * sin(p.x * 70.0 + sin(p.y * 40.0) * 2.0)
              + pit * 0.003 * sin((p.y + p.z) * 90.0)
              + 0.00012 * knit;
          } else if (g < 1.5) {
            // Shorts.
            col = uShorts * mix(0.86, 1.0, smoothstep(0.7, 0.84, p.y));
            col = mix(col, uShortsAccent, smoothstep(0.93, 0.97, abs(bn.x)) * step(p.y, 1.0));
            col = mix(col, uShortsAccent, kitBand(p.y, 0.69, 0.71) * 0.8);
            col *= 1.0 - 0.18 * kitBand(p.y, 1.0, 1.04);
            float legAngle = atan(p.z + 0.046, ax - 0.118);
            kitHeight = 0.003 * smoothstep(0.86, 0.72, p.y) * sin(legAngle * 7.0 + p.y * 18.0) + 0.0001 * knit;
          } else if (g < 2.5) {
            // Boots: glossy upper, contrast stripe, white sole.
            float legX = abs(ax - 0.114);
            col = uBoots;
            col = mix(col, uBootAccent, smoothstep(0.03, 0.038, legX) * kitBand(p.y, 0.03, 0.07));
            col = mix(col, uBootAccent, smoothstep(0.1, 0.12, p.y));
            col = mix(col, uSole, 1.0 - smoothstep(0.012, 0.02, p.y));
            kitGloss = 1.0 - smoothstep(0.1, 0.12, p.y);
          } else {
            // Keeper gloves: latex palm, coloured backhand, wrist strap.
            col = mix(uGloveBack, uGlovePalm, smoothstep(-0.15, -0.45, bn.y));
            col = mix(col, uGloveAccent, kitBand(ax, 0.676, 0.72));
            col = mix(col, uGloveAccent, kitBand(ax, 0.75, 0.765) * step(0.2, bn.y));
            kitHeight = 0.0015 * step(bn.y, -0.2) * sin(p.z * 240.0);
          }
          kitInside = gl_FrontFacing ? 0.0 : 1.0;
          diffuseColor.rgb = col * mix(1.0, 0.45, kitInside);
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.78, 0.3, kitGloss);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        normal = kitBump(-vViewPosition, normal, kitHeight, faceDirection);`,
      );
  };
  material.customProgramCacheKey = () => "kit-garment-v1";
  return material;
}

// ---------------------------------------------------------------------------
// Retargeting: procedural rig joint -> skeleton bone.
// [bone, rig joint, child bone that gives the bind direction, sync position]

const MAP = [
  ["pelvis", "pelvis", null, true],
  ["spine_01", "spine", null, true],
  ["spine_02", "spine", null, false],
  ["spine_03", "chest", null, true],
  ["neck_01", "neck", null, true],
  ["Head", "head", null, true],
  ["clavicle_l", "clavL", null, true],
  ["upperarm_l", "shoulderL", "lowerarm_l", true],
  ["lowerarm_l", "elbowL", "hand_l", true],
  ["hand_l", "wristL", "middle_01_l", true],
  ["clavicle_r", "clavR", null, true],
  ["upperarm_r", "shoulderR", "lowerarm_r", true],
  ["lowerarm_r", "elbowR", "hand_r", true],
  ["hand_r", "wristR", "middle_01_r", true],
  ["thigh_l", "hipL", "calf_l", true],
  ["calf_l", "kneeL", "foot_l", true],
  ["foot_l", "ankleL", null, true],
  ["thigh_r", "hipR", "calf_r", true],
  ["calf_r", "kneeR", "foot_r", true],
  ["foot_r", "ankleR", null, true],
];

const FINGERS = ["index", "middle", "ring", "pinky"];
const DOWN = new THREE.Vector3(0, -1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const tq = new THREE.Quaternion();
const tq2 = new THREE.Quaternion();
const tv = new THREE.Vector3();
const tv2 = new THREE.Vector3();
const tm = new THREE.Matrix4();
const ts = new THREE.Vector3();
const IDENTITY = new THREE.Quaternion();

// Twist part of q about a unit axis (swing-twist decomposition).
function twistAbout(q, axis, out) {
  const d = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  out.set(axis.x * d, axis.y * d, axis.z * d, q.w);
  const len = Math.hypot(out.x, out.y, out.z, out.w);
  if (len < 1e-8) return out.identity();
  out.x /= len;
  out.y /= len;
  out.z /= len;
  out.w /= len;
  return out;
}

function normaliseHairStyle(style) {
  if (style === "short") return "parted";
  if (style === "tall" || style === "long") return "parted";
  if (style === "shaved") return "buzzed";
  return style || "parted";
}

export function createSkinnedVisual(library, options) {
  const kit = options.kit;
  const model = cloneSkinned(library.body.scene);
  model.name = (options.name || "athlete") + "-skinned";
  model.position.set(0, 0, 0);
  model.updateMatrixWorld(true);

  const hairColor = options.hairColor || kit.hair || "#2a1d14";
  const hairMaterial = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.74, side: THREE.DoubleSide });
  let browMaterial = null;
  const bodyMeshes = [];
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.frustumCulled = false;
    const name = node.material?.name || "";
    if (name === "MI_Superhero_Male") bodyMeshes.push(node);
    else if (name === "MI_Hair_1") {
      browMaterial = node.material.clone();
      browMaterial.color.set(hairColor);
      node.material = browMaterial;
      node.castShadow = false;
    } else if (name === "MI_Eyes") {
      node.castShadow = false;
      node.material = node.material.clone();
      node.material.roughness = 0.12;
    }
  });
  const kitUniforms = createKitUniforms(kit);
  const kitMaterial = createBodyMaterial(bodyMeshes[0].material, kitUniforms);
  for (const mesh of bodyMeshes) mesh.material = kitMaterial;
  // Garments: one skinned mesh on the same skeleton as the body.
  const garmentMaterial = createGarmentMaterial(kitUniforms);
  const bodyMesh = bodyMeshes[0];
  const garments = new THREE.SkinnedMesh(
    buildGarments(bodyMesh.geometry, { longSleeves: kit.sleeves === "long", keeper: kit.role === "keeper" }),
    garmentMaterial,
  );
  garments.name = model.name + "-kit";
  garments.castShadow = true;
  garments.receiveShadow = true;
  garments.frustumCulled = false;
  bodyMesh.parent.add(garments);
  garments.bind(bodyMesh.skeleton, bodyMesh.bindMatrix);

  const bone = (name) => model.getObjectByName(name);
  const head = bone("Head");
  const headBindInverse = head.matrixWorld.clone().invert();

  // Hair meshes are authored in bind space; carry them on the head bone.
  const hairMeshes = [];
  let hairState = "";
  function setHair(style, beard) {
    const key = normaliseHairStyle(style);
    const state = key + (beard ? "+beard" : "");
    if (state === hairState) return;
    hairState = state;
    for (const m of hairMeshes) m.parent?.remove(m);
    hairMeshes.length = 0;
    const pieces = key === "none" ? [] : [key];
    if (beard) pieces.push("beard");
    for (const piece of pieces) {
      const source = library.hairs[piece];
      if (!source) continue;
      source.scene.updateMatrixWorld(true);
      source.scene.traverse((node) => {
        if (!node.isMesh) return;
        const material = hairMaterial;
        if (!material.map) {
          material.map = node.material.map;
          material.normalMap = node.material.normalMap;
          material.needsUpdate = true;
        }
        const m = new THREE.Mesh(node.geometry, material);
        m.name = "hair-" + piece;
        m.matrixAutoUpdate = false;
        m.matrix.multiplyMatrices(headBindInverse, node.matrixWorld);
        m.castShadow = true;
        m.frustumCulled = false;
        head.add(m);
        hairMeshes.push(m);
      });
    }
  }
  setHair(options.hairStyle, options.beard);

  // Bind orientation of each mapped bone, and the correction that turns the
  // character's T-pose into the rig's rest pose (arms hanging, palms forward).
  const entries = MAP.map(([name, joint, child, syncPosition]) => {
    const b = bone(name);
    const bindWorld = b.getWorldQuaternion(new THREE.Quaternion());
    const correction = new THREE.Quaternion();
    if (child) {
      const from = b.getWorldPosition(new THREE.Vector3());
      const to = bone(child).getWorldPosition(new THREE.Vector3());
      correction.setFromUnitVectors(to.sub(from).normalize(), DOWN);
      if (name.startsWith("hand_")) {
        const s = name.slice(-1);
        const side = s === "l" ? 1 : -1;
        const fingers = bone("middle_01_" + s).getWorldPosition(new THREE.Vector3()).sub(from).normalize();
        const across = bone("index_01_" + s).getWorldPosition(new THREE.Vector3())
          .sub(bone("pinky_01_" + s).getWorldPosition(new THREE.Vector3()));
        const palm = new THREE.Vector3().crossVectors(fingers, across).multiplyScalar(side).normalize();
        palm.applyQuaternion(correction);
        palm.y = 0;
        if (palm.lengthSq() > 1e-6) {
          palm.normalize();
          correction.premultiply(new THREE.Quaternion().setFromUnitVectors(palm, FORWARD));
        }
      }
    }
    return { bone: b, joint, syncPosition, bindWorld, correction, target: new THREE.Quaternion() };
  });
  const byName = Object.fromEntries(entries.map((e) => [e.bone.name, e]));
  const forearms = ["l", "r"].map((s) => {
    const lower = byName["lowerarm_" + s];
    const hand = byName["hand_" + s];
    const restLower = lower.correction.clone().multiply(lower.bindWorld);
    const restHand = hand.correction.clone().multiply(hand.bindWorld);
    return {
      lower,
      hand,
      restRelInverse: restLower.invert().multiply(restHand).invert(),
      axis: bone("hand_" + s).position.clone().normalize(),
    };
  });

  const fingerBones = [];
  for (const side of ["l", "r"]) {
    for (const f of FINGERS) {
      for (let i = 1; i <= 3; i++) {
        const b = bone(`${f}_0${i}_${side}`);
        if (!b) continue;
        const worldQ = b.getWorldQuaternion(new THREE.Quaternion());
        const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQ.clone().invert()).normalize();
        fingerBones.push({ bone: b, axis, rest: b.quaternion.clone(), sign: side === "l" ? -1 : 1, joint: i });
      }
    }
  }
  let fingerCurl = kit.role === "keeper" ? 0.16 : 0.62;
  function applyFingers() {
    for (const f of fingerBones) {
      tq.setFromAxisAngle(f.axis, f.sign * fingerCurl * (f.joint === 1 ? 0.55 : 1));
      f.bone.quaternion.copy(f.rest).multiply(tq);
    }
  }
  applyFingers();

  const scale = (options.height || MODEL_HEIGHT) / MODEL_HEIGHT;
  model.scale.setScalar(scale);
  model.updateMatrixWorld(true);

  function sync(rig) {
    rig.root.updateMatrixWorld(true);
    // Target world orientation of every mapped bone.
    for (const e of entries) {
      rig.joints[e.joint].getWorldQuaternion(e.target);
      if (e.bone.name === "spine_02") {
        rig.joints.chest.getWorldQuaternion(tq2);
        e.target.slerp(tq2, 0.45);
      }
      e.target.multiply(e.correction).multiply(e.bindWorld);
    }
    // Spread the wrist roll along the forearm so the skin never candy-wraps.
    for (const f of forearms) {
      tq.copy(f.lower.target).invert().multiply(f.hand.target).multiply(f.restRelInverse);
      twistAbout(tq, f.axis, tq2);
      tq.copy(IDENTITY).slerp(tq2, 0.5);
      f.lower.target.multiply(tq);
    }
    for (const e of entries) {
      const parent = e.bone.parent;
      parent.matrixWorld.decompose(tv2, tq, ts);
      e.bone.quaternion.copy(tq.invert().multiply(e.target));
      if (e.syncPosition) {
        rig.joints[e.joint].getWorldPosition(tv);
        tm.copy(parent.matrixWorld).invert();
        e.bone.position.copy(tv.applyMatrix4(tm));
      }
      e.bone.updateMatrix();
      e.bone.matrixWorld.multiplyMatrices(parent.matrixWorld, e.bone.matrix);
    }
    model.updateMatrixWorld(true);
  }

  return {
    model,
    sync,
    setLook(look = {}) {
      const u = kitMaterial.userData.kitUniforms;
      if (look.number) {
        u.uNumber.value?.dispose?.();
        u.uNumber.value = numberTexture(look.number, kit.numberColor || "#ffffff", kit.numberOutline || "rgba(0,0,0,0.45)");
      }
      if (look.skin) u.uSkinTint.value.copy(skinTintFor(look.skin));
      if (look.boots) u.uBoots.value.set(look.boots);
      if (look.hair) {
        hairMaterial.color.set(look.hair);
        browMaterial?.color.set(look.hair);
      }
      if (look.hairStyle || look.beard != null) setHair(look.hairStyle, look.beard);
    },
    setFingerCurl(value) {
      fingerCurl = value;
      applyFingers();
    },
    dispose() {
      kitMaterial.userData.kitUniforms.uNumber.value?.dispose?.();
      kitMaterial.dispose();
      garmentMaterial.dispose();
      hairMaterial.dispose();
      browMaterial?.dispose();
    },
  };
}
