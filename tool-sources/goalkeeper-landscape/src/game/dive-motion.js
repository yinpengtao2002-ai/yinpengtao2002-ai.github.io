import { Quaternion, Vector3 } from "three";
import { frameQuaternion } from "../three/athlete-rig.js";
import { authoredPose, clamp, keyed, lerp, lookAlong, smooth } from "./body-pose.js";
import { createMocapPose } from "./mocap.js";
import { eyesOnBall, holdSpec, squeeze } from "./hold-motion.js";
import { GOAL_HALF_WIDTH } from "./penalty-kick.js";

// The keeper's dive, authored as one connected action:
//   load    - hips sink, the near foot steps out towards the ball, hands drop;
//   drive   - far leg, then near leg push the body up and across;
//   flight  - nothing pushes any more: the hips follow a true parabola at
//             constant sideways speed while the body stretches out, near leg
//             trailing long, far knee driven up;
//   landing - hands and forearm, shoulder, ribs, hip, legs, in that order, and
//             a slide that friction stops;
//   ground  - on his side, top hand planted in front of the chest.
// Afterwards he is up with both fists clenched (save), or slaps the turf and
// ends on his knees (goal). A ball he has caught comes into his chest on the
// way down; he curls round it and gets up without letting go.

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const G = 9.81;
const SLIDE = 0.15; // seconds for the grass to take his speed away
const pulse = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI) ** 2);

// Nobody lands out beside the goal: lying at full length, the top of his head
// comes to rest about level with the post.
const HEAD_FROM_HIPS = 1.12;
const MIN_RUN = 0.32; // a body at speed needs at least this much turf to stop

const LYING = 0.2; // hip height on the turf (the trunk then settles onto it exactly)

/** Timing and ballistics of one dive. `stretch` is the body at full reach. */
export function diveFlight(dims, plan, stretch, startY) {
  const s = plan.side;
  const T3 = plan.reachT;
  const y3 = stretch.pelvis.y;
  // His legs are short, so a high ball is mostly flown to: he leaves the
  // ground as early as the climb needs, still rising a little at the reach.
  const climb = Math.max(0, y3 - 0.96 * dims.pelvisHeight);
  const air = T3 * clamp((Math.sqrt(1.3 * 1.3 + 2 * G * climb) - 1.3) / G / T3, plan.kind === "high-dive" ? 0.42 : 0.32, 0.6);
  const T2 = T3 - air;
  const T1 = T2 * 0.53;
  const x3 = Math.max(0.25, Math.abs(stretch.pelvis.x - plan.x0));
  // Share of the way covered while still pushing, so the speed built up on the
  // ground is the speed he flies at.
  const x2 = x3 / (1 + (1.42 * air) / T2);
  const v = (x3 - x2) / air;
  // Down at a low ball only the arms go below the line of the body.
  const alpha3 = Math.min(1.5, Math.atan2(Math.abs(stretch.up.x), stretch.up.y));
  // Near foot lands where the leg is long but not locked at take-off.
  const foot = clamp(x2 - 0.38 * dims.scale, 0.2, 0.55);
  const leg = 1.2 * (dims.thigh + dims.shin); // stretched by the push
  const reachY = dims.ankleHeight + Math.sqrt(Math.max(0.1, leg * leg - (x2 - foot) ** 2)) - 0.04;
  const low = plan.kind === "low-dive";
  const y2 = clamp(Math.min(reachY, y3 + (low ? 0.16 : 0.03)), 0.68 * dims.pelvisHeight, reachY);
  const vy2 = (y3 - y2) / air + 0.5 * G * air;
  const vy3 = vy2 - G * air;
  const yL = LYING * dims.scale;
  const fall = (vy3 + Math.sqrt(vy3 * vy3 + 2 * G * Math.max(0.01, y3 - yL))) / G;
  const T4 = T3 + Math.max(0.03, fall);
  const y1 = Math.min(startY - 0.11 * dims.scale, y2 + 0.02);
  // How far he still travels after the reach: what the fall and the slide give
  // him, or what is left of the goal, whichever is less.
  const natural = v * (T4 - T3) + Math.min(v, 4.2) * SLIDE;
  const room = Math.max(MIN_RUN, GOAL_HALF_WIDTH - HEAD_FROM_HIPS * dims.scale - s * (plan.x0 + s * x3));
  const run = natural > room ? room : null;
  return { s, run, T1, T2, T3, T4, T5: T4 + 0.16, T6: T4 + 0.46, x2, x3, v, foot, y1, y2, y3, vy2, vy3, yL, alpha3, low };
}

