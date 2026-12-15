import { Quaternion } from "three";
import DATA from "./mocap-clips.js";
import SOCCER from "./soccer-mocap-clips.js";

// Motion-capture loops (Quaternius Universal Animation Library, CC0), baked
// offline into the athlete rig's own joint space: one pelvis orientation plus
// a local rotation for every rig joint, 30 frames per second. They give the
// run-up and the set position real human weight shift, arm swing and torso
// counter-rotation; feet stay on the procedural footprints through IK.
//
// Anderson Rohr soccer clips (kick + save) are baked the same way and live in
// the same registry; sample them with sampleMocapTime (clamped, not looping).

export const MOCAP_JOINTS = DATA.joints;
const COUNT = MOCAP_JOINTS.length;

// Corrections measured from the soccer clips themselves (forward kinematics
// on the rig): which foot really strikes, the frame the boot meets the ball
// (fastest kick-foot sweep at ball height, where it passes the plant foot) and
// the horizontal direction the boot travels at that moment.
const SOCCER_FIXES = {
  "08_Side_Foot_Kick": { foot: "R", keyFrame: 16, swingYaw: 0.02 },
  "09_Power_Kick": { foot: "L", keyFrame: 25, swingYaw: -0.26 },
  "10_Penalty_Kick_01": { foot: "R", keyFrame: 17, swingYaw: -0.38 },
  "11_Penalty_Kick_02": { foot: "R", keyFrame: 16, swingYaw: 0.1 },
};
const NECK = 3;
const HEAD = 4;
const halfQ = new Quaternion();

function packClip(name, clip, soccer = false) {
  const n = clip.frames.length;
  const quats = new Float32Array(n * COUNT * 4);
  const pelvisY = new Float32Array(n);
  clip.frames.forEach((f, i) => {
    quats.set(f.q, i * COUNT * 4);
    pelvisY[i] = f.p[1];
    if (soccer) {
      // The soccer bake wrote the head's rotation onto the neck as well, so
      // the head turned twice as far as the actor's. Split it over both.
      const o = i * COUNT * 4;
      halfQ.set(f.q[HEAD * 4], f.q[HEAD * 4 + 1], f.q[HEAD * 4 + 2], f.q[HEAD * 4 + 3]);
      halfQ.slerp(new Quaternion(), 0.5).normalize();
      quats.set([halfQ.x, halfQ.y, halfQ.z, halfQ.w], o + NECK * 4);
      quats.set([halfQ.x, halfQ.y, halfQ.z, halfQ.w], o + HEAD * 4);
    }
  });
  const fix = SOCCER_FIXES[name] || {};
  const fps = clip.fps || n / clip.duration;
  let meanY = 0;
  for (let i = 0; i < n; i++) meanY += pelvisY[i];
  return {
    name,
    frames: n,
    duration: clip.duration,
    strikes: clip.strikes,
    kind: clip.kind || "loop",
    fps,
    keyFrame: fix.keyFrame ?? clip.keyFrame ?? 0,
    keyTime: fix.keyFrame != null ? fix.keyFrame / fps : clip.keyTime ?? 0,
    foot: fix.foot || clip.foot || null,
    swingYaw: fix.swingYaw ?? 0,
    quats,
    pelvisY,
    meanY: meanY / n,
  };
}

const clips = {};
for (const [name, clip] of Object.entries(DATA.clips)) clips[name] = packClip(name, clip);
for (const [name, clip] of Object.entries(SOCCER.clips)) clips[name] = packClip(name, clip, true);
export const MOCAP_CLIPS = clips;

/** shotType / dive kind → Anderson Rohr clip name */
export const SOCCER_CLIP_MAP = { ...SOCCER.mapping };
export const SOCCER_SOURCE = SOCCER.source;

const qa = new Quaternion();
const qb = new Quaternion();

function readQuat(clip, frame, joint, out) {
  const o = (frame * COUNT + joint) * 4;
  return out.set(clip.quats[o], clip.quats[o + 1], clip.quats[o + 2], clip.quats[o + 3]);
}

