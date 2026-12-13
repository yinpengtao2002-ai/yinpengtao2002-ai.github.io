import * as THREE from "three";

// Keeps the limbs of a posed athlete out of his own body. Authored poses, IK
// and captured motion are all built for a slimmer skeleton than the skinned
// footballer, so after every pose the arms are checked against the torso,
// head and thighs and each leg against the other leg; a penetrating limb is
// swung out at the shoulder or hip just far enough to clear the surface.
// Sizes are the skinned character's at 1.81 m (kit included) and scale with
// the athlete.

const TORSO = [
  // joint, centre (joint-local), half extents (x lateral, y along, z depth),
  // measured from the character mesh (hips, waist, ribcage) plus the kit.
  // Slimmed athlete build; the loose shirt hangs ~3-4 cm off the waist.
  ["pelvis", [0, 0.0, 0.035], [0.17, 0.12, 0.125]],
  ["spine", [0, 0.1, 0.015], [0.16, 0.11, 0.13]],
  ["chest", [0, 0.08, -0.02], [0.165, 0.13, 0.135]],
];
const HEAD = ["head", [0, 0.1, 0.025], 0.115];

const ARM_POINTS = [
  // [joint a, joint b, t along a->b (or hand offset), radius, swing elbow only]
  ["elbow", null, 0, 0.055],
  ["elbow", "wrist", 0.5, 0.048],
  ["wrist", null, 0, 0.045],
  ["hand", null, 0, 0.05],
];
const LEG_POINTS = [
  ["knee", null, 0, 0.065],
  ["knee", "ankle", 0.5, 0.062],
  ["ankle", null, 0, 0.05],
  ["toe", null, 0, 0.048],
];

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpQ = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const pivot = new THREE.Vector3();
const moved = new THREE.Vector3();
const push = new THREE.Vector3();
const inv = new THREE.Matrix4();
const rot = new THREE.Quaternion();
const worldQ = new THREE.Quaternion();
const parentQ = new THREE.Quaternion();
const dirA = new THREE.Vector3();
const dirB = new THREE.Vector3();

function worldPos(node, out) {
  return out.setFromMatrixPosition(node.matrixWorld);
}

function limbPoint(joints, side, spec, s, out) {
  const [a, b, t] = spec;
  if (a === "hand") {
    // Middle of the hand: 9 cm down the wrist's local -Y.
    return out.set(0, -0.09 * s, 0.01 * s).applyMatrix4(joints["wrist" + side].matrixWorld);
  }
  if (a === "toe") return out.set(0, -0.05 * s, 0.15 * s).applyMatrix4(joints["ankle" + side].matrixWorld);
  worldPos(joints[a + side], out);
  if (b) {
    worldPos(joints[b + side], tmpB);
    out.lerp(tmpB, t);
  }
  return out;
}

// Push needed to move a sphere (p, r) out of an ellipsoid on `joint`.
function ellipsoidPush(joint, centre, half, s, p, r, out) {
  inv.copy(joint.matrixWorld).invert();
  tmpQ.copy(p).applyMatrix4(inv);
  tmpQ.x -= centre[0] * s;
  tmpQ.y -= centre[1] * s;
  tmpQ.z -= centre[2] * s;
  const ax = half[0] * s + r;
  const ay = half[1] * s + r;
  const az = half[2] * s + r;
  const d = Math.sqrt((tmpQ.x / ax) ** 2 + (tmpQ.y / ay) ** 2 + (tmpQ.z / az) ** 2);
  if (d >= 1) return 0;
  if (d < 1e-4) tmpQ.set(0, 0, az * 0.5);
  // Scale out to the surface along the ray from the centre.
  const k = 1 / Math.max(d, 1e-4);
  out.set(tmpQ.x * (k - 1), tmpQ.y * (k - 1), tmpQ.z * (k - 1));
  joint.getWorldQuaternion(worldQ);
  out.applyQuaternion(worldQ);
  return out.length();
}

// Push needed to move sphere (p, r) out of capsule a-b of radius rc.
function capsulePush(a, b, rc, p, r, fallback, out) {
  tmpA.subVectors(b, a);
  const len2 = tmpA.lengthSq();
  const t = len2 > 1e-8 ? Math.max(0, Math.min(1, tmpP.subVectors(p, a).dot(tmpA) / len2)) : 0;
  tmpC.copy(a).addScaledVector(tmpA, t);
  out.subVectors(p, tmpC);
  const d = out.length();
  const min = rc + r;
  if (d >= min) return 0;
  if (d < 1e-5) out.copy(fallback);
  else out.multiplyScalar(1 / d);
  out.multiplyScalar(min - d);
  return min - d;
}

