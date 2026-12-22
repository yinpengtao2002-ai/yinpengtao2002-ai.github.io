import * as THREE from "three";

// Keeps the limbs of a posed figure out of his own body. Authored poses, IK
// and captured motion all come from people with smaller heads and longer arms,
// so after every pose the arms are checked against the torso, head and thighs
// and each leg against the other leg; a penetrating limb is swung out at the
// shoulder or hip just far enough to clear the surface, or the head gives way.
// Sizes are the figure's at BASE_HEIGHT (kit included), scaled with him.

const TORSO = [
  // joint, centre (joint-local), half extents (x lateral, y along, z depth)
  ["pelvis", [0, -0.02, 0], [0.195, 0.13, 0.15]],
  ["spine", [0, 0.07, 0], [0.18, 0.12, 0.14]],
  ["chest", [0, 0.05, 0], [0.17, 0.13, 0.13]],
];
const HEAD = ["head", [0, 0.272, 0], [0.235, 0.3, 0.245]];

const ARM_POINTS = [
  // [joint a, joint b, t along a->b (or hand offset), radius, swing elbow only]
  ["elbow", null, 0, 0.055],
  ["elbow", "wrist", 0.5, 0.052],
  ["wrist", null, 0, 0.05],
  ["hand", null, 0, 0.055],
];
const LEG_POINTS = [
  ["knee", null, 0, 0.08],
  ["knee", "ankle", 0.5, 0.075],
  ["ankle", null, 0, 0.068],
  ["toe", null, 0, 0.066],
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
    // Middle of the hand, down the wrist's local -Y.
    return out.set(0, -0.11 * s, 0.01 * s).applyMatrix4(joints["wrist" + side].matrixWorld);
  }
  if (a === "toe") return out.set(0, -0.05 * s, 0.18 * s).applyMatrix4(joints["ankle" + side].matrixWorld);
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
    state.currentHead = true;
    consider(ellipsoidPush(joints[HEAD[0]], HEAD[1], HEAD[2], s, tmpP, r, push), tmpP, push, state);
    state.currentHead = false;
    for (const leg of ["L", "R"]) {
      worldPos(joints["hip" + leg], thighA);
      worldPos(joints["knee" + leg], thighB);
      consider(capsulePush(thighA, thighB, 0.1 * s, tmpP, r, lateral, push), tmpP, push, state);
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
  toeB.set(0, -0.05 * s, 0.18 * s).applyMatrix4(joints["ankle" + other].matrixWorld);
  lateral.set(side === "L" ? 1 : -1, 0, 0).transformDirection(joints.pelvis.matrixWorld);
  for (const spec of LEG_POINTS) {
    limbPoint(joints, side, spec, s, tmpP);
    const r = spec[3] * s;
    consider(capsulePush(thighA, thighB, 0.1 * s, tmpP, r, lateral, push), tmpP, push, state);
    consider(capsulePush(thighB, shinB, 0.075 * s, tmpP, r, lateral, push), tmpP, push, state);
    consider(capsulePush(shinB, toeB, 0.066 * s, tmpP, r, lateral, push), tmpP, push, state);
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

const DUCK = 0.62; // radians the big head may be moved out of the arms' way
const headPos = new THREE.Vector3();
const neckRest = new THREE.Quaternion();
// Moves the head away from an arm, by `share` of what is asked, as far as the
// neck has it to give.
function duckHead(athlete, push, share) {
  const { joints } = athlete;
  const neck = joints.neck;
  worldPos(neck, pivot);
  headPos.set(0, HEAD[1][1] * athlete.lengths.scale, 0).applyMatrix4(joints.head.matrixWorld);
  rotateLimb(neck, pivot, headPos, moved.copy(push).multiplyScalar(-share));
  const angle = neck.quaternion.angleTo(neckRest);
  if (angle > DUCK) {
    neck.quaternion.copy(rot.copy(neckRest).slerp(neck.quaternion, DUCK / angle));
    neck.updateMatrixWorld(true);
  }
}

// `pin` (0..1): how far the hand belongs to its target.
function resolveArm(athlete, side, pin) {
  const shoulder = athlete.joints["shoulder" + side];
  const s = athlete.lengths.scale;
  for (let iter = 0; iter < 14; iter++) {
    if (worstArm(athlete, side, armState) < 0.004 * s) return;
    const { head, hand } = armState;
    armPoint.copy(armState.point);
    armPush.copy(armState.push);
    // A pinned hand keeps its target: an arm beside the head makes the head
    // duck between the arms, an elbow in the body swings clear. A free arm
    // goes round by itself, and so does one that is still in the way late on.
    const hold = pin * (1 - Math.min(1, Math.max(0, (iter - 5) / 4)));
    if (head) duckHead(athlete, armPush, 0.25 + 0.75 * pin);
    if (!head && !hand && hold > 0) swingElbow(athlete, side, armPoint, moved.copy(armPush).multiplyScalar(1.25 * hold));
    const own = hand && !head ? 1 : 1 - hold;
    if (own > 0) {
      worldPos(shoulder, pivot);
      rotateLimb(shoulder, pivot, armPoint, moved.copy(armPush).multiplyScalar((head ? 0.9 : 1.25) * own));
    }
  }
}
const armPoint = new THREE.Vector3();
const armPush = new THREE.Vector3();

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

// Moves a ball of radius r (with the hands round it) out of the face and chest,
// by `share` of the way.
export function clearOfBody(athlete, point, r, share) {
  const s = athlete.lengths.scale;
  for (const [name, centre, half] of [HEAD, TORSO[2], TORSO[1]]) {
    if (ellipsoidPush(athlete.joints[name], centre, half, s, point, r * s, push)) point.addScaledVector(push, share);
  }
}

// options.pinnedHands: { L, R } how firmly (0..1) the hands stay on their IK targets.
export function resolveSelfCollisions(athlete, options = {}) {
  athlete.root.updateMatrixWorld(true);
  resolveLegs(athlete);
  neckRest.copy(athlete.joints.neck.quaternion);
  resolveArm(athlete, "L", Number(options.pinnedHands?.L || 0));
  resolveArm(athlete, "R", Number(options.pinnedHands?.R || 0));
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
