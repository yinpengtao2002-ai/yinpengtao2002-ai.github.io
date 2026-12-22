import * as THREE from "three";

// The arm of the visible character. The base skeleton turns the whole shoulder
// with one bone, which folds the deltoid flat and wrings the sleeve. Between
// torso and hand this puts a chain of helper bones, each taking a share of the
// bend or of the roll, and weights skin and kit to them:
//
//   torso - cap - arm0 - arm1 - upperarm - elbow - lowerarm - fore1 - fore2 - hand
//           half   no    part   full roll  half    no wrist   half    nearly all
//           bend   roll  roll               bend    roll       of the wrist roll
//
// The collar bone moves with the arm as well: it hangs when the arm hangs,
// rises with a raised arm and follows a reach forward. Elbows and hands stay
// exactly where the posing rig has them.

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const ELBOW_X = 0.463;

// Shares of the chain at a point of the T-pose: one share per link,
// the rest belongs to the torso. `bend` is how far the base
// character has already handed the point over from upper arm to forearm.
export function armShares(x, y, bend, out = new Float32Array(8)) {
  const ax = Math.abs(x);
  out.fill(0);
  // Below the joint the hand-over sits further out: that is the armpit.
  const centre = 0.197 + 0.017 * smooth(1.455, 1.385, y);
  const gate = Math.max(smooth(1.3, 1.39, y), smooth(0.218, 0.242, ax));
  const t = Math.min(1, Math.max(0, (ax - centre + 0.055) / 0.11));
  const torso = 1 - gate * smooth(0, 0.56, t);
  const beyond = gate * smooth(0.44, 1, t);
  out[0] = Math.max(0, 1 - torso - beyond);
  const upper = beyond * (1 - smooth(0, 0.62, bend));
  const lower = beyond * smooth(0.38, 1, bend);
  out[4] = beyond - upper - lower;
  const a = smooth(0.245, 0.325, ax), b = smooth(0.325, 0.41, ax);
  out[1] = upper * (1 - a);
  out[2] = upper * (a - b);
  out[3] = upper * b;
  const c = smooth(0.49, 0.58, ax), d = smooth(0.58, 0.67, ax);
  out[5] = lower * (1 - c);
  out[6] = lower * (c - d);
  out[7] = lower * d;
  return out;
}

const boneNames = (s) => [`cap_${s}`, `arm0_${s}`, `arm1_${s}`, `upperarm_${s}`, `elbow_${s}`, `lowerarm_${s}`, `fore1_${s}`, `fore2_${s}`];

// Adds the helper bones to the base character's skeleton, bound in its T-pose.
export function addArmBones(mesh) {
  const { skeleton } = mesh;
  const find = (name) => skeleton.bones.find((b) => b.name === name);
  if (find("cap_l")) return;
  for (const s of ["l", "r"]) {
    const upper = find(`upperarm_${s}`), lower = find(`lowerarm_${s}`), hand = find(`hand_${s}`);
    const at = (b) => b.getWorldPosition(new THREE.Vector3());
    const [S, E, W] = [upper, lower, hand].map(at);
    const places = {
      cap: [upper, S], arm0: [upper, S], arm1: [upper, S.clone().lerp(E, 0.5)],
      elbow: [lower, E], fore1: [lower, E.clone().lerp(W, 0.5)], fore2: [lower, W],
    };
    const parent = find(`clavicle_${s}`).parent;
    for (const [name, [like, place]] of Object.entries(places)) {
      const b = new THREE.Bone();
      b.name = `${name}_${s}`;
      parent.add(b);
      const world = new THREE.Matrix4().compose(place, like.getWorldQuaternion(new THREE.Quaternion()), like.getWorldScale(new THREE.Vector3()));
      b.matrix.copy(parent.matrixWorld).invert().multiply(world);
      b.matrix.decompose(b.position, b.quaternion, b.scale);
      b.updateMatrixWorld(true);
      skeleton.bones.push(b);
      // Same convention as the file's own inverse bind matrices.
      const i = skeleton.bones.indexOf(like);
      const bind = like.matrixWorld.clone().multiply(skeleton.boneInverses[i]);
      skeleton.boneInverses.push(b.matrixWorld.clone().invert().multiply(bind));
    }
  }
  skeleton.init();
}

