import * as THREE from "three";
import { MOCAP_JOINTS } from "../game/mocap.js";
import { clearOfBody, resolveSelfCollisions } from "./self-collision.js";
import { BASE_HEIGHT, BIND, STRETCH } from "./toy-body.js";

// The skeleton of a match character, driven by IK. It has the proportions of
// the vinyl figure (toy-body.js), so poses, colliders and replays all work on
// the body that is drawn (toy-figure.js puts the visible one on it).
//
// Local frame of the character: +Z forward, +Y up, +X is the character's LEFT.
// Limb bones hang along local -Y in the bind pose.

export { BASE_HEIGHT };

export const ATHLETE_JOINTS = [
  "pelvis", "spine", "chest", "neck", "head",
  "clavL", "shoulderL", "elbowL", "wristL",
  "clavR", "shoulderR", "elbowR", "wristR",
  "hipL", "kneeL", "ankleL",
  "hipR", "kneeR", "ankleR",
];
// Joints whose distance from their parent grows when the limb stretches.
const ELASTIC = ["elbowL", "wristL", "elbowR", "wristR", "kneeL", "ankleL", "kneeR", "ankleR"];

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();

// design: 0 sash, 1 keeper, 2 hoops, 3 chevrons (painted in toy-paint.js)
export const KITS = {
  homeKeeper: {
    role: "keeper", design: 1, jersey: "#7b5cff", accent: "#fff8ec", pattern: "#2b2358", shorts: "#2b2358", socks: "#7b5cff", sockAccent: "#fff8ec",
    boots: "#ffd23f", bootAccent: "#2b2358", gloves: { back: "#ffd23f", palm: "#fff8ec" }, number: "1", numberColor: "#fff8ec",
  },
  awayKeeper: {
    role: "keeper", design: 1, jersey: "#ff4f7d", accent: "#fff8ec", pattern: "#3a1236", shorts: "#3a1236", socks: "#ff4f7d", sockAccent: "#fff8ec",
    boots: "#fff8ec", bootAccent: "#ff4f7d", gloves: { back: "#35e0c8", palm: "#fff8ec" }, number: "1", numberColor: "#fff8ec",
  },
  homeShooter: {
    role: "shooter", design: 2, jersey: "#ff7a1a", accent: "#fff8ec", pattern: "#fff8ec", shorts: "#26314f", socks: "#ff7a1a", sockAccent: "#fff8ec",
    boots: "#28c7b7", bootAccent: "#fff8ec", number: "10", numberColor: "#26314f",
  },
  awayShooter: {
    role: "shooter", design: 0, jersey: "#2b6cff", accent: "#fff8ec", pattern: "#14245e", shorts: "#fff8ec", socks: "#2b6cff", sockAccent: "#fff8ec",
    boots: "#ffd23f", bootAccent: "#14245e", number: "9", numberColor: "#fff8ec",
  },
};

/** `skeletonOnly`: a body for physics, which never corrects its soles by eye. */
export function createAthlete(options = {}) {
  const kit = options.kit || KITS.awayShooter;
  const height = options.height || 1.85;
  const s = height / BASE_HEIGHT;
  const root = new THREE.Group();
  root.name = options.name || "athlete";
  const joints = {};

  function joint(name, parent, offset, side = 1) {
    const node = new THREE.Group();
    node.name = root.name + "-" + name;
    node.position.set(offset[0] * side * s, offset[1] * s, offset[2] * s);
    (parent || root).add(node);
    joints[name] = node;
    return node;
  }

  const pelvis = joint("pelvis", root, BIND.pelvis);
  const chest = joint("chest", joint("spine", pelvis, BIND.spine), BIND.chest);
  joint("head", joint("neck", chest, BIND.neck), BIND.head);
  for (const [k, side] of [["L", 1], ["R", -1]]) {
    const shoulder = joint("shoulder" + k, joint("clav" + k, chest, BIND.clav, side), BIND.shoulder, side);
    const elbow = joint("elbow" + k, shoulder, BIND.elbow);
    elbow.userData.end = joint("wrist" + k, elbow, BIND.wrist);
    const knee = joint("knee" + k, joint("hip" + k, pelvis, BIND.hip, side), BIND.knee);
    knee.userData.end = joint("ankle" + k, knee, BIND.ankle);
  }

  // Measured dimensions (world units) used by the motion authoring code.
  const rest = Object.fromEntries(ELASTIC.map((name) => [name, -joints[name].position.y]));
  const shoulderHeight = (BIND.pelvis[1] + BIND.spine[1] + BIND.chest[1] + BIND.clav[1] + BIND.shoulder[1]) * s;
  const lengths = {
    rest,
    upperArm: rest.elbowL,
    forearm: rest.wristL,
    thigh: rest.kneeL,
    shin: rest.ankleL,
    hand: 0.24 * s,
    ankleHeight: (BIND.pelvis[1] + BIND.hip[1] + BIND.knee[1] + BIND.ankle[1]) * s,
    hipHeight: (BIND.pelvis[1] + BIND.hip[1]) * s,
    pelvisHeight: BIND.pelvis[1] * s,
    shoulderHeight,
    shoulderHalfWidth: (BIND.clav[0] + BIND.shoulder[0]) * s,
    hipHalfWidth: BIND.hip[0] * s,
    torso: shoulderHeight - BIND.pelvis[1] * s,
    // From the hips to the eyes, and to the crown.
    eyes: (BIND.spine[1] + BIND.chest[1] + BIND.neck[1] + BIND.head[1] + 0.17) * s,
    crown: height - BIND.pelvis[1] * s,
    // Shoulder to wrist at full stretch.
    armReach: (rest.elbowL + rest.wristL) * STRETCH.arm * 0.965,
    // One step's worth of ground, for distances a taker covers on foot.
    step: 0.84 * s,
    height,
    scale: s,
  };

  const athlete = {
    root,
    joints,
    lengths,
    kit,
    skeletonOnly: Boolean(options.skeletonOnly),
    number: kit.number,
    setLook(look = {}) {
      if (look.number) athlete.number = look.number;
    },
    pose: (spec) => {
      athlete.fists = spec.fists || 0;
      return applyPose(athlete, spec);
    },
    snapshot: () => snapshotAthlete(athlete),
    restore: (data) => restoreAthlete(athlete, data),
    dispose() {
      root.removeFromParent();
    },
  };
  return athlete;
}

