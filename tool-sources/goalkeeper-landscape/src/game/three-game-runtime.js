import { Quaternion, Vector3 } from "three";
import { setDatasetValue } from "../ui/dataset.js";
import { createAudioEngine } from "../audio/audio-engine.js";
import { AIM, KEEPER_Z, SPOT, chargePower, chooseAiDive, playerStrike, timingGrade, aimToIntent } from "./penalty-kick.js";
import { buildKickerPlan } from "./athlete-motion.js";
import { createShotControls } from "../ui/shot-controls.js";
import { createReplayOverlay } from "../ui/replay-overlay.js";
import { MAX_CONCEDED } from "../config/game-config.js";
import { getContactEventSignature } from "./contact-event.js";
import { readGamePreferences, saveGamePreferences } from "./game-preferences.js";
import { createRuntimeLifecycle } from "./runtime-lifecycle.js";
import {
  createGloveImpactCandidate,
  finalizeGloveImpactReview,
  selectGloveImpactCandidate,
} from "./glove-impact-review.js";
import {
  createGameState,
  getModeDifficulty,
  recordGoal,
  recordMiss,
  recordPenaltyTeamKick,
  recordSave,
  recordShootingKick,
  resolveGameMode,
  startRound,
  tickRound,
  togglePause,
} from "./game-state.js";
import { countTrainingKicks } from "./shooting-training.js";
import {
  completeShot3D,
  createShot3DDirector,
  updateShot3DDirector,
} from "./shot-3d-director.js";
import { createPointerInput } from "../input/pointer-input.js";
import {
  GLOVE_3D,
  createGloveController,
  getTouchGlovePointer,
  resolveInputPointerWorldTarget,
  updateGloveController,
} from "../input/glove-controller.js";
import { createRapierGoalkeeperWorld } from "../physics/rapier-world.js";
import { resolveGoalNetCollision, stopBehindNet } from "../physics/goal-net-geometry.js";
import { bounceOffBoard } from "../config/boards.js";
import { createGoalkeeperScene } from "../three/goalkeeper-scene.js";
import {
  createContextRecoveryReloadFallback,
  createWebGLContextRecovery,
} from "../three/webgl-context-recovery.js";
import { createHud } from "../ui/hud.js";
import { setKeeperBootState } from "../ui/boot-state.js";
import {
  getStageRenderBounds,
  requestLandscapeOrientation,
  shouldForceMobileLandscape,
  syncMobileLandscape,
} from "../ui/mobile-landscape.js";

export const DEBUG_FORCE_GLOVE_SETTLE_DT = 1 / 30;
export const DEBUG_FORCE_GLOVE_HOLD_SECONDS = 0.45;
export const ROUND_INTRO_SECONDS = 1.8;
export const CAUGHT_SAVE_REPLAY_STYLE = "caught-save-drop-replay";
export const PARRIED_SAVE_REPLAY_STYLE = "parried-save-deflection-replay";
export const GROUND_CONTACT_AUDIO_COOLDOWN = 0.28;
export const OUTCOME_HUD_HOLD_SECONDS = 0.82;
export const PENALTY_TEAM_KICK_DELAY = 0.96;
export const PENALTY_ROUND_SCORE_HOLD_SECONDS = 1.8;
export const PENALTY_KICK_COUNTDOWN_SECONDS = 3;
export const PENALTY_NEXT_SHOT_DELAY = PENALTY_TEAM_KICK_DELAY + PENALTY_ROUND_SCORE_HOLD_SECONDS;
const GROUND_FEEDBACK_DURATION = 0.62;
const PARRIED_ROLLING_DAMPING_60HZ = 0.993;
const PARRIED_ROLLING_SPIN_DAMPING_60HZ = 0.996;
const PARRIED_GROUND_TANGENTIAL_RETENTION = 0.91;
const PARRIED_GROUND_SPIN_RETENTION = 0.9;
const PARRIED_MIN_BOUNCE_SPEED = 0.26;
const AIRBORNE_LINEAR_DAMPING_60HZ = 0.998;
const AIRBORNE_SPIN_DAMPING_60HZ = 0.997;
const MAX_REPLAY_FRAME_SECONDS = 0.5;
// Long enough to read the result or ask for a replay before the next ball.
export const SHOOTING_NEXT_KICK_DELAY = 1.3;
export const SAVE_ASSIST_MARGIN = 0.3;

function clamp01(value) {
  return Math.max(0, Math.min(1, value || 0));
}

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value || 0));
}

export function advanceRoundIntroTimer(timer, dt) {
  return Math.max(0, (timer || 0) - Math.max(0, dt || 0));
}

export function getRoundIntroCue(timer) {
  var remaining = Math.max(0, timer || 0);
  if (remaining <= 0) return { visible: false, label: "" };
  return { visible: true, label: String(Math.max(1, Math.ceil(remaining))) };
}

export function getPenaltyCountdownCue(timer, state = {}) {
  var remaining = Math.max(0, timer || 0);
  if (state?.mode !== "penalty" || remaining <= 0) {
    return { visible: false, label: "", kicker: "", ariaLabel: "" };
  }
  var count = String(Math.max(1, Math.ceil(remaining)));
  var roundPrefix = state.shootout?.suddenDeath ? "骤死第 " : "第 ";
  var kicker = roundPrefix + String(state.shootout?.round || 1) + " 轮";
  return {
    visible: true,
    label: count,
    kicker,
    ariaLabel: kicker + "点球，" + count + " 秒后射门",
  };
}

export function getPlayerKickCue(state, number) {
  if (state?.mode === "shooting") {
    var { taken, total } = countTrainingKicks(state.training);
    var kicker = "第 " + String(taken + 1) + " / " + String(total) + " 脚";
    return { visible: true, label: number + "号", kicker, ariaLabel: kicker };
  }
  return { visible: true, label: number + "号", kicker: "我方主罚", ariaLabel: "我方主罚" };
}

export function applyForcedGloveTarget(controller, target) {
  return {
    ...controller,
    center: target,
    previousCenter: target,
    velocity: { x: 0, y: 0, z: 0 },
    inputMode: "debug",
    left: { x: target.x - GLOVE_3D.spread, y: target.y, z: target.z },
    right: { x: target.x + GLOVE_3D.spread, y: target.y, z: target.z },
    target: {
      center: target,
      left: { x: target.x - GLOVE_3D.spread, y: target.y, z: target.z },
      right: { x: target.x + GLOVE_3D.spread, y: target.y, z: target.z },
      spread: GLOVE_3D.spread,
      colliderRadius: GLOVE_3D.colliderRadius,
    },
  };
}

export function createDebugSavePlan() {
  return {
    origin: { x: 0, y: 1.25, z: 2.35 },
    target: { x: 0, y: 1.25, z: 4.65 },
    velocity: { x: 0, y: 0, z: 22 },
    angularVelocity: { x: 0, y: 10, z: 0 },
    curveForce: { x: 0, y: 0, z: 0 },
    radius: 0.11,
  };
}

export function createDebugFramePlan() {
  return {
    origin: { x: -2.85, y: 1.25, z: 2.2 },
    target: { x: -3.72, y: 1.25, z: 4.65 },
    velocity: { x: -7.4, y: 0, z: 20.5 },
    angularVelocity: { x: 0, y: 16, z: 0 },
    curveForce: { x: 0, y: 0, z: 0 },
    radius: 0.11,
  };
}

export function createDebugGrazeGoalPlan() {
  return {
    origin: { x: 0.38, y: 1.25, z: 2.7 },
    target: { x: 0.38, y: 1.25, z: 4.65 },
    velocity: { x: 0, y: 0, z: 28 },
    angularVelocity: { x: 0, y: 10, z: 0 },
    curveForce: { x: 0, y: 0, z: 0 },
    radius: 0.11,
  };
}

function makeCloseMissPlan() {
  return {
    origin: { x: 0, y: 1.2, z: 3.55 },
    target: { x: 0, y: 1.2, z: 4.65 },
    velocity: { x: 0, y: 0, z: 24 },
    angularVelocity: { x: 0, y: 12, z: 0 },
    curveForce: { x: 0, y: 0, z: 0 },
    radius: 0.11,
  };
}

export function getReplayDurationForOutcome(outcome) {
  return getLingeringBallDurationForOutcome(outcome) || getNextShotDelayForOutcome(outcome);
}

export function getLingeringBallDurationForOutcome(outcome) {
  if (outcome === "save") return 5;
  return 0;
}

export function getNextShotDelayForOutcome(outcome) {
  if (outcome === "goal") return 1.08;
  if (outcome === "save") return 1.32;
  return 0.58;
}

export function getHudStateForOutcomeHold(state, handledOutcome, outcomeTimer) {
  if (!state || state.ended || !handledOutcome) return state;
  if ((outcomeTimer || 0) <= OUTCOME_HUD_HOLD_SECONDS) return state;
  if (!["save", "goal", "miss", "frame"].includes(state.message)) return state;

  return {
    ...state,
    message: "play",
    lastSavePoints: state.message === "save" ? 0 : state.lastSavePoints,
  };
}

export function getAudioCueForContactType(type) {
  if (type === "catch" || type === "keeper-catch") return "catch";
  if (type === "glove") return "save";
  if (type === "net") return "goal";
  if (type === "frame") return "frame";
  return null;
}

