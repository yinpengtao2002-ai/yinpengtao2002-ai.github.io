#!/usr/bin/env node
/**
 * Bake Anderson Rohr Soccer mocap (Rokoko Default FBX) into athlete-rig joint space.
 *
 * Usage:
 *   node scripts/bake-soccer-mocap.mjs <Rokoko_Default_dir> src/game/soccer-mocap-clips.js
 *
 * Source: Free mocap pack 05: Soccer by Anderson Rohr (personal & commercial OK).
 * https://andersonrohr.gumroad.com/l/mocap_pack5
 */
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";

const JOINTS = [
  "pelvis", "spine", "chest", "neck", "head",
  "clavL", "shoulderL", "elbowL", "wristL",
  "clavR", "shoulderR", "elbowR", "wristR",
  "hipL", "kneeL", "ankleL",
  "hipR", "kneeR", "ankleR",
];

const BONE = {
  pelvis: "Hips", spine: "Spine2", chest: "Spine4", neck: "Neck", head: "Head",
  clavL: "LeftShoulder", shoulderL: "LeftArm", elbowL: "LeftForeArm", wristL: "LeftHand",
  clavR: "RightShoulder", shoulderR: "RightArm", elbowR: "RightForeArm", wristR: "RightHand",
  hipL: "LeftThigh", kneeL: "LeftShin", ankleL: "LeftFoot",
  hipR: "RightThigh", kneeR: "RightShin", ankleR: "RightFoot",
};

const CHILD = {
  shoulderL: "LeftForeArm", elbowL: "LeftHand", wristL: "LeftFinger3Proximal",
  shoulderR: "RightForeArm", elbowR: "RightHand", wristR: "RightFinger3Proximal",
  hipL: "LeftShin", kneeL: "LeftFoot", hipR: "RightShin", kneeR: "RightFoot",
};

const PARENT = {
  pelvis: null, spine: "pelvis", chest: "spine", neck: "chest", head: "neck",
  clavL: "chest", shoulderL: "clavL", elbowL: "shoulderL", wristL: "elbowL",
  clavR: "chest", shoulderR: "clavR", elbowR: "shoulderR", wristR: "elbowR",
  hipL: "pelvis", kneeL: "hipL", ankleL: "kneeL",
  hipR: "pelvis", kneeR: "hipR", ankleR: "kneeR",
};

const CLIPS = [
  { file: "08_Side_Foot_Kick.fbx", name: "08_Side_Foot_Kick", kind: "kick", foot: "R" },
  { file: "09_Power_Kick.fbx", name: "09_Power_Kick", kind: "kick", foot: "R" },
  { file: "10_Penalty_Kick_01.fbx", name: "10_Penalty_Kick_01", kind: "kick", foot: "R" },
  { file: "11_Penalty_Kick_02.fbx", name: "11_Penalty_Kick_02", kind: "kick", foot: "R" },
  { file: "15_Goalkeeper_Save_01.fbx", name: "15_Goalkeeper_Save_01", kind: "save" },
  { file: "16_Goalkeeper_Save_02.fbx", name: "16_Goalkeeper_Save_02", kind: "save" },
  { file: "17_Goalkeeper_Save_03.fbx", name: "17_Goalkeeper_Save_03", kind: "save" },
];

const srcDir = process.argv[2];
const dst = process.argv[3];
if (!srcDir || !dst) {
  console.error("Usage: node scripts/bake-soccer-mocap.mjs <Rokoko_Default_dir> <out.js>");
  process.exit(1);
}

function qmul(a, b) { return a.clone().multiply(b); }
function qinv(q) { return q.clone().invert(); }
function qnorm(q) { return q.clone().normalize(); }
function q_from_unit(a, b) {
  const A = a.clone().normalize();
  const B = b.clone().normalize();
  const d = A.dot(B);
  if (d < -0.999999) {
    let axis = new THREE.Vector3(1, 0, 0).cross(A);
    if (axis.lengthSq() < 1e-8) axis = new THREE.Vector3(0, 1, 0).cross(A);
    axis.normalize();
    return new THREE.Quaternion(axis.x, axis.y, axis.z, 0);
  }
  const c = new THREE.Vector3().crossVectors(A, B);
  return new THREE.Quaternion(c.x, c.y, c.z, 1 + d).normalize();
}

