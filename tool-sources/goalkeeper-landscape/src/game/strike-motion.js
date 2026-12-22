import { Quaternion, Vector3 } from "three";
import { frameQuaternion } from "../three/athlete-rig.js";
import { authoredPose, clamp, keyed, lerp, lookAlong, sampleTracks, smooth } from "./body-pose.js";
import { createMocapPose } from "./mocap.js";

// The strike of a penalty, from the last running stride to the steps that
// carry the taker out of it. Times are seconds from the moment the boot meets
// the ball. The order of work is that of a real instep drive:
//   the long last stride opens the hips and throws the free arm wide and back,
//   the plant foot brakes, the hips whip round, the thigh follows, and only
//   then does the folded knee snap straight through the ball; the whole body
//   is pulled off the ground behind it and lands a step further on.

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

export const STRIKE_PLANT = -0.17; // plant foot down
// The swinging leg trails the trunk by a frame's breadth, so the boot's free
// arc passes through the ball at contact.
const LEG_LAG = 0.012;

/** Speed of the boot through the ball (m/s). */
export const bootSpeed = (plan) => lerp(9, 19, strikeEffort(plan));

// How much of the full swing a strike uses.
export function strikeEffort(plan) {
  const p = plan.power ?? 0.7;
  if (plan.shotType === "chip") return 0.45;
  if (plan.shotType === "side-foot") return 0.62 + 0.18 * p;
  return lerp(0.72, 1, smooth((p - 0.3) / 0.5));
}

const cache = new WeakMap();

