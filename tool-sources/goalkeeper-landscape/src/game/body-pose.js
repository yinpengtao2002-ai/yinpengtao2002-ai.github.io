import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { MOCAP_JOINTS } from "./mocap.js";

// Joint-space authoring for whole-body actions (the strike, the dive). A pose
// is written the way a coach would describe it - where the thigh points, how
// far the knee is folded, how the shoulders are turned against the hips - and
// turned into the rig's joint rotations. Limbs then swing on real arcs and
// carry their speed from hip to knee to boot, which hand- and foot-target
// tracks cannot do.
//
// Directions are written as [a, u, f]: `a` towards the action side (the ball
// side of a dive, the kicking side of a strike), `u` up along the body, `f`
// forward. `m` (+1 / -1) says whether the action side is the body's left (+X)
// or right, so every action is written once and mirrored exactly.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

// Monotone cubic (Fritsch-Carlson) through scattered keys: continuous speed,
// no overshoot past a key pose.
function slopes(ts, vs) {
  const n = ts.length;
  const d = new Array(n - 1);
  const m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d[i] = (vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const w1 = 2 * (ts[i + 1] - ts[i]) + (ts[i] - ts[i - 1]);
    const w2 = ts[i + 1] - ts[i] + 2 * (ts[i] - ts[i - 1]);
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  return m;
}

function curve(ts, vs, t) {
  const n = ts.length;
  if (t <= ts[0] || n === 1) return vs[0];
  if (t >= ts[n - 1]) return vs[n - 1];
  let i = 0;
  while (t > ts[i + 1]) i++;
  const m = slopes(ts, vs);
  const h = ts[i + 1] - ts[i];
  const u = (t - ts[i]) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * vs[i + 1] + (u3 - u2) * h * m[i + 1];
}

/** Sample keys [[time, value], ...]; a value is a number or an array of numbers. */
export function keyed(keys, t) {
  const ts = keys.map((k) => k[0]);
  if (typeof keys[0][1] === "number") return curve(ts, keys.map((k) => k[1]), t);
  return keys[0][1].map((_, c) => curve(ts, keys.map((k) => k[1][c]), t));
}

/** Sample a table of named key tracks at once. */
export function sampleTracks(tracks, t) {
  const out = {};
  for (const name of Object.keys(tracks)) out[name] = keyed(tracks[name], t);
  return out;
}

const X = new Vector3();
const Y = new Vector3();
const Z = new Vector3();
const M = new Matrix4();
const E = new Euler();

// Local -Y along `dir`, local +Z leaning towards `hint`.
export function limbQuaternion(dir, hint, out = new Quaternion()) {
  Y.copy(dir).normalize().negate();
  Z.copy(hint).addScaledVector(Y, -hint.dot(Y));
  if (Z.lengthSq() < 1e-8) Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
  if (Z.lengthSq() < 1e-8) Z.set(1, 0, 0).addScaledVector(Y, -Y.x);
  Z.normalize();
  X.crossVectors(Y, Z).normalize();
  return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}

export function eulerQuaternion(x, y, z, out = new Quaternion()) {
  return out.setFromEuler(E.set(x, y, z, "YXZ"));
}

const IDX = Object.fromEntries(MOCAP_JOINTS.map((name, i) => [name, i]));
const tmpQ = new Quaternion();
const chestQ = new Quaternion();
const va = new Vector3();
const vb = new Vector3();

// torso entry [pitch, turn, bend]: pitch + forward, turn + brings the action
// side forward... mirrored so the same numbers work for either side.
function torso(out, joint, v, m) {
  eulerQuaternion(v[0], -m * v[1], -m * v[2], out.quats[IDX[joint]]);
}

function arm(out, side, m, dir, hint, elbow, wrist) {
  const x = side === "L" ? 1 : -1;
  va.set(dir[0] * m, dir[1], dir[2]).normalize();
  vb.set(hint[0] * m, hint[1], hint[2]);
  // The collar bone follows an arm that goes above the shoulder.
  const lift = clamp(va.y, -0.2, 1);
  const clav = out.quats[IDX["clav" + side]];
  eulerQuaternion(0, x * -0.12 * Math.max(0, va.z) * Math.max(0.3, lift), x * 0.42 * Math.max(0, lift), clav);
  tmpQ.copy(clav).invert();
  limbQuaternion(va, vb, out.quats[IDX["shoulder" + side]]).premultiply(tmpQ);
  eulerQuaternion(-elbow, 0, 0, out.quats[IDX["elbow" + side]]);
  // wrist [roll towards the body, flex]
  eulerQuaternion(wrist[1], -x * wrist[0], 0, out.quats[IDX["wrist" + side]]);
}

function leg(out, side, m, dir, front, knee, ankle) {
  const x = side === "L" ? 1 : -1;
  va.set(dir[0] * m, dir[1], dir[2]).normalize();
  vb.set(front[0] * m, front[1], front[2]);
  limbQuaternion(va, vb, out.quats[IDX["hip" + side]]);
  eulerQuaternion(knee, 0, 0, out.quats[IDX["knee" + side]]);
  // ankle [point the toes, turn them out]
  eulerQuaternion(ankle[0], x * ankle[1], 0, out.quats[IDX["ankle" + side]]);
}

/**
 * Fill a mocap-style pose ({ quats, bob }) from authored values.
 * `v`: { spine, chest: [pitch, turn, bend], near/far: arms and legs }.
 * near = the action side. Arms: nearArm, nearElbowTo, nearElbow, nearWrist;
 * legs: nearLeg, nearKneeTo, nearKnee, nearAnkle (and the same for far).
 */
export function authoredPose(v, m, pelvisQuat, out) {
  const near = m > 0 ? "L" : "R";
  const far = m > 0 ? "R" : "L";
  out.bob = 0;
  out.quats[0].copy(pelvisQuat);
  torso(out, "spine", v.spine, m);
  torso(out, "chest", v.chest, m);
  arm(out, near, m, v.nearArm, v.nearElbowTo, v.nearElbow, v.nearWrist || [0, 0]);
  arm(out, far, m, v.farArm, v.farElbowTo, v.farElbow, v.farWrist || [0, 0]);
  leg(out, near, m, v.nearLeg, v.nearKneeTo || [0, 0, 1], v.nearKnee, v.nearAnkle || [0, 0]);
  leg(out, far, m, v.farLeg, v.farKneeTo || [0, 0, 1], v.farKnee, v.farAnkle || [0, 0]);
  return out;
}

const gazeF = new Vector3();
const gazeU = new Vector3();
const gazeQ = new Quaternion();
const ID = new Quaternion();

/** Turn neck and head so the face points along `direction` (world), within what a neck can do. */
export function lookAlong(out, pelvisQuat, direction, upHint, limit = 1.05) {
  chestQ.copy(pelvisQuat).multiply(out.quats[IDX.spine]).multiply(out.quats[IDX.chest]);
  tmpQ.copy(chestQ).invert();
  gazeF.copy(direction).normalize().applyQuaternion(tmpQ);
  gazeU.copy(upHint).applyQuaternion(tmpQ);
  // The crown stays mostly in line with the spine.
  gazeU.multiplyScalar(0.35).add(va.set(0, 1, 0));
  Z.copy(gazeF);
  Y.copy(gazeU).addScaledVector(Z, -gazeU.dot(Z)).normalize();
  X.crossVectors(Y, Z).normalize();
  gazeQ.setFromRotationMatrix(M.makeBasis(X, Y, Z));
  const angle = gazeQ.angleTo(ID);
  if (angle > limit) gazeQ.slerp(ID, 1 - (limit + 0.25 * (1 - Math.exp(-(angle - limit)))) / angle);
  out.quats[IDX.neck].copy(ID).slerp(gazeQ, 0.45);
  out.quats[IDX.head].copy(ID).slerp(gazeQ, 0.55);
  return out;
}
