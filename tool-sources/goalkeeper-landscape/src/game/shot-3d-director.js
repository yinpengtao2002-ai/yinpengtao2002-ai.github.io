import { ROUND_SECONDS } from "../config/game-config.js";
import { clamp } from "../math/vector.js";
import { createAiPenalty, planStrike, SPOT } from "./penalty-kick.js";
import { buildKickerPlan } from "./athlete-motion.js";

const launcherCenterOrigin = { x: SPOT.x, y: SPOT.y, z: SPOT.z };

export const SHOT_3D = {
  gravity: -9.81,
  origin: launcherCenterOrigin,
  netPlaneZ: 4.65,
  goalHalfWidth: 3.66,
  goalHeight: 2.44,
  earlyCueDuration: 0.82,
  lateCueDuration: 0.46,
  kickDuration: 0.14,
  earlyFlightTime: 0.57,
  lateFlightTime: 0.42,
};

export const DEFAULT_SHOT_DIFFICULTY = "medium";

export const SHOT_EASTER_EGG = Object.freeze({
  frameChance: 0.005,
  wideChance: 0.003,
  totalChance: 0.008,
});

export const SHOT_DIFFICULTIES = {
  easy: {
    id: "easy",
    label: "容易",
    pressureOffset: -0.18,
    cueScale: 1.16,
    flightScale: 1.12,
    curveScale: 0.78,
  },
  medium: {
    id: "medium",
    label: "中等",
    pressureOffset: 0,
    cueScale: 1,
    flightScale: 1,
    curveScale: 1,
  },
  hard: {
    id: "hard",
    label: "困难",
    pressureOffset: 0.18,
    cueScale: 0.88,
    flightScale: 0.86,
    curveScale: 1.18,
  },
  extreme: {
    id: "extreme",
    label: "极难",
    pressureOffset: 0.42,
    cueScale: 0.68,
    flightScale: 0.7,
    curveScale: 1.46,
  },
  insane: {
    id: "insane",
    label: "地狱",
    pressureOffset: 0.8,
    cueScale: 0.6,
    flightScale: 0.62,
    curveScale: 1.6,
  },
};

export function resolveShotDifficulty(id) {
  return SHOT_DIFFICULTIES[id] || SHOT_DIFFICULTIES[DEFAULT_SHOT_DIFFICULTY];
}

export function resolveEasterEggShotVariant(roll) {
  var value = Number.isFinite(roll) ? roll : 1;
  if (value < SHOT_EASTER_EGG.frameChance) return "frame";
  if (value < SHOT_EASTER_EGG.totalChance) return "wide";
  return "standard";
}