export function getOutcomeAudioEvent(state, previousState = null) {
  if (!state) return null;
  if (state.ended && !previousState?.ended) return "round-end";
  if (state.message === "save" && (state.streak || 0) >= 3) return "save-streak";
  if (state.message === "save") return "clean-save";
  if (state.mode !== "penalty" && state.message === "goal" && !state.ended && (state.conceded || 0) >= MAX_CONCEDED - 1) return "danger-goal";
  if (state.message === "goal") return "goal-net";
  if (state.message === "frame") return "frame-rattle";
  return null;
}

export function getPenaltySequenceAction(state, outcomeTimer, teamResolved) {
  if (state?.mode !== "penalty") return "standard";
  if (state.ended || state.shootout?.ended) return "complete";
  if (!teamResolved && state.shootout?.phase === "team-kick" && outcomeTimer >= PENALTY_TEAM_KICK_DELAY) {
    return "player-kick";
  }
  if (teamResolved && outcomeTimer >= PENALTY_NEXT_SHOT_DELAY) return "next-shot";
  return "wait";
}

export function getPenaltyTeamAnnouncement(state) {
  var event = state?.shootout?.lastEvent;
  if (state?.mode !== "penalty" || event?.side !== "team") return "";
  var label = event.result === "goal" ? "我方罚进" : "我方未进";
  return label + " · " + String(state.shootout.teamGoals || 0) + ":" + String(state.shootout.opponentGoals || 0);
}

export function getPenaltyRoundBreak(state) {
  var shootout = state?.shootout;
  var event = shootout?.lastEvent;
  if (state?.mode !== "penalty" || state.ended || !shootout || event?.side !== "team") {
    return {
      visible: false,
      round: 0,
      roundLabel: "",
      scoreText: "",
      teamResultLabel: "",
      teamGoals: shootout?.teamGoals || 0,
      opponentGoals: shootout?.opponentGoals || 0,
    };
  }
  var round = event.round || Math.max(shootout.teamKicks?.length || 0, shootout.opponentKicks?.length || 0, 1);
  var roundPrefix = shootout.suddenDeath ? "骤死第 " : "第 ";
  return {
    visible: true,
    round,
    roundLabel: roundPrefix + String(round) + " 轮结束",
    scoreText: String(shootout.teamGoals || 0) + " : " + String(shootout.opponentGoals || 0),
    teamResultLabel: event.result === "goal" ? "我方罚进" : "我方未进",
    teamGoals: shootout.teamGoals || 0,
    opponentGoals: shootout.opponentGoals || 0,
  };
}

export function prepareNextPenaltyShot(director, elapsed, difficulty, keeperX) {
  var completed = completeShot3D({ ...director, difficulty });
  return updateShot3DDirector(completed, 1, elapsed, difficulty, { keeperX });
}

export function getGroundContactAudioEvent(feedback) {
  if (!feedback?.active || !feedback.point) return null;
  if ((feedback.age || 0) > 0.08) return null;
  if ((feedback.intensity || 0) < 0.18) return null;
  if ((feedback.speed || 0) < 1.2 && (feedback.impactSpeed || 0) < 0.8) return null;
  return "court-skid";
}

export function shouldPlayLingeringGroundAudio(director) {
  return director?.phase !== "live";
}

export function getMissMessageForBall(ball) {
  return ball?.lastContact?.type === "frame" ? "frame" : "miss";
}

export function captureGloveImpactCandidate(current, ball) {
  return selectGloveImpactCandidate(current, createGloveImpactCandidate(ball?.lastContact));
}

export function publishGloveImpactReview(candidate, ball) {
  return finalizeGloveImpactReview(candidate, ball?.outcome);
}

function cloneVector(value) {
  if (!value) return null;
  return {
    x: value.x || 0,
    y: value.y || 0,
    z: value.z || 0,
  };
}

function advanceGroundFeedback(feedback, dt) {
  if (!feedback) return null;
  var duration = feedback.duration || GROUND_FEEDBACK_DURATION;
  var age = (feedback.age || 0) + Math.max(0, dt || 0);
  var fade = clamp01(1 - age / duration);
  var intensity = (feedback.baseIntensity || feedback.intensity || 0) * fade;
  return {
    ...feedback,
    age,
    duration,
    intensity,
    active: age < duration && intensity > 0.04,
  };
}

function createGroundFeedback(position, velocity, impactSpeed) {
  var horizontalSpeed = Math.hypot(velocity.x || 0, velocity.z || 0);
  var speed = Math.max(horizontalSpeed, impactSpeed || 0);
  var baseIntensity = clamp01(Math.abs(impactSpeed || 0) / 7 + horizontalSpeed / 16);
  return {
    active: true,
    age: 0,
    duration: GROUND_FEEDBACK_DURATION,
    intensity: baseIntensity,
    baseIntensity,
    speed: horizontalSpeed,
    point: {
      x: position.x || 0,
      y: 0.012,
      z: position.z || 0,
    },
    direction: {
      x: horizontalSpeed > 0.001 ? (velocity.x || 0) / horizontalSpeed : 0,
      y: 0,
      z: horizontalSpeed > 0.001 ? (velocity.z || 0) / horizontalSpeed : -1,
    },
    impactSpeed: Math.abs(impactSpeed || 0),
    skidLength: 0.28 + clamp01(speed / 10) * 0.62,
  };
}

function createRollingGroundFeedback(position, velocity, existingFeedback = null) {
  var horizontalSpeed = Math.hypot(velocity.x || 0, velocity.z || 0);
  if (horizontalSpeed < 0.42) return {
    ...(existingFeedback || {}),
    active: false,
    intensity: 0,
    speed: horizontalSpeed,
  };

  if (existingFeedback) {
    return {
      ...existingFeedback,
      speed: horizontalSpeed,
      point: {
        x: position.x || 0,
        y: 0.012,
        z: position.z || 0,
      },
      direction: {
        x: horizontalSpeed > 0.001 ? (velocity.x || 0) / horizontalSpeed : 0,
        y: 0,
        z: horizontalSpeed > 0.001 ? (velocity.z || 0) / horizontalSpeed : -1,
      },
    };
  }

  var baseIntensity = clamp01(horizontalSpeed / 10) * 0.42;
  return {
    active: true,
    age: 0.12,
    duration: GROUND_FEEDBACK_DURATION,
    intensity: Math.max(0.06, baseIntensity),
    baseIntensity: Math.max(0.08, baseIntensity),
    speed: horizontalSpeed,
    point: {
      x: position.x || 0,
      y: 0.012,
      z: position.z || 0,
    },
    direction: {
      x: horizontalSpeed > 0.001 ? (velocity.x || 0) / horizontalSpeed : 0,
      y: 0,
      z: horizontalSpeed > 0.001 ? (velocity.z || 0) / horizontalSpeed : -1,
    },
    impactSpeed: 0,
    skidLength: 0.28 + clamp01(horizontalSpeed / 9) * 0.52,
  };
}

function getSaveReplayStyle(ball) {
  if (ball?.saveReplayStyle) return ball.saveReplayStyle;
  var outcome = ball?.outcome;
  if (outcome !== "saved" && outcome !== "save") return null;
  if (ball?.lastContact?.type === "catch") return CAUGHT_SAVE_REPLAY_STYLE;
  if (ball?.lastContact?.type === "glove") return PARRIED_SAVE_REPLAY_STYLE;
  return null;
}

function initializeSaveReplay(ball) {
  var saveReplayStyle = getSaveReplayStyle(ball);
  if (!saveReplayStyle || ball.replayInitialized) return ball;

  var velocity = cloneVector(ball.velocity) || { x: 0, y: 0, z: 0 };
  var angularVelocity = cloneVector(ball.angularVelocity) || { x: 0, y: 0, z: 0 };
  var contact = ball.lastContact || {};

  if (saveReplayStyle === CAUGHT_SAVE_REPLAY_STYLE) {
    var sideDrift = Math.sign(ball.position?.x || contact.point?.x || 0) * 0.18;
    return {
      ...ball,
      saveReplayStyle,
      replayInitialized: true,
      velocity: {
        x: clampNumber(velocity.x * 0.08 + sideDrift, -0.72, 0.72),
        y: clampNumber(velocity.y * 0.06 - 0.64, -1.18, -0.34),
        z: clampNumber(velocity.z * 0.06 - 0.46, -0.94, -0.28),
      },
      angularVelocity: {
        x: clampNumber(angularVelocity.x * 0.12 - 1.4, -3.2, 2.2),
        y: clampNumber(angularVelocity.y * 0.1 + sideDrift * 5, -3.2, 3.2),
        z: clampNumber(angularVelocity.z * 0.08, -1.4, 1.4),
      },
    };
  }

  return {
    ...ball,
    saveReplayStyle,
    replayInitialized: true,
    velocity,
    angularVelocity,
    trajectoryContinuity: "physics-preserved",
  };
}

const spinAxis = new Vector3(), spinStep = new Quaternion();
// What stands behind the goal: the back of the net, and the boards.
function stopByObstacle(previous, position, velocity, radius) {
  return stopBehindNet(previous, position, velocity, radius) || bounceOffBoard(previous, position, velocity, radius);
}