// ---------------------------------------------------------------------------
// Pose application

function setJointWorldQuaternion(node, worldQuat) {
  node.parent.getWorldQuaternion(tmpQ2);
  node.quaternion.copy(tmpQ2.invert().multiply(worldQuat));
  node.updateMatrixWorld(true);
}

// Orient a bone so local -Y points along `dir` and local +Z leans toward `zHint`.
function basisQuaternion(dir, zHint, out) {
  Y.copy(dir).normalize().negate();
  Z.copy(zHint).addScaledVector(Y, -zHint.dot(Y));
  if (Z.lengthSq() < 1e-8) {
    Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
    if (Z.lengthSq() < 1e-8) Z.set(1, 0, 0).addScaledVector(Y, -Y.x);
  }
  Z.normalize();
  X.crossVectors(Y, Z).normalize();
  tmpM.makeBasis(X, Y, Z);
  return out.setFromRotationMatrix(tmpM);
}

// Orient by explicit up (local +Y) and forward (local +Z).
export function frameQuaternion(up, forward, out = new THREE.Quaternion()) {
  Y.copy(up).normalize();
  Z.copy(forward).addScaledVector(Y, -forward.dot(Y));
  if (Z.lengthSq() < 1e-8) Z.set(0, 0, 1);
  Z.normalize();
  X.crossVectors(Y, Z).normalize();
  tmpM.makeBasis(X, Y, Z);
  return out.setFromRotationMatrix(tmpM);
}

const ikA = new THREE.Vector3();
const ikT = new THREE.Vector3();
const ikE = new THREE.Vector3();
const ikDir = new THREE.Vector3();
const ikPole = new THREE.Vector3();
const ikQ = new THREE.Quaternion();
const ikHint = new THREE.Vector3();
const SOFT_IK = 0.035;

function solveLimb(upper, lower, l1, l2, target, pole, kind, soft = 1) {
  upper.getWorldPosition(ikA);
  ikT.copy(target);
  ikDir.subVectors(ikT, ikA);
  let dist = ikDir.length();
  // Past its length the limb stretches, always keeping the same soft bend
  // (`soft` 0: only once it is quite straight, as an authored pose may be).
  const stretch = Math.max(1, Math.min(STRETCH[kind], dist / ((l1 + l2) * (0.9995 - SOFT_IK * soft))));
  lower.position.y = -l1 * stretch;
  lower.userData.end.position.y = -l2 * stretch;
  l1 *= stretch;
  l2 *= stretch;
  const maxReach = (l1 + l2) * 0.9995;
  const minReach = Math.abs(l1 - l2) + 0.02;
  if (dist < 1e-5) {
    ikDir.set(0, -1, 0);
    dist = minReach;
  }
  ikDir.normalize();
  // Soft IK: the last few centimetres before full extension are eased in, so
  // a knee or elbow straightens smoothly instead of locking with a snap.
  const softStart = maxReach - SOFT_IK * soft * (l1 + l2);
  if (soft && kind === "arm") dist = Math.min(dist, softStart);
  else if (soft && dist > softStart + 1e-6) {
    const ease = maxReach - softStart;
    dist = softStart + ease * (1 - Math.exp(-(dist - softStart) / ease));
  }
  dist = Math.max(minReach, Math.min(maxReach, dist));
  ikT.copy(ikA).addScaledVector(ikDir, dist);
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  ikPole.copy(pole).addScaledVector(ikDir, -pole.dot(ikDir));
  if (ikPole.lengthSq() < 1e-8) ikPole.set(0, 0, kind === "leg" ? 1 : -1).addScaledVector(ikDir, -ikDir.z);
  ikPole.normalize();
  ikE.copy(ikA).addScaledVector(ikDir, along).addScaledVector(ikPole, h);
  // Knees face the pole, elbows bend away from it.
  ikHint.copy(ikPole).multiplyScalar(kind === "leg" ? 1 : -1);
  basisQuaternion(tmpV.subVectors(ikE, ikA), ikHint, ikQ);
  setJointWorldQuaternion(upper, ikQ);
  basisQuaternion(tmpV.subVectors(ikT, ikE), ikHint, ikQ);
  setJointWorldQuaternion(lower, ikQ);
  return ikT;
}

const eulerTmp = new THREE.Euler();
function setLocalEuler(node, rot) {
  if (!rot) {
    node.quaternion.identity();
    return;
  }
  eulerTmp.set(rot.x || 0, rot.y || 0, rot.z || 0, rot.order || "YXZ");
  node.quaternion.setFromEuler(eulerTmp);
}

const handFinger = new THREE.Vector3();
const handPalm = new THREE.Vector3();
const footUp = new THREE.Vector3();
const footFwd = new THREE.Vector3();
const anklePos = new THREE.Vector3();
const shoulderPos = new THREE.Vector3();
const bootCorner = new THREE.Vector3();
const ankleSaveQ = new THREE.Quaternion();
const pinPole = new THREE.Vector3();

