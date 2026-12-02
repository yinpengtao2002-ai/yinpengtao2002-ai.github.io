import { SHOT_3D } from "./shot-3d-director.js";

export const PENALTY_SPOT = Object.freeze({
  x: 0,
  y: 0.115,
  z: SHOT_3D.netPlaneZ - 11,
});
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function penaltyAim(point) {
  return {
    x: clamp(point.x, -5.6, 5.6),
    y: clamp(point.y, 0.14, 3.9),
    z: SHOT_3D.netPlaneZ,
  };
}

export const MAX_STRIKE_CHARGE = 0.85;
export const SIDE_DIVE_REACH = 0.76;

export function canShowKickScore({ elapsed, dive, pose }) {
  // Let the audience see the weight transfer before covering the goal with the score.
  const landingVisible = dive.reach < SIDE_DIVE_REACH
    ? !(dive.lift > .16) || pose.footLandedFor >= .24
    : pose.landedFor >= .38;
  return elapsed >= .45 && (landingVisible || elapsed >= 1.65);
}
export function strikeSpread(aim, heldSeconds) {
  const power = clamp(heldSeconds / MAX_STRIKE_CHARGE, 0, 1);
  const width = Math.min(1, Math.abs(aim.x) / SHOT_3D.goalHalfWidth);
  const height = clamp(aim.y / SHOT_3D.goalHeight, 0, 1);
  const radius =
    0.13 + power ** 1.8 * (0.34 + 0.21 * width ** 2 + 0.09 * height ** 2);
  return { x: radius, y: radius * 0.78, power };
}

export function playerShot(target, heldSeconds, random = Math.random) {
  const aim = penaltyAim(target);
  const spread = strikeSpread(aim, heldSeconds),
    { power } = spread;
  // Draw once on release. Most strikes stay near the centre; the painted rim is the limit.
  const radius = random(),
    angle = 2 * Math.PI * random();
  const landing = {
    x: aim.x + radius * spread.x * Math.cos(angle),
    y: aim.y + radius * spread.y * Math.sin(angle),
    z: aim.z,
  };
  const t = 0.66 - 0.22 * power;
  // Compensate the small linear drag used by the shared Rapier ball.
  const drag = 0.035,
    travel = -Math.expm1(-drag * t) / drag;
  return {
    origin: { ...PENALTY_SPOT },
    aim,
    target: landing,
    radius: 0.11,
    flightTime: t,
    velocity: {
      x: landing.x / travel,
      y:
        (landing.y - PENALTY_SPOT.y - (SHOT_3D.gravity * (t - travel)) / drag) /
        travel,
      z: (aim.z - PENALTY_SPOT.z) / travel,
    },
    angularVelocity: { x: 6 + power * 5, y: -aim.x * 0.7, z: aim.x * 0.45 },
  };
}

// Anatomical anchors in pelvis space. The uniform and limbs are fitted around these.
export const KEEPER_PARTS = [
  ["jersey", "kit", [0, 0.09, 0], [0, 0.51, 0], 0.22],
  ["shorts", "shorts", [0, -0.06, 0], [0, 0.07, 0], 0.18],
  ["head", "skin", [0, 0.78, -0.035], [0, 0.83, -0.035], 0.128],
  ...[-1, 1].flatMap((s) => [
    ["sleeve" + s, "kit", [s * 0.18, 0.5, 0], [s * 0.36, 0.33, -0.04], 0.091],
    [
      "arm" + s,
      "skin",
      [s * 0.36, 0.33, -0.04],
      [s * 0.57, 0.43, -0.14],
      0.061,
    ],
    [
      "glove" + s,
      "glove",
      [s * 0.58, 0.43, -0.15],
      [s * 0.67, 0.51, -0.16],
      0.088,
    ],
    [
      "thigh" + s,
      "shorts",
      [s * 0.105, -0.01, 0],
      [s * 0.22, -0.3, -0.07],
      0.108,
    ],
    ["sock" + s, "kit", [s * 0.22, -0.3, -0.07], [s * 0.3, -0.64, 0.02], 0.069],
    [
      "boot" + s,
      "shorts",
      [s * 0.3, -0.67, 0.04],
      [s * 0.3, -0.67, -0.125],
      0.071,
    ],
  ]),
];

export function setWeight(stance) {
  return { x: 0.066 * stance, y: 0.622 + 0.012 * stance ** 2 };
}

export function readyKeeper(time) {
  const stance = Math.sin(time * 2.1);
  return {
    ...setWeight(stance),
    z: SHOT_3D.netPlaneZ - 0.39,
    roll: 0,
    stance,
  };
}

export function chooseDive(shot, pose, difficulty, roll = Math.random()) {
  const read = difficulty === "extreme" ? 0.79 : 0.61;
  const intent = shot.aim;
  let side = Math.sign(intent.x - pose.x) || (roll > 0.5 ? 1 : -1);
  if (roll > read) side *= -1;
  return {
    pose: { ...pose },
    side,
    reach: clamp(Math.abs(intent.x - pose.x), 0.35, 2.35),
    lift: clamp(intent.y - 0.8, -0.3, 0.6),
    delay: difficulty === "extreme" ? 0.085 : 0.15,
  };
}

export function divingKeeper(dive, time) {
  const t = clamp((time - dive.delay) / 0.5, 0, 1);
  if (!t) return dive.pose;
  const eased = t * t * (3 - 2 * t);
  return {
    x: dive.pose.x + dive.side * dive.reach * 0.8 * eased,
    y: dive.pose.y + (dive.lift + 0.11) * eased + 0.14 * Math.sin(t * Math.PI),
    z: dive.pose.z - 0.12 * eased,
    roll: -dive.side * eased * Math.min(1.14, 0.28 + dive.reach * 0.37),
    stance: (dive.pose.stance || 0) * (1 - eased),
  };
}