// Sideways distance covered by the hips.
function across(f, a) {
  if (a <= 0) return 0;
  if (a < f.T2) return f.x2 * (a / f.T2) ** ((f.v * f.T2) / f.x2);
  if (f.run != null && a > f.T3) {
    // Near the post he spends his speed over what is left of the goal,
    // spread from the reach to the end of the slide so he never hits a wall.
    const span = f.T4 + 0.3 - f.T3;
    return f.x3 + f.run * (1 - (1 - Math.min(1, (a - f.T3) / span)) ** ((f.v * span) / f.run));
  }
  if (a < f.T4) return f.x2 + f.v * (a - f.T2);
  const hit = f.x2 + f.v * (f.T4 - f.T2);
  return hit + Math.min(f.v, 4.2) * SLIDE * (1 - Math.exp(-(a - f.T4) / SLIDE));
}

function hermite(p0, v0, p1, v1, h, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * v0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * h * v1;
}

function height(f, y0, a) {
  if (a <= f.T1) return lerp(y0, f.y1, smooth(a / f.T1));
  if (a < f.T2) return hermite(f.y1, 0, f.y2, f.vy2, f.T2 - f.T1, (a - f.T1) / (f.T2 - f.T1));
  if (a < f.T4) {
    const t = a - f.T2;
    return f.y2 + f.vy2 * t - 0.5 * G * t * t;
  }
  return f.yL;
}

const pelvisQ = new Quaternion();

// Body axis from its tilt towards the ball (alpha), forward lean and roll onto the chest.
function bodyFrame(s, alpha, lean, roll, yaw, out) {
  const up = V(s * Math.sin(alpha) * Math.cos(lean), Math.cos(alpha) * Math.cos(lean), -Math.sin(lean));
  // "Down" across the body, so a lying keeper can roll onto his front.
  const down = V(s * Math.cos(alpha), -Math.sin(alpha), 0);
  const fwd = V(0, 0, -1).multiplyScalar(Math.cos(roll)).addScaledVector(down, Math.sin(roll) * Math.sin(alpha));
  fwd.x += s * yaw;
  frameQuaternion(up, fwd, out);
  return up;
}

/**
 * Pose a side dive at `a` seconds. `ready` is the stance he leaves from,
 * `grip` the hand targets at the ball, `outcome` { result, time } or null.
 */