// Hands the arm part of a skinned geometry (skin or kit) over to the chain.
export function weightArms(geometry, bones) {
  const pos = geometry.attributes.position;
  const index = new Uint16Array(pos.count * 4), weight = new Uint8Array(pos.count * 4);
  const from = geometry.attributes.skinIndex, share = geometry.attributes.skinWeight;
  const id = new Map(bones.map((b, i) => [b.name, i]));
  const link = new Float32Array(8), sum = new Map();
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), y = pos.getY(v), ax = Math.abs(x);
    sum.clear();
    for (let k = 0; k < 4; k++) {
      const w = share.getComponent(v, k);
      if (w > 0) sum.set(from.getComponent(v, k), (sum.get(from.getComponent(v, k)) || 0) + w);
    }
    if (y > 1.28 && y < 1.62 && ax > 0.12) {
      const s = x > 0 ? "l" : "r";
      const upper = sum.get(id.get(`upperarm_${s}`)) || 0, lower = sum.get(id.get(`lowerarm_${s}`)) || 0;
      sum.delete(id.get(`upperarm_${s}`));
      sum.delete(id.get(`lowerarm_${s}`));
      const beyondElbow = ax > ELBOW_X ? 1 : 0;
      armShares(x, y, upper + lower > 1e-4 ? lower / (upper + lower) : beyondElbow, link);
      const chain = link.reduce((a, b) => a + b, 0);
      let rest = 0, trunk = 0;
      const isHand = (i) => /^(hand|thumb|index|middle|ring|pinky)/.test(bones[i].name);
      for (const [i, w] of sum) { rest += w; if (!isHand(i)) trunk += w; }
      const hand = rest - trunk;
      // Hands keep their weights; the torso gets what the arm leaves.
      const torso = 1 - chain;
      for (const [i, w] of [...sum]) sum.set(i, isHand(i) ? w : trunk > 1e-4 ? (w / trunk) * torso * (1 - hand) : 0);
      if (trunk <= 1e-4 && torso > 0) sum.set(id.get(`clavicle_${s}`), torso * (1 - hand));
      boneNames(s).forEach((name, k) => { if (link[k] > 0) sum.set(id.get(name), link[k] * (1 - hand)); });
    }
    const top = [...sum].filter((e) => e[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = top.reduce((a, e) => a + e[1], 0) || 1;
    let left = 255;
    top.forEach(([i, w], k) => {
      const q = Math.round((w / total) * 255);
      index[v * 4 + k] = i;
      weight[v * 4 + k] = q;
      left -= q;
    });
    weight[v * 4] += left;
  }
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(index, 4));
  geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weight, 4, true));
}