function collectBones(root) {
  const map = {};
  root.traverse((c) => { if (c.isBone && !map[c.name]) map[c.name] = c; });
  return map;
}

function loadFbx(path) {
  const buf = readFileSync(path);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new FBXLoader().parse(ab, "");
}

function bakeOne(entry) {
  const path = join(srcDir, entry.file);
  const obj = loadFbx(path);
  const anim = obj.animations[0];
  if (!anim) throw new Error("no animation in " + entry.file);
  const bones = collectBones(obj);
  for (const j of JOINTS) {
    if (!bones[BONE[j]]) throw new Error(entry.file + " missing bone " + BONE[j]);
  }

  const mixer = new THREE.AnimationMixer(obj);
  const action = mixer.clipAction(anim);
  action.play();
  mixer.setTime(0);
  obj.updateMatrixWorld(true);

  const B = {};
  const P0 = {};
  const C = {};
  const tmp = new THREE.Vector3();
  for (const j of JOINTS) {
    const b = bones[BONE[j]];
    B[j] = new THREE.Quaternion();
    b.getWorldQuaternion(B[j]);
    P0[j] = new THREE.Vector3();
    b.getWorldPosition(P0[j]);
    C[j] = new THREE.Quaternion();
    if (CHILD[j] && bones[CHILD[j]]) {
      const child = bones[CHILD[j]];
      const from = new THREE.Vector3();
      const to = new THREE.Vector3();
      b.getWorldPosition(from);
      child.getWorldPosition(to);
      const dir = tmp.subVectors(to, from);
      if (dir.lengthSq() > 1e-6) C[j] = q_from_unit(dir, new THREE.Vector3(0, -1, 0));
    }
  }
  const hipHeight = Math.max(1e-3, P0.pelvis.y);

  const fps = 30;
  const nFull = Math.max(2, Math.round(anim.duration * fps));
  const Wq = {};
  const Wp = {};
  for (const j of JOINTS) {
    Wq[j] = new THREE.Quaternion();
    Wp[j] = new THREE.Vector3();
  }

  const rawFrames = [];
  const footY = { L: [], R: [] };
  const handReach = [];

  for (let f = 0; f < nFull; f++) {
    const t = Math.min(anim.duration, f / fps);
    mixer.setTime(t);
    obj.updateMatrixWorld(true);
    for (const j of JOINTS) {
      bones[BONE[j]].getWorldQuaternion(Wq[j]);
      bones[BONE[j]].getWorldPosition(Wp[j]);
    }
    const R = {};
    for (const j of JOINTS) {
      R[j] = qnorm(qmul(qmul(Wq[j], qinv(B[j])), qinv(C[j])));
    }
    const locals = {};
    for (const j of JOINTS) {
      const par = PARENT[j];
      if (!par) locals[j] = R[j].clone();
      else locals[j] = qnorm(qmul(qinv(R[par]), R[j]));
      if (locals[j].w < 0) {
        locals[j].x *= -1; locals[j].y *= -1; locals[j].z *= -1; locals[j].w *= -1;
      }
    }
    const hips = Wp.pelvis;
    const q = [];
    for (const j of JOINTS) {
      const L = locals[j];
      q.push(+L.x.toFixed(4), +L.y.toFixed(4), +L.z.toFixed(4), +L.w.toFixed(4));
    }
    rawFrames.push({
      p: [+(hips.x / hipHeight).toFixed(4), +(hips.y / hipHeight).toFixed(4), +(hips.z / hipHeight).toFixed(4)],
      q,
      footLY: Wp.ankleL.y, footRY: Wp.ankleR.y,
      footLZ: Wp.ankleL.z, footRZ: Wp.ankleR.z,
    });
    footY.L.push(Wp.ankleL.y);
    footY.R.push(Wp.ankleR.y);
    const hx = (Wp.wristL.x + Wp.wristR.x) / 2 - hips.x;
    const hy = (Wp.wristL.y + Wp.wristR.y) / 2 - hips.y;
    const hz = (Wp.wristL.z + Wp.wristR.z) / 2 - hips.z;
    handReach.push(Math.hypot(hx, hy, hz));
  }

  let contactFrame = Math.floor(nFull * 0.55);
  if (entry.kind === "kick") {
    let best = -1;
    const ys = entry.foot === "L" ? footY.L : footY.R;
    const lo = Math.min(...ys);
    for (let i = 2; i < nFull - 2; i++) {
      const y = ys[i];
      const z0 = entry.foot === "L" ? rawFrames[i - 1].footLZ : rawFrames[i - 1].footRZ;
      const z1 = entry.foot === "L" ? rawFrames[i + 1].footLZ : rawFrames[i + 1].footRZ;
      const speed = Math.abs(z1 - z0);
      const nearGround = y < lo + 12;
      const score = speed * (nearGround ? 1.5 : 0.4) + (nearGround ? 5 : 0);
      if (score > best) { best = score; contactFrame = i; }
    }
  } else {
    let best = -1;
    for (let i = 0; i < nFull; i++) {
      if (handReach[i] > best) { best = handReach[i]; contactFrame = i; }
    }
  }

  const pre = entry.kind === "kick" ? Math.round(0.55 * fps) : Math.round(0.35 * fps);
  const post = entry.kind === "kick" ? Math.round(0.85 * fps) : Math.round(0.9 * fps);
  const i0 = Math.max(0, contactFrame - pre);
  const i1 = Math.min(nFull - 1, contactFrame + post);
  const frames = [];
  for (let i = i0; i <= i1; i++) frames.push({ p: rawFrames[i].p, q: rawFrames[i].q });
  const keyLocal = contactFrame - i0;
  const duration = frames.length / fps;

  const strikes = { L: null, R: null };
  for (const s of ["L", "R"]) {
    const ys = (s === "L" ? footY.L : footY.R).slice(i0, i1 + 1);
    const lo = Math.min(...ys);
    const near = ys.map((y) => y < lo + 1.2);
    const cands = [];
    for (let i = 0; i < ys.length; i++) {
      if (near[i] && !near[(i - 1 + ys.length) % ys.length]) cands.push(i);
    }
    strikes[s] = cands.length ? +(cands[0] / ys.length).toFixed(4) : null;
  }

  console.log(entry.name, "full", nFull, "trim", frames.length, "key", keyLocal, "dur", duration.toFixed(3));
  return {
    duration: +duration.toFixed(4),
    fps,
    kind: entry.kind,
    keyFrame: keyLocal,
    keyTime: +(keyLocal / fps).toFixed(4),
    foot: entry.foot || null,
    strikes,
    frames,
  };
}