function makeRandom(seed) {
  var value = (seed || 1) >>> 0;
  return function random() {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function difficultyFromElapsed3D(elapsed) {
  return clamp((elapsed || 0) / ROUND_SECONDS, 0, 1);
}

export function planBallisticVelocity(origin, target, flightTime, acceleration) {
  return {
    x: (target.x - origin.x - 0.5 * acceleration.x * flightTime * flightTime) / flightTime,
    y: (target.y - origin.y - 0.5 * acceleration.y * flightTime * flightTime) / flightTime,
    z: (target.z - origin.z - 0.5 * acceleration.z * flightTime * flightTime) / flightTime,
  };
}

export function predictShotPosition(ballPlan, time) {
  var acceleration = getShotAcceleration(ballPlan);
  return {
    x: ballPlan.origin.x + ballPlan.velocity.x * time + 0.5 * acceleration.x * time * time,
    y: ballPlan.origin.y + ballPlan.velocity.y * time + 0.5 * acceleration.y * time * time,
    z: ballPlan.origin.z + ballPlan.velocity.z * time + 0.5 * acceleration.z * time * time,
  };
}

export function getShotAcceleration(ballPlan) {
  return {
    x: ballPlan.curveForce?.x || 0,
    y: SHOT_3D.gravity + (ballPlan.curveForce?.y || 0),
    z: ballPlan.curveForce?.z || 0,
  };
}

export function createShot3DDirector(options = {}) {
  var seed = options.seed || Math.floor(Math.random() * 1000000);
  var elapsed = options.elapsed || 0;
  var shotDifficulty = resolveShotDifficulty(options.difficulty);
  var random = makeRandom(seed);
  return {
    seed: seed,
    difficulty: shotDifficulty.id,
    shotIndex: 0,
    phase: "cue",
    phaseTime: 0,
    cooldown: 0,
    quick: Boolean(options.quick),
    currentShot: createShot3D({
      random: random,
      elapsed: elapsed,
      shotId: 0,
      difficulty: shotDifficulty.id,
      keeperX: options.keeperX || 0,
      quick: Boolean(options.quick),
    }),
  };
}

export function getAdaptivePenaltySide(random, keeperX = 0, difficulty = DEFAULT_SHOT_DIFFICULTY) {
  if (difficulty === "extreme" && Math.abs(keeperX) >= 0.32 && random() < 0.84) {
    return keeperX < 0 ? 1 : -1;
  }
  return random() > 0.5 ? 1 : -1;
}

export function createShot3D(context) {
  var random = context.random;
  var shotDifficulty = resolveShotDifficulty(context.difficulty);
  var difficulty = difficultyFromElapsed3D(context.elapsed || 0);
  var shotPressure = clamp(difficulty + shotDifficulty.pressureOffset, 0, 1);
  var penalty = createAiPenalty(random, {
    difficulty: shotDifficulty.id,
    pressure: shotPressure,
    keeperX: context.keeperX || 0,
    quick: Boolean(context.quick),
  });
  var forcedVariant = Number.isFinite(context.easterEggRoll) ? resolveEasterEggShotVariant(context.easterEggRoll) : "standard";
  var easterEggPart = null;
  if (forcedVariant !== "standard") {
    var forcedSide = penalty.side || 1;
    var forcedTarget = forcedVariant === "frame"
      ? { x: forcedSide * (SHOT_3D.goalHalfWidth + 0.04), y: 1.05 }
      : { x: forcedSide * (SHOT_3D.goalHalfWidth + 1.1), y: 0.9 };
    easterEggPart = forcedVariant === "frame" ? (forcedSide < 0 ? "left-post" : "right-post") : (forcedSide < 0 ? "wide-left" : "wide-right");
    penalty.target = { ...forcedTarget, z: SHOT_3D.netPlaneZ };
    penalty.strike = planStrike(forcedTarget, 22, { curve: 0, dip: 0 });
    penalty.outcomeHint = forcedVariant;
  }
  var kicker = buildKickerPlan({ ball: SPOT, ...penalty.kicker });
  var strike = penalty.strike;
  var side = penalty.side;
  return {
    shotId: context.shotId || 0,
    difficulty: shotDifficulty.id,
    shotVariant: forcedVariant !== "standard" ? forcedVariant : penalty.outcomeHint === "on-target" ? "standard" : penalty.outcomeHint,
    easterEggPart: easterEggPart,
    shotType: penalty.type,
    shotLabel: penalty.label,
    honestTells: penalty.honest,
    cue: {
      lean: side < 0 ? "left" : "right",
      swing: penalty.kicker.shotType,
      foot: penalty.kicker.foot > 0 ? "right" : "left",
      side: side,
      plant: penalty.honest ? "honest" : "disguised",
    },
    cueDuration: kicker.contactTime,
    kickDuration: 0,
    flightTime: strike.flightTime,
    origin: strike.origin,
    target: strike.target,
    curveForce: strike.curveForce,
    kicker: kicker,
    ballPlan: {
      origin: strike.origin,
      target: strike.target,
      velocity: strike.velocity,
      angularVelocity: strike.angularVelocity,
      curveForce: strike.curveForce,
      radius: 0.11,
      flightTime: strike.flightTime,
      spin: strike.angularVelocity,
      shotVariant: forcedVariant !== "standard" ? forcedVariant : penalty.outcomeHint,
      easterEggPart: easterEggPart,
    },
  };
}

export function updateShot3DDirector(director, dt, elapsed, difficulty = director.difficulty, context = {}) {
  if (director.phase === "cooldown") {
    var cooldown = Math.max(0, director.cooldown - dt);
    if (cooldown > 0) return { ...director, cooldown: cooldown };
    var shotIndex = director.shotIndex + 1;
    var random = makeRandom(director.seed + shotIndex * 37 + 11);
    var shotDifficulty = resolveShotDifficulty(difficulty);
    return {
      ...director,
      difficulty: shotDifficulty.id,
      shotIndex: shotIndex,
      phase: "cue",
      phaseTime: 0,
      cooldown: 0,
      currentShot: createShot3D({
        random: random,
        elapsed: elapsed,
        shotId: shotIndex,
        difficulty: shotDifficulty.id,
        keeperX: context.keeperX || 0,
        quick: Boolean(director.quick),
      }),
    };
  }

  if (director.phase === "cue") {
    var cueTime = director.phaseTime + dt;
    var launchAt = director.currentShot.cueDuration + director.currentShot.kickDuration;
    if (cueTime < launchAt) {
      return { ...director, phaseTime: cueTime };
    }
    return {
      ...director,
      phase: "live",
      phaseTime: 0,
    };
  }

  return {
    ...director,
    phaseTime: director.phaseTime + dt,
  };
}

export function completeShot3D(director, cooldown = 0.38) {
  return {
    ...director,
    phase: "cooldown",
    phaseTime: 0,
    cooldown: cooldown,
  };
}