function advanceLingeringBall(ball, dt) {
  ball = initializeSaveReplay(ball);
  var radius = ball.radius || 0.11;
  const q = ball.rotation;
  const rotation = q ? new Quaternion(q.x, q.y, q.z, q.w) : new Quaternion();
  var position = cloneVector(ball.position) || { x: 0, y: radius, z: 0 };
  var velocity = cloneVector(ball.velocity) || { x: 0, y: 0, z: 0 };
  var angularVelocity = cloneVector(ball.angularVelocity) || { x: 0, y: 0, z: 0 };
  var netContact = ball.netContact || null;
  var groundFeedback = advanceGroundFeedback(ball.groundFeedback, dt);
  var remaining = Math.max(0, Math.min(dt, 0.75));
  var step = 1 / 60;

  while (remaining > 0) {
    var h = Math.min(step, remaining);
    spinAxis.copy(angularVelocity);
    const spin = spinAxis.length();
    if (spin) rotation.premultiply(spinStep.setFromAxisAngle(spinAxis.divideScalar(spin), spin * h));
    var previousPosition = cloneVector(position);
    var horizontalSpeed = Math.hypot(velocity.x || 0, velocity.z || 0);
    var rollingOnGround = position.y <= radius + 0.002 && Math.abs(velocity.y || 0) < 0.08;

    if (rollingOnGround) {
      position.y = radius;
      velocity.y = 0;
      position.x += velocity.x * h;
      position.z += velocity.z * h;

      var isCaughtReplay = ball.saveReplayStyle === CAUGHT_SAVE_REPLAY_STYLE;
      var rollingDamping = isCaughtReplay ? 0.946 : PARRIED_ROLLING_DAMPING_60HZ;
      var rollingSpinDamping = isCaughtReplay ? 0.962 : PARRIED_ROLLING_SPIN_DAMPING_60HZ;
      var dampingFactor = Math.pow(rollingDamping, h * 60);
      var spinDampingFactor = Math.pow(rollingSpinDamping, h * 60);
      velocity.x *= dampingFactor;
      velocity.z *= dampingFactor;
      angularVelocity.x *= spinDampingFactor;
      angularVelocity.y *= spinDampingFactor;
      angularVelocity.z *= spinDampingFactor;

      if (!isCaughtReplay && horizontalSpeed >= 0.12) {
        var rollingBlend = 1 - Math.pow(0.82, h * 60);
        var targetAngularX = (velocity.z || 0) / radius;
        var targetAngularZ = -(velocity.x || 0) / radius;
        angularVelocity.x += (targetAngularX - angularVelocity.x) * rollingBlend;
        angularVelocity.z += (targetAngularZ - angularVelocity.z) * rollingBlend;
      }

      if (horizontalSpeed < 0.12) {
        velocity.x = 0;
        velocity.z = 0;
        const stopSpin = Math.pow(.82, h * 60);
        angularVelocity.x *= stopSpin;
        angularVelocity.y *= stopSpin;
        angularVelocity.z *= stopSpin;
      }

      groundFeedback = createRollingGroundFeedback(position, velocity, groundFeedback);
      var rollingNetResult = resolveGoalNetCollision({
        previousPosition,
        position,
        velocity,
        angularVelocity,
        radius,
        netContact,
        sourceContact: ball.lastContact,
      }, h);
      position = rollingNetResult.position;
      velocity = rollingNetResult.velocity;
      angularVelocity = rollingNetResult.angularVelocity;
      netContact = rollingNetResult.netContact;
      var rollingStop = !netContact?.inside && stopByObstacle(previousPosition, position, velocity, radius);
      if (rollingStop) ({ position, velocity } = rollingStop);
      remaining -= h;
      continue;
    }

    var verticalImpactSpeed = velocity.y < 0 ? Math.abs(velocity.y) : 0;
    velocity.y += -9.81 * h;
    position.x += velocity.x * h;
    position.y += velocity.y * h;
    position.z += velocity.z * h;

    if (position.y < radius) {
      position.y = radius;
      if (velocity.y < 0) {
        var caughtReplay = ball.saveReplayStyle === CAUGHT_SAVE_REPLAY_STYLE;
        var bounce = caughtReplay
          ? 0.12
          : clampNumber(0.32 + verticalImpactSpeed * 0.018, 0.34, 0.44);
        velocity.y = Math.abs(velocity.y) * bounce;
        if (velocity.y < (caughtReplay ? 0.45 : PARRIED_MIN_BOUNCE_SPEED)) velocity.y = 0;
      }
      var groundDamping = ball.saveReplayStyle === CAUGHT_SAVE_REPLAY_STYLE
        ? 0.58
        : PARRIED_GROUND_TANGENTIAL_RETENTION;
      var spinDamping = ball.saveReplayStyle === CAUGHT_SAVE_REPLAY_STYLE
        ? 0.66
        : PARRIED_GROUND_SPIN_RETENTION;
      velocity.x *= groundDamping;
      velocity.z *= groundDamping;
      angularVelocity.x *= spinDamping;
      angularVelocity.y *= spinDamping;
      angularVelocity.z *= spinDamping;
      if (verticalImpactSpeed > 0.65 || Math.hypot(velocity.x, velocity.z) > 1.3) {
        groundFeedback = createGroundFeedback(position, velocity, verticalImpactSpeed);
      }
    } else {
      var airborneDampingFactor = Math.pow(AIRBORNE_LINEAR_DAMPING_60HZ, h * 60);
      var airborneSpinDampingFactor = Math.pow(AIRBORNE_SPIN_DAMPING_60HZ, h * 60);
      velocity.x *= airborneDampingFactor;
      velocity.z *= airborneDampingFactor;
      angularVelocity.x *= airborneSpinDampingFactor;
      angularVelocity.y *= airborneSpinDampingFactor;
      angularVelocity.z *= airborneSpinDampingFactor;
    }

    var netResult = resolveGoalNetCollision({
      previousPosition,
      position,
      velocity,
      angularVelocity,
      radius,
      netContact,
      sourceContact: ball.lastContact,
    }, h);
    position = netResult.position;
    velocity = netResult.velocity;
    angularVelocity = netResult.angularVelocity;
    netContact = netResult.netContact;
    var stop = !netContact?.inside && stopByObstacle(previousPosition, position, velocity, radius);
    if (stop) ({ position, velocity } = stop);

    remaining -= h;
  }

  return {
    ...ball,
    age: (ball.age || 0) + dt,
    live: false,
    position,
    rotation: {x:rotation.x, y:rotation.y, z:rotation.z, w:rotation.w},
    velocity,
    angularVelocity,
    groundFeedback,
    netContact,
  };
}

export function advanceLingeringBalls(balls, dt) {
  if (!balls?.length) return [];
  return balls.map((ball) => advanceLingeringBall(ball, dt)).filter((ball) => ball.age < ball.duration);
}

export function createRoundStartController(options) {
  var pending = false;
  var disposed = false;

  function resetIfActive() {
    if (disposed) return false;
    pending = false;
    options.resetRound();
    return true;
  }

  return {
    start() {
      if (disposed) return Promise.resolve(false);
      options.primeAudio?.();
      if (!options.shouldForceLandscape()) return Promise.resolve(resetIfActive());
      if (pending) return Promise.resolve(false);

      pending = true;
      // Some devices keep lock() pending until the player physically rotates.
      // Use the gesture for the native request, but start on the ready CSS surface.
      try { Promise.resolve(options.requestLandscape()).catch(() => {}); } catch { /* optional native API */ }
      return Promise.resolve().then(() => {
        if (disposed || !pending) return false;
        pending = false;
        options.resize();
        return resetIfActive();
      });
    },
    dispose() {
      disposed = true;
      pending = false;
    },
  };
}