// ---------------------------------------------------------------------------

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qc = new THREE.Quaternion(), qa = new THREE.Quaternion(), ql = new THREE.Quaternion();
const swing = new THREE.Quaternion(), full = new THREE.Quaternion(), euler = new THREE.Euler();
const S = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), d = new THREE.Vector3(), t1 = new THREE.Vector3();
const scl = new THREE.Vector3(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();

// Roll of q about the arm's own axis (local -Y), -PI..PI.
const rollOf = (q) => {
  const a = 2 * Math.atan2(q.y, q.w);
  return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a;
};

// How the collar bone answers to the direction of the upper arm, given in the
// chest's frame with +X to the arm's own side.
export function clavicleAnswer(dir, out = { lift: 0, reach: 0 }) {
  const down = Math.max(0, -dir.y), up = Math.max(0, dir.y);
  out.lift = -0.15 * smooth(0.25, 1, down) + 0.16 * smooth(0, 0.9, up);
  out.reach = smooth(0, 1, Math.max(0, dir.z)) - 0.5 * smooth(0, 1, Math.max(0, -dir.z)) + 0.4 * smooth(0, 0.8, Math.max(0, -dir.x));
  return out;
}

export function createArmDriver({ bones, entries }) {
  const arms = [["l", "L", 1], ["r", "R", -1]].map(([s, S2, side]) => {
    const e = (name) => entries[`${name}_${s}`];
    const rest = (entry) => entry.correction.clone().multiply(entry.bindWorld);
    const lateral = new THREE.Vector3(side, 0, 0);
    return {
      s: S2, side, lateral,
      clav: e("clavicle"), upper: e("upperarm"), lower: e("lowerarm"), hand: e("hand"),
      upperRest: rest(e("upperarm")), lowerRest: rest(e("lowerarm")), handRest: rest(e("hand")), clavRest: e("clavicle").bindWorld,
      fromDown: new THREE.Quaternion().setFromUnitVectors(DOWN, lateral),
      cap: bones(`cap_${s}`), arm0: bones(`arm0_${s}`), arm1: bones(`arm1_${s}`),
      elbow: bones(`elbow_${s}`), fore1: bones(`fore1_${s}`), fore2: bones(`fore2_${s}`),
      upperLength: e("lowerarm").bone.position.length(),
    };
  });

  const answer = { lift: 0, reach: 0 };
  let scale = 1;
  const place = (bone, at, q) => {
    m1.compose(at, q, scl.setScalar(scale));
    bone.matrix.copy(m2.copy(bone.parent.matrixWorld).invert()).multiply(m1);
    bone.matrix.decompose(bone.position, bone.quaternion, bone.scale);
    bone.matrixWorld.copy(m1);
  };
  const world = new THREE.Quaternion();

  // Poses both arms; the torso bones must already be in place.
  return function drive(rig, modelScale) {
    scale = modelScale;
    for (const a of arms) {
      const j = rig.joints;
      const clav = j["clav" + a.s], shoulder = j["shoulder" + a.s], elbow = j["elbow" + a.s], wrist = j["wrist" + a.s];
      elbow.getWorldPosition(E);
      wrist.getWorldPosition(W);
      shoulder.getWorldQuaternion(qa);
      elbow.getWorldQuaternion(ql);
      // Collar bone and shoulder point.
      clav.getWorldQuaternion(qc);
      d.set(0, -1, 0).applyQuaternion(shoulder.quaternion);
      d.x *= a.side;
      clavicleAnswer(d, answer);
      qc.multiply(q1.setFromEuler(euler.set(0, -a.side * 0.09 * answer.reach, a.side * answer.lift, "YZX")));
      // The shoulder blade slides round the ribs: forward and in.
      S.copy(shoulder.position);
      S.x -= a.side * 0.034 * modelScale * Math.max(0, answer.reach);
      S.z += 0.026 * modelScale * answer.reach;
      S.applyQuaternion(qc).add(clav.getWorldPosition(t1));
      place(a.clav.bone, t1, world.copy(qc).multiply(a.clavRest));
      // Aim the upper arm from the moved shoulder at the elbow.
      d.subVectors(E, S).normalize();
      t1.set(0, -1, 0).applyQuaternion(qa);
      qa.premultiply(q1.setFromUnitVectors(t1, d));
      // Swing without roll, seen from the collar bone, measured from the T-pose.
      q2.copy(qc).invert();
      d.applyQuaternion(q2);
      swing.setFromUnitVectors(a.lateral, d).multiply(a.fromDown);
      full.copy(q2).multiply(qa);
      const roll = rollOf(q1.copy(swing).invert().multiply(full));
      const rolled = (k) => world.copy(qc).multiply(swing).multiply(q1.setFromAxisAngle(UP, roll * k)).multiply(a.upperRest);
      // Half the bend, out of the T-pose, for the cap of the shoulder.
      q1.setFromUnitVectors(a.lateral, d);
      q2.identity().slerp(q1, 0.5);
      place(a.cap, S, world.copy(qc).multiply(q2).multiply(a.fromDown).multiply(a.upperRest));
      place(a.arm0, S, rolled(0.2));
      place(a.arm1, t1.copy(S).lerp(E, 0.5), rolled(0.6));
      // The last piece is hung from the elbow, so any extra length is spread.
      world.copy(qa).multiply(a.upperRest);
      t1.set(0, 1, 0).applyQuaternion(qa).multiplyScalar(a.upperLength * scale).add(E);
      place(a.upper.bone, t1, world);
      // Elbow: half way between the two bones.
      q2.copy(qa).slerp(ql, 0.5);
      place(a.elbow, E, world.copy(q2).multiply(a.lowerRest));
      place(a.lower.bone, E, world.copy(ql).multiply(a.lowerRest));
      // Wrist roll travels up the forearm.
      wrist.getWorldQuaternion(qa);
      const turn = rollOf(q1.copy(ql).invert().multiply(qa));
      const turned = (k) => world.copy(ql).multiply(q1.setFromAxisAngle(UP, turn * k)).multiply(a.lowerRest);
      place(a.fore1, t1.copy(E).lerp(W, 0.5), turned(0.45));
      place(a.fore2, W, turned(0.9));
      place(a.hand.bone, W, world.copy(qa).multiply(a.handRest));
    }
  };
}