function rotateLimb(joint, pivotPos, point, delta) {
  dirA.subVectors(point, pivotPos);
  dirB.copy(dirA).add(delta);
  if (dirA.lengthSq() < 1e-8 || dirB.lengthSq() < 1e-8) return;
  rot.setFromUnitVectors(dirA.normalize(), dirB.normalize());
  joint.getWorldQuaternion(worldQ);
  worldQ.premultiply(rot);
  joint.parent.getWorldQuaternion(parentQ);
  joint.quaternion.copy(parentQ.invert().multiply(worldQ));
  joint.updateMatrixWorld(true);
}

const thighA = new THREE.Vector3();
const thighB = new THREE.Vector3();
const shinB = new THREE.Vector3();
const toeB = new THREE.Vector3();
const lateral = new THREE.Vector3();

function consider(d, point, delta, state) {
  if (d > state.depth) {
    state.depth = d;
    state.point.copy(point);
    state.push.copy(delta);
    state.hand = state.current;
    state.head = state.currentHead;
  }
}

const armState = { depth: 0, point: new THREE.Vector3(), push: new THREE.Vector3() };
const legState = { depth: 0, point: new THREE.Vector3(), push: new THREE.Vector3() };

// Deepest penetration of one arm into the torso, head or thighs.
function worstArm(athlete, side, state) {
  const { joints, lengths } = athlete;
  const s = lengths.scale;
  state.depth = 0;
  lateral.set(side === "L" ? 1 : -1, 0, 0).transformDirection(joints.pelvis.matrixWorld);
  for (const spec of ARM_POINTS) {
    limbPoint(joints, side, spec, s, tmpP);
    state.current = spec[0] === "wrist" || spec[0] === "hand";
    state.currentHead = false;
    const r = spec[3] * s;
    for (const [name, centre, half] of TORSO) {
      consider(ellipsoidPush(joints[name], centre, half, s, tmpP, r, push), tmpP, push, state);
    }
    if (spec[0] === "elbow") {
      const [hn, hc, hr] = HEAD;
      state.currentHead = true;
      consider(ellipsoidPush(joints[hn], hc, [hr, hr * 1.1, hr], s, tmpP, r, push), tmpP, push, state);
      state.currentHead = false;
    }
    for (const leg of ["L", "R"]) {
      worldPos(joints["hip" + leg], thighA);
      worldPos(joints["knee" + leg], thighB);
      consider(capsulePush(thighA, thighB, 0.095 * s, tmpP, r, lateral, push), tmpP, push, state);
    }
  }
  return state.depth;
}

// Deepest penetration of one leg into the other leg.
function worstLeg(athlete, side, state) {
  const { joints, lengths } = athlete;
  const s = lengths.scale;
  const other = side === "L" ? "R" : "L";
  state.depth = 0;
  worldPos(joints["hip" + other], thighA);
  worldPos(joints["knee" + other], thighB);
  worldPos(joints["ankle" + other], shinB);
  toeB.set(0, -0.05 * s, 0.15 * s).applyMatrix4(joints["ankle" + other].matrixWorld);
  lateral.set(side === "L" ? 1 : -1, 0, 0).transformDirection(joints.pelvis.matrixWorld);
  for (const spec of LEG_POINTS) {
    limbPoint(joints, side, spec, s, tmpP);
    const r = spec[3] * s;
    consider(capsulePush(thighA, thighB, 0.098 * s, tmpP, r, lateral, push), tmpP, push, state);
    consider(capsulePush(thighB, shinB, 0.065 * s, tmpP, r, lateral, push), tmpP, push, state);
    consider(capsulePush(shinB, toeB, 0.05 * s, tmpP, r, lateral, push), tmpP, push, state);
  }
  return state.depth;
}

const axis = new THREE.Vector3();
const wristQ = new THREE.Quaternion();
const wristPos = new THREE.Vector3();

