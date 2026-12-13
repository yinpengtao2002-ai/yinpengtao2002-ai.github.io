import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { buildGarments, reshapeBody, GARMENT } from "./athlete-garments.js";
import { garmentCollisionProfile } from "./athlete-garments.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Measure penetration of limb samples against the *actual* skinned garment
// shell mesh (athlete-garments.js → *-kit), not the ellipsoid proxy alone.
// Used by tests and TASK-08 verification. Loads the Quaternius athlete once.

const MODEL_HEIGHT = 1.81;
const DOWN = new THREE.Vector3(0, -1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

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

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const tmpS = new THREE.Vector3();
const IDENTITY = new THREE.Quaternion();

function twistAbout(q, axis, out) {
  const d = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  out.set(axis.x * d, axis.y * d, axis.z * d, q.w);
  const len = Math.hypot(out.x, out.y, out.z, out.w);
  if (len < 1e-8) return out.identity();
  out.x /= len; out.y /= len; out.z /= len; out.w /= len;
  return out;
}

function patchThreeFileLoader(assetDir) {
  if (globalThis.__gkGarmentLoaderPatched) return;
  globalThis.__gkGarmentLoaderPatched = true;
  globalThis.self = globalThis;
  globalThis.URL = URL;
  const origLoad = THREE.FileLoader.prototype.load;
  THREE.FileLoader.prototype.load = function (url, onLoad, onProgress, onError) {
    try {
      if (typeof url === "string" && (url.startsWith("blob:") || url.startsWith("data:"))) {
        return origLoad.call(this, url, onLoad, onProgress, onError);
      }
      let filePath = url;
      if (typeof url === "string") {
        if (url.includes(".bin") || url.endsWith(".bin")) filePath = path.join(assetDir, path.basename(url.split("?")[0]));
        else if (url.includes(".gltf")) filePath = path.join(assetDir, "athlete.gltf");
        else if (url.match(/\.(jpg|png|jpeg)$/i)) {
          onLoad(new ArrayBuffer(0));
          return;
        } else if (!path.isAbsolute(url)) filePath = path.join(assetDir, url);
      }
      const buf = fs.readFileSync(filePath);
      const responseType = this.responseType;
      queueMicrotask(() => {
        if (responseType === "arraybuffer") onLoad(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
        else onLoad(buf.toString("utf8"));
      });
    } catch (err) {
      if (onError) onError(err); else console.error(err);
    }
  };
  THREE.ImageLoader.prototype.load = function (url, onLoad) {
    const img = { width: 1, height: 1 };
    queueMicrotask(() => onLoad && onLoad(img));
    return img;
  };
}

let libraryPromise = null;

let librarySync = null;

function loadLibrarySync() {
  if (librarySync) return librarySync;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const assetDir = path.join(root, "public/assets/athletes");
  patchThreeFileLoader(assetDir);
  const loader = new GLTFLoader();
  const gltfPath = path.join(assetDir, "athlete.gltf");
  const data = fs.readFileSync(gltfPath, "utf8");
  let parsed = null;
  let err = null;
  loader.parse(
    data,
    assetDir + path.sep,
    (gltf) => {
      gltf.scene.traverse((node) => {
        if (node.isSkinnedMesh && node.material?.name === "MI_Superhero_Male") reshapeBody(node.geometry);
      });
      parsed = gltf;
    },
    (e) => { err = e; },
  );
  if (err) throw err;
  if (!parsed) throw new Error("GLTF parse did not complete synchronously");
  librarySync = { body: parsed };
  libraryPromise = Promise.resolve(librarySync);
  return librarySync;
}

async function loadLibrary() {
  if (libraryPromise) return libraryPromise;
  try {
    libraryPromise = Promise.resolve(loadLibrarySync());
    return libraryPromise;
  } catch (e) {
    // Fallback async path
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const assetDir = path.join(root, "public/assets/athletes");
    patchThreeFileLoader(assetDir);
    const loader = new GLTFLoader();
    libraryPromise = new Promise((resolve, reject) => {
      loader.load(path.join(assetDir, "athlete.gltf"), (gltf) => {
        gltf.scene.traverse((node) => {
          if (node.isSkinnedMesh && node.material?.name === "MI_Superhero_Male") reshapeBody(node.geometry);
        });
        resolve({ body: gltf });
      }, undefined, reject);
    });
    return libraryPromise;
  }
}

function limbPoint(joints, side, spec, s, out) {
  const [a, b, t] = spec;
  if (a === "hand") return out.set(0, -0.09 * s, 0.01 * s).applyMatrix4(joints["wrist" + side].matrixWorld);
  if (a === "toe") return out.set(0, -0.05 * s, 0.15 * s).applyMatrix4(joints["ankle" + side].matrixWorld);
  out.setFromMatrixPosition(joints[a + side].matrixWorld);
  if (b) {
    tmpB.setFromMatrixPosition(joints[b + side].matrixWorld);
    out.lerp(tmpB, t);
  }
  return out;
}

function buildSync(model, kit, height) {
  const bone = (name) => model.getObjectByName(name);
  const bodyMesh = (() => {
    let found = null;
    model.traverse((n) => {
      if (n.isSkinnedMesh && n.material?.name === "MI_Superhero_Male") found = n;
    });
    if (!found) model.traverse((n) => { if (n.isSkinnedMesh && !found) found = n; });
    return found;
  })();
  const garments = new THREE.SkinnedMesh(
    buildGarments(bodyMesh.geometry, { longSleeves: kit.sleeves === "long", keeper: kit.role === "keeper" }),
    new THREE.MeshBasicMaterial(),
  );
  garments.name = "measure-kit";
  bodyMesh.parent.add(garments);
  garments.bind(bodyMesh.skeleton, bodyMesh.bindMatrix);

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

  const scale = (height || MODEL_HEIGHT) / MODEL_HEIGHT;
  model.scale.setScalar(scale);
  model.updateMatrixWorld(true);

  function sync(rig) {
    rig.root.updateMatrixWorld(true);
    for (const e of entries) {
      rig.joints[e.joint].getWorldQuaternion(e.target);
      if (e.bone.name === "spine_02") {
        rig.joints.chest.getWorldQuaternion(tmpQ2);
        e.target.slerp(tmpQ2, 0.45);
      }
      e.target.multiply(e.correction).multiply(e.bindWorld);
    }
    for (const f of forearms) {
      tmpQ.copy(f.lower.target).invert().multiply(f.hand.target).multiply(f.restRelInverse);
      twistAbout(tmpQ, f.axis, tmpQ2);
      tmpQ.copy(IDENTITY).slerp(tmpQ2, 0.5);
      f.lower.target.multiply(tmpQ);
    }
    for (const e of entries) {
      const parent = e.bone.parent;
      parent.matrixWorld.decompose(tmpV2, tmpQ, tmpS);
      e.bone.quaternion.copy(tmpQ.invert().multiply(e.target)).normalize();
      if (e.syncPosition) {
        rig.joints[e.joint].getWorldPosition(tmpV);
        tmpM.copy(parent.matrixWorld).invert();
        e.bone.position.copy(tmpV.applyMatrix4(tmpM));
      }
      e.bone.updateMatrix();
      e.bone.matrixWorld.multiplyMatrices(parent.matrixWorld, e.bone.matrix);
    }
    model.updateMatrixWorld(true);
    bodyMesh.skeleton.update();
  }

  return { model, garments, bodyMesh, sync };
}

const sessions = new WeakMap();

async function sessionFor(athlete) {
  let s = sessions.get(athlete);
  if (s) return s;
  const library = await loadLibrary();
  const model = cloneSkinned(library.body.scene);
  model.name = "shell-measure";
  model.position.set(0, 0, 0);
  model.updateMatrixWorld(true);
  s = buildSync(model, athlete.kit, athlete.lengths.height);
  sessions.set(athlete, s);
  return s;
}

/** Skin garment vertices to world space. Returns { positions: Float32Array(n*3), normals: Float32Array(n*3), garment: Float32Array(n) }. */
function skinGarmentWorld(garments) {
  const geo = garments.geometry;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const gAttr = geo.attributes.aGarment;
  const skinIndex = geo.attributes.skinIndex;
  const skinWeight = geo.attributes.skinWeight;
  const skeleton = garments.skeleton;
  const bindMatrix = garments.bindMatrix;
  const bindMatrixInverse = garments.bindMatrixInverse || garments.bindMatrix.clone().invert();
  skeleton.update();
  const boneMats = skeleton.boneMatrices; // Float32Array 16 * bones
  const n = pos.count;
  const outP = new Float32Array(n * 3);
  const outN = new Float32Array(n * 3);
  const outG = new Float32Array(n);
  const bp = new THREE.Vector3();
  const bn = new THREE.Vector3();
  const skinned = new THREE.Vector3();
  const skinnedN = new THREE.Vector3();
  const boneMat = new THREE.Matrix4();
  const bindPos = new THREE.Vector3();
  const bindNor = new THREE.Vector3();

  for (let i = 0; i < n; i++) {
    bindPos.fromBufferAttribute(pos, i);
    bindNor.fromBufferAttribute(nor, i);
    bindPos.applyMatrix4(bindMatrixInverse);
    // normal: use inverse-transpose approx via bindMatrixInverse upper 3x3
    bindNor.transformDirection(bindMatrixInverse);
    skinned.set(0, 0, 0);
    skinnedN.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const bi = skinIndex.getComponent(i, k);
      const w = skinWeight.getComponent(i, k);
      if (w === 0) continue;
      boneMat.fromArray(boneMats, bi * 16);
      bp.copy(bindPos).applyMatrix4(boneMat).multiplyScalar(w);
      skinned.add(bp);
      bn.copy(bindNor).transformDirection(boneMat).multiplyScalar(w);
      skinnedN.add(bn);
    }
    skinned.applyMatrix4(bindMatrix);
    // garments.matrixWorld
    skinned.applyMatrix4(garments.matrixWorld);
    skinnedN.transformDirection(garments.matrixWorld).normalize();
    outP[i * 3] = skinned.x; outP[i * 3 + 1] = skinned.y; outP[i * 3 + 2] = skinned.z;
    outN[i * 3] = skinnedN.x; outN[i * 3 + 1] = skinnedN.y; outN[i * 3 + 2] = skinnedN.z;
    outG[i] = gAttr.getX(i);
  }
  const idxAttr = geo.index;
  let indices = null;
  if (idxAttr) {
    indices = new Uint32Array(idxAttr.count);
    for (let i = 0; i < idxAttr.count; i++) indices[i] = idxAttr.getX(i);
  } else {
    indices = new Uint32Array(n * 3);
    for (let i = 0; i < n; i++) indices[i] = i;
  }
  return { positions: outP, normals: outN, garment: outG, count: n, indices };

}

/**
 * Deepest penetration (metres) of limb samples into opposing garment shells.
 * Positive = penetrating past the shell outer surface along -normal.
 */
export function measureGarmentShellPenetrationSync(athlete) {
  if (!libraryPromise) {
    throw new Error("call ensureGarmentShellLibrary() once before sync measure");
  }
  // sessionFor is async only for first library load; use cached library
  let s = sessions.get(athlete);
  if (!s) {
    throw new Error("call prepareGarmentShellSession(athlete) after ensureGarmentShellLibrary");
  }
  return measureGarmentShellPenetrationWithSession(athlete, s);
}

function measureGarmentShellPenetrationWithSession(athlete, session) {
  session.sync(athlete);
  const shell = skinGarmentWorld(session.garments);
  const profile = garmentCollisionProfile({
    longSleeves: athlete.kit.sleeves === "long",
    keeper: athlete.kit.role === "keeper",
  });
  const s = athlete.lengths.scale;
  const { joints } = athlete;

  const shirtIdx = [];
  const shortsIdx = [];
  const bootIdx = [];
  const gloveIdx = [];
  for (let i = 0; i < shell.count; i++) {
    const id = Math.round(shell.garment[i]);
    if (id === GARMENT.shirt) shirtIdx.push(i);
    else if (id === GARMENT.shorts) shortsIdx.push(i);
    else if (id === GARMENT.boots) bootIdx.push(i);
    else if (id === GARMENT.gloves) gloveIdx.push(i);
  }
  const torsoIdx = shirtIdx.concat(shortsIdx);
  // Arm-vs-shirt uses the torso panel only. Sleeve verts form an open tunnel;
  // scoring them as the opposing surface hides chest penetration or false-flags
  // an arm that is legitimately in the sleeve. Torso panel = shirt verts whose
  // |x - chest.x| stays within ~chest half-width (scaled).
  const torsoShirtIdx = [];
  {
    const chest = joints.chest.getWorldPosition(tmpA);
    const pelvis = joints.pelvis.getWorldPosition(tmpB);
    const torsoHalf = 0.18 * s;
    for (const i of shirtIdx) {
      const x = shell.positions[i * 3];
      const y = shell.positions[i * 3 + 1];
      const ax = Math.abs(x - chest.x);
      if (ax > torsoHalf * 1.4 && y > pelvis.y + 0.1 * s) continue;
      torsoShirtIdx.push(i);
    }
  }

  // Only verts within SEARCH of the sample count. Distant nearest-vertex
  // hits (e.g. knee vs shirt hem) give bogus signed distances on open shells.
  const torsoCenter = tmpV.copy(joints.chest.getWorldPosition(tmpA))
    .add(joints.pelvis.getWorldPosition(tmpB)).multiplyScalar(0.5);

  // Cloth/mesh band past the outer surface before a sample counts as inside.
  const CLOTH_EPS = 0.005;

  /**
   * Radial shell test from torso centre through the sample.
   * Decision: cast from torsoCenter toward sample; find the outermost torso
   * shirt/shorts triangle hit along that ray (star-convex approx).
   *   sampleRadius = |sample - center|
   *   surfaceRadius = |hit - center|
   *   signedClearance = sampleRadius - surfaceRadius
   *     > 0 → sample outside the outer surface along this ray
   *     < 0 → sample inside the garment (past the outer surface)
   * Inside decision (limb / garment OUTER surface vs opposing garment outer
   * surface): along the radial ray the limb garment extends inward to
   * sampleR - radius (flesh + shirt/shorts/boot/glove thickness from
   * garmentCollisionProfile). Depth past the opposing outer surface:
   *   depth = max(0, radius - signedClearance - CLOTH_EPS)
   * Do not ignore radius. Bone-centre-only measures under-report.
   * max-signed-among-near under-reports a limb already inside; nearest-vertex
   * over-flags an arm held beside the ribs. Radial first-hit does neither.
   */
  function radialShellPenetration(p, triIndices, radius) {
    const cx = torsoCenter.x, cy = torsoCenter.y, cz = torsoCenter.z;
    const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
    const sampleR = Math.hypot(dx, dy, dz);
    if (sampleR < 1e-6) return radius;
    const inv = 1 / sampleR;
    const dirx = dx * inv, diry = dy * inv, dirz = dz * inv;
    let surfaceR = Infinity;
    let hit = false;
    const pos = shell.positions;
    const idx = shell.indices;
    // Walk triangles; keep only those whose verts are in triIndices set
    // Build a set for membership
    // (triIndices is a list of vertex indices belonging to the opposing shell)
    const allow = radialAllow;
    allow.clear();
    for (const vi of triIndices) allow.add(vi);

    for (let t = 0; t < idx.length; t += 3) {
      const i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
      if (!allow.has(i0) || !allow.has(i1) || !allow.has(i2)) continue;
      // Möller–Trumbore ray-triangle (origin=center, dir)
      const ax = pos[i0 * 3], ay = pos[i0 * 3 + 1], az = pos[i0 * 3 + 2];
      const e1x = pos[i1 * 3] - ax, e1y = pos[i1 * 3 + 1] - ay, e1z = pos[i1 * 3 + 2] - az;
      const e2x = pos[i2 * 3] - ax, e2y = pos[i2 * 3 + 1] - ay, e2z = pos[i2 * 3 + 2] - az;
      const hx = diry * e2z - dirz * e2y;
      const hy = dirz * e2x - dirx * e2z;
      const hz = dirx * e2y - diry * e2x;
      const a = e1x * hx + e1y * hy + e1z * hz;
      if (a > -1e-8 && a < 1e-8) continue;
      const f = 1 / a;
      const s2x = cx - ax, s2y = cy - ay, s2z = cz - az;
      const u = f * (s2x * hx + s2y * hy + s2z * hz);
      if (u < 0 || u > 1) continue;
      const qx = s2y * e1z - s2z * e1y;
      const qy = s2z * e1x - s2x * e1z;
      const qz = s2x * e1y - s2y * e1x;
      const v = f * (dirx * qx + diry * qy + dirz * qz);
      if (v < 0 || u + v > 1) continue;
      const tHit = f * (e2x * qx + e2y * qy + e2z * qz);
      if (tHit < 1e-5) continue;
      // First hit outward from the torso centre = outer surface.
      if (tHit < surfaceR) { surfaceR = tHit; hit = true; }
    }
    if (!hit) return 0;
    const signedClearance = sampleR - surfaceR;
    // Limb/garment outer surface vs opposing shell: positive when the inward
    // face of the limb capsule (sampleR - radius) has crossed past surfaceR.
    const pen = radius - signedClearance - CLOTH_EPS;
    return pen > 0 ? pen : 0;
  }
  const radialAllow = new Set();

  // Sample radii = flesh + local garment shell from garmentCollisionProfile
  // (keeper shirt/sleeve/glove and shorts/boot thickness). Do not substitute a
  // thin SKIN radius — that only flags bone centres past the shell.
  const FLESH_ARM = profile.armPoints;
  const FLESH_LEG = profile.legPoints;

  let deepest = 0;
  const detail = { armL: 0, armR: 0, legL: 0, legR: 0 };

  for (const side of ["L", "R"]) {
    for (const spec of FLESH_ARM) {
      limbPoint(joints, side, spec, s, tmpP);
      const r = spec[3] * s;
      const d = radialShellPenetration(tmpP, torsoShirtIdx.length ? torsoShirtIdx : shirtIdx, r);
      if (d > detail["arm" + side]) detail["arm" + side] = d;
      if (d > deepest) deepest = d;
    }
    for (const spec of FLESH_LEG) {
      limbPoint(joints, side, spec, s, tmpP);
      const r = spec[3] * s;
      const d = radialShellPenetration(tmpP, shortsIdx, r);
      if (d > detail["leg" + side]) detail["leg" + side] = d;
      if (d > deepest) deepest = d;
    }
  }

  // Glove verts overlap the long-sleeve cuff by construction in athlete-garments.js
  // (gloveStart ≈ sleeveEnd). Hand-through-chest is caught by wrist/hand flesh
  // samples against the shirt shell instead.

  // Boot shell verts must stay outside the shorts outer surface.
  for (const i of bootIdx) {
    tmpP.set(shell.positions[i * 3], shell.positions[i * 3 + 1], shell.positions[i * 3 + 2]);
    const d = radialShellPenetration(tmpP, shortsIdx, 0);
    const pelvisX = joints.pelvis.getWorldPosition(tmpA).x;
    const side = tmpP.x >= pelvisX ? "L" : "R";
    if (d > detail["leg" + side]) detail["leg" + side] = d;
    if (d > deepest) deepest = d;
  }

  return { depth: deepest, detail, shellVertexCount: shell.count, torsoSamples: torsoIdx.length, shirtSamples: shirtIdx.length, shortsSamples: shortsIdx.length };
}

export async function measureGarmentShellPenetration(athlete) {
  await ensureGarmentShellLibrary();
  await prepareGarmentShellSession(athlete);
  return measureGarmentShellPenetrationSync(athlete);
}

export async function measureGarmentShellPenetrationDetail(athlete) {
  return measureGarmentShellPenetration(athlete);
}

export async function ensureGarmentShellLibrary() {
  await loadLibrary();
}

export async function prepareGarmentShellSession(athlete) {
  await sessionFor(athlete);
}

export function prepareGarmentShellSessionSync(athlete) {
  let s = sessions.get(athlete);
  if (s) return s;
  const library = loadLibrarySync();
  const model = cloneSkinned(library.body.scene);
  model.name = "shell-measure";
  model.position.set(0, 0, 0);
  model.updateMatrixWorld(true);
  s = buildSync(model, athlete.kit, athlete.lengths.height);
  sessions.set(athlete, s);
  return s;
}

export function ensureGarmentShellLibrarySync() {
  loadLibrarySync();
}