function strikeTracks(plan) {
  let tracks = cache.get(plan);
  if (tracks) return tracks;
  const e = strikeEffort(plan);
  const side = plan.shotType === "side-foot";
  const chip = plan.shotType === "chip";
  const v = plan.arrivalSpeed ?? plan.runSpeed; // how fast the run-up brings the hips in
  const k = (a, b) => lerp(b, a, e); // full value a, resting value b
  const open = side ? 0.95 : chip ? 0.15 : 0.2; // thigh turned out at contact
  const follow = chip ? 0.95 : k(1.8, 0.55);
  tracks = {
    // pelvis: [turn (kicking hip forward +), pitch (+ forward), roll (towards the plant side +)]
    turn: [[-0.42, 0], [-0.3, k(-0.38, 0)], [-0.17, k(-0.72, 0)], [-0.08, k(-0.5, 0)], [0, 0.05], [0.07, k(0.5, 0.1)], [0.18, k(0.85, 0.15)], [0.34, k(0.75, 0.1)], [0.56, k(0.3, 0)], [0.85, k(-0.2, 0)], [1.2, 0]],
    pitch: [[-0.42, 0.14], [-0.3, 0.04], [-0.17, k(-0.17, 0)], [-0.04, k(-0.17, 0.02)], [0.06, k(-0.08, 0.02)], [0.2, k(0.1, 0.06)], [0.36, k(0.3, 0.1)], [0.56, k(0.24, 0.1)], [0.9, 0.1], [1.3, 0.02]],
    roll: [[-0.42, 0], [-0.28, k(0.12, 0)], [-0.15, k(0.32, 0)], [0, k(0.4, 0.06)], [0.1, k(0.34, 0.04)], [0.24, k(0.14, 0)], [0.42, 0]],
    height: [[-0.42, 0.955], [-0.3, 0.965], [-0.17, 0.9], [-0.07, 0.86], [0, side || chip ? 0.885 : 0.865], [0.08, k(0.985, 0.93)], [0.17, k(1.09, 0.95)], [0.26, k(1.09, 0.955)], [0.37, 0.94], [0.45, k(0.87, 0.94)], [0.6, k(0.89, 0.94)], [0.78, 0.95], [0.95, 0.92], [1.3, 0.98]],
    // torso [pitch, turn, bend], turned against the hips until the ball is gone
    spine: [[-0.42, [0.04, 0, 0]], [-0.17, [k(-0.12, 0), k(0.3, 0), k(0.1, 0)]], [-0.05, [k(-0.06, 0.04), k(0.24, 0), k(0.14, 0)]], [0.02, [0.06, 0.02, k(0.12, 0)]], [0.13, [k(0.22, 0.08), k(-0.22, 0), 0.04]], [0.28, [k(0.28, 0.1), k(-0.3, 0), 0]], [0.56, [0.16, k(-0.1, 0), 0]], [0.85, [0.08, k(0.12, 0), 0]], [1.3, [0.02, 0, 0]]],
    chest: [[-0.42, [0.04, 0, 0]], [-0.17, [k(-0.13, 0), k(0.38, 0), k(0.08, 0)]], [-0.05, [k(-0.06, 0.04), k(0.32, 0), k(0.1, 0)]], [0.02, [0.08, 0.02, k(0.08, 0)]], [0.13, [k(0.24, 0.08), k(-0.3, 0), 0.02]], [0.28, [k(0.26, 0.08), k(-0.42, 0), 0]], [0.56, [0.12, k(-0.14, 0), 0]], [0.85, [0.06, k(0.16, 0), 0]], [1.3, [0.02, 0, 0]]],
    // kicking leg: hip flexion (+ forward), how far it swings out, knee fold, pointed toes
    hip: [[-0.42, -0.25], [-0.3, k(-0.55, -0.3)], [-0.17, k(-0.74, -0.3)], [-0.1, k(-0.45, -0.16)], [-0.05, k(0.08, 0.16)], [0, 0.52], [0.05, k(1.0, 0.64)], [0.12, k(1.5, 0.66)], [0.2, follow], [0.28, follow * 0.97], [0.42, k(1.0, 0.4)], [0.56, 0.5], [0.7, 0.3]],
    out: [[-0.42, 0.05], [-0.17, k(0.34, 0.08)], [0, side ? 0.5 : chip ? 0.24 : 0.2], [0.12, k(0.1, 0.1)], [0.22, k(-0.16, 0)], [0.4, 0], [0.7, 0.06]],
    knee: [[-0.42, 0.55], [-0.3, k(0.95, 0.5)], [-0.17, k(1.72, 0.75)], [-0.1, k(2.0, 1.02)], [-0.055, k(1.78, 1.05)], [0, 0.68], [0.028, k(0.3, 0.42)], [0.065, k(0.16, 0.3)], [0.14, k(0.08, 0.25)], [0.26, k(0.36, 0.3)], [0.42, 0.62], [0.56, 0.4], [0.7, 0.3]],
    toes: [[-0.42, 0.5], [-0.17, side ? 0.1 : 0.75], [0, side ? -0.1 : chip ? 0.2 : 0.85], [0.2, side ? 0 : 0.7], [0.45, 0.1], [0.6, -0.1]],
    turnout: [[-0.42, 0], [-0.17, open * 0.6], [-0.03, open], [0.08, open], [0.3, 0.1], [0.5, 0]],
    // free arm (plant side): thrown wide and back, then whipped across the body
    farArm: [[-0.42, [0.3, -0.85, 0.3]], [-0.3, [0.75, -0.6, 0.05]], [-0.17, [0.95, k(0.22, -0.5), k(-0.45, 0)]], [-0.06, [0.95, k(0.24, -0.45), k(-0.18, 0.1)]], [0.02, [0.85, k(0.08, -0.5), 0.4]], [0.12, [0.45, k(-0.08, -0.6), 0.85]], [0.24, [k(-0.12, 0.35), k(-0.28, -0.7), 0.9]], [0.42, [0.3, -0.7, 0.45]], [0.6, [0.5, -0.8, -0.3]], [0.8, [0.42, -0.85, -0.3]], [1.05, [0.24, -0.95, 0.15]], [1.4, [0.16, -0.97, 0.05]]],
    farElbow: [[-0.42, 1.1], [-0.3, 0.7], [-0.17, 0.32], [0, 0.38], [0.14, 0.6], [0.26, 0.95], [0.45, 1.0], [0.8, 0.9], [1.1, 0.5], [1.4, 0.35]],
    nearArm: [[-0.42, [0.2, -0.85, -0.3]], [-0.3, [0.28, -0.8, 0.2]], [-0.17, [0.35, -0.72, k(0.6, 0.2)]], [-0.04, [0.5, -0.8, 0.2]], [0.04, [0.6, -0.72, -0.3]], [0.14, [0.72, k(-0.42, -0.75), k(-0.72, -0.3)]], [0.27, [0.75, k(-0.35, -0.75), k(-0.7, -0.25)]], [0.45, [0.6, -0.75, -0.1]], [0.62, [0.35, -0.8, 0.45]], [0.82, [0.3, -0.85, 0.4]], [1.05, [0.24, -0.95, -0.1]], [1.4, [0.16, -0.97, 0.05]]],
    nearElbow: [[-0.42, 1.2], [-0.17, 1.15], [0, 0.75], [0.14, 0.45], [0.28, 0.5], [0.48, 0.9], [0.8, 1.0], [1.1, 0.5], [1.4, 0.35]],
    // the hips' way past the plant foot
    travel: [[-0.6, -0.44 - 0.43 * v], [-0.45, -0.44 - 0.28 * v], [-0.28, -0.44 - 0.11 * v], [-0.17, -0.44 + 0.02 * (v - 3)], [0, -0.15], [0.1, 0.06], [0.2, k(0.3, 0.2)], [0.36, k(0.68, 0.4)], [0.56, k(1.1, 0.66)], [0.8, k(1.5, 0.92)], [1.05, k(1.74, 1.1)], [1.35, k(1.82, 1.16)]],
    sway: [[-0.42, 0], [-0.17, 0.03], [0, k(0.12, 0.05)], [0.12, k(0.1, 0.04)], [0.36, 0], [0.6, -0.1]],
  };
  // Steps out of the strike: [lift-off, landing, distance past the plant foot]
  const off = k(0.12, 0.34);
  tracks.steps = {
    plant: [[off, k(0.37, 0.5), k(0.7, 0.5)], [0.6, 0.84, k(1.78, 1.12)]],
    kick: [[0.36, 0.56, k(1.28, 0.85)], [0.88, 1.1, k(1.84, 1.16)]],
    hop: k(0.2, 0.06),
  };
  cache.set(plan, tracks);
  return tracks;
}