// Swing the elbow round the shoulder-wrist line: the hand stays exactly where
// it is (a keeper's glove on the ball) while the elbow clears the body.
function swingElbow(athlete, side, point, delta) {
  const { joints } = athlete;
  const shoulder = joints["shoulder" + side];
  const wrist = joints["wrist" + side];
  worldPos(shoulder, pivot);
  worldPos(wrist, wristPos);
  axis.subVectors(wristPos, pivot);
  if (axis.lengthSq() < 1e-6) return;
  axis.normalize();
  dirA.subVectors(point, pivot);
  dirA.addScaledVector(axis, -dirA.dot(axis));
  const radius = dirA.length();
  if (radius < 0.02) return;
  dirB.copy(delta).addScaledVector(axis, -delta.dot(axis));
  // Signed angle about the axis that moves the point along the push.
  const along = dirB.dot(tmpC.crossVectors(axis, dirA).normalize());
  const angle = Math.max(-0.6, Math.min(0.6, along / radius));
  if (Math.abs(angle) < 1e-4) return;
  wrist.getWorldQuaternion(wristQ);
  rot.setFromAxisAngle(axis, angle);
  shoulder.getWorldQuaternion(worldQ);
  worldQ.premultiply(rot);
  shoulder.parent.getWorldQuaternion(parentQ);
  shoulder.quaternion.copy(parentQ.invert().multiply(worldQ));
  shoulder.updateMatrixWorld(true);
  // Keep the hand's own orientation.
  wrist.parent.getWorldQuaternion(parentQ);
  wrist.quaternion.copy(parentQ.invert().multiply(wristQ));
  wrist.updateMatrixWorld(true);
}

const headPos = new THREE.Vector3();
function duckHead(athlete, push) {
  const { joints } = athlete;
  const neck = joints.neck;
  worldPos(neck, pivot);
  headPos.set(0, 0.1 * athlete.lengths.scale, 0.025 * athlete.lengths.scale).applyMatrix4(joints.head.matrixWorld);
  // The head moves away from the arm by the penetration depth.
  rotateLimb(neck, pivot, headPos, moved.copy(push).multiplyScalar(-1.3));
}

function resolveArm(athlete, side, pinned) {
  const shoulder = athlete.joints["shoulder" + side];
  const s = athlete.lengths.scale;
  for (let iter = 0; iter < 12; iter++) {
    if (worstArm(athlete, side, armState) < 0.004 * s) return;
    moved.copy(armState.push).multiplyScalar(1.25);
    // A pinned hand keeps its target: an arm beside the head makes the head
    // duck between the arms, an elbow in the body swings clear; only if that
    // cannot work (the hand itself is inside the body) does the arm give way.
    if (pinned && armState.head) duckHead(athlete, armState.push);
    else if (pinned && !armState.hand && iter < 6) swingElbow(athlete, side, armState.point, moved);
    else {
      worldPos(shoulder, pivot);
      rotateLimb(shoulder, pivot, armState.point, moved);
    }
  }
}

function resolveLegs(athlete) {
  const { joints, lengths } = athlete;
  const s = lengths.scale;
  // The leg whose foot is higher off the ground is the one that gives way.
  worldPos(joints.ankleL, tmpA);
  worldPos(joints.ankleR, tmpB);
  const side = tmpA.y > tmpB.y + 0.01 ? "L" : tmpB.y > tmpA.y + 0.01 ? "R" : null;
  if (!side) return;
  const hip = joints["hip" + side];
  for (let iter = 0; iter < 8; iter++) {
    if (worstLeg(athlete, side, legState) < 0.004 * s) return;
    worldPos(hip, pivot);
    rotateLimb(hip, pivot, legState.point, moved.copy(legState.push).multiplyScalar(1.25));
  }
}

// options.pinnedHands: { L, R } hands that must stay on their IK targets.
export function resolveSelfCollisions(athlete, options = {}) {
  athlete.root.updateMatrixWorld(true);
  resolveLegs(athlete);
  resolveArm(athlete, "L", Boolean(options.pinnedHands?.L));
  resolveArm(athlete, "R", Boolean(options.pinnedHands?.R));
}

// Deepest remaining limb penetration of the current pose (metres).
export function measureSelfPenetration(athlete) {
  athlete.root.updateMatrixWorld(true);
  return Math.max(
    worstArm(athlete, "L", armState),
    worstArm(athlete, "R", armState),
    worstLeg(athlete, "L", legState),
    worstLeg(athlete, "R", legState),
  );
}

// Per-limb breakdown of measureSelfPenetration (for tests and tuning).
export function measureSelfPenetrationDetail(athlete) {
  athlete.root.updateMatrixWorld(true);
  return {
    armL: worstArm(athlete, "L", armState),
    armR: worstArm(athlete, "R", armState),
    legL: worstLeg(athlete, "L", legState),
    legR: worstLeg(athlete, "R", legState),
  };
}