// The underside of the boot, in the ankle's frame (metres at BASE_HEIGHT).
const SOLE = [[0.062, -0.106, 0.12], [-0.062, -0.106, 0.12], [0.034, -0.106, -0.075], [-0.034, -0.106, -0.075], [0.03, -0.098, 0.215], [-0.03, -0.098, 0.215], [0, -0.078, 0.252], [0, -0.082, -0.1]];

/** Lowest world Y of the sole. */
// How far the ankle must come up for a boot tipped onto its toes by `pitch`
// (radians, heel up) to rest on the same ground as a flat one.
export function heelRise(lengths, pitch) {
  let flat = Infinity;
  let tipped = Infinity;
  for (const [, y, z] of SOLE) {
    flat = Math.min(flat, y);
    tipped = Math.min(tipped, y * Math.cos(pitch) - z * Math.sin(pitch));
  }
  return (flat - tipped) * lengths.scale;
}

export function bootSoleMinY(athlete, side) {
  const ankle = athlete.joints["ankle" + side];
  let low = Infinity;
  for (const [x, y, z] of SOLE) low = Math.min(low, bootCorner.set(x, y, z).multiplyScalar(athlete.lengths.scale).applyMatrix4(ankle.matrixWorld).y);
  return low;
}

function clearBootSolesAbovePitch(athlete, spec, freeLegs) {
  const { joints, lengths, root } = athlete;
  // Only for the eye: the physics body keeps its ankles where the pose put them.
  if (athlete.skeletonOnly) return;
  // Target a hair above y=0 so the sole is not coplanar with the pitch
  // (coplanar soles z-fight and look like they are buried in the green).
  const ground = 0.004;
  const eps = 0.001;
  // Only lower when the procedural IK target is itself a ground plant. A
  // non-free leg can still be aimed high (kick stride); pulling that down
  // onto the pitch breaks the footprint.
  const plantTargetY = lengths.ankleHeight + 0.08;
  for (let pass = 0; pass < 3; pass++) {
    let adjusted = false;
    for (const suffix of ["L", "R"]) {
      const ankle = joints["ankle" + suffix];
      const foot = spec["foot" + suffix];
      const soleY = bootSoleMinY(athlete, suffix);
      const airborne = Boolean(freeLegs && freeLegs[suffix]);
      const groundedTarget = Boolean(foot) && foot.pos.y <= plantTargetY;
      let dy = 0;
      // Always clear sole / stud penetration (toe-down free legs included).
      if (soleY < ground - eps) dy = ground - soleY;
      // Lower floating soles only for feet that should be on the pitch
      // (support / post-land). Never pull airborne free legs or high IK steps.
      // `loose` marks a light step: its lift and heel are authored.
      const loose = Boolean(foot?.loose);
      if (dy === 0 && !airborne && !loose && groundedTarget && soleY > ground + eps) {
        dy = ground - soleY;
      }
      if (dy === 0) continue;
      adjusted = true;
      ankle.getWorldPosition(anklePos);
      ankle.getWorldQuaternion(ankleSaveQ);
      anklePos.y += dy;
      const pole = foot?.pole || tmpV2.set(suffix === "L" ? 0.2 : -0.2, 0.3, -1);
      solveLimb(joints["hip" + suffix], joints["knee" + suffix], lengths.thigh, lengths.shin, anklePos, pole, "leg");
      // Airborne: always keep mocap foot orient while clearing sole/stud digs.
      // Flattening a free flight foot to plant-up fights the save clip.
      const keepMocapOrient = airborne || loose;
      if (keepMocapOrient) {
        setJointWorldQuaternion(ankle, ankleSaveQ);
      } else {
        footUp.copy(foot?.up || tmpV.set(0, 1, 0)).normalize();
        // Ground plants: force sole flat so heel doesn't hover after a toe-only
        // vertex snap. High IK steps keep their authored tilt.
        if (footUp.y < 0.55 || groundedTarget) footUp.set(0, 1, 0);
        footFwd.copy(foot?.toe || tmpV2.set(0, 0, 1));
        frameQuaternion(footUp, footFwd, ikQ);
        setJointWorldQuaternion(ankle, ikQ);
      }
    }
    root.updateMatrixWorld(true);
    if (!adjusted) break;
  }
}

// A runner whose planted foot lands further out than his leg can reach sinks
// his hips into the stride instead of locking the knee or sliding the foot.
const sinkHip = new THREE.Vector3();
function sinkIntoPlantedFeet(athlete, spec, freeLegs) {
  const { joints, lengths, root } = athlete;
  root.updateMatrixWorld(true);
  const reach = (lengths.thigh + lengths.shin) * (0.9995 - SOFT_IK);
  let drop = 0;
  for (const suffix of ["L", "R"]) {
    const foot = spec["foot" + suffix];
    if (!foot) continue;
    const free = freeLegs ? Number(freeLegs[suffix]) || 0 : 0;
    // How firmly this foot is on the ground (0 in the air, 1 planted).
    const u = Math.min(1, Math.max(0, (foot.pos.y - lengths.ankleHeight) / 0.06));
    const planted = (1 - u * u * (3 - 2 * u)) * (1 - free);
    if (planted <= 0) continue;
    joints["hip" + suffix].getWorldPosition(sinkHip);
    const h2 = (sinkHip.x - foot.pos.x) ** 2 + (sinkHip.z - foot.pos.z) ** 2;
    const vy = sinkHip.y - foot.pos.y;
    if (h2 + vy * vy <= reach * reach) continue;
    drop = Math.max(drop, planted * (vy - Math.sqrt(Math.max(0, reach * reach - h2))));
  }
  if (drop > 0) {
    const cap = 0.08 * lengths.scale;
    joints.pelvis.position.y -= cap * (1 - Math.exp(-drop / cap));
    root.updateMatrixWorld(true);
  }
}

