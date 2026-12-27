import { Quaternion, Vector3 } from "three";
import { frameQuaternion } from "../three/athlete-rig.js";
import { authoredPose, clamp, keyed, lerp, lookAlong, smooth } from "./body-pose.js";
import { eyesOnBall, holdSpec, squeeze } from "./hold-motion.js";
import { createMocapPose } from "./mocap.js";

// Saves made in front of the body, without a dive:
//   jump    - sink, arms swing through, up off one foot; lands and absorbs;
//   block   - a short step behind the ball, hands give with the shot;
//   smother - down onto one knee, gloves scoop, chest folds over the ball;
//   lunge   - a long side step onto a bent knee, both gloves out beside him;
//   leg     - the near leg shoots out along the turf behind the ball, the hand
//             goes down in front of it, the other arm flies out for balance;
//   punch   - off the ground like a jump, but both fists go through the ball.
// None of them freezes: the body always comes back out of the save, with the
// ball in his arms if he caught it.

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const G = 9.81;

/** Landing time of a jump (or the end of the ground contact for the others). */
export function standSaveTiming(dims, plan) {
  const T3 = plan.reachT;
  if (plan.kind !== "jump" && plan.kind !== "punch") return { T1: T3 * 0.45, T2: T3 * 0.6, T3, T4: T3 + 0.22 };
  // Off the ground early: short legs, a high ball.
  const T2 = T3 * 0.42;
  const y2 = dims.pelvisHeight * 1.12;
  const peak = clamp(plan.ty - 1.04 * dims.scale, y2 + 0.09, dims.pelvisHeight + 0.8);
  const air = T3 - T2;
  const vy2 = (peak - y2) / air + 0.5 * G * air;
  const yL = dims.pelvisHeight * 0.96;
  const T4 = T2 + (vy2 + Math.sqrt(vy2 * vy2 + 2 * G * (y2 - yL))) / G;
  return { T1: T3 * 0.22, T2, T3, T4, y2, vy2, yL };
}

const pelvisQ = new Quaternion();