const clips = {};
for (const entry of CLIPS) clips[entry.name] = bakeOne(entry);

const out = {
  source: "Anderson Rohr Free mocap pack 05: Soccer (https://andersonrohr.gumroad.com/l/mocap_pack5), Rokoko Default FBX retargeted to the goalkeeper-landscape athlete rig; personal and commercial use allowed",
  joints: JOINTS,
  mapping: {
    "side-foot": "08_Side_Foot_Kick",
    drive: "09_Power_Kick",
    power: "09_Power_Kick",
    chip: "10_Penalty_Kick_01",
    // Runtime has no shotType "penalty"; kickClipForShot uses this for hard drives.
    penalty: "11_Penalty_Kick_02",
    dive: "15_Goalkeeper_Save_01",
    "high-dive": "17_Goalkeeper_Save_03",
    "low-dive": "16_Goalkeeper_Save_02",
    jump: "15_Goalkeeper_Save_01",
    block: "15_Goalkeeper_Save_01",
    smother: "16_Goalkeeper_Save_02",
  },
  clips,
};

const header = [
  "// Generated from Anderson Rohr Free mocap pack 05: Soccer (Rokoko Default).",
  "// Personal and commercial use allowed. Do not edit by hand — re-run scripts/bake-soccer-mocap.mjs.",
  "// Clip to kind mapping is in MOCAP_SOCCER_CLIP_DATA.mapping.",
].join("\n") + "\n";

writeFileSync(dst, header + "const MOCAP_SOCCER_CLIP_DATA = " + JSON.stringify(out) + ";\nexport default MOCAP_SOCCER_CLIP_DATA;\n");
console.log("wrote", dst, "clips", Object.keys(clips).length);