export function divePose(dims, plan, a, ready, stretch, grip, outcome) {
  const y0 = ready.pelvis.pos.y;
  const f = diveFlight(dims, plan, stretch, y0);
  const { s, T1, T2, T3, T4, T5, T6 } = f;
  const k = dims.scale;
  const m = -s; // he faces the field (-Z): the ball side is his left for s = -1
  const near = m > 0 ? "L" : "R";
  const far = m > 0 ? "R" : "L";
  const high = plan.kind === "high-dive";
  const pose = createMocapPose();

  // --- after the dive ------------------------------------------------------
  const caught = outcome?.caught || null;
  const caughtAt = caught ? caught.time - plan.t0 : Infinity;
  const since = a - caughtAt;
  // With the ball in his arms he takes a moment on the turf.
  const up0 = outcome?.time != null ? Math.max(T6 + (caught ? 0.3 : -0.06), outcome.time - plan.t0 + 0.3) : Infinity;
  const rise = outcome?.result === "save" ? a - up0 : -1;
  const sunk = outcome?.result === "goal" ? a - up0 : -1;

  // --- trunk ---------------------------------------------------------------
  const x = across(f, a);
  const restX = across(f, 99);
  const hips = (at) => V(
    plan.x0 + (ready.pelvis.pos.x - plan.x0) * (1 - smooth(at / T2)) + s * across(f, at),
    height(f, y0, at),
    keyed([[0, ready.pelvis.pos.z], [T2, plan.z0 - 0.1], [T3, plan.z0 - 0.16], [T6, plan.z0 - 0.22]], at),
  );
  const pelvis = hips(a);
  const moved = since > 0 ? pelvis.clone().sub(hips(caughtAt)) : V();
  const alphaL = clamp(f.alpha3 + 0.5 * (T4 - T3), 1.46, f.low ? 1.5 : 1.64);
  let alpha = keyed([[0, 0], [T1, 0.2], [T2, f.alpha3 * 0.66], [T3, f.alpha3 - 0.1], [T4, alphaL], [T5, 1.5], [T6, 1.46]], a);
  let lean = keyed([[0, 0.17], [T1, 0.46], [T2, 0.26], [T3, 0.04], [T4, 0.02], [T6, 0.05]], a);
  let roll = keyed([[0, 0], [T3, 0.12], [T4, 0.22], [T5, 0.38], [T6, 0.5]], a);
  let spine = keyed([[0, [0.02, 0, 0]], [T1, [0.16, 0.1, 0.06]], [T2, [-0.02, 0, 0.16]], [T3, [-0.16, -0.08, 0.17]], [T4, [-0.04, 0, -0.1]], [T5, [0.08, 0.04, -0.06]], [T6, [0.14, 0.06, 0.02]]], a);
  let chest = keyed([[0, [0.08, 0, 0]], [T1, [0.14, 0.14, 0.04]], [T2, [-0.04, 0.02, 0.14]], [T3, [-0.17, -0.12, high ? 0.2 : 0.14]], [T4, [-0.04, 0, -0.08]], [T5, [0.1, 0.05, -0.1]], [T6, [0.16, 0.1, -0.04]]], a);

  // --- arms: [towards the ball, up the body, forward] -----------------------
  let nearArm = keyed([[0, [0.5, -0.8, 0.45]], [T1, [0.42, -0.72, 0.5]], [T2 * 0.88, [0.75, 0.4, 0.6]], [T3, [0.22, 1, 0.3]], [T4, [0.3, 1, 0.42]], [T5, [0.28, 1, 0.5]], [T6, [0.16, 0.8, 0.7]]], a);
  let nearElbow = keyed([[0, 1], [T1, 1.25], [T2 * 0.88, 0.75], [T3, 0.1], [T4, 0.14], [T5, 0.28], [T6, 0.62]], a);
  let farArm = keyed([[0, [-0.5, -0.8, 0.45]], [T1, [-0.4, -0.75, 0.55]], [T2 * 0.88, [0.1, 0.4, 1]], [T3, [-0.1, 1, 0.5]], [T4 - 0.04, [-0.12, 0.62, 0.9]], [T5, [-0.05, 0.25, 1]], [T6, [-0.05, 0.02, 1]]], a);
  let farElbow = keyed([[0, 1], [T1, 1.3], [T2 * 0.88, 0.85], [T3, 0.12], [T4 - 0.04, 0.22], [T5, 0.42], [T6, 0.6]], a);

  // One hand reaches further than two: the upper one over the top of him, or
  // the lower one along the grass. The other stays with the body.
  const one = plan.reach;
  if (one === "upper") {
    nearArm = keyed([[0, [0.5, -0.8, 0.45]], [T1, [0.42, -0.72, 0.5]], [T2, [0.7, 0.05, 0.75]], [T3, [0.62, 0.42, 0.72]], [T4, [0.35, 0.9, 0.5]], [T5, [0.28, 1, 0.5]], [T6, [0.16, 0.8, 0.7]]], a);
    nearElbow = keyed([[0, 1], [T1, 1.25], [T2, 1.1], [T3, 1.05], [T4, 0.4], [T5, 0.35], [T6, 0.62]], a);
  } else if (one === "lower") {
    farArm = keyed([[0, [-0.5, -0.8, 0.45]], [T1, [-0.4, -0.75, 0.55]], [T2, [-0.45, -0.1, 0.9]], [T3, [-0.3, 0.12, 1]], [T4 - 0.04, [-0.15, 0.2, 1]], [T5, [-0.05, 0.15, 1]], [T6, [-0.05, 0.02, 1]]], a);
    farElbow = keyed([[0, 1], [T1, 1.3], [T2, 1.15], [T3, 0.95], [T4 - 0.04, 0.6], [T5, 0.5], [T6, 0.6]], a);
  }

  // --- legs ----------------------------------------------------------------
  let nearLeg = keyed([[T2, [-0.1, -1, -0.04]], [T3, [0.08, -1, -0.34]], [T4, [0.03, -1, -0.06]], [T5, [0.02, -0.96, 0.3]], [T6, [0.04, -0.86, 0.55]]], a);
  let nearKnee = keyed([[T2, 0.2], [T3, 0.72], [T4, 0.55], [T5, 0.75], [T6, 1.15]], a);
  let farLeg = keyed([[T1, [-0.15, -0.95, 0.15]], [T2, [-0.12, -0.56, 0.8]], [T3, [-0.52, -0.3, 0.8]], [T4, [-0.34, -0.46, 0.82]], [T5, [-0.1, -0.52, 0.8]], [T6, [-0.05, -0.56, 0.78]]], a);
  let farKnee = keyed([[T1, 0.6], [T2, 1.6], [T3, 1.95], [T4, 1.6], [T5, 1.5], [T6, 1.6]], a);
  const toes = keyed([[0, 0], [T2, 0.5], [T3, 0.7], [T4, 0.5], [T6, 0.35]], a);

  let nearFree = smooth((a - T2 + 0.02) / 0.1);
  let farFree = smooth((a - T3 * 0.42) / (T3 * 0.2));
  let settle = smooth((a - T4 + 0.02) / 0.12);
  let plantHand = smooth((a - T5 + 0.02) / 0.22);
  let celebrate = 0;
  let slam = 0;
  let kneel = 0;

  // Curled round the ball: back rounded, both knees drawn up behind it.
  const curl = since > 0 ? smooth((a - T4 + 0.06) / 0.3) : 0;
  if (curl > 0) {
    const mix = (from, to) => from.map((c, i) => lerp(c, to[i], curl));
    roll = lerp(roll, 0.34, curl);
    spine = mix(spine, [0.26, 0.02, -0.02]);
    chest = mix(chest, [0.3, 0.02, -0.04]);
    nearLeg = mix(nearLeg, [0.06, -0.62, 0.8]);
    nearKnee = lerp(nearKnee, 1.55, curl);
    farLeg = mix(farLeg, [-0.03, -0.4, 0.92]);
    farKnee = lerp(farKnee, 1.85, curl);
  }

  const homeX = plan.x0 + s * (restX - 0.18 * k); // where he stands up again
  if (rise > 0) {
    // Both hands and a knee under him, one foot, up, and let it out.
    const r = rise;
    const on = smooth(r / 0.32);
    const calm = smooth((r - 1.75) / 0.4);
    const pump = caught ? 0.55 * squeeze(r) : (pulse(r, 1.05, 1.5) + 0.85 * pulse(r, 1.5, 1.95)) * (r > 0.9 ? 1 : 0);
    const g = (keys) => keyed(keys, r);
    const mix = (from, to) => from.map((c, i) => lerp(c, to[i], on));
    pelvis.x = g([[0, pelvis.x], [0.34, plan.x0 + s * (restX - 0.04 * k)], [0.8, homeX], [1.3, homeX]]);
    pelvis.y = g([[0, f.yL], [0.14, 0.22 * k], [0.36, 0.56 * dims.pelvisHeight], [0.62, 0.72 * dims.pelvisHeight], [0.95, dims.pelvisHeight * 0.92], [1.3, dims.pelvisHeight * 0.9], [2.1, dims.pelvisHeight * 0.94]]) - 0.05 * k * pump;
    pelvis.z = g([[0, plan.z0 - 0.22], [0.36, plan.z0 - 0.12], [0.8, plan.z0 - 0.04]]);
    alpha = g([[0, alpha], [0.2, 1.1], [0.4, 0.5], [0.66, 0.12], [0.9, 0]]);
    lean = g([[0, lean], [0.2, 0.42], [0.38, 0.86], [0.62, 0.62], [0.92, 0.12], [1.2, 0.06]]) * (caught ? 0.8 : 1) + 0.16 * pump;
    roll = g([[0, roll], [0.3, 0.3], [0.6, 0]]);
    spine = mix(spine, g([[0, [0.14, 0, 0]], [0.4, [0.24, 0, 0]], [0.9, [0.04, 0, 0]], [1.2, [0.02, 0, 0]]]));
    chest = mix(chest, g([[0, [0.16, 0, 0]], [0.4, [0.2, 0, 0]], [0.9, [0.04, 0, 0]], [1.2, [-0.06 + 0.16 * pump, 0, 0]]]));
    // Fists drawn in, a crouch, and the roar: twice, then he stands over it.
    celebrate = caught ? 0 : smooth((r - 0.85) / 0.3);
    nearArm = mix(nearArm, g([[0, [0.2, -0.5, 0.9]], [0.4, [0.25, -0.75, 0.75]], [0.85, [0.4, -0.7, 0.5]], [1.12, [0.62, lerp(lerp(-0.42, -0.78, calm), -0.86, pump), lerp(0.35, 0.12, pump)]]]));
    nearElbow = lerp(nearElbow, g([[0, 0.6], [0.4, 0.35], [0.85, 1.5], [1.12, lerp(lerp(1.95, 1.6, calm), 1.5, pump)]]), on);
    farArm = mix(farArm, g([[0, [-0.2, -0.3, 1]], [0.4, [-0.25, -0.75, 0.75]], [0.85, [-0.4, -0.7, 0.5]], [1.12, [-0.62, lerp(lerp(-0.42, -0.78, calm), -0.86, pump), lerp(0.35, 0.12, pump)]]]));
    farElbow = lerp(farElbow, g([[0, 0.8], [0.4, 0.35], [0.85, 1.5], [1.12, lerp(lerp(1.95, 1.6, calm), 1.5, pump)]]), on);
    nearLeg = mix(nearLeg, g([[0, [0.04, -0.8, 0.6]], [0.36, [0.12, -0.72, 0.62]], [0.7, [0.1, -0.9, 0.35]]]));
    nearKnee = lerp(nearKnee, g([[0, 1.3], [0.36, 2.0], [0.7, 1.1]]), on);
    nearFree = 1 - smooth((r - 0.42) / 0.26);
    farFree = 1 - smooth((r - 0.14) / 0.24);
    settle *= 1 - smooth(r / 0.14);
    plantHand *= 1 - smooth((r - 0.14) / 0.26);
  } else if (sunk > 0) {
    // Beaten: an open hand slams the turf, then he pushes himself up and is
    // left kneeling on his line, hands on his thighs.
    const r = sunk;
    const on = smooth(r / 0.3);
    kneel = smooth((r - 0.62) / 0.62);
    const g = (keys) => keyed(keys, r);
    const mix = (from, to, w = on) => from.map((c, i) => lerp(c, to[i], w));
    slam = pulse(r, 0.12, 0.46);
    const seat = smooth((r - 1.0) / 0.5);
    pelvis.x = lerp(pelvis.x, plan.x0 + s * (restX - 0.1 * k), kneel);
    pelvis.y = lerp(f.yL, lerp(0.38, 0.31, seat) * k, smooth((r - 0.62) / 0.42));
    alpha = lerp(alpha, 0, kneel);
    lean = lerp(lean, g([[0.62, 0.1], [0.95, 0.62], [1.5, 0.2], [2.4, 0.26]]), kneel);
    roll = lerp(lerp(roll, 0.72, on), 0, kneel);
    spine = mix(mix(spine, [0.12, 0, 0]), [0.24, 0, 0], kneel);
    chest = mix(mix(chest, [0.14, 0, 0]), [0.26, 0, 0], kneel);
    nearArm = mix(mix(nearArm, [0.1, 0.55, 0.85]), [0.2, -0.86, 0.42], kneel);
    nearElbow = lerp(lerp(nearElbow, 0.9, on), 0.55, kneel);
    farArm = mix(farArm, [-0.2, -0.86, 0.42], kneel);
    farElbow = lerp(farElbow, 0.55, kneel);
    nearLeg = mix(mix(nearLeg, [0.03, -0.96, 0.28]), [0.2, -0.62, 0.78], kneel);
    farLeg = mix(farLeg, [-0.2, -0.62, 0.78], kneel);
    nearKnee = lerp(lerp(nearKnee, 0.7, on), 2.42, kneel);
    farKnee = lerp(farKnee, 2.42, kneel);
    settle *= 1 - smooth((r - 0.6) / 0.25);
    plantHand *= 1 - smooth((r - 0.85) / 0.4);
  }

  const up = bodyFrame(s, alpha, lean, roll, 0.12 * pulse(a, 0, T3), pelvisQ);
  authoredPose({
    spine, chest,
    nearArm, nearElbowTo: [-0.25, 0.25, 1], nearElbow, nearWrist: [0.9 * celebrate + 1.2 * kneel, 0],
    farArm, farElbowTo: keyed([[0, [0.25, 0.25, 1]], [T4 - 0.06, [0.25, 0.25, 1]], [T5, [1, 0.1, 0.5]]], rise > 0.2 ? lerp(T5, 0, smooth((rise - 0.2) / 0.3)) : lerp(a, 0, kneel)), farElbow, farWrist: [0.9 * celebrate + 1.2 * kneel, 0],
    nearLeg, nearKneeTo: [0.1, 0.1, 1], nearKnee, nearAnkle: [lerp(toes, 1.0, kneel), 0.1],
    farLeg, farKneeTo: [-0.1 - 0.75 * pulse(a, T2 * 0.8, T5 + 0.1), 0.3, 1], farKnee, farAnkle: [lerp(toes * 0.8, 1.0, kneel), 0.1],
  }, m, pelvisQ, pose);

  // --- eyes: on the ball all the way into the gloves, then where it went -----
  const eyes = pelvis.clone().addScaledVector(up, dims.eyes);
  const incoming = V(plan.tx, plan.ty, plan.z0 - 0.5 - 12 * clamp(T3 - a, 0, 0.5));
  const away = V(plan.x0 + s * (restX + 0.4), 0.4, plan.z0 - 4.5);
  const look = incoming.lerp(away, smooth((a - T3 - 0.12) / 0.35)).sub(eyes).normalize();
  if (sunk > 0) look.lerp(V(s * 0.5, -0.85, -0.4), 0.9 * smooth(sunk / 0.35)).normalize();
  if (since > 0) look.lerp(V(0, -0.75, 0.75).applyQuaternion(pelvisQ), 0.85 * eyesOnBall(since, rise, 0.24)).normalize();
  lookAlong(pose, pelvisQ, look, V(0, 1, 0), 1.0);

  const spec = {
    pelvis: { pos: pelvis, quat: pelvisQ.clone() },
    spine: {}, chest: {}, neck: {}, head: {},
  };

  // --- gloves: onto the ball, carried on with the body, then onto the turf ---
  const onBall = smooth((a - T2 * 0.84) / (T3 - T2 * 0.84)) * (1 - smooth((a - T3 - 0.04) / 0.14));
  // The reach belongs to the flying body, which brings it to the ball at T3.
  const carried = V(s * (x - across(f, T3)), height(f, y0, a) - f.y3, 0);
  const chestX = plan.x0 + s * (restX + dims.torso * 0.6);
  for (const side of [near, far]) {
    const isNear = side === near;
    const rest = V(
      lerp(chestX + s * (isNear ? 0.2 : 0.04), homeX + s * (isNear ? 0.34 : 0.08) * k, smooth(rise / 0.3)),
      0.052 * k + 0.32 * slam * (isNear ? 0 : 1) * k,
      // Clear of the knees that come up under him.
      plan.z0 - ((isNear ? 0.5 : 0.58) + (isNear ? 0.12 : 0) * smooth(rise / 0.12) + (isNear ? 0 : 0.06) * slam) * k,
    );
    const ground = isNear ? (rise > 0 ? plantHand * smooth(rise / 0.3) : 0) : plantHand;
    const ball = grip[side].pos.clone().add(carried);
    const reaches = !one || (one === "lower") === isNear ? onBall : 0;
    const pin = Math.max(reaches, ground);
    spec["hand" + side] = {
      pos: ground > reaches ? rest : ball,
      // A planted arm folds back towards the hips, never up past the ear.
      pole: (isNear ? V(s * 0.3, 0.5, 0.4) : V(-s, lerp(0.5, 0.15, ground), 0.35 * (1 - ground))).normalize(),
      palm: ground > reaches ? V(0, -1, -0.15).normalize() : grip[side].palm,
      finger: ground > reaches ? V(s * (isNear ? 0.6 : 0.35), -0.08, -1).normalize() : up.clone().add(V(0, 0.1, -0.2)).normalize(),
      pin,
    };
  }
  if (since > 0) {
    const g = (side) => ({ palm: grip[side].palm, finger: up.clone().add(V(0, 0.1, -0.2)).normalize() });
    spec.hold = holdSpec(since, plan.kind, caught.ball, moved, { L: g("L"), R: g("R") });
  }

  // --- feet ----------------------------------------------------------------
  const ankle = dims.ankleHeight;
  for (const side of [near, far]) {
    const isNear = side === near;
    const sign = isNear ? s : -s;
    const from = ready["foot" + side];
    let pos = from.pos.clone();
    let toe = from.toe.clone();
    if (rise > 0) {
      // The far foot comes under him first, the near one closes up.
      const u = isNear ? (rise - 0.42) / 0.36 : (rise - 0.1) / 0.28;
      const stand = V(homeX + sign * 0.2 * k, ankle, plan.z0 - (isNear ? -0.02 : 0.1) * k);
      pos = stand.add(V(0, 0.07 * pulse(u, 0, 1), 0));
      toe = V(sign * 0.22, 0, -1);
    } else if (isNear) {
      const u = clamp((a - T3 * 0.04) / (T1 - T3 * 0.04), 0, 1);
      pos.x = lerp(pos.x, plan.x0 + s * f.foot, smooth(u));
      pos.z = lerp(pos.z, plan.z0 - 0.08, smooth(u));
      pos.y += 0.05 * Math.sin(u * Math.PI);
      toe = V(s * 0.5, 0, -0.9);
    }
    if (!(rise > 0)) {
      // Heel leaves the turf as the leg drives.
      const drive = isNear ? smooth((a - T1) / (T2 - T1)) : smooth((a - T3 * 0.22) / (T3 * 0.28));
      pos.y += 0.075 * k * drive;
      toe.y -= 0.75 * drive;
    }
    spec["foot" + side] = { pos, pole: V(sign * 0.45, 0.1, -1).normalize(), toe: toe.normalize(), up: V(0, 1, 0) };
  }

  spec.overlay = {
    pose,
    weight: 1,
    yaw: 0,
    freeLegs: { [near]: nearFree, [far]: farFree },
    source: "dive",
  };
  spec.floor = { settle };
  spec.fists = spec.hold ? 0.4 * spec.hold.k : celebrate;
  return spec;
}