function sampleClipFrames(clip, f, out) {
  const i0 = Math.max(0, Math.min(clip.frames - 1, Math.floor(f)));
  const i1 = Math.max(0, Math.min(clip.frames - 1, i0 + 1));
  const u = Math.max(0, Math.min(1, f - Math.floor(f)));
  for (let j = 0; j < COUNT; j++) {
    readQuat(clip, i0, j, qa);
    readQuat(clip, i1, j, qb);
    out.quats[j].copy(qa).slerp(qb, u).normalize();
  }
  out.bob = (clip.pelvisY[i0] * (1 - u) + clip.pelvisY[i1] * u) - clip.meanY;
  return out;
}

// Sample a looping clip at phase 0..1 into `out` ({ quats: Quaternion[], bob }).
export function sampleMocap(name, phase, out = createMocapPose()) {
  const clip = clips[name];
  if (!clip) return out;
  const p = ((phase % 1) + 1) % 1;
  const f = p * clip.frames;
  return sampleClipFrames(clip, f, out);
}

/** Sample a one-shot clip by time in seconds (clamped to the clip). */
export function sampleMocapTime(name, time, out = createMocapPose()) {
  const clip = clips[name];
  if (!clip) return out;
  const f = Math.max(0, Math.min(clip.frames - 1, time * clip.fps));
  return sampleClipFrames(clip, f, out);
}

export function createMocapPose() {
  return { quats: MOCAP_JOINTS.map(() => new Quaternion()), bob: 0 };
}

/** Mirror a sampled pose left↔right (for left-footed kicks / opposite-side dives). */
const MIRROR_PAIRS = [
  [5, 9],   // clavL/R
  [6, 10],  // shoulderL/R
  [7, 11],  // elbowL/R
  [8, 12],  // wristL/R
  [13, 16], // hipL/R
  [14, 17], // kneeL/R
  [15, 18], // ankleL/R
];
export function mirrorMocapPose(pose, out = createMocapPose()) {
  // Mirror through the character's sagittal plane (x -> -x): M R M keeps
  // pitch and negates yaw and roll, i.e. (x, y, z, w) -> (x, -y, -z, w).
  const refl = (q, dst) => dst.set(q.x, -q.y, -q.z, q.w);
  for (let j = 0; j < 5; j++) refl(pose.quats[j], out.quats[j]); // axial joints
  for (const [a, b] of MIRROR_PAIRS) {
    refl(pose.quats[a], out.quats[b]);
    refl(pose.quats[b], out.quats[a]);
  }
  out.bob = pose.bob;
  for (const q of out.quats) q.normalize();
  return out;
}

// Weighted blend of several clip samples: layers = [{ clip, phase, weight }].
const scratch = createMocapPose();
export function blendMocap(layers, out = createMocapPose()) {
  let total = 0;
  for (const layer of layers) {
    if (!(layer.weight > 1e-4)) continue;
    if (total === 0) {
      sampleMocap(layer.clip, layer.phase, out);
      total = layer.weight;
      continue;
    }
    sampleMocap(layer.clip, layer.phase, scratch);
    total += layer.weight;
    const u = layer.weight / total;
    for (let j = 0; j < COUNT; j++) out.quats[j].slerp(scratch.quats[j], u);
    out.bob += (scratch.bob - out.bob) * u;
  }
  return total > 0 ? out : null;
}

// Phase of a run loop such that each footfall of the procedural run lands on
// the clip's own footstrike for that foot: `foot` lands at the start of the
// step, the other foot at the end of it, `u` is progress through the step.
export function runPhase(name, foot, u) {
  const clip = clips[name];
  const a = clip?.strikes?.[foot];
  const b = clip?.strikes?.[foot === "L" ? "R" : "L"];
  if (a == null || b == null) return u * 0.5;
  const span = (((b - a) % 1) + 1) % 1 || 0.5;
  return a + span * u;
}