export async function createThreeGameRuntime(options) {
  var canvas = options.canvas;
  var stage = options.stage;
  var documentRef = options.documentRef || document;
  var windowRef = options.windowRef || window;
  var preferences = readGamePreferences(windowRef);
  var selectedMode = preferences.mode;
  var modeDifficulty = {
    timed: preferences.timedDifficulty,
    penalty: preferences.penaltyDifficulty,
    shooting: preferences.shootingDifficulty,
  };
  var selectedDifficulty = modeDifficulty[selectedMode];

  windowRef.goalkeeperBootStatus = "hud";
  var hud = createHud(documentRef);
  windowRef.goalkeeperBootStatus = "audio";
  var audio = createAudioEngine(windowRef);
  if (!preferences.sound) audio.toggle();
  windowRef.goalkeeperBootStatus = "input";
  var input = createPointerInput(stage, {});
  var shotControls = createShotControls(stage, documentRef, windowRef);
  var replayOverlay = createReplayOverlay(stage, documentRef, windowRef, { keysEnabled: () => !state.paused });
  var scene, contextRecovery, physics;
  try {
    windowRef.goalkeeperBootStatus = "three-scene";
    scene = createGoalkeeperScene(canvas, () => lifecycle?.invalidate());
    var contextRecoveryReload = createContextRecoveryReloadFallback({
      windowRef, stage, preserveMatch: () => state?.running || state?.ended,
    });
    contextRecovery = createWebGLContextRecovery({
      canvas,
      context: scene.renderer?.getContext?.(),
      stage,
      windowRef,
      onStatusChange(status) {
        if (status === "context-lost") setKeeperBootState(stage, "context-lost");
      },
      onRestored() {
        if (runningLoop) {
          setKeeperBootState(stage, "ready");
          resize();
        }
      },
      onRecoveryTimeout() {
        if (!contextRecoveryReload()) setKeeperBootState(stage, "context-failed");
      },
    });
    windowRef.goalkeeperBootStatus = "rapier-world";
    physics = await createRapierGoalkeeperWorld();
  } catch (error) {
    contextRecovery?.dispose();
    scene?.dispose();
    input.dispose();
    shotControls.dispose();
    replayOverlay.dispose();
    hud.dispose?.();
    audio.dispose();
    throw error;
  }
  windowRef.goalkeeperBootStatus = "runtime-ready";

  var bounds = { width: 1280, height: 720 };
  var state = createGameState({ mode: selectedMode });
  var director = createShot3DDirector({ seed: Date.now() % 100000, difficulty: selectedDifficulty, quick: selectedMode !== "penalty" });
  var gloveController = createGloveController();
  var launchedShotId = null;
  var handledOutcome = null;
  var currentGloveImpactCandidate = null;
  var publishedGloveImpactReview = null;
  var handledContactAudio = null;
  var handledRoundEndAudio = false;
  var handledGroundContactAudio = "";
  var groundContactAudioCooldown = 0;
  var outcomeTimer = 0;
  var lingeringBalls = [];
  var saveAssistEnabled = preferences.assist;
  var forcedGloveTarget = null;
  var forcedGloveTimer = 0;
  var roundIntroTimer = 0;
  var penaltyTeamResolved = false;
  var playerKick = null;
  var keeperKickOutcome = null;
  var replay = { active: false, auto: false, after: null };
  var autoReplayed = new Set();
  var kickSerial = 0;
  var endReplay = null;
  var filmShown = false;
  var filmClips = null;
  var penaltyAnnouncement = "";
  var penaltyRoundBreak = null;
  var penaltyRoundBreakTimer = 0;
  var ambienceStoppedForResult = false;
  var lastPointerInput = { x: 0, y: 0 };
  var runningLoop = false;
  var disposed = false;
  var roundStartController = null;
  var debugKeysEnabled =
    windowRef.location &&
    (windowRef.location.hostname === "127.0.0.1" || windowRef.location.hostname === "localhost");

  function syncSaveAssist() {
    physics.setSaveAssist({
      enabled: saveAssistEnabled,
      margin: SAVE_ASSIST_MARGIN,
    });
  }

  function rememberPreferences() {
    saveGamePreferences(windowRef, {
      mode: selectedMode,
      timedDifficulty: modeDifficulty.timed,
      penaltyDifficulty: modeDifficulty.penalty,
      shootingDifficulty: modeDifficulty.shooting,
      sound: audio.isEnabled(),
      assist: saveAssistEnabled,
    });
  }

  function pauseForInterruption() {
    input.cancelGesture();
    if (!state.running || state.paused || state.ended) return;
    state = togglePause(state);
    audio.setPaused?.(true);
    updateHud();
  }

  syncSaveAssist();

  function resize() {
    syncMobileLandscape(stage, windowRef);
    var rect = getStageRenderBounds(stage);
    bounds = {
      width: rect.width || 1280,
      height: rect.height || 720,
    };
    input.resize(bounds);
    lastPointerInput = input.getPointer(bounds);
    scene.resize(bounds);
    render();
  }

  function updateGloveFromPointer(dt) {
    var pointer = input.getPointer(bounds);
    var inputMode = input.getMode();
    lastPointerInput = pointer;
    var directWorldTarget = scene.projectPointerToGlovePlane?.(pointer, bounds, GLOVE_3D.planeZ) || null;
    var touchGlovePointer = getTouchGlovePointer(pointer, bounds, inputMode);
    var shiftedWorldTarget = inputMode === "touch"
      ? scene.projectPointerToGlovePlane?.(
          touchGlovePointer,
          bounds,
          GLOVE_3D.planeZ,
        ) || null
      : null;
    var pointerWorldTarget = directWorldTarget
      ? resolveInputPointerWorldTarget(directWorldTarget, shiftedWorldTarget, inputMode)
      : null;
    gloveController = updateGloveController(gloveController, pointer, dt, {
      ...bounds,
      inputMode,
      pointerWorldTarget,
    });
  }

  function resetRound() {
    scene.qualityGovernor?.roundStart();
    clearPlayerKick();
    if (replay.active) {
      scene.stopReplay();
      replay = { active: false, auto: false, after: null };
      replayOverlay.hide();
    }
    scene.forgetKicks?.();
    filmShown = false;
    filmClips = null;
    autoReplayed = new Set();
    endReplay = null;
    keeperKickOutcome = null;
    selectedDifficulty = modeDifficulty[selectedMode];
    syncSaveAssist();
    audio.prime();
    audio.startAmbience?.();
    audio.setPaused?.(false);
    state = startRound(createGameState({ mode: selectedMode }), { mode: selectedMode });
    director = createShot3DDirector({ seed: Date.now() % 100000, elapsed: 0, difficulty: selectedDifficulty, keeperX: 0, quick: selectedMode !== "penalty" });
    gloveController = createGloveController();
    physics.resetBall();
    launchedShotId = null;
    handledOutcome = null;
    currentGloveImpactCandidate = null;
    publishedGloveImpactReview = null;
    handledContactAudio = null;
    handledRoundEndAudio = false;
    handledGroundContactAudio = "";
    groundContactAudioCooldown = 0;
    outcomeTimer = 0;
    lingeringBalls = [];
    forcedGloveTarget = null;
    forcedGloveTimer = 0;
    roundIntroTimer = selectedMode === "penalty" ? PENALTY_KICK_COUNTDOWN_SECONDS : selectedMode === "timed" ? ROUND_INTRO_SECONDS : 0;
    penaltyTeamResolved = false;
    penaltyAnnouncement = "";
    penaltyRoundBreak = null;
    penaltyRoundBreakTimer = 0;
    ambienceStoppedForResult = false;
    if (selectedMode === "shooting") beginPlayerKick();
    if (documentRef.hidden) pauseForInterruption();
    updateHud();
  }

  function startRoundWithMobileLandscape() {
    return roundStartController.start();
  }

  roundStartController = createRoundStartController({
    primeAudio: () => audio.prime(),
    shouldForceLandscape: () => shouldForceMobileLandscape(windowRef),
    requestLandscape: () => requestLandscapeOrientation(windowRef, stage),
    resize,
    resetRound,
  });

  function rememberLingeringBall(ball, outcome) {
    var duration = getLingeringBallDurationForOutcome(outcome);
    if (!duration || !ball?.position) return;
    var replayBall = initializeSaveReplay({
      live: false,
      outcome: ball.outcome || outcome,
      position: cloneVector(ball.position),
      rotation: ball.rotation,
      velocity: cloneVector(ball.velocity),
      angularVelocity: cloneVector(ball.angularVelocity),
      radius: ball.radius,
      lastContact: ball.lastContact,
      netContact: ball.netContact,
      replaySourceShotId: launchedShotId,
      age: 0,
      duration: duration,
    });
    lingeringBalls = [
      ...lingeringBalls,
      replayBall,
    ].slice(-6);
  }

  var boardThud = null;
  function playBoardContactAudio() {
    var contact = physics.getBallState().boardContact;
    if (!contact || contact.eventId === boardThud) return;
    boardThud = contact.eventId;
    audio.play("frame", { gainScale: Math.min(0.5, contact.speed / 30), playbackRateOffset: -0.42, haptic: false });
  }

  function updateLingeringBalls(dt) {
    if (!lingeringBalls.length) return;
    lingeringBalls = advanceLingeringBalls(lingeringBalls, dt);
    playGroundContactAudio(dt);
  }

  function playGroundContactAudio(dt) {
    groundContactAudioCooldown = Math.max(0, groundContactAudioCooldown - Math.max(0, dt || 0));
    if (groundContactAudioCooldown > 0) return;
    if (!shouldPlayLingeringGroundAudio(director, physics.getBallState())) return;

    var candidate = lingeringBalls.find((ball) => getGroundContactAudioEvent(ball?.groundFeedback));
    var feedback = candidate?.groundFeedback;
    var eventName = getGroundContactAudioEvent(feedback);
    if (!eventName || !feedback?.point) return;

    var signature = [
      eventName,
      Math.round((feedback.point.x || 0) * 8),
      Math.round((feedback.point.z || 0) * 8),
      Math.round((feedback.speed || 0) * 2),
    ].join(":");
    if (signature === handledGroundContactAudio) return;

    handledGroundContactAudio = signature;
    groundContactAudioCooldown = GROUND_CONTACT_AUDIO_COOLDOWN;
    audio.playEvent(eventName);
  }

  function finishCurrentShotAfterReplay(dt) {
    if (!handledOutcome) return;
    outcomeTimer += dt;
    if (state.mode === "penalty") {
      var replayKey = "defend-" + (director.currentShot?.__kickSerial ?? director.currentShot?.shotId ?? "");
      if (!penaltyTeamResolved && !state.ended && !autoReplayed.has(replayKey)) {
        if (outcomeTimer < 1.35) return;
        autoReplayed.add(replayKey);
        if (startReplay(false, true, null)) return;
      }
      var action = getPenaltySequenceAction(state, outcomeTimer, penaltyTeamResolved);
      if (action === "player-kick") {
        beginPlayerKick();
        return;
      }
      if (action !== "next-shot") return;
    }
    var nextShotDelay = getNextShotDelayForOutcome(handledOutcome);
    if ((state.mode === "penalty" || outcomeTimer >= nextShotDelay) && !state.ended) {
      director = state.mode === "penalty"
        ? prepareNextPenaltyShot(director, state.elapsed, selectedDifficulty, gloveController.center.x)
        : completeShot3D({ ...director, difficulty: selectedDifficulty });
      var held = physics.getBallState();
      if (handledOutcome === "save" && held.lastContact?.type === "catch") rememberLingeringBall(held, "save");
      physics.resetBall();
      launchedShotId = null;
      handledOutcome = null;
      outcomeTimer = 0;
      penaltyTeamResolved = false;
      penaltyAnnouncement = "";
      penaltyRoundBreak = null;
      penaltyRoundBreakTimer = 0;
      if (state.mode === "penalty") roundIntroTimer = PENALTY_KICK_COUNTDOWN_SECONDS;
    }
  }

  function playOutcomeAudioEvent(previousState) {
    var eventName = getOutcomeAudioEvent(state, previousState);
    if (!eventName) return;
    if (eventName === "round-end") {
      if (handledRoundEndAudio) return;
      handledRoundEndAudio = true;
    }
    audio.playEvent(eventName);
  }

  function clearPlayerKick() {
    if (!playerKick) return;
    input.cancelGesture();
    shotControls.setPhase("hidden");
    physics.setPenaltyKeeper(null);
    playerKick=null;
  }

  // What the film of the match says about this kick.
  function getKickCaption() {
    if (state.mode === "shooting") return "第 " + String(countTrainingKicks(state.training).taken + 1) + " 脚";
    if (state.mode !== "penalty") return "";
    return (state.shootout?.suddenDeath ? "骤死第 " : "第 ") + String(state.shootout?.round || 1) + " 轮";
  }

  // Pace, and how many metres it swings out of the straight line.
  function describeBall(plan) {
    if (!plan?.velocity) return {};
    var flight = (plan.target.z - plan.origin.z) / Math.max(1, plan.velocity.z);
    return { speed: Math.hypot(plan.velocity.x, plan.velocity.y, plan.velocity.z), bow: ((plan.curveForce?.x || 0) * flight * flight) / 8 };
  }

  // A curled ball is struck along the aimed line, not at where it ends up.
  function curlLead(aim) {
    return 4 * AIM.bow * (aim.curl || 0);
  }

  function buildUserKickerPlan(aim, power, setTime) {
    var intent = aimToIntent(aim);
    intent.x -= curlLead(aim);
    var dir = { x: intent.x - SPOT.x, y: (intent.y - SPOT.y) * 0.25, z: 11 };
    var l = Math.hypot(dir.x, dir.y, dir.z);
    var yaw = Math.atan2(intent.x - SPOT.x, 11);
    return buildKickerPlan({
      ball: SPOT,
      foot: 1,
      shotDir: new Vector3(dir.x / l, dir.y / l, dir.z / l),
      power,
      shotType: power < 0.3 && aim.loft > 0.55 ? "chip" : power < 0.6 || Math.abs(aim.curl || 0) > 0.4 ? "side-foot" : "drive",
      plantYaw: yaw * 0.9,
      hipYaw: yaw * 0.7,
      lean: aim.loft > 0.7 ? -0.08 : 0.06,
      approachAngle: 0.5,
      runDistance: 2.6,
      runSpeed: 3.0 + power * 0.9,
      setTime,
      feints: power > 0.8 ? [{ type: "burst", at: 0.55 }] : [],
    });
  }

  function beginPlayerKick() {
    physics.resetBall();
    lingeringBalls=[];
    publishedGloveImpactReview=null;
    physics.setPenaltyKeeper({ x0: 0, z0: KEEPER_Z });
    shotControls.resetAim();
    var aim = shotControls.getAim();
    playerKick = {
      key: "team-" + (++kickSerial),
      phase: "setup",
      elapsed: 0,
      kickTime: 0,
      power: 0,
      charging: false,
      aim,
      plan: buildUserKickerPlan(aim, 0.6, 1e6),
      timingOffset: null,
      timingTapped: false,
      kickOutcome: null,
      result: null,
      settle: 0,
      contact: null,
    };
    shotControls.setPhase("setup");
    shotControls.setPower(0, false);
    shotControls.setTiming(null);
  }

  function onShotPress() {
    var kick = playerKick;
    if (!kick || state.paused || state.ended || replay.active) return;
    if (kick.phase === "aim" && !kick.charging) {
      kick.charging = true;
      kick.charge = 0;
      kick.power = 0;
      shotControls.setCharging(true);
      audio.prime?.();
    } else if (kick.phase === "runup" && !kick.timingTapped) {
      kick.timingTapped = true;
      kick.timingOffset = kick.kickTime - kick.plan.contactTime;
      var grade = timingGrade(kick.timingOffset);
      shotControls.flash(grade.label, grade.grade === "perfect" ? "great" : grade.grade === "good" ? "good" : "bad", 0.9);
    }
  }

  function onShotRelease() {
    var kick = playerKick;
    if (!kick || kick.phase !== "aim" || !kick.charging) return;
    kick.charging = false;
    if (kick.charge < 0.045) {
      kick.power = 0;
      shotControls.setCharging(false);
      shotControls.setPower(0, false);
      return;
    }
    // The meter swings back down as well: let go at the bottom and it is a tap.
    kick.power = Math.max(0.05, kick.power);
    kick.phase = "runup";
    physics.setPenaltyKeeperTaunt?.(false);
    kick.aim = shotControls.getAim();
    kick.plan = buildUserKickerPlan(kick.aim, kick.power, kick.kickTime + 0.05);
    shotControls.setPhase("runup");
    shotControls.setPower(kick.power, true);
    if (kick.power > 0.86) shotControls.flash("力量过大", "bad", 0.9);
    else if (kick.power < 0.32) shotControls.flash("力量偏小", "warn", 0.9);
  }
  shotControls.onPress(onShotPress);
  shotControls.onRelease(onShotRelease);

  function strikePlayerKick() {
    var kick = playerKick;
    var result = playerStrike(kick.aim, kick.power, kick.timingOffset, Math.random);
    kick.strike = result;
    kick.meta = { when: getKickCaption(), speed: result.speed, curl: result.curl };
    var keeperPose = physics.getPenaltyPose();
    var dive = chooseAiDive(result, selectedDifficulty, Math.random);
    kick.dive = dive;
    physics.drivePenaltyDive(dive.target, (keeperPose?.clock || 0) + dive.delay, { arrival: dive.arrival, margin: dive.margin });
    physics.launchShot(result.strike);
    handledContactAudio = null;
    audio.play("shot");
    kick.phase = "flight";
    kick.flight = 0;
    shotControls.setPhase("flight");
    shotControls.setTiming(null);
    if (!kick.timingTapped) shotControls.flash(result.power > 0.86 ? "力量过大" : "未按时机键", "warn", 0.8);
  }

  function scoreTrainingKick(kick) {
    var previous = state;
    state = recordShootingKick(state, kick.recordOutcome);
    kick.phase = "result";
    kick.nextKickIn = SHOOTING_NEXT_KICK_DELAY;
    audio.playEvent(kick.result === "goal" ? "penalty-team-goal" : "penalty-team-miss");
    if (state.ended) {
      playOutcomeAudioEvent(previous);
      audio.stopAmbience?.();
      ambienceStoppedForResult = true;
    }
  }

  function scorePlayerKick(result) {
    if(state.shootout?.phase!=="team-kick" || penaltyTeamResolved) return false;
    const previous=state;
    state=recordPenaltyTeamKick(state,result);
    penaltyTeamResolved=true;
    if(playerKick) { playerKick.phase="result"; }
    penaltyAnnouncement=getPenaltyTeamAnnouncement(state);
    penaltyRoundBreak=getPenaltyRoundBreak(state);
    penaltyRoundBreakTimer=PENALTY_ROUND_SCORE_HOLD_SECONDS;
    outcomeTimer=PENALTY_TEAM_KICK_DELAY;
    audio.playEvent(result==="goal"?"penalty-team-goal":"penalty-team-miss");
    if(state.ended) {
      playOutcomeAudioEvent(previous);
      audio.stopAmbience?.();
      ambienceStoppedForResult=true;
    }
    return true;
  }

  function updatePlayerKick(dt) {
    const kick=playerKick;
    kick.elapsed+=dt;
    kick.kickTime+=dt;
    shotControls.tick(dt);
    physics.step(dt);
    playBoardContactAudio();
    if (kick.phase === "setup") {
      if (kick.elapsed >= 1.15) {
        kick.phase = "aim";
        kick.elapsed = 0;
        shotControls.setPhase("aim");
      }
      return;
    }
    if (kick.phase === "aim") {
      kick.aim = shotControls.getAim();
      if (kick.charging) kick.power = chargePower(kick.charge += dt);
      shotControls.setPower(kick.power, false);
      kick.plan.shotDir = shotDirFromAim(kick.aim);
      return;
    }
    if (kick.phase === "runup") {
      var untilContact = kick.plan.contactTime - kick.kickTime;
      if (untilContact > 0.22) {
        kick.aim = shotControls.getAim();
        var yaw = aimToIntent(kick.aim).yaw;
        kick.plan.shotDir = shotDirFromAim(kick.aim);
        kick.plan.plantYaw = yaw * 0.9;
        kick.plan.hipYaw = yaw * 0.7;
      }
      shotControls.setTiming(untilContact, kick.plan.contactTime - kick.plan.setTime);
      if (!kick.splitStepSet && untilContact < 0.32) {
        kick.splitStepSet = true;
        physics.setPenaltyKeeperSplitStep?.((physics.getPenaltyPose()?.clock || 0) + untilContact - 0.04);
      }
      if (untilContact <= 0) strikePlayerKick();
      return;
    }
    const ball=physics.getBallState();
    if(kick.phase==="flight"){
      kick.flight += dt;
      const held=ball.lastContact?.type==="keeper-catch";
      if(held || ball.lastContact?.type==="frame" || ball.lastContact?.type==="keeper-body") {
        const id=ball.lastContact.eventId;
        if(kick.contact!==id) audio.play(held?"catch":ball.lastContact.type==="frame"?"frame":"save");
        kick.contact=id;
      }
      if(["goal","saved","missed"].includes(ball.outcome)){
        kick.result=ball.outcome==="goal"?"goal":"miss";
        kick.kickOutcome = { result: kick.result, time: kick.kickTime };
        var keeperClock = physics.getPenaltyPose()?.clock || 0;
        physics.setPenaltyKeeperOutcome({ result: ball.outcome === "goal" ? "goal" : "save", time: keeperClock });
        kick.recordOutcome = ball.outcome === "goal" ? "goal" : ball.outcome === "saved" ? "save" : "miss";
        kick.phase="settle"; kick.settle=0; kick.held=held;
        shotControls.setPhase("settle");
        shotControls.flash(ball.outcome === "goal" ? "球进了！" : held ? "被门将抱住" : ball.outcome === "saved" ? "被扑出" : ball.hitFrame ? "击中门框" : "打偏了", ball.outcome === "goal" ? "great" : "bad", 1.4);
      } else if (kick.flight > 12.5) {
        // The physics decides by twelve seconds: a ball may trickle in late.
        kick.result = "miss";
        kick.kickOutcome = { result: "miss", time: kick.kickTime };
        kick.recordOutcome = "miss";
        kick.phase = "settle";
        kick.settle = 0;
      }
      return;
    }
    if(kick.phase==="settle"){
      kick.settle += dt;
      // A ball he has caught is worth seeing all the way into his arms.
      if (kick.settle >= (kick.held ? 1.5 : 1.2)) {
        if (state.mode === "shooting") {
          scoreTrainingKick(kick);
          return;
        }
        scorePlayerKick(kick.result);
        var key = kick.key;
        if (!autoReplayed.has(key)) {
          autoReplayed.add(key);
          if (state.ended) startClosingReplays();
          else startReplay(false, true, null);
        }
      }
      return;
    }
    if (kick.phase === "result" && state.mode === "shooting") {
      kick.nextKickIn -= dt;
      if (kick.nextKickIn <= 0) {
        clearPlayerKick();
        state = { ...state, message: "play" };
        beginPlayerKick();
      }
      return;
    }
    if(kick.phase==="result" && penaltyRoundBreakTimer<=0){
      clearPlayerKick();
      outcomeTimer=PENALTY_NEXT_SHOT_DELAY;
      finishCurrentShotAfterReplay(0);
    }
  }

  function shotDirFromAim(aim) {
    var intent = aimToIntent(aim);
    var v = new Vector3(intent.x - curlLead(aim) - SPOT.x, (intent.y - SPOT.y) * 0.25, 11);
    return v.normalize();
  }

  function finalDiveInMotion() {
    return state.ended && !state.paused && playerKick && ["result", "settle"].includes(playerKick.phase) && playerKick.kickTime - (playerKick.kickOutcome?.time || 0) < 3.2;
  }

  function continueFinalKick(dt) {
    playerKick.kickTime += dt;
    physics.step(dt);
  }

  // ---- replays ---------------------------------------------------------------
  function startReplay(full, auto, after) {
    var info = scene.startReplay?.(full);
    if (!info) {
      after?.();
      return false;
    }
    replay = { active: true, auto, after, full };
    input.cancelGesture();
    shotControls.setPhase("hidden");
    replayOverlay.setAgainVisible(false);
    replayOverlay.show(info);
    lifecycle?.invalidate();
    return true;
  }

  function finishReplay() {
    if (!replay.active) return;
    var after = replay.after;
    replay = { active: false, auto: false, after: null };
    scene.stopReplay?.();
    replayOverlay.hide();
    if (playerKick) shotControls.setPhase(playerKick.phase);
    after?.();
    lifecycle?.invalidate();
  }

  // ---- the film of the match -------------------------------------------------
  function hasWon() {
    return state.mode === "penalty" && (state.shootout?.teamGoals || 0) > (state.shootout?.opponentGoals || 0);
  }
  function hasFilm() {
    // (Asking closes the recording, so not while the last kick is still being taped.)
    if (!state.ended || endReplayPending()) return false;
    filmClips ??= scene.getFilm?.(hasWon()).clips || 0;
    return filmClips > 0;
  }
  function startFilm() {
    var info = hasFilm() ? scene.startFilm(hasWon()) : null;
    if (!info) return false;
    filmShown = true;
    replay = { active: true, auto: false, after: null, film: true };
    input.cancelGesture();
    shotControls.setPhase("hidden");
    replayOverlay.setAgainVisible(false);
    replayOverlay.show({ ...info, score: state.mode === "penalty" ? String(state.shootout?.teamGoals || 0) + " : " + String(state.shootout?.opponentGoals || 0) : "" });
    lifecycle?.invalidate();
    return true;
  }
  // The last kick of a shoot-out: its replay and then the film, or the film
  // alone if that kick closes it anyway.
  function startClosingReplays() {
    if (filmShown) return false;
    if (scene.getFilm?.(hasWon()).hasLast) return startFilm();
    return startReplay(false, true, startFilm);
  }

  function canWatchReplay() {
    if (replay.active || !scene.hasReplay?.()) return false;
    if (state.ended) return true;
    if (!state.running) return false;
    if (playerKick && ["aim", "runup", "flight", "setup", "settle"].includes(playerKick.phase)) return false;
    if (!playerKick && director.phase === "live" && !handledOutcome) return false;
    if (!playerKick && director.phase === "cue" && state.mode === "penalty") return false;
    return true;
  }

  replayOverlay.onSkip(() => finishReplay());
  replayOverlay.onAgain(() => {
    if (!canWatchReplay()) return;
    audio.prime?.();
    if (!startFilm()) startReplay(true, false, null);
  });

  function handleBallOutcome(ball) {
    if (!ball || handledOutcome) return;
    if (["goal", "saved", "missed"].includes(ball.outcome)) {
      publishedGloveImpactReview = publishGloveImpactReview(currentGloveImpactCandidate, ball);
    }
    if (!["goal", "saved", "missed"].includes(ball.outcome)) return;
    var kickClockNow = getKeeperKickTime();
    keeperKickOutcome = {
      meta: { when: getKickCaption(), ...describeBall(director.currentShot?.ballPlan) },
      result: ball.outcome === "goal" ? "goal" : "miss",
      time: kickClockNow,
      record: ball.outcome === "goal" ? "goal" : ball.outcome === "saved" ? "save" : "miss",
      shotId: director.currentShot?.shotId,
    };
    if (ball.outcome === "goal") {
      var previousState = state;
      state = recordGoal(state);
      armEndReplay();
      playOutcomeAudioEvent(previousState);
      handledOutcome = "goal";
      outcomeTimer = 0;
      penaltyTeamResolved = false;
      return;
    }
    if (ball.outcome === "saved") {
      var previousStateForSave = state;
      state = recordSave(state);
      armEndReplay();
      playOutcomeAudioEvent(previousStateForSave);
      // One he has caught stays in the gloves until the next shot.
      if (ball.lastContact?.type !== "catch") rememberLingeringBall(ball, "save");
      handledOutcome = "save";
      outcomeTimer = 0;
      penaltyTeamResolved = false;
      return;
    }
    if (ball.outcome === "missed") {
      var previousStateForMiss = state;
      state = recordMiss(state, getMissMessageForBall(ball));
      armEndReplay();
      playOutcomeAudioEvent(previousStateForMiss);
      handledOutcome = "miss";
      outcomeTimer = 0;
      penaltyTeamResolved = false;
    }
  }

  function launchCurrentShotIfNeeded() {
    if (director.phase !== "live") return;
    var shotId = director.currentShot.shotId;
    if (launchedShotId === shotId) return;
    physics.launchShot(director.currentShot.ballPlan);
    launchedShotId = shotId;
    handledOutcome = null;
    currentGloveImpactCandidate = null;
    outcomeTimer = 0;
    audio.play("shot");
  }

  function playContactAudio(ball) {
    var contact = ball?.lastContact;
    if (!contact?.type) return;
    var signature = getContactEventSignature(contact, launchedShotId);
    if (signature === handledContactAudio) return;
    handledContactAudio = signature;
    var cue = getAudioCueForContactType(contact.type);
    if (cue) audio.play(cue);
  }

  function getKeeperKickTime() {
    if (!director?.currentShot) return 0;
    if (director.phase === "cue") return director.phaseTime;
    if (director.phase === "live") return director.currentShot.cueDuration + director.phaseTime;
    return director.currentShot.cueDuration + 3;
  }

  // The kick that decides a shoot-out still gets its replay before the result card.
  function armEndReplay() {
    if (state.ended && state.mode === "penalty" && !endReplay) endReplay = { timer: 0, started: false };
  }

  function endReplayPending() {
    return Boolean(endReplay && !endReplay.started && !state.paused);
  }

  function update(dt) {
    if (replay.active) return;
    if (endReplayPending() && !playerKick) {
      endReplay.timer += dt;
      director = updateShot3DDirector(director, dt, state.elapsed, selectedDifficulty, { keeperX: gloveController.center.x });
      updateGloveFromPointer(dt);
      physics.setGloveTarget(gloveController.center);
      physics.step(dt);
      playBoardContactAudio();
      if (endReplay.timer >= 1.35) {
        endReplay.started = true;
        startClosingReplays();
      }
      return;
    }
    if(finalDiveInMotion()) {
      continueFinalKick(dt);
      return;
    }
    if (!state.running || state.paused || state.ended) return;

    penaltyRoundBreakTimer = Math.max(0, penaltyRoundBreakTimer - Math.max(0, dt || 0));
    if(playerKick){ updatePlayerKick(dt); return; }

    if (roundIntroTimer > 0) {
      updateGloveFromPointer(dt);
      physics.setGloveTarget(gloveController.center);
      var introBeforeTick = roundIntroTimer;
      roundIntroTimer = advanceRoundIntroTimer(roundIntroTimer, dt);
      if (introBeforeTick > 0 && roundIntroTimer <= 0 && state.mode !== "penalty") {
        director = createShot3DDirector({
          seed: director.seed,
          elapsed: state.elapsed,
          difficulty: selectedDifficulty,
          keeperX: gloveController.center.x,
          quick: state.mode !== "penalty",
        });
      }
      return;
    }

    var previousState = state;
    state = tickRound(state, dt);
    if (state.ended) {
      playOutcomeAudioEvent(previousState);
      if (!ambienceStoppedForResult) {
        audio.stopAmbience?.();
        ambienceStoppedForResult = true;
      }
      return;
    }
    updateLingeringBalls(dt);

    if (forcedGloveTarget && forcedGloveTimer > 0) {
      forcedGloveTimer = Math.max(0, forcedGloveTimer - dt);
      gloveController = applyForcedGloveTarget(gloveController, forcedGloveTarget);
      if (forcedGloveTimer <= 0) forcedGloveTarget = null;
    } else {
      updateGloveFromPointer(dt);
    }
    physics.setGloveTarget(gloveController.center);

    director = updateShot3DDirector(director, dt, state.elapsed, selectedDifficulty, {
      keeperX: gloveController.center.x,
    });
    launchCurrentShotIfNeeded();

    physics.step(dt);

    if (launchedShotId !== null) {
      var ball = physics.getBallState();
      currentGloveImpactCandidate = captureGloveImpactCandidate(currentGloveImpactCandidate, ball);
      playContactAudio(ball);
      handleBallOutcome(ball);
      finishCurrentShotAfterReplay(dt);
      if (state.ended && !ambienceStoppedForResult) {
        audio.stopAmbience?.();
        ambienceStoppedForResult = true;
      }
    }
  }

  function getSnapshot() {
    var ball = physics.getBallState();
    return {
      bounds,
      state,
      director,
      ball,
      lingeringBalls,
      gloves: physics.getGloveState(),
      gloveController,
      playerKick,
      match: buildMatchSnapshot(),
    };
  }

  function buildMatchSnapshot() {
    if (playerKick) {
      var aimVisible = ["setup", "aim", "runup"].includes(playerKick.phase);
      return {
        role: "shooter",
        kick: {
          key: playerKick.key,
          plan: playerKick.plan,
          time: playerKick.kickTime,
          outcome: playerKick.kickOutcome,
        },
        outcome: playerKick.recordOutcome || null,
        meta: playerKick.meta || null,
        aiKeeper: physics.getPenaltyPose(),
        aim: aimVisible
          ? { yaw: playerKick.aim.yaw, loft: playerKick.aim.loft, curl: playerKick.aim.curl, power: playerKick.power, phase: playerKick.phase }
          : null,
      };
    }
    var shot = director?.currentShot;
    if (!shot?.kicker || !state.running && !state.ended) return null;
    if (director.phase !== "cue" && director.phase !== "live") return null;
    var sameShot = keeperKickOutcome && keeperKickOutcome.shotId === shot.shotId;
    return {
      role: "keeper",
      kick: {
        key: "shot-" + (shot.__kickSerial || (shot.__kickSerial = ++kickSerial)),
        plan: shot.kicker,
        time: getKeeperKickTime(),
        outcome: sameShot ? keeperKickOutcome : null,
      },
      outcome: sameShot ? keeperKickOutcome.record : null,
      meta: sameShot ? keeperKickOutcome.meta : null,
    };
  }

  function syncDebugDataset() {
    var ball = physics.getBallState();
    var gloveScreenPoint = scene.projectWorldPointToScreen?.(gloveController.center, bounds);
    setDatasetValue(stage.dataset, "difficulty", selectedDifficulty);
    setDatasetValue(stage.dataset, "saveAssist", saveAssistEnabled ? "true" : "false");
    setDatasetValue(stage.dataset, "saveAssistMargin", String(SAVE_ASSIST_MARGIN));
    setDatasetValue(stage.dataset, "mode", selectedMode);
    setDatasetValue(stage.dataset, "bootStatus", windowRef.goalkeeperBootStatus || "");
    setDatasetValue(stage.dataset, "phase", director.phase);
    setDatasetValue(stage.dataset, "shotId", String(director.currentShot?.shotId ?? ""));
    setDatasetValue(stage.dataset, "launchedShotId", String(launchedShotId ?? ""));
    setDatasetValue(stage.dataset, "ballOutcome", ball?.outcome || "");
    setDatasetValue(stage.dataset, "ballZ", ball?.position ? String(Math.round(ball.position.z * 100) / 100) : "");
    setDatasetValue(stage.dataset, "ballX", ball?.position ? String(Math.round(ball.position.x * 100) / 100) : "");
    setDatasetValue(stage.dataset, "ballY", ball?.position ? String(Math.round(ball.position.y * 100) / 100) : "");
    setDatasetValue(stage.dataset, "handledOutcome", handledOutcome || "");
    setDatasetValue(stage.dataset, "lingeringBalls", String(lingeringBalls.length));
    setDatasetValue(stage.dataset, "score", String(state.score));
    setDatasetValue(stage.dataset, "conceded", String(state.conceded));
    setDatasetValue(stage.dataset, "roundIntro", String(Math.round(roundIntroTimer * 100) / 100));
    setDatasetValue(stage.dataset, "penaltyRound", String(state.shootout?.round || ""));
    setDatasetValue(stage.dataset, "penaltyPhase", state.shootout?.phase || "");
    setDatasetValue(stage.dataset, "penaltyTeamScore", String(state.shootout?.teamGoals ?? ""));
    setDatasetValue(stage.dataset, "penaltyOpponentScore", String(state.shootout?.opponentGoals ?? ""));
    setDatasetValue(stage.dataset, "penaltySuddenDeath", state.shootout?.suddenDeath ? "true" : "false");
    setDatasetValue(stage.dataset, "penaltyFlow", penaltyRoundBreakTimer > 0 ? "score-break" : roundIntroTimer > 0 ? "countdown" : "play");
    setDatasetValue(stage.dataset, "playerKick", playerKick?.phase || "");
    if(playerKick?.phase==="aim"){
      stage.style.setProperty("--kick-charge",String(Math.min(1,playerKick.power || 0)));
    }
    setDatasetValue(stage.dataset, "penaltyRoundBreak", penaltyRoundBreakTimer > 0 ? "true" : "false");
    setDatasetValue(stage.dataset, "gloveX", String(Math.round((gloveController.center?.x || 0) * 100) / 100));
    setDatasetValue(stage.dataset, "pointerX", String(Math.round((lastPointerInput.x || 0) * 10) / 10));
    setDatasetValue(stage.dataset, "pointerY", String(Math.round((lastPointerInput.y || 0) * 10) / 10));
    setDatasetValue(stage.dataset, "gloveScreenX", gloveScreenPoint ? String(Math.round(gloveScreenPoint.x * 10) / 10) : "");
    setDatasetValue(stage.dataset, "gloveScreenY", gloveScreenPoint ? String(Math.round(gloveScreenPoint.y * 10) / 10) : "");
    setDatasetValue(stage.dataset, "pointerError", gloveScreenPoint
      ? String(Math.round(Math.hypot(gloveScreenPoint.x - lastPointerInput.x, gloveScreenPoint.y - lastPointerInput.y) * 10) / 10)
      : "");
    setDatasetValue(stage.dataset, "shotTargetX", String(Math.round((director.currentShot?.target?.x || 0) * 100) / 100));
    setDatasetValue(stage.dataset, "ambienceStatus", audio.getAmbienceStatus?.() || "unavailable");
    setDatasetValue(stage.dataset, "gloveImpactResult", publishedGloveImpactReview?.result || "");
    setDatasetValue(stage.dataset, "gloveImpactEventId", String(publishedGloveImpactReview?.impact?.eventId ?? ""));
  }

  function getTakerCaption() {
    if (playerKick || state.mode !== "penalty" || !state.running || state.ended || state.paused || director.phase !== "cue") return "";
    var shot = director.currentShot;
    if (!shot?.kicker || director.phaseTime > shot.kicker.setTime + 0.6) return "";
    var number = scene.getTakerNumber?.("keeper") || "";
    return "对手主罚 " + number + "号 · 惯用" + (shot.kicker.footSide > 0 ? "右脚" : "左脚");
  }

  function getHudContext() {
    return {
      audioStatus: audio.getStatus?.() || (audio.isEnabled() ? "locked" : "muted"),
      roundIntroCue: replay.active ? { visible: false, label: "", kicker: "", ariaLabel: "" } : playerKick?.phase==="setup"
        ? getPlayerKickCue(state, scene.getTakerNumber?.("shooter") || "10")
        : state.mode === "penalty"
        ? getPenaltyCountdownCue(roundIntroTimer, state)
        : getRoundIntroCue(roundIntroTimer),
      penaltyAnnouncement: replay.active ? "" : getTakerCaption() || (!state.paused && playerKick?.phase==="aim" ? (playerKick.charging ? "左右加弧线 · 松开起跑" : "拨方向定角度 · 按住射门键蓄力") : penaltyAnnouncement),
      penaltyRoundBreak: penaltyRoundBreak && !replay.active
        ? { ...penaltyRoundBreak, visible: penaltyRoundBreak.visible && penaltyRoundBreakTimer > 0 && !state.ended }
        : { visible: false },
      gloveImpactReview: publishedGloveImpactReview,
    };
  }

  function updateHud(wake=true) {
    if (wake) lifecycle?.invalidate();
    hud.update(getHudStateForOutcomeHold(state, handledOutcome, outcomeTimer), audio.isEnabled(), getHudContext());
  }

  function render(dt = 0) {
    syncDebugDataset();
    scene.updateVisuals(getSnapshot(), dt);
  }

  function frame(dt, elapsed = dt) {
    // Before drawing, since a new picture size clears the canvas.
    scene.qualityGovernor?.frame(elapsed);
    setDatasetValue(stage.dataset, "finalReplay", endReplayPending() ? "pending" : "");
    updateHud(false);
    if (replay.active) {
      // On the real clock: capped frames would stretch it on a slow computer.
      render(Math.min(MAX_REPLAY_FRAME_SECONDS, elapsed));
      var status = scene.getReplayStatus?.();
      if (!status || status.done) finishReplay();
      else {
        replayOverlay.update(status);
        for (var cue of status.events || []) {
          audio.play(cue === "kick" ? "shot" : cue === "goal" ? "goal" : cue === "save" ? "save" : "frame", { haptic: false });
        }
      }
      return;
    }
    replayOverlay.setAgainVisible(canWatchReplay(), hasFilm());
    render((state.running && !state.paused && !state.ended) || finalDiveInMotion() || endReplayPending() ? dt : 0);
  }

  var lifecycle = createRuntimeLifecycle({
    windowRef,
    documentRef,
    onStep: update,
    onFrame: frame,
    onInterrupt: pauseForInterruption,
    needsContinuousFrames: () => replay.active || (state.running && !state.paused && !state.ended) || finalDiveInMotion() || endReplayPending(),
  });

  function forcePlan(plan, gloveTarget) {
    if (!state.running || state.ended) resetRound();
    physics.setGloveTarget(gloveTarget);
    physics.step(DEBUG_FORCE_GLOVE_SETTLE_DT);
    gloveController = {
      ...gloveController,
      center: gloveTarget,
      left: { x: gloveTarget.x - GLOVE_3D.spread, y: gloveTarget.y, z: gloveTarget.z },
      right: { x: gloveTarget.x + GLOVE_3D.spread, y: gloveTarget.y, z: gloveTarget.z },
    };
    director = {
      ...director,
      phase: "live",
      phaseTime: 0,
      currentShot: {
        ...director.currentShot,
        shotId: director.currentShot.shotId + 1000 + Math.floor(Math.random() * 1000),
        origin: plan.origin,
        target: plan.target,
        ballPlan: plan,
      },
    };
    launchedShotId = null;
    handledOutcome = null;
    currentGloveImpactCandidate = null;
    handledContactAudio = null;
    handledGroundContactAudio = "";
    groundContactAudioCooldown = 0;
    outcomeTimer = 0;
    forcedGloveTarget = gloveTarget;
    forcedGloveTimer = DEBUG_FORCE_GLOVE_HOLD_SECONDS;
    roundIntroTimer = 0;
    penaltyRoundBreak = null;
    penaltyRoundBreakTimer = 0;
    launchCurrentShotIfNeeded();
  }

  function selectMode(value) {
    if (state.running && !state.ended) return false;
    clearPlayerKick();
    selectedMode = resolveGameMode(value).id;
    rememberPreferences();
    selectedDifficulty = modeDifficulty[selectedMode];
    state = createGameState({ mode: selectedMode });
    director = createShot3DDirector({ seed: Date.now() % 100000, difficulty: selectedDifficulty });
    syncSaveAssist();
    hud.updateMode(selectedMode);
    hud.updateDifficulty(selectedDifficulty);
    updateHud();
    return true;
  }

  hud.bind({
    onStart() {
      startRoundWithMobileLandscape();
    },
    onRestart() {
      startRoundWithMobileLandscape();
    },
    onPause() {
      input.cancelGesture();
      state = togglePause(state);
      if (!state.paused) audio.prime();
      audio.setPaused?.(state.paused);
      updateHud();
    },
    onSound() {
      audio.toggle();
      rememberPreferences();
      updateHud();
    },
    onDifficulty(value) {
      selectedDifficulty = modeDifficulty[selectedMode] = getModeDifficulty(selectedMode, value);
      director = { ...director, difficulty: selectedDifficulty };
      rememberPreferences();
      syncSaveAssist();
      hud.updateDifficulty(selectedDifficulty);
      lifecycle.invalidate();
    },
    onAssist(value) {
      saveAssistEnabled = Boolean(value);
      rememberPreferences();
      syncSaveAssist();
      hud.updateAssist(saveAssistEnabled);
      lifecycle.invalidate();
    },
    onMode: selectMode,
  });
  hud.updateMode(selectedMode);
  hud.updateDifficulty(selectedDifficulty);
  hud.updateAssist(saveAssistEnabled);

  function onDebugKey(event) {
    if (!debugKeysEnabled) return;
    if (event.key === "[") {
      forcePlan(createDebugSavePlan(), { x: 0, y: 1.25, z: 3.15 });
    }
    if (event.key === "]") {
      forcePlan(makeCloseMissPlan(), { x: 3.1, y: 2.55, z: 3.15 });
    }
    if (event.key.toLowerCase() === "g") {
      forcePlan(createDebugGrazeGoalPlan(), { x: 0.74, y: 1.25, z: 3.15 });
    }
  }

  var runtime = {
    start() {
      if (runningLoop) return;
      runningLoop = true;
      resize();
      windowRef.addEventListener("resize", resize);
      windowRef.addEventListener("keydown", onDebugKey);
      canvas.addEventListener("webglcontextlost", pauseForInterruption);
      updateHud();
      lifecycle.start();
    },
    stop() {
      runningLoop = false;
      lifecycle.stop();
      windowRef.removeEventListener("resize", resize);
      windowRef.removeEventListener("keydown", onDebugKey);
      canvas.removeEventListener("webglcontextlost", pauseForInterruption);
    },
    resize,
    resetRound,
    getState() {
      return { ...state };
    },
    getDirector() {
      return director;
    },
    getDifficulty() {
      return selectedDifficulty;
    },
    getMode() {
      return selectedMode;
    },
    getSaveAssist() {
      return {
        enabled: saveAssistEnabled,
        margin: SAVE_ASSIST_MARGIN,
      };
    },
    getAudioState() {
      return {
        enabled: audio.isEnabled(),
        status: audio.getStatus?.() || "unavailable",
        ambienceStatus: audio.getAmbienceStatus?.() || "unavailable",
      };
    },
    getBall() {
      return physics.getBallState();
    },
    getGloveImpactReview() {
      return publishedGloveImpactReview;
    },
    getGloves() {
      return physics.getGloveState();
    },
    forceEnd() {
      var previousState = state;
      while (!state.ended) {
        if (state.mode === "shooting") {
          state = recordShootingKick(state, "miss");
        } else if (state.mode === "penalty" && state.shootout?.phase === "team-kick") {
          state = recordPenaltyTeamKick(state, "miss");
        } else {
          state = recordGoal(state);
        }
      }
      playOutcomeAudioEvent(previousState);
      audio.stopAmbience?.();
      ambienceStoppedForResult = true;
      updateHud();
    },
    setMode: selectMode,
    setSaveAssist(value) {
      saveAssistEnabled = Boolean(value);
      rememberPreferences();
      syncSaveAssist();
      hud.updateAssist(saveAssistEnabled);
      render();
      return saveAssistEnabled;
    },
    debugPreloadShootout(teamResults = [], opponentResults = []) {
      if (state.mode !== "penalty") return false;
      for (var i = 0; i < Math.max(teamResults.length, opponentResults.length); i++) {
        if (opponentResults[i]) state = opponentResults[i] === "goal" ? recordGoal(state) : recordSave(state);
        if (teamResults[i]) state = recordPenaltyTeamKick(state, teamResults[i]);
      }
      updateHud();
      return state.shootout;
    },
    debugPreloadTraining(results = []) {
      results.forEach((result) => { state = recordShootingKick(state, result); });
      updateHud();
      return state.training;
    },
    forcePenaltyTeamResult(result) {
      if (!scorePlayerKick(result)) return false;
      updateHud();
      return true;
    },
    forceSave() {
      forcePlan(createDebugSavePlan(), { x: 0, y: 1.25, z: 3.15 });
    },
    forceMiss() {
      forcePlan(makeCloseMissPlan(), { x: 3.1, y: 2.55, z: 3.15 });
    },
    forceFrame() {
      forcePlan(createDebugFramePlan(), { x: 0, y: 3, z: 3.15 });
    },
    debugFilm() {
      return startFilm();
    },
    debugReplay(full = false) {
      return startReplay(full, false, null);
    },
    debugReplaySeek(elapsed, hold = true) {
      return { ok: scene.seekReplay?.(elapsed, hold), info: scene.getReplayInfo?.() };
    },
    getReplayDebug() {
      return { active: replay.active, has: scene.hasReplay?.(), status: scene.getReplayStatus?.(), autoReplayed: [...autoReplayed], playerKick: playerKick?.phase || null };
    },
    forceGrazeGoal() {
      forcePlan(createDebugGrazeGoalPlan(), { x: 0.74, y: 1.25, z: 3.15 });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      this.stop();
      roundStartController.dispose();
      input.dispose();
      shotControls.dispose();
      replayOverlay.dispose();
      hud.dispose?.();
      contextRecovery.dispose();
      physics.dispose();
      scene.dispose();
      audio.dispose();
    },
  };

  return runtime;
}
