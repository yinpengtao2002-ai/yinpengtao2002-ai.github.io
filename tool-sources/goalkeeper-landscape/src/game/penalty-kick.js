// Penalty planning: what the AI taker does (run-up, feints, real shot), how
// the player's direction + power + timing turns into a strike, and how the AI
// keeper commits against the player's kick.

import { holdMargin } from "./ball-difficulty.js";

export const SPOT = Object.freeze({ x: 0, y: 0.11, z: -6.35 });
export const GOAL_LINE_Z = 4.65;
export const GOAL_HALF_WIDTH = 3.72; // middle of the post, as 7.32 m is measured between their insides
export const GOAL_HEIGHT = 2.5; // middle of the bar
export const KEEPER_Z = GOAL_LINE_Z - 0.42;
const GRAVITY = -9.81;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function makeRandom(seed) {
  let value = (seed || 1) >>> 0;
  return function random() {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function gaussian(random) {
  const u = Math.max(1e-6, random());
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function pickWeighted(random, entries) {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = random() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

// Ballistic launch from the spot to a goal-line point, with a lateral curl.
export function planStrike(target, speed, options = {}) {
  const origin = options.origin || SPOT;
  const dz = GOAL_LINE_Z - origin.z;
  const dx = target.x - origin.x;
  const horizontal = Math.hypot(dx, dz);
  const flightTime = clamp(horizontal / Math.max(6, speed), 0.32, 1.6);
  const curve = options.curve || 0;
  const dip = options.dip || 0;
  const acceleration = { x: curve, y: GRAVITY + dip, z: 0 };
  // Compensate the small linear damping applied by the physics ball.
  const drag = 0.035;
  const travel = -Math.expm1(-drag * flightTime) / drag;
  const velocity = {
    x: (dx - 0.5 * acceleration.x * flightTime * flightTime) / travel,
    y: (target.y - origin.y - 0.5 * acceleration.y * flightTime * flightTime) / travel,
    z: dz / travel,
  };
  return {
    origin: { ...origin },
    target: { x: target.x, y: target.y, z: GOAL_LINE_Z },
    velocity,
    curveForce: { x: curve, y: dip, z: 0 },
    angularVelocity: options.spin || { x: -8 - speed * 0.3, y: Math.sign(curve || dx) * 6, z: 0 },
    radius: 0.11,
    flightTime,
    speed,
  };
}

export const SHOT_TYPES = {
  "low-corner": { label: "贴地死角", x: [2.5, 3.35], y: [0.16, 0.42], speed: [17, 21.5], strike: "side-foot", curl: [0.4, 1.2] },
  "half-height": { label: "半高球", x: [1.9, 3.1], y: [0.5, 1.15], speed: [18, 23], strike: "drive", curl: [0.2, 0.8] },
  "top-corner": { label: "上角", x: [2.35, 3.3], y: [1.75, 2.24], speed: [20, 25.5], strike: "drive", curl: [0.3, 1.1] },
  "driven-side": { label: "大力抽射", x: [1.2, 2.6], y: [0.35, 1.6], speed: [23.5, 28], strike: "drive", curl: [0, 0.4] },
  middle: { label: "中路", x: [0, 0.65], y: [0.35, 1.75], speed: [21, 26], strike: "drive", curl: [0, 0.2] },
  chip: { label: "勺子点球", x: [0, 0.55], y: [1.35, 1.9], speed: [10.6, 12.2], strike: "chip", curl: [0, 0] },
};

const DIFFICULTY_PROFILE = {
  easy: { honesty: 0.82, speedScale: 0.86, feintRate: 0.55, cornerBias: 0.45, missChance: 0.07 },
  medium: { honesty: 0.64, speedScale: 0.95, feintRate: 0.8, cornerBias: 0.6, missChance: 0.05 },
  hard: { honesty: 0.5, speedScale: 1.02, feintRate: 1, cornerBias: 0.74, missChance: 0.035 },
  extreme: { honesty: 0.42, speedScale: 1.06, feintRate: 1.15, cornerBias: 0.82, missChance: 0.025 },
  // A coin toss whether the run-up tells the truth, hardly ever a miss, and
  // every other ball bends.
  insane: { honesty: 0.5, speedScale: 1.17, feintRate: 1.35, cornerBias: 1.1, missChance: 0.006, bendRate: 0.55 },
};

export function difficultyProfile(id) {
  return DIFFICULTY_PROFILE[id] || DIFFICULTY_PROFILE.medium;
}

// Build the AI taker's penalty: the real shot plus everything the keeper sees.
export function createAiPenalty(random, options = {}) {
  const profile = difficultyProfile(options.difficulty);
  const pressure = clamp(options.pressure ?? 0.5, 0, 1);
  const quick = Boolean(options.quick);
  const foot = random() < 0.78 ? 1 : -1;
  const type = pickWeighted(random, [
    ["low-corner", 0.24 + 0.08 * profile.cornerBias],
    ["half-height", 0.2],
    ["top-corner", 0.1 + 0.14 * profile.cornerBias * pressure],
    ["driven-side", 0.18],
    ["middle", 0.12],
    ["chip", options.difficulty === "easy" ? 0.025 : 0.05],
  ]);
  const shape = SHOT_TYPES[type];
  // Natural side for a right-footer is his left = world +X.
  let side = random() < 0.56 ? foot : -foot;
  if (options.keeperX && Math.abs(options.keeperX) > 0.35 && random() < 0.6 * profile.cornerBias) side = -Math.sign(options.keeperX);
  let x = side * lerp(shape.x[0], shape.x[1], random());
  let y = lerp(shape.y[0], shape.y[1], random());
  let speed = lerp(shape.speed[0], shape.speed[1], random()) * profile.speedScale * (quick ? 1.03 : 1);
  let outcomeHint = "on-target";
  const missRoll = random();
  if (missRoll < profile.missChance) {
    if (random() < 0.45) {
      y = GOAL_HEIGHT + lerp(0.25, 0.9, random());
      outcomeHint = "over";
    } else {
      x = side * (GOAL_HALF_WIDTH + lerp(0.25, 0.9, random()));
      outcomeHint = "wide";
    }
  } else if (missRoll < profile.missChance + 0.018) {
    x = side * (GOAL_HALF_WIDTH + 0.02);
    y = clamp(y, 0.4, 2.1);
    outcomeHint = "post";
  }
  let curve = side * lerp(shape.curl[0], shape.curl[1], random()) * (foot === side ? -1 : 1) * 0.6;
  // Signed metres the ball swings out of the straight line: mostly wrapped
  // round with the inside of the boot, now and then off the outside.
  let bow = 0;
  if (profile.bendRate && type !== "chip" && random() < profile.bendRate) {
    bow = (random() < 0.8 ? foot : -foot) * lerp(0.4, 0.75, random());
    speed *= 0.94;
    const flight = Math.hypot(x - SPOT.x, GOAL_LINE_Z - SPOT.z) / speed;
    curve = (8 * bow) / (flight * flight);
  }
  const strike = planStrike({ x, y }, speed, {
    curve,
    dip: type === "top-corner" ? -0.8 : type === "chip" ? 0 : -0.25,
    spin: type === "chip"
      ? { x: 6, y: 0, z: 0 }
      : bow
      ? { x: -9 - speed * 0.32, y: 70 * bow, z: side * 3 }
      : { x: -10 - speed * 0.35, y: side * (shape.strike === "side-foot" ? 14 : 7), z: side * 4 },
  });

  // ---- what the keeper sees ------------------------------------------------
  const honest = random() < profile.honesty;
  const shotYaw = Math.atan2(x - SPOT.x, GOAL_LINE_Z - SPOT.z);
  // A disguised taker plants and opens his hips clearly towards the wrong
  // side and whips the ball across himself; an honest one shows his corner.
  const fakeYaw = -Math.sign(shotYaw || side) * lerp(0.26, 0.46, random());
  const plantYaw = honest ? shotYaw * lerp(0.8, 1.2, random()) : fakeYaw;
  const hipYaw = honest ? shotYaw * lerp(0.6, 1.0, random()) : fakeYaw * 0.85 + shotYaw * 0.1;
  const feints = [];
  const rate = profile.feintRate * (quick ? 0.6 : 1);
  if (random() < 0.32 * rate) feints.push({ type: "stutter", at: lerp(0.3, 0.55, random()), span: lerp(0.14, 0.24, random()) });
  else if (!quick && random() < 0.26 * rate) feints.push({ type: "paradinha", at: lerp(0.84, 0.9, random()), duration: lerp(0.28, 0.5, random()) });
  if (random() < 0.45 * rate) feints.push({ type: "shimmy", at: lerp(0.28, 0.62, random()), dir: random() < 0.5 ? 1 : -1 });
  if (random() < 0.4 * rate) {
    const lookHonest = random() < profile.honesty;
    feints.push({ type: "look", at: lerp(0.1, 0.45, random()), dir: (lookHonest ? 1 : -1) * Math.sign(x || side) });
  }
  if (random() < 0.3 * rate) feints.push({ type: "burst", at: lerp(0.62, 0.8, random()) });
  else if (random() < 0.2) feints.push({ type: "slow-approach" });
  if (random() < 0.35 * rate) feints.push({ type: "shoulder-drop", dir: -Math.sign(x || side) * (random() < 0.7 ? 1 : -1) });

  const kicker = {
    foot,
    shotType: bow ? "side-foot" : shape.strike,
    power: clamp((speed - 10) / 18, 0.2, 1),
    // The boot goes the way the ball sets off, not where it ends up.
    shotDir: normalize3({ x: x - 3 * bow - SPOT.x, y: (y - SPOT.y) * 0.25, z: GOAL_LINE_Z - SPOT.z }),
    plantYaw,
    hipYaw,
    lean: type === "chip" ? -0.12 : y > 1.6 ? -0.06 : 0.08,
    approachAngle: lerp(0.28, 0.72, random()),
    runDistance: quick ? lerp(2.4, 3.4, random()) : lerp(3.0, 5.4, random()),
    runSpeed: lerp(2.7, 3.7, random()),
    setTime: quick ? lerp(0.25, 0.45, random()) : lerp(0.65, 1.15, random()),
    feints,
  };
  return {
    type,
    label: bow ? `弧线${shape.label}` : shape.label,
    bow,
    honest,
    outcomeHint,
    side: Math.sign(x) || side,
    target: { x, y, z: GOAL_LINE_Z },
    speed,
    strike,
    kicker,
  };
}

function normalize3(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

// ---------------------------------------------------------------------------
// Player strike: direction + power + timing, never a target point.

export const AIM = Object.freeze({
  // Radians at full stick deflection: 4.9 m outside the post, so that a fully
  // curled ball can set off there and still come back in beside it.
  maxYaw: 0.66,
  fine: 0.58, // share of the stick's travel that turns evenly; the rest comes in towards the edge
  minHeight: 0.12,
  maxHeight: 2.3,
  sweetPower: [0.55, 0.82],
  bow: 1.3, // metres a fully curled ball swings out of the straight line
});

// Fine near the middle, where the goal is, and quick towards the edge.
const stickYaw = (stick) => (AIM.fine * stick + (1 - AIM.fine) * stick ** 3) * AIM.maxYaw;

const CHARGE_TIME = 1.05; // seconds from nothing to full power

/** Power after holding for `seconds`: up to too much, back down to nothing, and up again. */
export function chargePower(seconds) {
  const phase = (Math.max(0, seconds) / CHARGE_TIME) % 2;
  return phase <= 1 ? phase : 2 - phase;
}

// `yaw` is the way the ball sets off; curl then carries it away from that
// line, so `x` is where it gets to.
export function aimToIntent(aim) {
  const yaw = stickYaw(clamp(aim.yaw, -1, 1));
  const dz = GOAL_LINE_Z - SPOT.z;
  return {
    x: Math.tan(yaw) * dz + 4 * AIM.bow * clamp(aim.curl || 0, -1, 1),
    y: lerp(AIM.minHeight, AIM.maxHeight, clamp(aim.loft, 0, 1)),
    yaw,
  };
}

// The arrow on the grass, as a quadratic curve: it leaves the way the ball
// does, and following its head on gets you to where the ball is going.
export function aimArrow(aim, length = 3.6) {
  const { x, y, yaw } = aimToIntent(aim);
  const along = (d) => ({ x: SPOT.x + Math.sin(yaw) * d, y: 0.03, z: SPOT.z + Math.cos(yaw) * d });
  const bend = along(length / 2);
  const rest = { x: x - bend.x, y: y - bend.y, z: GOAL_LINE_Z - bend.z };
  const k = length / 2 / Math.hypot(rest.x, rest.y, rest.z);
  return {
    start: along(0.35),
    bend,
    end: { x: bend.x + rest.x * k, y: bend.y + rest.y * k, z: bend.z + rest.z * k },
  };
}

export function timingGrade(offset) {
  if (offset == null) return { grade: "none", label: "", factor: 1 };
  const a = Math.abs(offset);
  if (a < 0.055) return { grade: "perfect", label: "完美时机", factor: 0.42 };
  if (a < 0.12) return { grade: "good", label: "时机不错", factor: 0.72 };
  return { grade: "poor", label: offset < 0 ? "按早了" : "按晚了", factor: 1.45 };
}

export function playerStrike(aim, power, timingOffset, random = Math.random) {
  const intent = aimToIntent(aim);
  const p = clamp(power, 0, 1);
  const timing = timingGrade(timingOffset);
  // Power sets the pace (a weak strike gives the keeper time to react);
  // past the sweet spot the strike gets wild and climbs.
  // Curl costs a little of the pace and the accuracy.
  const curl = clamp(aim.curl || 0, -1, 1);
  const bend = Math.abs(curl);
  const speed = (11.5 + 16 * p) * (1 - 0.1 * bend);
  const over = clamp((p - AIM.sweetPower[1]) / (1 - AIM.sweetPower[1]), 0, 1);
  const edge = clamp((Math.abs(intent.x) - 2.4) / 1.6, 0, 1);
  const sigma = (0.11 + 0.2 * edge + 1.4 * over + 0.06 * Math.abs(aim.loft - 0.35)) * timing.factor * (1 + 0.45 * bend);
  const errX = gaussian(random) * sigma;
  const errY = gaussian(random) * sigma * 0.7;
  // Too much power lifts the ball; a weak strike sits up for the keeper.
  const lift = over * 2.0 + over * over * 1.0 + (p < 0.3 ? -0.08 : 0);
  const target = {
    x: intent.x + errX,
    y: Math.max(0.1, intent.y + lift + errY),
  };
  const side = Math.sign(target.x) || 1;
  // It sets off along the line he aimed and bends away from it.
  const flight = Math.hypot(target.x - SPOT.x, GOAL_LINE_Z - SPOT.z) / speed;
  const curve = side * clamp(Math.abs(intent.x) / 3.5, 0, 1) * 0.5 * (1 - bend) + (8 * AIM.bow * curl) / (flight * flight);
  const strike = planStrike(target, speed, {
    curve,
    dip: aim.loft > 0.7 ? -0.6 : -0.2,
    spin: { x: -9 - speed * 0.32, y: side * 8 * (1 - bend) + 42 * curl, z: side * 3 },
  });
  return { intent, target, speed, power: p, curl, sigma, timing, strike };
}

// ---------------------------------------------------------------------------
// AI keeper against the player's strike.

const GLOVES_AHEAD = 0.42; // his hands meet the ball this far in front of him
const CENTRAL_BALL = 0.75; // closer to the middle than this, he saves it standing

// How often he reads the side, how much his dive is off, and how long he waits.
const KEEPER_PROFILE = {
  easy: { read: 0.4, error: 1, patience: 0 },
  medium: { read: 0.48, error: 1, patience: 0 },
  hard: { read: 0.55, error: 1, patience: 0 },
  extreme: { read: 0.6, error: 1, patience: 0.03 },
  insane: { read: 0.76, error: 0.5, patience: 0.03 },
};

export function chooseAiDive(strikeResult, difficulty, random = Math.random, tells = {}) {
  const { read, error, patience } = KEEPER_PROFILE[difficulty] || KEEPER_PROFILE.medium;
  const gamble = random();
  // A ball that starts one way and bends the other is harder to read and to meet.
  const bend = Math.abs(strikeResult.curl || 0);
  // Where the ball will cross the keeper's line.
  const v = strikeResult.strike.velocity;
  const a = strikeResult.strike.curveForce;
  const drag = 0.035;
  const travel = (KEEPER_Z - GLOVES_AHEAD - SPOT.z) / v.z;
  const t = -Math.log(1 - drag * travel) / drag;
  const atKeeper = {
    x: SPOT.x + v.x * travel + 0.5 * a.x * t * t,
    y: SPOT.y + v.y * travel + 0.5 * (GRAVITY + a.y) * t * t,
  };
  // An easy ball he goes to meet exactly, with both hands behind it.
  const margin = holdMargin(atKeeper.x, atKeeper.y, strikeResult.speed);
  const easy = margin >= -0.5;
  // A slow ball gives the keeper time to react rather than guess.
  const slowBonus = clamp((20.5 - strikeResult.speed) / 5, 0, 1) * 0.68;
  let guessRight = random() < read + slowBonus + 0.2 * clamp(margin / 6, 0, 1) + (tells.obvious ? 0.15 : 0) - 0.16 * bend;
  // Straight down the middle there is no corner to read: either he holds his
  // ground, or he has gone, and a keeper who has gone has gone all the way.
  const central = Math.abs(atKeeper.x) < CENTRAL_BALL;
  const stays = gamble < (central ? read * 0.8 + slowBonus * 0.9 : easy ? 0 : 0.12);
  if (central) guessRight = stays;
  let dive;
  if (stays) {
    dive = { x: central ? atKeeper.x : clamp(atKeeper.x, -0.6, 0.6) * (guessRight ? 1 : 0.2), y: clamp(atKeeper.y, 0.12, 2.35) };
  } else if (guessRight) {
    // The slower the ball, the more precisely the keeper can adjust his dive.
    const miss = easy ? 0 : (0.1 + 0.3 * clamp((strikeResult.speed - 15) / 11, 0, 1)) * error * (1 + 0.6 * bend);
    dive = {
      x: atKeeper.x + gaussian(random) * miss,
      y: clamp(atKeeper.y + gaussian(random) * miss * 0.8, 0.15, 2.35),
    };
    if (!easy && Math.abs(dive.x) < 0.9) dive.x = Math.sign(dive.x || 1) * 0.9 + gaussian(random) * 0.1;
  } else {
    // Sold on a corner: a full-length dive towards it, never a token lean.
    const side = central ? (random() < 0.5 ? 1 : -1) : -Math.sign(atKeeper.x);
    dive = { x: side * lerp(2.75, 3.35, random()), y: lerp(0.3, 1.9, random()) };
  }
  // Keepers commit at or just before contact; the best wait a touch longer.
  const delay = lerp(-0.08, 0.06, random()) + patience;
  // Time from the dive's start until the ball reaches the keeper's line.
  const arrival = Math.max(0.2, t - delay);
  return { target: dive, delay, guessRight, stays, margin, arrival: guessRight || stays ? arrival : undefined };
}
