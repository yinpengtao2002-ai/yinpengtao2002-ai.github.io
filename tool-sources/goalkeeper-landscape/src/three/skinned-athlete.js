import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

// A professionally modelled, skinned footballer (Quaternius Universal Base
// Characters, CC0) wearing a kit that is painted and given cloth volume on the
// body mesh itself, so jersey, shorts, socks, boots and gloves deform with the
// skin. Every frame the procedural rig's pose (IK, replays, physics all work on
// the rig) is copied onto the real skeleton bone by bone.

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
    load("hair_long.gltf"),
    load("hair_beard.gltf"),
  ]).then(([body, parted, buzzed, long, beard]) => ({ body, hairs: { parted, buzzed, long, beard } }));
  libraryPromise.catch(() => {
    libraryPromise = null;
  });
  return libraryPromise;
}

// ---------------------------------------------------------------------------
// Kit shader. Regions are defined in the character's T-pose bind space.

const KIT_GLSL = /* glsl */ `
uniform float uLongSleeves;
uniform float uKeeper;
float kitBand(float v, float a, float b) { return smoothstep(a - 0.004, a + 0.004, v) * (1.0 - smoothstep(b - 0.004, b + 0.004, v)); }
float kitArm(vec3 p) { return step(1.33, p.y) * smoothstep(0.2, 0.235, abs(p.x)); }
// Crew neck: meets the base of the neck at the sides and back, dips at the front.
float kitCollarTop(vec3 p) { return 1.545 - 0.05 * smoothstep(-0.01, 0.045, p.z) * (1.0 - smoothstep(0.035, 0.085, abs(p.x))); }
// x: jersey, y: shorts, z: socks, w: boots
vec4 kitRegions(vec3 p) {
  float ax = abs(p.x);
  float arm = kitArm(p);
  float torso = 1.0 - arm;
  float jerseyTorso = torso * kitBand(p.y, 0.965, kitCollarTop(p));
  float sleeveEnd = mix(0.405, 0.685, uLongSleeves);
  float jerseyArm = arm * (1.0 - smoothstep(sleeveEnd - 0.004, sleeveEnd + 0.004, ax));
  float jersey = max(jerseyTorso, jerseyArm);
  float shorts = torso * kitBand(p.y, 0.69, 1.02) * (1.0 - jerseyTorso);
  float socks = torso * kitBand(p.y, 0.125, 0.47);
  float boots = torso * (1.0 - smoothstep(0.121, 0.129, p.y));
  return vec4(jersey, shorts, socks, boots);
}
float kitGloves(vec3 p) { return uKeeper * kitArm(p) * smoothstep(0.676, 0.684, abs(p.x)); }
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

function createKitMaterial(source, kit) {
  const material = new THREE.MeshPhysicalMaterial({
    map: source.map,
    normalMap: source.normalMap,
    normalScale: new THREE.Vector2(1, 1),
    roughnessMap: source.roughnessMap,
    roughness: 1,
    metalness: 0,
    sheen: 0.25,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color("#ffb69a"),
  });
  const c = (hex) => new THREE.Color(hex);
  const uniforms = {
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
  material.userData.kitUniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + KIT_GLSL + "\nvarying vec3 vBindPos;\nvarying vec3 vBindNormal;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vBindPos = position;
        vBindNormal = normal;
        {
          vec4 r = kitRegions(position);
          // Loose cloth: shorts flare towards the hem, the shirt hangs off the chest.
          float hem = r.y * (1.0 - smoothstep(0.69, 0.76, position.y));
          float shirtHang = r.x * (1.0 - kitArm(position)) * smoothstep(1.25, 0.98, position.y);
          float push = r.x * 0.009 + shirtHang * 0.008 + r.y * (0.014 + hem * 0.012) + r.z * 0.006 + r.w * 0.012 + kitGloves(position) * 0.017;
          transformed += normal * push;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        ${KIT_GLSL}
        varying vec3 vBindPos;
        varying vec3 vBindNormal;
        uniform vec3 uJersey, uJerseyAccent, uJerseyPattern, uShorts, uShortsAccent, uSocks, uSockAccent;
        uniform vec3 uBoots, uBootAccent, uSole, uGloveBack, uGlovePalm, uGloveAccent, uSkinTint;
        uniform sampler2D uNumber;
        float kitCloth;
        float kitGloss;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          vec3 p = vBindPos;
          float ax = abs(p.x);
          vec4 r = kitRegions(p);
          float gloves = kitGloves(p);
          float arm = kitArm(p);
          diffuseColor.rgb *= uSkinTint;
          // Jersey: sublimated diagonal pinstripes, side panels, collar, cuffs.
          float stripe = smoothstep(0.82, 0.9, fract((p.x * 0.6 + p.y) * 22.0));
          vec3 jersey = mix(uJersey, uJerseyPattern, 0.45 * stripe);
          jersey *= mix(0.86, 1.04, smoothstep(0.97, 1.3, p.y));
          float sidePanel = (1.0 - arm) * smoothstep(0.93, 0.97, abs(vBindNormal.x)) * kitBand(p.y, 0.99, 1.26);
          jersey = mix(jersey, uJerseyAccent, sidePanel * 0.92);
          float collarTop = kitCollarTop(p);
          float collar = (1.0 - arm) * kitBand(p.y, collarTop - 0.013, collarTop + 0.01);
          jersey = mix(jersey, uJerseyAccent, collar);
          float sleeveEnd = mix(0.405, 0.685, uLongSleeves);
          float cuff = arm * kitBand(ax, sleeveEnd - 0.028, sleeveEnd + 0.01);
          jersey = mix(jersey, uJerseyAccent, cuff);
          // Back number, projected straight onto the back of the shirt.
          vec2 nuv = vec2((p.x + 0.15) / 0.3, (p.y - 1.1) / 0.3);
          if (vBindNormal.z < -0.25 && nuv.x > 0.0 && nuv.x < 1.0 && nuv.y > 0.0 && nuv.y < 1.0 && arm < 0.5) {
            vec4 n = texture2D(uNumber, vec2(1.0 - nuv.x, nuv.y));
            jersey = mix(jersey, n.rgb, n.a);
          }
          // Small front number on the right chest, crest on the left chest.
          vec2 fuv = vec2((p.x + 0.13) / 0.075, (p.y - 1.335) / 0.075);
          if (vBindNormal.z > 0.3 && fuv.x > 0.0 && fuv.x < 1.0 && fuv.y > 0.0 && fuv.y < 1.0) {
            vec4 n = texture2D(uNumber, fuv);
            jersey = mix(jersey, n.rgb, n.a);
          }
          vec2 cp = vec2(p.x - 0.09, p.y - 1.37);
          float crestD = length(cp * vec2(1.0, 0.82));
          float shield = (1.0 - smoothstep(0.017, 0.019, crestD)) * step(0.3, vBindNormal.z);
          jersey = mix(jersey, uJerseyAccent, shield);
          jersey = mix(jersey, uJersey, (1.0 - smoothstep(0.008, 0.01, crestD)) * shield * 0.85);
          // Shorts: side stripe, waistband, hem.
          vec3 shorts = uShorts * mix(0.9, 1.0, smoothstep(0.69, 0.8, p.y));
          shorts = mix(shorts, uShortsAccent, smoothstep(0.163, 0.17, ax) * (1.0 - smoothstep(0.186, 0.193, ax)) * step(p.y, 0.98));
          shorts = mix(shorts, uShortsAccent, kitBand(p.y, 0.69, 0.705) * 0.7);
          // Socks with turnover bands; boots with contrast stripe and sole.
          vec3 socks = uSocks * mix(0.82, 1.0, smoothstep(0.13, 0.3, p.y));
          socks = mix(socks, uSockAccent, kitBand(p.y, 0.43, 0.448) + kitBand(p.y, 0.405, 0.414));
          float legX = abs(ax - 0.114);
          vec3 boots = mix(uBoots, uBootAccent, smoothstep(0.034, 0.042, legX) * kitBand(p.y, 0.028, 0.07));
          boots = mix(boots, uSole, 1.0 - smoothstep(0.014, 0.022, p.y));
          // Goalkeeper gloves: latex palm, coloured backhand, wrist strap.
          vec3 glove = mix(uGloveBack, uGlovePalm, smoothstep(-0.15, -0.45, vBindNormal.y));
          glove = mix(glove, uGloveAccent, kitBand(ax, 0.676, 0.72));
          vec3 col = diffuseColor.rgb;
          col = mix(col, jersey, r.x);
          col = mix(col, shorts, r.y);
          col = mix(col, socks, r.z);
          col = mix(col, boots, r.w);
          col = mix(col, glove, gloves);
          diffuseColor.rgb = col;
          kitCloth = clamp(r.x + r.y + r.z + gloves, 0.0, 1.0);
          kitGloss = r.w;
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.8, kitCloth);
        roughnessFactor = mix(roughnessFactor, 0.34, kitGloss);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, (kitCloth + kitGloss) * 0.8));`,
      );
  };
  material.customProgramCacheKey = () => "kit-athlete-v2";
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
  if (style === "tall") return "long";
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
  const longHairMaterial = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.7, side: THREE.DoubleSide });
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
  const kitMaterial = createKitMaterial(bodyMeshes[0].material, kit);
  for (const mesh of bodyMeshes) mesh.material = kitMaterial;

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
        const material = piece === "long" ? longHairMaterial : hairMaterial;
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
        longHairMaterial.color.set(look.hair);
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
      hairMaterial.dispose();
      longHairMaterial.dispose();
      browMaterial?.dispose();
    },
  };
}
