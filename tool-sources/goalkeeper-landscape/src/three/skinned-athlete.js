import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { reshapeBody } from "./athlete-build.js";
import {
  createSculptedMaterial, createSculptedUniforms, createSkinMaterial, loadSculptedMesh, remapBones,
  setGraphics, setPerson, visibleSkin, withoutHair,
} from "./sculpted-athlete.js";
import { shapedGeometry } from "./athlete-face.js";
import { createHairMaterial, createSkull, cutOf, groom } from "./hair-groom.js";

// A skinned footballer: the Quaternius Universal Base Characters body (CC0)
// for face and skin, dressed in the kit, boots, gloves and hair designed by
// scripts/build-athletes.mjs on the same skeleton. Every frame the procedural
// rig's pose (IK, replays, physics all work on the rig) is copied onto that
// skeleton bone by bone.

export const ATHLETE_ASSET_BASE = "/tools/goalkeeper-landscape/assets/athletes/";
const MODEL_HEIGHT = 1.81;

let libraryPromise = null;

export function loadAthleteLibrary(base = ATHLETE_ASSET_BASE, { lean = false } = {}) {
  if (libraryPromise) return libraryPromise;
  if (typeof window === "undefined" || typeof document === "undefined") return Promise.reject(new Error("no browser"));
  const loader = new GLTFLoader();
  const load = (file) => new Promise((resolve, reject) => loader.load(base + file, resolve, undefined, reject));
  libraryPromise = Promise.all([
    load("athlete.gltf"),
    loadSculptedMesh(base + "player.mesh"),
    loadSculptedMesh(base + "keeper.mesh"),
  ]).then(([body, player, keeper]) => {
    const parts = {};
    body.scene.traverse((node) => {
      if (node.isSkinnedMesh) parts[node.material.name] = node;
    });
    const skin = parts.MI_Superhero_Male;
    reshapeBody(skin.geometry);
    const dress = (mesh) => {
      // A collar turns with the neck, never with the jaw.
      remapBones(mesh.kit, mesh.bones.map((name) => (name === "Head" ? "neck_01" : name)), skin.skeleton);
      return { kit: withoutHair(mesh.kit), skin: visibleSkin(skin.geometry, mesh) };
    };
    const skull = createSkull(skin.geometry);
    const meshes = { player: dress(player), keeper: dress(keeper) };
    // Faces and haircuts are made once per person and kept.
    const people = new Map();
    const person = (look, outfit) => {
      if (people.has(look)) return people.get(look);
      const made = {
        skin: shapedGeometry(outfit.skin, look.face),
        eyes: shapedGeometry(parts.MI_Eyes.geometry, look.face),
        ...groom(skull, { style: look.hairStyle, face: look.face, beard: look.beard, brows: look.brows, band: look.band, seed: look.seed, thin: lean ? 0.35 : 1 }),
      };
      people.set(look, made);
      return made;
    };
    return { body, meshes, person };
  });
  libraryPromise.catch(() => {
    libraryPromise = null;
  });
  return libraryPromise;
}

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

export function createSkinnedVisual(library, options) {
  const kit = options.kit;
  const keeper = kit.role === "keeper";
  const model = cloneSkinned(library.body.scene);
  model.name = (options.name || "athlete") + "-skinned";
  model.position.set(0, 0, 0);
  model.updateMatrixWorld(true);

  const uniforms = createSculptedUniforms(kit);
  const owned = [];
  const own = (material) => {
    owned.push(material);
    return material;
  };
  const outfit = keeper ? library.meshes.keeper : library.meshes.player;
  let bodyMesh = null;
  let eyes = null;
  model.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    node.frustumCulled = false;
    node.receiveShadow = true;
    const name = node.material.name;
    if (name === "MI_Superhero_Male") {
      bodyMesh = node;
      node.castShadow = true;
      node.material = own(createSkinMaterial(node.material, uniforms, { keeper, lean: options.lean }));
    } else if (name === "MI_Hair_1") {
      node.visible = false; // brows are groomed with the rest of the hair
    } else if (name === "MI_Eyes") {
      eyes = node;
      node.material = own(node.material.clone());
      node.material.roughness = 0.1;
    }
  });
  const mesh = new THREE.SkinnedMesh(outfit.kit, own(createSculptedMaterial(uniforms, { keeper, lean: options.lean })));
  mesh.name = model.name + "-kit";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  bodyMesh.parent.add(mesh);
  mesh.bind(bodyMesh.skeleton, bodyMesh.bindMatrix);

  // Hair, beard and headband hang rigidly on the head.
  const headIndex = bodyMesh.skeleton.bones.findIndex((b) => b.name === "Head");
  const onHead = (label, material) => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), own(material));
    m.name = `${model.name}-${label}`;
    m.castShadow = label !== "facial-hair" && options.hairShadow !== false;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.visible = false;
    m.matrixAutoUpdate = false;
    m.matrix.multiplyMatrices(bodyMesh.skeleton.boneInverses[headIndex], bodyMesh.bindMatrix);
    bodyMesh.skeleton.bones[headIndex].add(m);
    return m;
  };
  const hair = onHead("hair", createHairMaterial(uniforms));
  const facial = onHead("facial-hair", createHairMaterial({ ...uniforms, uHair: uniforms.uBrow, uGloss: { value: 0.3 } }, { facial: true }));
  const band = onHead("headband", new THREE.MeshStandardMaterial({ roughness: 0.85 }));

  function become(look) {
    const made = library.person(look, outfit);
    bodyMesh.geometry = made.skin;
    if (eyes) eyes.geometry = made.eyes;
    for (const [m, g] of [[hair, made.hair], [facial, made.facial], [band, made.band]]) {
      m.visible = Boolean(g);
      if (g) m.geometry = g;
    }
    if (look.band) band.material.color.set(look.band.color);
    const cut = cutOf(look.hairStyle);
    uniforms.uGloss.value = cut.gloss ?? 1;
    setPerson(uniforms, look, [...cut.fade, cut.scalp ?? 0.9]);
  }
  become(options.look);

  const bone = (name) => model.getObjectByName(name);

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
  let fingerCurl = kit.role === "keeper" ? 0.24 : 0.62;
  let fists = 0;
  function applyFingers() {
    const curl = fingerCurl + (1.45 - fingerCurl) * fists;
    for (const f of fingerBones) {
      tq.setFromAxisAngle(f.axis, f.sign * curl * (f.joint === 1 ? 0.55 + 0.35 * fists : 1));
      f.bone.quaternion.copy(f.rest).multiply(tq);
    }
  }
  applyFingers();

  const scale = (options.height || MODEL_HEIGHT) / MODEL_HEIGHT;
  model.scale.setScalar(scale);
  model.updateMatrixWorld(true);

  function sync(rig) {
    if (Math.abs((rig.fists || 0) - fists) > 1e-3) {
      fists = rig.fists || 0;
      applyFingers();
    }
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
    setHairShadow(on) {
      hair.castShadow = on;
    },
    setLook(look) {
      if (look.number) setGraphics(uniforms, kit, look.number);
      become(look);
    },
    setFingerCurl(value) {
      fingerCurl = value;
      applyFingers();
    },
    dispose() {
      uniforms.uGraphics.value?.dispose?.();
      for (const material of owned) material.dispose();
    },
  };
}