const pose = createMocapPose();
const pelvisQ = new Quaternion();

const softMin = (x, w) => -w * Math.log(1 + Math.exp(-x / w)); // ~min(x, 0)

export function strikeFrame(plan) {
  const dir = plan.shotDir.clone().setY(0).normalize();
  const plantSide = V(dir.z, 0, -dir.x).multiplyScalar(plan.footSide);
  return { dir, plantSide, yaw: Math.atan2(dir.x, dir.z) };
}

/** Where the hips are, tau seconds after contact. */
export function strikePelvis(dims, plan, tau) {
  const tr = strikeTracks(plan);
  const { dir, plantSide } = strikeFrame(plan);
  const f = keyed(tr.travel, tau);
  // Along the run-up until the plant foot brakes, then along the shot.
  const before = softMin(f + 0.15, 0.06);
  return plan.plantFoot.clone().setY(0)
    .addScaledVector(plan.dirRun, before * dims.scale)
    .addScaledVector(dir, (f - before) * dims.step)
    .addScaledVector(plantSide, keyed(tr.sway, tau) * dims.scale)
    .setY(dims.pelvisHeight * keyed(tr.height, tau));
}

/** Plant-side or kicking foot on its steps out of the strike; null while the leg swings freely. */
export function strikeFoot(dims, plan, tau, kicking, from) {
  const tr = strikeTracks(plan);
  const { dir, plantSide } = strikeFrame(plan);
  const steps = kicking ? tr.steps.kick : tr.steps.plant;
  const spot = (d) => plan.plantFoot.clone().setY(0)
    .addScaledVector(dir, d * dims.step)
    .addScaledVector(plantSide, (kicking ? -0.22 : 0.02) * dims.scale)
    .setY(dims.ankleHeight);
  let at = from;
  let air = 0;
  for (let i = 0; i < steps.length; i++) {
    const [off, land, d] = steps[i];
    if (tau <= off) break;
    const u = clamp((tau - off) / (land - off), 0, 1);
    const target = spot(d);
    const w = smooth(u);
    const lift = (i === 0 && !kicking ? tr.steps.hop : 0.08) * Math.sin(u * Math.PI);
    at = at.clone().lerp(target, w).setY(lerp(at.y, target.y, w) + lift);
    air = Math.sin(u * Math.PI);
  }
  return { pos: at, air };
}