// Body against turf. The trunk is lifted until its lowest point just touches
// the grass (and, once it lies there, kept in contact: `settle`), then any arm
// or leg still below the surface is laid on top of it.
const TRUNK_POINTS = [
  // joint, local point, radius (metres at BASE_HEIGHT, kit included)
  ["hipL", [0.03, 0, 0], 0.125], ["hipR", [-0.03, 0, 0], 0.125],
  ["pelvis", [0, 0, 0], 0.155], ["spine", [0, 0.07, 0], 0.145],
  ["chest", [0.05, 0.06, 0], 0.138], ["chest", [-0.05, 0.06, 0], 0.138],
  ["shoulderL", [0, 0, 0], 0.08], ["shoulderR", [0, 0, 0], 0.08],
  ["head", [0, 0.272, 0], 0.25],
];
const floorP = new THREE.Vector3();
const floorA = new THREE.Vector3();
const floorB = new THREE.Vector3();
const floorQ = new THREE.Quaternion();
const floorQ2 = new THREE.Quaternion();

function trunkClearance(athlete) {
  const s = athlete.lengths.scale;
  let low = Infinity;
  for (const [joint, at, r] of TRUNK_POINTS) {
    floorP.set(at[0] * s, at[1] * s, at[2] * s).applyMatrix4(athlete.joints[joint].matrixWorld);
    low = Math.min(low, floorP.y - r * s);
  }
  return low;
}

// Swing `point` (below `joint`) up by dy about the joint.
function raiseAbout(joint, point, dy) {
  joint.getWorldPosition(floorA);
  floorB.copy(point).sub(floorA);
  const len = floorB.length();
  if (len < 1e-4) return;
  floorB.divideScalar(len);
  floorP.copy(floorB);
  floorP.y = Math.min(0.999, floorP.y + dy / len);
  const flat = Math.hypot(floorP.x, floorP.z) || 1e-6;
  const keep = Math.sqrt(Math.max(0, 1 - floorP.y * floorP.y)) / flat;
  floorP.x *= keep;
  floorP.z *= keep;
  floorQ.setFromUnitVectors(floorB, floorP);
  joint.getWorldQuaternion(floorQ2);
  setJointWorldQuaternion(joint, floorQ.multiply(floorQ2));
}

const LIMB_FLOOR = [
  // [upper, lower, end], radii of the middle and end joints, then the tips of the hand or boot
  { chain: ["shoulder", "elbow", "wrist"], mid: 0.06, end: 0.055, tips: [[0, -0.12, 0.015, 0.05], [0, -0.2, 0.015, 0.03]] },
  { chain: ["hip", "knee", "ankle"], mid: 0.085, end: 0.07, tips: [[0, -0.055, 0.2, 0.052], [0, -0.06, -0.06, 0.045]] },
];
const floorPoint = new THREE.Vector3();

// The trunk first, before any limb is solved, so planted hands and feet reach
// their marks from where the body really lies.
function layTrunk(athlete, floor, overlay) {
  const { joints, root } = athlete;
  for (let j = 1; j < MOCAP_JOINTS.length; j++) {
    const name = MOCAP_JOINTS[j];
    if (TRUNK_JOINT.test(name)) joints[name].quaternion.slerp(overlay.pose.quats[j], overlay.weight);
  }
  root.updateMatrixWorld(true);
  const low = trunkClearance(athlete);
  joints.pelvis.position.y += low < 0 ? -low : -low * (floor.settle || 0);
}

function layLimbs(athlete) {
  const { joints, lengths, root } = athlete;
  const s = lengths.scale;
  root.updateMatrixWorld(true);
  for (const { chain, mid, end, tips } of LIMB_FLOOR) {
    for (const side of ["L", "R"]) {
      const [upper, lower, last] = chain.map((n) => joints[n + side]);
      lower.getWorldPosition(floorPoint);
      if (floorPoint.y < mid * s) raiseAbout(upper, floorPoint, mid * s - floorPoint.y);
      last.getWorldPosition(floorPoint);
      if (floorPoint.y < end * s) raiseAbout(lower, floorPoint, end * s - floorPoint.y);
      for (const [x, y, z, r] of tips) {
        floorPoint.set(x * s, y * s, z * s).applyMatrix4(last.matrixWorld);
        if (floorPoint.y < r * s) raiseAbout(last, floorPoint, r * s - floorPoint.y);
      }
    }
  }
  root.updateMatrixWorld(true);
}
const TRUNK_JOINT = /^(spine|chest|neck|head|clav)/;

// ---------------------------------------------------------------------------
// A ball in his hands (spec.hold, see game/hold-motion.js). `athlete.ball` is
// its centre in the world for as long as he has it.