export function standSavePose(dims, plan, a, ready, outcome) {
  const { T1, T2, T3, T4, y2, vy2, yL } = standSaveTiming(dims, plan);
  const k = dims.scale;
  const h = dims.pelvisHeight;
  const { x0, z0, tx, ty, kind } = plan;
  const s = Math.sign(tx - x0) || plan.side || 1;
  const m = -s;
  const near = m > 0 ? "L" : "R";
  const far = m > 0 ? "R" : "L";
  const dx = Math.abs(tx - x0);
  const punch = kind === "punch";
  const jump = kind === "jump" || punch;
  const leg = kind === "leg";
  const lunge = kind === "lunge";
  const pose = createMocapPose();
  const smother = kind === "smother";
  const y0 = ready.pelvis.pos.y;
  const zr = ready.pelvis.pos.z;
  const END = T4 + (smother ? 0.75 : leg ? 0.62 : lunge ? 0.56 : 0.5); // back in a stance

  const react = outcome?.time != null ? a - Math.max(END - 0.12, outcome.time - plan.t0 + 0.4) : -1;
  const won = outcome?.result === "save" ? smooth(react / 0.3) : 0;
  const lost = outcome?.result === "goal" ? smooth(react / 0.55) : 0;
  const caught = outcome?.caught || null;
  const since = caught ? a - (caught.time - plan.t0) : -1;

  // --- hips ------------------------------------------------------------------
  const shift = leg ? Math.max(0.06, dx - 0.6 * k) : lunge ? Math.max(0.16, dx - (0.62 - 0.2 * smooth((ty - 0.95) / 0.35)) * k) : dx * (jump ? 0.62 + 0.26 * smooth((2.2 - ty) / 0.25) : smother ? 0.75 : 0.55);
  const home = shift * (leg ? 0.75 : lunge ? 0.9 : 1); // where he stands again
  const pelvis = V(ready.pelvis.pos.x, y0, zr);
  let alpha;
  let lean;
  let spine;
  let chest;
  let nearArm;
  let farArm;
  let nearElbow;
  let farElbow;
  let nearLeg;
  let farLeg;
  let nearKnee;
  let farKnee;
  let nearFree = 0;
  let farFree = 0;
  if (jump) {
    pelvis.x += s * keyed([[0, 0], [T1, 0.12 * shift], [T2, 0.45 * shift], [T3, shift], [T4, shift * 1.2], [END, shift * 1.25]], a);
    if (a < T1) pelvis.y = lerp(y0, 0.76 * h, smooth(a / T1));
    else if (a < T2) {
      const u = (a - T1) / (T2 - T1);
      const u2 = u * u;
      const u3 = u2 * u;
      pelvis.y = (2 * u3 - 3 * u2 + 1) * 0.76 * h + (-2 * u3 + 3 * u2) * y2 + (u3 - u2) * (T2 - T1) * vy2;
    } else if (a < T4) pelvis.y = y2 + vy2 * (a - T2) - 0.5 * G * (a - T2) ** 2;
    else {
      // Knees take the landing: in quickly, out slowly.
      const t = a - T4;
      const vL = vy2 - G * (T4 - T2);
      pelvis.y = yL + vL * t * Math.exp(-t / 0.085) - 0.02 * h * smooth(t / 0.5);
    }
    alpha = keyed([[0, 0], [T1, 0.06], [T2, 0.14], [T3, 0.2], [T4, 0.06], [END, 0]], a);
    lean = keyed([[0, 0.17], [T1, 0.5], [T2, 0.08], [T3, -0.06], [T4, 0.14], [T4 + 0.14, 0.42], [END, 0.16]], a);
    spine = keyed([[0, [0.02, 0, 0]], [T1, [0.18, 0, 0]], [T2, [-0.04, 0, 0.06]], [T3, [-0.14, 0, 0.1]], [T4, [0.04, 0, 0]], [T4 + 0.14, [0.16, 0, 0]], [END, [0.04, 0, 0]]], a);
    chest = keyed([[0, [0.08, 0, 0]], [T1, [0.16, 0, 0]], [T2, [-0.04, 0, 0.05]], [T3, [-0.14, 0, 0.08]], [T4, [0.04, 0, 0]], [T4 + 0.14, [0.16, 0, 0]], [END, [0.06, 0, 0]]], a);
    nearArm = keyed([[0, [0.5, -0.8, 0.45]], [T1, [0.35, -0.9, -0.15]], [T2, [0.35, 0.35, 0.9]], [T3, [0.12, 1, 0.3]], [T3 + 0.07, [0.14, 1, 0.35]], [T4, [0.35, 0.1, 0.95]], [T4 + 0.16, [0.45, -0.6, 0.7]], [END, [0.45, -0.8, 0.45]]], a);
    farArm = nearArm.map((c, i) => (i ? c : -c));
    nearElbow = keyed([[0, 1], [T1, 0.7], [T2, 0.9], [T3, 0.12], [T3 + 0.07, 0.25], [T4, 1.2], [T4 + 0.16, 1.2], [END, 1]], a);
    farElbow = nearElbow;
    if (punch) {
      // Fists cocked under the chin, then through the ball and on.
      nearArm = keyed([[0, [0.5, -0.8, 0.45]], [T1, [0.3, -0.75, 0.3]], [T2, [0.3, -0.35, 0.8]], [T3, [0.06, 0.8, 0.65]], [T3 + 0.09, [0.1, 0.62, 0.9]], [T4, [0.4, -0.2, 0.95]], [T4 + 0.16, [0.45, -0.6, 0.7]], [END, [0.45, -0.8, 0.45]]], a);
      farArm = nearArm.map((c, i) => (i ? c : -c));
      nearElbow = keyed([[0, 1], [T1, 1.6], [T2, 2.1], [T3, 0.25], [T3 + 0.09, 0.1], [T4, 1], [T4 + 0.16, 1.2], [END, 1]], a);
      farElbow = nearElbow;
    }
    // Off the far foot; the near knee drives him up.
    nearLeg = keyed([[T1, [0.2, -0.9, 0.4]], [T2, [0.08, -0.75, 0.75]], [T3, [0.08, -0.62, 0.8]], [T4 - 0.08, [0.16, -0.97, 0.2]], [T4, [0.16, -0.97, 0.22]]], a);
    nearKnee = keyed([[T1, 0.9], [T2, 1.35], [T3, 1.5], [T4 - 0.08, 0.35], [T4, 0.35]], a);
    farLeg = keyed([[T2, [0.08, -1, -0.05]], [T3, [0.02, -1, -0.12]], [T4 - 0.08, [0.12, -0.98, 0.12]], [T4, [0.12, -0.97, 0.2]]], a).map((c, i) => (i ? c : -c));
    farKnee = keyed([[T2, 0.12], [T3, 0.35], [T4 - 0.08, 0.28], [T4, 0.35]], a);
    nearFree = smooth((a - T1) / (T2 - T1)) * (1 - smooth((a - T4 + 0.12) / 0.12));
    farFree = smooth((a - T2 + 0.01) / 0.07) * (1 - smooth((a - T4 + 0.1) / 0.1));
  } else if (smother) {
    pelvis.x += s * keyed([[0, 0], [T3, shift], [END, shift]], a);
    pelvis.y = h * keyed([[0, y0 / h], [T1, 0.66], [T3, 0.5], [T4, 0.43], [T4 + 0.2, 0.43], [T4 + 0.5, 0.68], [END, 0.92], [END + 0.2, 0.96]], a);
    pelvis.z += keyed([[0, 0], [T3, -0.12], [T4, -0.2], [END, -0.14]], a);
    alpha = keyed([[0, 0], [T3, 0.1], [T4, 0.05], [END, 0]], a);
    lean = keyed([[0, 0.17], [T1, 0.42], [T3, 0.56], [T4, 0.92], [T4 + 0.2, 0.92], [T4 + 0.48, 0.6], [END, 0.14]], a);
    spine = keyed([[0, [0.02, 0, 0]], [T3, [0.24, 0, 0]], [T4, [0.26, 0, 0]], [T4 + 0.25, [0.26, 0, 0]], [END, [0.04, 0, 0]]], a);
    chest = keyed([[0, [0.08, 0, 0]], [T3, [0.2, 0, 0]], [T4, [0.22, 0, 0]], [T4 + 0.25, [0.2, 0, 0]], [END, [0.06, 0, 0]]], a);
    nearArm = keyed([[0, [0.5, -0.8, 0.45]], [T3, [0.12, -0.55, 0.85]], [T4, [0.2, -0.75, 0.65]], [T4 + 0.25, [0.2, -0.75, 0.65]], [END, [0.4, -0.85, 0.4]]], a);
    farArm = nearArm.map((c, i) => (i ? c : -c));
    nearElbow = keyed([[0, 1], [T3, 0.25], [T4, 1.5], [T4 + 0.3, 1.5], [END, 1.2]], a);
    farElbow = nearElbow;
    // Near knee goes to the turf beside the ball; the far foot stays planted.
    // (The hips tip forward over it, so the thigh is kept upright in the world.)
    const thigh = lean + (keyed([[T1, 0.55], [T3, 0.5], [T4, 0.62], [T4 + 0.2, 0.62], [END - 0.2, 0.35]], a));
    nearLeg = [0.2, -Math.cos(thigh), Math.sin(thigh)];
    nearKnee = keyed([[T1, 1.2], [T3, 2.0], [T4, 2.2], [T4 + 0.2, 2.2], [END - 0.2, 0.9]], a);
    farLeg = [-0.2, -0.8, 0.5];
    farKnee = 1.4;
    nearFree = smooth((a - T1 * 0.5) / (T3 * 0.5)) * (1 - smooth((a - T4 - 0.28) / 0.28));
  } else if (leg) {
    pelvis.x += s * keyed([[0, 0], [T1, 0.3 * shift], [T3, shift], [T4, shift * 1.04], [END, home]], a);
    pelvis.y = h * keyed([[0, y0 / h], [T1, 0.78], [T3, 0.6], [T4, 0.55], [T4 + 0.14, 0.57], [END, 0.9], [END + 0.2, 0.95]], a);
    pelvis.z += keyed([[0, 0], [T3, 0.06], [T4, 0.07], [END, 0]], a);
    alpha = keyed([[0, 0], [T1, 0.02], [T3, 0.2], [T4, 0.26], [T4 + 0.14, 0.24], [END, 0]], a);
    lean = keyed([[0, 0.17], [T1, 0.34], [T3, 0.36], [T4, 0.44], [T4 + 0.14, 0.42], [END, 0.14]], a);
    spine = keyed([[0, [0.02, 0, 0]], [T3, [0.14, 0.1, 0.16]], [T4, [0.16, 0.08, 0.18]], [END, [0.04, 0, 0]]], a);
    chest = keyed([[0, [0.08, 0, 0]], [T3, [0.12, 0.12, 0.14]], [T4, [0.14, 0.1, 0.16]], [END, [0.06, 0, 0]]], a);
    nearArm = keyed([[0, [0.5, -0.8, 0.45]], [T1, [0.45, -0.85, 0.35]], [T3, [0.55, -0.85, 0.5]], [T4, [0.6, -0.8, 0.45]], [END, [0.45, -0.85, 0.4]]], a);
    nearElbow = keyed([[0, 1], [T1, 0.9], [T3, 0.2], [T4, 0.4], [END, 1]], a);
    farArm = keyed([[0, [-0.5, -0.8, 0.45]], [T1, [-0.7, -0.5, 0.45]], [T3, [-1, 0.32, 0.25]], [T4, [-1, 0.22, 0.4]], [T4 + 0.14, [-1, 0, 0.45]], [END, [-0.45, -0.85, 0.4]]], a);
    farElbow = keyed([[0, 1], [T3, 0.45], [T4, 0.55], [END, 1]], a);
    nearLeg = [0.8, -0.6, 0.15];
    farLeg = [-0.3, -0.7, 0.6];
    nearKnee = 0.1;
    farKnee = 1.5;
  } else if (lunge) {
    const low = clamp((1.2 - ty) * 0.24, -0.05, 0.16);
    pelvis.x += s * keyed([[0, 0], [T1, 0.32 * shift], [T3, shift], [T4, shift * 1.1], [END, home]], a);
    pelvis.y = h * keyed([[0, y0 / h], [T1, 0.82], [T3, 0.86 - low], [T4, 0.78 - low], [END, 0.9], [END + 0.2, 0.95]], a);
    pelvis.z += keyed([[0, 0], [T3, -0.06], [T4, -0.05], [END, 0]], a);
    // At face height he stays upright, or his head would be in the way.
    const tip = clamp(0.32 + 0.45 * (dx - 0.72), 0.25, 0.55) * (1 - 0.9 * smooth((ty - 0.95) / 0.35));
    alpha = keyed([[0, 0], [T1, 0.08], [T3, tip], [T4, tip * 0.85], [END, 0]], a);
    lean = keyed([[0, 0.17], [T1, 0.3], [T3, 0.14], [T4, 0.26], [END, 0.14]], a);
    spine = keyed([[0, [0.02, 0, 0]], [T3, [0.04, 0, 0.3 * tip]], [T4, [0.14, 0, 0.12 * tip]], [END, [0.04, 0, 0]]], a);
    chest = keyed([[0, [0.08, 0, 0]], [T3, [0.02, 0, 0.3 * tip]], [T4, [0.16, 0, 0.08 * tip]], [END, [0.06, 0, 0]]], a);
    const rise = clamp((ty - 0.95) * 1.1, -0.7, 0.7);
    nearArm = keyed([[0, [0.5, -0.8, 0.45]], [T1, [0.5, -0.6, 0.6]], [T3, [0.9, rise, 0.55]], [T4, [0.7, -0.35, 0.8]], [END, [0.46, -0.85, 0.35]]], a);
    nearElbow = keyed([[0, 1], [T1, 1.2], [T3, 0.15], [T4, 1.1], [END, 1]], a);
    farArm = keyed([[0, [-0.5, -0.8, 0.45]], [T1, [-0.2, -0.6, 0.8]], [T3, [0.5, rise, 0.85]], [T4, [0.1, -0.35, 0.95]], [END, [-0.46, -0.85, 0.35]]], a);
    farElbow = keyed([[0, 1], [T1, 1.2], [T3, 0.2], [T4, 1.1], [END, 1]], a);
    nearLeg = [0.4, -0.8, 0.45];
    farLeg = [-0.7, -0.7, 0];
    nearKnee = 1;
    farKnee = 0.2;
  } else {
    const give = Math.max(0, a - T3);
    const recoil = (give / 0.07) * Math.exp(1 - give / 0.07); // the shot knocks him back a touch
    pelvis.x += s * keyed([[0, 0], [T3, shift], [END, shift]], a);
    pelvis.y = h * keyed([[0, y0 / h], [T3, clamp(0.84 - (1.2 - ty) * 0.16, 0.7, 0.92)], [T4, 0.8], [END, 0.9], [END + 0.2, 0.95]], a);
    // His face stays behind the gloves when the ball comes at it.
    const face = smooth((ty - 0.75) / 0.35);
    pelvis.z += keyed([[0, 0], [T3, -0.1 + 0.1 * face], [T4, -0.04 + 0.06 * face], [END, 0]], a) + 0.05 * recoil;
    alpha = keyed([[0, 0], [T3, 0.1], [END, 0]], a);
    lean = keyed([[0, 0.17], [T3, 0.34 - 0.24 * face], [T4, 0.3 - 0.08 * face], [END, 0.14]], a) - 0.16 * recoil;
    spine = keyed([[0, [0.02, 0, 0]], [T3, [0.08, 0, 0]], [T4, [0.16, 0, 0]], [END, [0.04, 0, 0]]], a);
    chest = keyed([[0, [0.08, 0, 0]], [T3, [0.06, 0, 0]], [T4, [0.2, 0, 0]], [END, [0.06, 0, 0]]], a);
    nearArm = keyed([[0, [0.5, -0.8, 0.45]], [T3, [0.2, -0.2, 1]], [T4, [0.5, -0.55, 0.8]], [END, [0.46, -0.85, 0.35]]], a);
    farArm = nearArm.map((c, i) => (i ? c : -c));
    nearElbow = keyed([[0, 1], [T3, 0.4], [T4, 1.5], [END, 1]], a);
    farElbow = nearElbow;
    nearLeg = [0.2, -0.9, 0.35];
    farLeg = [-0.2, -0.9, 0.35];
    nearKnee = farKnee = 0.7;
  }

  // --- what follows ------------------------------------------------------------
  const mix = (from, to, w) => from.map((c, i) => lerp(c, to[i], w));
  if (won > 0) {
    // Both fists clenched, driven down twice with the whole body behind them.
    const beat = (t0) => Math.sin(clamp((react - t0) / 0.45, 0, 1) * Math.PI) ** 2;
    const pump = caught ? 0.5 * squeeze(react + 0.7) : beat(0.3) + 0.85 * beat(0.75);
    const calm = smooth((react - 1.0) / 0.4);
    const arm = [0.62, lerp(lerp(-0.42, -0.78, calm), -0.86, pump), lerp(0.35, 0.12, pump)];
    nearArm = mix(nearArm, arm, won);
    farArm = mix(farArm, [-arm[0], arm[1], arm[2]], won);
    nearElbow = lerp(nearElbow, lerp(lerp(1.95, 1.6, calm), 1.5, pump), won);
    farElbow = lerp(farElbow, lerp(lerp(1.95, 1.6, calm), 1.5, pump), won);
    lean = lerp(lean, 0.06 + 0.16 * pump, won);
    chest = mix(chest, [-0.06 + 0.16 * pump, 0, 0], won);
    pelvis.y = lerp(pelvis.y, h * 0.92 - 0.05 * k * pump, won);
  } else if (lost > 0) {
    // Bent over, hands on his knees.
    nearArm = mix(nearArm, [0.26, -0.8, 0.62], lost);
    farArm = mix(farArm, [-0.26, -0.8, 0.62], lost);
    nearElbow = lerp(nearElbow, 0.3, lost);
    farElbow = lerp(farElbow, 0.3, lost);
    lean = lerp(lean, 0.72, lost);
    spine = mix(spine, [0.22, 0, 0], lost);
    chest = mix(chest, [0.2, 0, 0], lost);
    pelvis.y = lerp(pelvis.y, h * 0.86, lost);
    pelvis.z = lerp(pelvis.z, zr + 0.12, lost);
  }

  const up = V(s * Math.sin(alpha) * Math.cos(lean), Math.cos(alpha) * Math.cos(lean), -Math.sin(lean));
  frameQuaternion(up, V(0, 0, -1), pelvisQ);
  authoredPose({
    spine, chest,
    nearArm, nearElbowTo: [-0.3, 0.3, 1], nearElbow, nearWrist: [0.9 * won, 0],
    farArm, farElbowTo: [0.3, 0.3, 1], farElbow, farWrist: [0.9 * won, 0],
    nearLeg, nearKneeTo: [0.15, 0.2, 1], nearKnee, nearAnkle: [0.45, 0.1],
    farLeg, farKneeTo: [-0.15, 0.2, 1], farKnee, farAnkle: [0.5, 0.1],
  }, m, pelvisQ, pose);

  const eyes = pelvis.clone().addScaledVector(up, dims.eyes);
  const look = V(tx, ty, z0 - 0.5 - 12 * clamp(T3 - a, 0, 0.5))
    .lerp(V(tx * 1.2, 0.5, z0 - 4.5), smooth((a - T3 - 0.15) / 0.4))
    .sub(eyes).normalize();
  if (lost > 0) look.lerp(V(0, -0.9, -0.45), lost).normalize();
  if (since > 0) look.lerp(V(0, -0.75, 0.75).applyQuaternion(pelvisQ), 0.85 * eyesOnBall(since, react + 0.5)).normalize();
  lookAlong(pose, pelvisQ, look, V(0, 1, 0), 1);

  const spec = { pelvis: { pos: pelvis, quat: pelvisQ.clone() }, spine: {}, chest: {}, neck: {}, head: {} };

  // Gloves behind the ball: the palms meet it and give; fists go through it.
  const start = jump ? T2 : T3 * 0.35;
  const pin = smooth((a - start) / (T3 - start)) * (1 - smooth((a - T3 - (jump ? 0.04 : 0.12)) / 0.16));
  for (const side of [near, far]) {
    const out = (side === near ? s : -s) * (punch ? 0.085 : 0.11);
    spec["hand" + side] = {
      pos: V(tx + out, ty + (smother ? -0.03 : -0.04), z0 - 0.42 + (punch ? -1.1 : 0.5) * Math.max(0, a - T3)),
      pole: V(Math.sign(out), smother ? 0.8 : jump ? 0 : -0.7, smother ? 0.2 : 0.45).normalize(),
      guide: 0.9,
      palm: smother ? V(-Math.sign(out) * 0.3, 0.55, -0.8).normalize() : punch ? V(-Math.sign(out), -0.25, 0.1).normalize() : V(-Math.sign(out) * 0.25, 0.05, -1).normalize(),
      finger: smother ? V(0, -0.7, -0.6).normalize() : punch ? V(0, 0.45, -1).normalize() : V(-Math.sign(out) * 0.1, 1, -0.2).normalize(),
      pin,
    };
  }
  if (lunge) {
    // Reaching out to the side the fingers point that way, not at the sky.
    for (const side of [near, far]) spec["hand" + side].finger.set(s * 0.75, 0.75 * clamp(ty - 0.7, -0.4, 1) + 0.15, -0.2).normalize();
    spec["hand" + near].pole.set(-s * 0.1, -1, 0.3).normalize();
    spec["hand" + far].pole.set(-s * 0.4, -1, 0.1).normalize();
  } else if (leg) {
    // One glove down in front of the shin; the other arm only keeps balance.
    const glove = spec["hand" + near];
    glove.pos.set(tx - s * 0.03, Math.max(0.1 * k, ty + 0.03), z0 - 0.4 + 0.3 * Math.max(0, a - T3));
    glove.palm.set(0, 0.1, -1).normalize();
    glove.finger.set(s * 0.35, -1, -0.15).normalize();
    glove.pole.set(-s * 0.2, 0.6, 0.7).normalize();
    spec["hand" + far].pin = 0;
  }

  const back = smooth((a - T4 - 0.12) / (END - T4 - 0.2)); // the feet come together again
  for (const side of [near, far]) {
    const isNear = side === near;
    const sign = isNear ? s : -s;
    const from = ready["foot" + side];
    const pos = from.pos.clone();
    const toe = from.toe.clone();
    const up = V(0, 1, 0);
    const pole = V(sign * 0.4, 0.1, -1);
    if (jump) {
      const landed = smooth((a - T2) / (T4 - T2));
      pos.x += s * shift * 1.2 * landed;
      const drive = smooth((a - T1) / (T2 - T1)) * (1 - smooth((a - T4 + 0.12) / 0.14));
      pos.y += 0.09 * k * drive;
      toe.y -= 0.8 * drive;
    } else if ((leg || lunge) && isNear) {
      const u = clamp((a - 0.12 * T3) / ((leg ? 0.8 : 0.72) * T3), 0, 1);
      const mark = leg
        ? V(tx + s * 0.09, Math.max(dims.ankleHeight * 0.95, ty - 0.1), z0 - 0.2)
        : V(plan.x0 + s * (shift + 0.36 * k), dims.ankleHeight, z0 - 0.06);
      const rest = V(from.pos.x + s * home, from.pos.y, from.pos.z);
      const w = smooth(u);
      // A leg save kicks out low and fast; a lunge steps.
      pos.lerp(mark, w);
      pos.y += (leg ? 0.05 : 0.1) * Math.sin(u * Math.PI);
      pos.lerp(rest, back);
      pos.y += 0.05 * Math.sin(back * Math.PI);
      const turned = w * (1 - back);
      // Leg save: the inside of the boot faces the ball, toes up.
      toe.lerp(leg ? V(s * 0.9, 0.42, -0.5) : V(s * 0.75, 0, -0.75), turned);
      if (leg) {
        up.lerp(V(-s * 0.42, 0.9, 0), turned);
        pole.lerp(V(-s * 0.1, 0.8, -0.8), turned);
      } else pole.lerp(V(s, 0.1, -0.7), turned);
    } else if (leg || lunge) {
      // The far foot pushes, then is dragged along on its toes.
      const drag = Math.max(0, shift - (leg ? 0.12 : 0.14) * k);
      const u = smooth((a - 0.55 * T3) / (0.6 * T3));
      const heel = smooth((a - T1 * 0.6) / (T3 * 0.5)) * (1 - back);
      pos.x = lerp(pos.x + s * drag * u, pos.x + s * home, back);
      pos.y += (leg ? 0.05 : 0.075) * k * heel + 0.04 * Math.sin(back * Math.PI);
      toe.y -= (leg ? 0.45 : 0.75) * heel;
      if (leg) pole.lerp(V(-s * 0.9, 0.1, -0.7), heel);
    } else {
      // Near foot steps first, the far one follows.
      const t0 = isNear ? 0.05 * T3 : 0.45 * T3;
      const u = clamp((a - t0) / (0.5 * T3), 0, 1);
      pos.x += s * shift * smooth(u);
      pos.y += Math.min(0.07, 0.03 + 0.12 * shift) * Math.sin(u * Math.PI);
      if (smother && !isNear) pos.z -= 0.14 * smooth(u);
    }
    spec["foot" + side] = { pos, pole: pole.normalize(), toe: toe.normalize(), up: up.normalize() };
  }
  spec.overlay = { pose, weight: 1, yaw: 0, freeLegs: { [near]: nearFree, [far]: farFree }, source: "dive" };
  spec.floor = { settle: 0 };
  spec.fists = Math.max(won, punch ? smooth((a - T1 * 0.5) / (T2 * 0.7)) * (1 - smooth((a - T4) / 0.2)) : 0);
  if (since > 0) {
    const then = standSavePose(dims, plan, caught.time - plan.t0, ready, null).pelvis.pos;
    const g = (side) => ({ palm: spec["hand" + side].palm, finger: spec["hand" + side].finger });
    spec.hold = holdSpec(since, kind, caught.ball, pelvis.clone().sub(then), { L: g("L"), R: g("R") });
    spec.fists = 0.4 * spec.hold.k;
  }
  return spec;
}