/** The whole body as joint rotations; quats[0] is the pelvis in the world. */
export function strikePose(dims, plan, tau, headAt) {
  const tr = strikeTracks(plan);
  const { turn, pitch, roll, spine, chest, farArm, farElbow, nearArm, nearElbow, hip, out, knee, toes, turnout } = tr;
  const v = {
    ...sampleTracks({ turn, pitch, roll, spine, chest, farArm, farElbow, nearArm, nearElbow }, tau),
    ...sampleTracks({ hip, out, knee, toes, turnout }, tau - LEG_LAG),
  };
  // He folds over the shot, but his face stays up behind it.
  const over = lerp(1, 0.55, smooth((tau - 0.02) / 0.1));
  for (const bend of [v.spine, v.chest]) if (bend[0] > 0) bend[0] *= over;
  const { plantSide, yaw } = strikeFrame(plan);
  const m = -plan.footSide; // the kicking side is the body's right (-X) for a right-footer
  // Run-up direction first, then square to the shot.
  const runYaw = Math.atan2(plan.dirRun.x, plan.dirRun.z);
  const hipYaw = yaw + 0.45 * ((plan.hipYaw ?? yaw) - yaw) * (1 - smooth(tau / 0.15));
  const line = lerp(runYaw, hipYaw, smooth((tau + 0.36) / 0.34));
  const heading = line - m * v.turn;
  const fwd = V(Math.sin(heading), 0, Math.cos(heading));
  const up = V(0, 1, 0)
    .addScaledVector(V(Math.sin(line), 0, Math.cos(line)), Math.tan(v.pitch))
    .addScaledVector(plantSide, Math.tan(v.roll));
  frameQuaternion(up, fwd, pelvisQ);
  const front = [Math.sin(v.turnout), 0, Math.cos(v.turnout)];
  authoredPose({
    spine: v.spine,
    chest: v.chest,
    nearArm: v.nearArm, nearElbowTo: [-0.35, 0.3, 1], nearElbow: v.nearElbow, nearWrist: [1.1, 0.1],
    farArm: [-v.farArm[0], v.farArm[1], v.farArm[2]], farElbowTo: [0.5, 0.15, 0.9], farElbow: v.farElbow, farWrist: [0.9, 0.05],
    nearLeg: [Math.sin(v.out), -Math.cos(v.hip) * Math.cos(v.out), Math.sin(v.hip) * Math.cos(v.out)],
    nearKneeTo: [front[0], Math.sin(v.hip), front[2] * Math.max(0.05, Math.cos(v.hip))],
    nearKnee: v.knee,
    nearAnkle: [v.toes, 0],
    // The plant leg is solved onto its footprint; this is only its rest shape.
    farLeg: [-0.05, -1, 0.1], farKnee: 0.3,
  }, m, pelvisQ, pose);
  lookAlong(pose, pelvisQ, headAt, V(0, 1, 0), 0.95 + 0.2 * smooth(tau / 0.1));
  return pose;
}