const HOLD_AT = new THREE.Vector3(0, 0.0, 0.262); // against the shirt, in the chest's frame
// Wrist from the ball's centre and the way the hand lies, for the left arm:
// the near hand low across the front, the other over the top of it.
const HOLD_LOW = { out: new THREE.Vector3(0.6, -0.72, 0.36), finger: new THREE.Vector3(-0.85, -0.1, 0.5) };
const HOLD_HIGH = { out: new THREE.Vector3(0.78, 0.12, 0.62), finger: new THREE.Vector3(-0.7, 0.42, 0.55) };
const WRIST_GAP = 0.2;
const WRAP = 0.62; // how far the hand turns in round the ball (sine)
const chestPoint = new THREE.Vector3();
const chestQuat = new THREE.Quaternion();
const holdOut = new THREE.Vector3();
const holdIn = new THREE.Vector3();
const holdPole = new THREE.Vector3();
const holdFinger = new THREE.Vector3();
const holdPalm = new THREE.Vector3();
const holdQ = new THREE.Quaternion();
const holdAt = { L: new THREE.Vector3(), R: new THREE.Vector3() };
const holdLie = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };

const holdArm = new THREE.Vector3();
const holdUp = new THREE.Vector3();

// Turns the way an elbow points until the elbow is off the turf.
function elbowOffTurf(shoulder, hand, l1, l2, pole, clear) {
  const reach = Math.min(holdArm.subVectors(hand, shoulder).length(), (l1 + l2) * 0.9995);
  holdArm.normalize();
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  holdUp.set(0, 1, 0).addScaledVector(holdArm, -holdArm.y);
  const steep = holdUp.length();
  if (out < 1e-3 || steep < 1e-3) return;
  holdUp.divideScalar(steep);
  const least = Math.min(1, (clear - shoulder.y - holdArm.y * along) / (out * steep));
  pole.addScaledVector(holdArm, -pole.dot(holdArm)).normalize();
  const up = pole.dot(holdUp);
  if (up >= least) return;
  pole.addScaledVector(holdUp, -up);
  if (pole.lengthSq() > 1e-8) pole.normalize().multiplyScalar(Math.sqrt(1 - least * least));
  pole.addScaledVector(holdUp, least);
}

function gripBall(athlete, suffix, pole) {
  const { joints, lengths } = athlete;
  elbowOffTurf(joints["shoulder" + suffix].getWorldPosition(shoulderPos), holdAt[suffix], lengths.upperArm, lengths.forearm, pole, 0.055 * lengths.scale);
  solveLimb(joints["shoulder" + suffix], joints["elbow" + suffix], lengths.upperArm, lengths.forearm, holdAt[suffix], pole, "arm");
  setJointWorldQuaternion(joints["wrist" + suffix], holdLie[suffix]);
}

function holdBall(athlete, hold) {
  const { joints, lengths } = athlete;
  const s = lengths.scale;
  const { k } = hold;
  athlete.root.updateMatrixWorld(true);
  joints.chest.getWorldQuaternion(chestQuat);
  chestPoint.copy(HOLD_AT).multiplyScalar(s).applyMatrix4(joints.chest.matrixWorld);
  // In past the face, not through it.
  const ball = (athlete.ball ||= new THREE.Vector3()).lerpVectors(hold.from, chestPoint, k);
  ball.addScaledVector(holdOut.set(0, 0, 1).applyQuaternion(chestQuat), hold.round * s * Math.sin(k * Math.PI));
  clearOfBody(athlete, ball, 0.16, hold.settle * (1 - k));
  ball.y = Math.max(ball.y, 0.115);
  for (const [suffix, side] of [["L", 1], ["R", -1]]) {
    const wrist = joints["wrist" + suffix];
    const lie = side > 0 ? HOLD_LOW : HOLD_HIGH;
    const grip = hold.grip[suffix];
    // At the catch: palm behind the ball, fingers on past it.
    holdFinger.copy(grip.finger);
    holdPalm.copy(grip.palm);
    holdOut.set(side, 0, 0).applyQuaternion(chestQuat);
    holdOut.addScaledVector(holdPalm, -holdOut.dot(holdPalm)).normalize().multiplyScalar(0.095 * s)
      .addScaledVector(holdPalm, -0.085 * s).addScaledVector(holdFinger, -0.06 * s);
    // In the arms: across the front of it.
    holdIn.copy(lie.out);
    holdIn.x *= side;
    holdIn.normalize().applyQuaternion(chestQuat);
    const reach = lerpNumber(holdOut.length(), WRIST_GAP * s, k);
    basisQuaternion(holdFinger, holdPalm, ikQ);
    holdFinger.copy(lie.finger);
    holdFinger.x *= side;
    holdFinger.applyQuaternion(chestQuat);
    holdFinger.addScaledVector(holdIn, -holdFinger.dot(holdIn)).normalize();
    holdFinger.multiplyScalar(Math.sqrt(1 - WRAP * WRAP)).addScaledVector(holdIn, -WRAP);
    basisQuaternion(holdFinger, holdPalm.copy(holdIn).negate(), holdQ);
    ikQ.slerp(holdQ, k);
    holdOut.normalize().lerp(holdIn, k).normalize().multiplyScalar(reach).add(ball);
    // The first moments bring the hand from where the save had it.
    wrist.getWorldQuaternion(holdLie[suffix]).slerp(ikQ, hold.settle);
    wrist.getWorldPosition(holdAt[suffix]).lerp(holdOut, hold.settle);
    holdAt[suffix].y = Math.max(holdAt[suffix].y, 0.05 * s);
    // Elbows come down in front of him, not past his ears; lying on one, it
    // stays forward along the turf.
    const low = 1 - Math.min(1, joints["shoulder" + suffix].getWorldPosition(tmpV).y / (0.5 * s));
    holdPole.set(side * (0.62 + hold.round * 4 * (1 - k)), -0.78 * k, 0.05 + 1.1 * (1 - k) + 0.7 * low).applyQuaternion(chestQuat);
    // The elbow leaves from where the save had it, too.
    joints["shoulder" + suffix].getWorldQuaternion(holdQ);
    holdPole.normalize().lerp(tmpV.set(0, 0, -1).applyQuaternion(holdQ), 1 - hold.settle);
    gripBall(athlete, suffix, holdPole);
  }
  athlete.root.updateMatrixWorld(true);
}
const lerpNumber = (a, b, t) => a + (b - a) * t;
const smoothstep = (t) => t * t * (3 - 2 * t);

