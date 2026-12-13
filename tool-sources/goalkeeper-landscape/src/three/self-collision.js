import * as THREE from "three";
import { garmentCollisionProfile } from "./athlete-garments.js";

// Keeps the limbs of a posed athlete out of his own kit. Authored poses, IK
// and captured motion are checked against the outer surface of the current
// garment shells (shirt, shorts, boots, gloves from athlete-garments.js), not
// against a slimmer undressed skeleton. After every procedural pose the arms
// are checked against the shirt torso, head and shorts thighs and each leg
// against the other leg; a penetrating limb is swung out at the shoulder or
// hip just far enough to clear that outer surface.
//
// Mocap-driven kick / save frames (TASK-07) are authored to already clear the
// garment outer surface. applyPose skips this post-swing on those frames so
// clearance does not come from shoulder / hip / elbow / head corrections.
// Sizes come from garmentCollisionProfile and scale with the athlete.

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

function profileFor(athlete) {
  const kit = athlete.kit || {};
  return garmentCollisionProfile({
    longSleeves: kit.sleeves === "long",
    keeper: kit.role === "keeper",
  });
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

// Deepest penetration of one arm into the shirt torso, head or shorts thighs.
function worstArm(athlete, side, state, profile) {
  const { joints, lengths } = athlete;
  const s = lengths.scale;
  state.depth = 0;
  lateral.set(side === "L" ? 1 : -1, 0, 0).transformDirection(joints.pelvis.matrixWorld);
  for (const spec of profile.armPoints) {
    limbPoint(joints, side, spec, s, tmpP);
    state.current = spec[0] === "wrist" || spec[0] === "hand";
    state.currentHead = false;
    const r = spec[3] * s;
    for (const [name, centre, half] of profile.torso) {
      consider(ellipsoidPush(joints[name], centre, half, s, tmpP, r, push), tmpP, push, state);
    }
    if (spec[0] === "elbow") {
      const [hn, hc, hr] = profile.head;
      state.currentHead = true;
      consider(ellipsoidPush(joints[hn], hc, [hr, hr * 1.1, hr], s, tmpP, r, push), tmpP, push, state);
      state.currentHead = false;
    }
    for (const leg of ["L", "R"]) {
      worldPos(joints["hip" + leg], thighA);
      worldPos(joints["knee" + leg], thighB);
      consider(
        capsulePush(thighA, thighB, profile.thighRadiusForArm * s, tmpP, r, lateral, push),
        tmpP,
        push,
        state,
      );
    }
  }
  return state.depth;
}

// Deepest penetration of one leg (shorts / boots) into the other leg.
function worstLeg(athlete, side, state, profile) {
  const { joints, lengths } = athlete;
  const s = lengths.scale;
  const other = side === "L" ? "R" : "L";
  state.depth = 0;
  worldPos(joints["hip" + other], thighA);
  worldPos(joints["knee" + other], thighB);
  worldPos(joints["ankle" + other], shinB);
  toeB.set(0, -0.05 * s, 0.15 * s).applyMatrix4(joints["ankle" + other].matrixWorld);
  lateral.set(side === "L" ? 1 : -1, 0, 0).transformDirection(joints.pelvis.matrixWorld);
  for (const spec of profile.legPoints) {
    limbPoint(joints, side, spec, s, tmpP);
    const r = spec[3] * s;
    consider(
      capsulePush(thighA, thighB, profile.thighRadiusForLeg * s, tmpP, r, lateral, push),
      tmpP,
      push,
      state,
    );
    consider(
      capsulePush(thighB, shinB, profile.shinRadius * s, tmpP, r, lateral, push),
      tmpP,
      push,
      state,
    );
    consider(
      capsulePush(shinB, toeB, profile.footRadius * s, tmpP, r, lateral, push),
      tmpP,
      push,
      state,
    );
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
function duckHead(athlete, pushVec) {
  const { joints } = athlete;
  const neck = joints.neck;
  worldPos(neck, pivot);
  headPos.set(0, 0.1 * athlete.lengths.scale, 0.025 * athlete.lengths.scale).applyMatrix4(joints.head.matrixWorld);
  // The head moves away from the arm by the penetration depth.
  rotateLimb(neck, pivot, headPos, moved.copy(pushVec).multiplyScalar(-1.3));
}

function resolveArm(athlete, side, pinned, profile) {
  const shoulder = athlete.joints["shoulder" + side];
  const s = athlete.lengths.scale;
  for (let iter = 0; iter < 12; iter++) {
    if (worstArm(athlete, side, armState, profile) < 0.004 * s) return;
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

function resolveLegs(athlete, profile) {
  const { joints, lengths } = athlete;
  const s = lengths.scale;
  // The leg whose foot is higher off the ground is the one that gives way.
  worldPos(joints.ankleL, tmpA);
  worldPos(joints.ankleR, tmpB);
  const side = tmpA.y > tmpB.y + 0.01 ? "L" : tmpB.y > tmpA.y + 0.01 ? "R" : null;
  if (!side) return;
  const hip = joints["hip" + side];
  for (let iter = 0; iter < 8; iter++) {
    if (worstLeg(athlete, side, legState, profile) < 0.004 * s) return;
    worldPos(hip, pivot);
    rotateLimb(hip, pivot, legState.point, moved.copy(legState.push).multiplyScalar(1.25));
  }
}

// options.pinnedHands: { L, R } hands that must stay on their IK targets.
// options.skipResolve: measure only — used for mocap kick/save frames whose
// poses already clear the garment outer surface without post-swing.
export function resolveSelfCollisions(athlete, options = {}) {
  athlete.root.updateMatrixWorld(true);
  if (options.skipResolve) return;
  const profile = profileFor(athlete);
  resolveLegs(athlete, profile);
  resolveArm(athlete, "L", Boolean(options.pinnedHands?.L), profile);
  resolveArm(athlete, "R", Boolean(options.pinnedHands?.R), profile);
}

// Deepest remaining limb penetration of the current pose against the garment
// outer surface (metres).
export function measureSelfPenetration(athlete) {
  athlete.root.updateMatrixWorld(true);
  const profile = profileFor(athlete);
  return Math.max(
    worstArm(athlete, "L", armState, profile),
    worstArm(athlete, "R", armState, profile),
    worstLeg(athlete, "L", legState, profile),
    worstLeg(athlete, "R", legState, profile),
  );
}

// Per-limb breakdown of measureSelfPenetration (for tests and tuning).
export function measureSelfPenetrationDetail(athlete) {
  athlete.root.updateMatrixWorld(true);
  const profile = profileFor(athlete);
  return {
    armL: worstArm(athlete, "L", armState, profile),
    armR: worstArm(athlete, "R", armState, profile),
    legL: worstLeg(athlete, "L", legState, profile),
    legR: worstLeg(athlete, "R", legState, profile),
  };
}

// Elbow / wrist / hand / lower-leg only — used to author overlay.post clearance
// without chasing raised-arm vs chest ellipsoid false positives on the
// mid-upper-arm sample (which stays in the public profile for honesty).
export function measureLimbTipPenetration(athlete) {
  athlete.root.updateMatrixWorld(true);
  const profile = profileFor(athlete);
  const tipProfile = {
    ...profile,
    armPoints: profile.armPoints.filter((p) => p[0] !== "shoulder"),
  };
  return Math.max(
    worstArm(athlete, "L", armState, tipProfile),
    worstArm(athlete, "R", armState, tipProfile),
    worstLeg(athlete, "L", legState, tipProfile),
    worstLeg(athlete, "R", legState, tipProfile),
  );
}

export { garmentCollisionProfile };