export function applyPose(athlete, spec) {
  const { joints, lengths, root } = athlete;
  root.position.set(0, 0, 0);
  root.quaternion.identity();
  root.updateMatrixWorld(true);
  // Pelvis is posed in world space (position always from the procedural spec so
  // physics-aligned keepers keep their dive placement).
  joints.pelvis.position.copy(spec.pelvis.pos);
  joints.pelvis.quaternion.copy(spec.pelvis.quat);
  for (const name of ELASTIC) joints[name].position.y = -lengths.rest[name];
  // Captured motion layer: hips first (so the leg IK below follows them)...
  const overlay = spec.overlay && spec.overlay.weight > 1e-3 ? spec.overlay : null;
  // freeLegs[side]=true → that leg is driven by mocap (kick swing / airborne save),
  // not by foot IK. Support / planted feet stay on IK.
  const freeLegs = overlay?.freeLegs || null;
  const freeArms = Boolean(overlay?.freeArms);
  const preserveIkArms = Boolean(overlay?.preserveIkArms) && !freeArms;
  if (overlay && !overlay.skipPelvisOrient) {
    overlayQ.setFromAxisAngle(UP_AXIS, overlay.yaw || 0).multiply(overlay.pose.quats[0]);
    joints.pelvis.quaternion.slerp(overlayQ, overlay.weight).normalize();
    // Whole-body lean (feints): roll about the running direction, + = left.
    if (overlay.lean) {
      leanAxis.set(Math.sin(overlay.yaw || 0), 0, Math.cos(overlay.yaw || 0));
      joints.pelvis.quaternion.premultiply(overlayQ.setFromAxisAngle(leanAxis, -overlay.lean));
    }
  }
  if (spec.plantDrop) sinkIntoPlantedFeet(athlete, spec, overlay?.freeLegs);
  setLocalEuler(joints.spine, spec.spine);
  setLocalEuler(joints.chest, spec.chest);
  setLocalEuler(joints.neck, spec.neck);
  setLocalEuler(joints.head, spec.head);
  for (const suffix of ["L", "R"]) {
    joints["clav" + suffix].quaternion.identity();
    joints["shoulder" + suffix].quaternion.identity();
    joints["elbow" + suffix].quaternion.identity();
    joints["wrist" + suffix].quaternion.identity();
  }
  if (spec.floor && overlay) {
    layTrunk(athlete, spec.floor, overlay);
    setLocalEuler(joints.spine, spec.spine);
    setLocalEuler(joints.chest, spec.chest);
    setLocalEuler(joints.neck, spec.neck);
    setLocalEuler(joints.head, spec.head);
    joints.clavL.quaternion.identity();
    joints.clavR.quaternion.identity();
  }
  root.updateMatrixWorld(true);

  for (const [suffix, side] of [["L", 1], ["R", -1]]) {
    if (freeArms) continue; // mocap owns both arms (Goalkeeper_Save_*)
    const hand = spec["hand" + suffix];
    if (!hand) continue;
    // Shrug the clavicle when reaching overhead or across.
    joints["shoulder" + suffix].getWorldPosition(shoulderPos);
    const lift = Math.max(-0.2, Math.min(1, (hand.pos.y - shoulderPos.y) / 0.55));
    joints["clav" + suffix].rotation.set(0, side * -0.08 * Math.max(0, lift), side * 0.3 * Math.max(0, lift) - side * 0.05 * Math.min(0, lift));
    joints["clav" + suffix].updateMatrixWorld(true);
    const wristTarget = solveLimb(
      joints["shoulder" + suffix],
      joints["elbow" + suffix],
      lengths.upperArm,
      lengths.forearm,
      hand.pos,
      hand.pole,
      "arm",
    );
    handFinger.copy(hand.finger || tmpV2.subVectors(wristTarget, joints["elbow" + suffix].getWorldPosition(tmpV)).normalize());
    handPalm.copy(hand.palm || ikHint);
    basisQuaternion(handFinger, handPalm, ikQ);
    setJointWorldQuaternion(joints["wrist" + suffix], ikQ);
  }

  for (const suffix of ["L", "R"]) {
    // Every leg starts on its IK footprint; a leg handed to the captured
    // motion (freeLegs) is blended from there, so the hand-over never snaps
    // through the bind pose.
    const foot = spec["foot" + suffix];
    if (!foot) continue;
    footUp.copy(foot.up || tmpV.set(0, 1, 0)).normalize();
    footFwd.copy(foot.toe || tmpV2.set(0, 0, 1));
    anklePos.copy(foot.pos);
    solveLimb(joints["hip" + suffix], joints["knee" + suffix], lengths.thigh, lengths.shin, anklePos, foot.pole, "leg");
    frameQuaternion(footUp, footFwd, ikQ);
    setJointWorldQuaternion(joints["ankle" + suffix], ikQ);
  }

  // Spine / head / arms from capture; free legs (kick swing, airborne save) too.
  // Planted / support legs stay on the IK footprints above.
  if (overlay) {
    for (let j = 1; j < MOCAP_JOINTS.length; j++) {
      const name = MOCAP_JOINTS[j];
      let w = overlay.weight;
      if (LEG_JOINT.test(name)) {
        const side = name.endsWith("L") ? "L" : "R";
        const free = freeLegs ? freeLegs[side] : 0;
        if (!free) continue;
        if (typeof free === "number") w *= free;
      } else if (preserveIkArms && ARM_JOINT.test(name)) {
        continue;
      }
      joints[name].quaternion.slerp(overlay.pose.quats[j], w).normalize();
      // Only a limb on its target is stretched, not one swinging free.
      const own = lengths.rest[name];
      if (own) joints[name].position.y += (-own - joints[name].position.y) * w;
    }
    if (overlay.post) {
      for (const name of Object.keys(overlay.post)) {
        const r = overlay.post[name];
        eulerTmp.set(r.x || 0, r.y || 0, r.z || 0, "YXZ");
        joints[name].quaternion.multiply(overlayQ.setFromEuler(eulerTmp));
      }
    }
    root.updateMatrixWorld(true);
    // A captured leg keeps its own swing, but is pulled onto its procedural
    // target where it has to meet something (the boot on the ball).
    for (const suffix of ["L", "R"]) {
      const foot = spec["foot" + suffix];
      const pin = foot?.pin || 0;
      if (!(pin > 1e-3) || !(freeLegs && freeLegs[suffix])) continue;
      const hip = joints["hip" + suffix];
      const knee = joints["knee" + suffix];
      const ankle = joints["ankle" + suffix];
      ankle.getWorldQuaternion(ankleSaveQ);
      ankle.getWorldPosition(anklePos);
      anklePos.lerp(foot.pos, pin);
      // The knee keeps facing the way the swing turned it (a nearly straight
      // leg has no bend left to read that from).
      pinPole.set(0, 0, 1).applyQuaternion(hip.getWorldQuaternion(tmpQ));
      solveLimb(hip, knee, lengths.thigh, lengths.shin, anklePos, pinPole, "leg", smoothstep(pin));
      setJointWorldQuaternion(ankle, ankleSaveQ);
      if (foot.aim) {
        frameQuaternion(tmpV.copy(foot.up || UP_AXIS), tmpV2.copy(foot.toe), ikQ);
        setJointWorldQuaternion(ankle, ankleSaveQ.slerp(ikQ, foot.aim));
      }
    }
    // The same for the hands of an authored body: gloves onto the ball, a palm
    // onto the turf, with the elbow left on the side the pose put it (or led
    // to where `guide` says).
    for (const suffix of ["L", "R"]) {
      const hand = spec["hand" + suffix];
      const pin = hand?.pin || 0;
      if (!(pin > 1e-3) || spec.hold?.settle >= 1) continue;
      const shoulder = joints["shoulder" + suffix];
      const elbow = joints["elbow" + suffix];
      const wrist = joints["wrist" + suffix];
      wrist.getWorldQuaternion(ankleSaveQ);
      wrist.getWorldPosition(anklePos);
      anklePos.lerp(hand.pos, pin);
      pinPole.set(0, 0, -1).applyQuaternion(shoulder.getWorldQuaternion(tmpQ));
      if (hand.guide) pinPole.lerp(hand.pole, hand.guide * smoothstep(pin));
      solveLimb(shoulder, elbow, lengths.upperArm, lengths.forearm, anklePos, pinPole, "arm", smoothstep(pin));
      if (hand.finger && hand.palm) {
        basisQuaternion(handFinger.copy(hand.finger), handPalm.copy(hand.palm), ikQ);
        ankleSaveQ.slerp(ikQ, pin);
      }
      setJointWorldQuaternion(wrist, ankleSaveQ);
    }
    root.updateMatrixWorld(true);
    // Torso / pelvis mocap moved the shoulders; re-pin contact hands to IK targets.
    if (preserveIkArms) {
      for (const [suffix, side] of [["L", 1], ["R", -1]]) {
        const hand = spec["hand" + suffix];
        if (!hand) continue;
        joints["shoulder" + suffix].getWorldPosition(shoulderPos);
        const lift = Math.max(-0.2, Math.min(1, (hand.pos.y - shoulderPos.y) / 0.55));
        joints["clav" + suffix].rotation.set(0, side * -0.08 * Math.max(0, lift), side * 0.3 * Math.max(0, lift) - side * 0.05 * Math.min(0, lift));
        joints["clav" + suffix].updateMatrixWorld(true);
        const wristTarget = solveLimb(
          joints["shoulder" + suffix],
          joints["elbow" + suffix],
          lengths.upperArm,
          lengths.forearm,
          hand.pos,
          hand.pole,
          "arm",
        );
        handFinger.copy(hand.finger || tmpV2.subVectors(wristTarget, joints["elbow" + suffix].getWorldPosition(tmpV)).normalize());
        handPalm.copy(hand.palm || ikHint);
        basisQuaternion(handFinger, handPalm, ikQ);
        setJointWorldQuaternion(joints["wrist" + suffix], ikQ);
      }
      root.updateMatrixWorld(true);
    }
  }

  // Keep boot+sole mesh vertices (not world AABB, not just the ankle) on the
  // pitch. AABB under-reads when the boot rotates and left planted feet
  // floating after landT. Lift penetration; lower floating planted / support
  // feet to ground; never pull airborne free legs down; never bury studs.
  // Only visible kick / save mocap frames (overlay.source "kick" or "save",
  // including the user-keeper replay blend, which copies source "save").
  // Procedural keeperDive / keeperReady — what AvatarKeeperBody poses on its
  // skeletonOnly physics athlete — must stay exactly as the baseline.
  root.updateMatrixWorld(true);
  if (overlay && (overlay.source === "kick" || overlay.source === "save")) {
    clearBootSolesAbovePitch(athlete, spec, freeLegs);
  }

  // Finally keep the limbs out of the body and the head, whatever the pose
  // asked for.
  if (spec.hold) holdBall(athlete, spec.hold);
  else athlete.ball = null;
  if (spec.selfCollision !== false) {
    // Hands stay put as far as they still follow their IK targets.
    const free = overlay && (freeArms || !preserveIkArms) ? overlay.weight : 0;
    const pin = (hand) => (spec.hold ? 1 : hand ? 1 - free * (1 - (hand.pin || 0)) : 0);
    resolveSelfCollisions(athlete, { pinnedHands: { L: pin(spec.handL), R: pin(spec.handR) } });
  }
  if (spec.floor) layLimbs(athlete);
  // The turf may have moved an arm: the ball stays in both of them.
  if (spec.hold) {
    root.updateMatrixWorld(true);
    for (const suffix of ["L", "R"]) {
      const shoulder = joints["shoulder" + suffix].getWorldPosition(shoulderPos);
      gripBall(athlete, suffix, joints["elbow" + suffix].getWorldPosition(holdPole).sub(shoulder));
    }
    root.updateMatrixWorld(true);
  }

  // Self-collision can nudge ankles after the first plant. Re-apply sole
  // correction so grounded feet stay on the pitch and digs stay cleared.
  if (overlay && (overlay.source === "kick" || overlay.source === "save")) {
    root.updateMatrixWorld(true);
    clearBootSolesAbovePitch(athlete, spec, freeLegs);
  }
}
const overlayQ = new THREE.Quaternion();
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const leanAxis = new THREE.Vector3();
const LEG_JOINT = /^(hip|knee|ankle)/;
const ARM_JOINT = /^(clav|shoulder|elbow|wrist)/;

// ---------------------------------------------------------------------------
// Snapshots for replay: pelvis world transform + local joint quaternions.

export function snapshotAthlete(athlete) {
  const out = new Float32Array(4 + ATHLETE_JOINTS.length * 4 + ELASTIC.length);
  const p = athlete.joints.pelvis.position;
  out[0] = p.x; out[1] = p.y; out[2] = p.z;
  ATHLETE_JOINTS.forEach((name, i) => {
    const q = athlete.joints[name].quaternion;
    out[3 + i * 4] = q.x;
    out[4 + i * 4] = q.y;
    out[5 + i * 4] = q.z;
    out[6 + i * 4] = q.w;
  });
  const last = 3 + ATHLETE_JOINTS.length * 4;
  out[last] = athlete.fists || 0;
  ELASTIC.forEach((name, i) => { out[last + 1 + i] = athlete.joints[name].position.y; });
  return out;
}

export function restoreAthlete(athlete, data, blendTo = null, t = 0) {
  if (!data) return;
  athlete.ball = null;
  const p = athlete.joints.pelvis.position;
  const last = 3 + ATHLETE_JOINTS.length * 4;
  athlete.fists = data[last] + ((blendTo ? blendTo[last] : data[last]) - data[last]) * t;
  if (blendTo && t > 0) {
    p.set(
      data[0] + (blendTo[0] - data[0]) * t,
      data[1] + (blendTo[1] - data[1]) * t,
      data[2] + (blendTo[2] - data[2]) * t,
    );
  } else p.set(data[0], data[1], data[2]);
  ATHLETE_JOINTS.forEach((name, i) => {
    const q = athlete.joints[name].quaternion;
    q.set(data[3 + i * 4], data[4 + i * 4], data[5 + i * 4], data[6 + i * 4]);
    if (blendTo && t > 0) {
      tmpQ.set(blendTo[3 + i * 4], blendTo[4 + i * 4], blendTo[5 + i * 4], blendTo[6 + i * 4]);
      q.slerp(tmpQ, t);
    }
  });
  ELASTIC.forEach((name, i) => {
    const y = data[last + 1 + i];
    athlete.joints[name].position.y = blendTo && t > 0 ? y + (blendTo[last + 1 + i] - y) * t : y;
  });
  athlete.root.updateMatrixWorld(true);
}

// World-space segment list (for colliders and debug): [name, start, end, radius]
export function athleteSegments(athlete, out = []) {
  const j = athlete.joints;
  const s = athlete.lengths.scale;
  const w = (name, v = new THREE.Vector3()) => j[name].getWorldPosition(v);
  const local = (name, x, y, z, v = new THREE.Vector3()) => v.set(x * s, y * s, z * s).applyMatrix4(j[name].matrixWorld);
  out.length = 0;
  out.push(["head", local("head", 0, 0.24, 0), local("head", 0, 0.32, 0), 0.24 * s]);
  out.push(["body", local("pelvis", 0, 0.02, 0), local("chest", 0, 0.06, 0), 0.17 * s]);
  for (const k of ["L", "R"]) {
    out.push(["shoulder" + k, w("shoulder" + k), w("elbow" + k), 0.07 * s]);
    out.push(["forearm" + k, w("elbow" + k), w("wrist" + k), 0.058 * s]);
    out.push(["glove" + k, w("wrist" + k), local("wrist" + k, 0, -0.19, 0.01), 0.08 * s]);
    out.push(["hip" + k, w("hip" + k), w("knee" + k), 0.1 * s]);
    out.push(["shin" + k, w("knee" + k), w("ankle" + k), 0.078 * s]);
    out.push(["boot" + k, local("ankle" + k, 0, -0.045, -0.03), local("ankle" + k, 0, -0.055, 0.19), 0.055 * s]);
  }
  return out;
}
