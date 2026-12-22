import { Quaternion } from "three";
import { MOCAP_JOINTS, createMocapPose } from "./mocap.js";
import { authoredPose, eulerQuaternion, lerp, smooth } from "./body-pose.js";

// What a taker does once he knows. Every man has his own way of scoring
// ("cheer" in athlete-cast.js); a miss looks much the same on all of them.
// Joint space, laid over whatever the legs are doing.

const beat = (r, t0, d) => (r <= t0 || r >= t0 + d ? 0 : Math.sin(((r - t0) / d) * Math.PI) ** 2);
const UPPER = ["spine", "chest", "neck", "head", "clavL", "shoulderL", "elbowL", "wristL", "clavR", "shoulderR", "elbowR", "wristR"]
  .map((name) => MOCAP_JOINTS.indexOf(name));
const ID = new Quaternion();
const drawn = createMocapPose();
const both = (arm) => ({ nearArm: arm, farArm: [-arm[0], arm[1], arm[2]] });

// r: seconds into the reaction. near = his left. `sink` lowers the hips (m).
const CHEERS = {
  // Arms thrown wide, chest to the stand.
  wings(r) {
    const w = 0.05 * Math.sin(r * 5);
    return { spine: [-0.1, 0, w], chest: [-0.16, 0, w], ...both([1, 0.16 + w, 0.02]), nearElbow: 0.22, farElbow: 0.22, wrist: [-0.7, 0], head: [-0.22, 0], fists: 0, sink: 0.02 };
  },
  // Uppercut: down, then the fist punches through the air.
  uppercut(r) {
    const load = beat(r, 0.05, 0.5) + beat(r, 0.85, 0.5), up = smooth((r - 0.32) / 0.16) * (1 - beat(r, 0.75, 0.62));
    return {
      spine: [lerp(0.22, -0.08, up), lerp(-0.2, 0.16, up), 0], chest: [lerp(0.2, -0.1, up), lerp(-0.3, 0.24, up), 0],
      nearArm: [0.45, -0.85, -0.1], nearElbow: 1.7, farArm: [-0.3, lerp(-0.85, 0.5, up), lerp(-0.1, 0.8, up)], farElbow: lerp(1.6, 1.75, up),
      wrist: [0.9, 0], head: [-0.05, 0], fists: 1, sink: 0.09 * load,
    };
  },
  // Ice cold: arms folded, chin up.
  statue(r) {
    const n = smooth(r / 0.5), nod = 0.07 * beat(r, 0.9, 0.5);
    return {
      spine: [-0.03, 0, 0], chest: [-0.06, 0, 0],
      nearArm: [lerp(0.4, 0.12, n), -0.86, 0.5], nearElbowTo: [-1, 0.15, 0.25], nearElbow: 1.62, nearLift: 0.06,
      farArm: [lerp(-0.4, -0.12, n), -0.8, 0.62], farElbowTo: [1, 0.1, 0.3], farElbow: 1.5,
      wrist: [0.5, 0], head: [-0.12 + nod, 0.12], fists: 0.6, sink: 0,
    };
  },
  // A hand to the ear: let us hear you.
  listen(r) {
    const sway = 0.05 * Math.sin(r * 3.2);
    return {
      spine: [0.06, 0.1, 0.06 + sway], chest: [0.06, 0.16, 0.08 + sway],
      nearArm: [0.92, 0.12, 0.28], nearElbowTo: [-0.2, 1, 0.1], nearElbow: 2.28, farArm: [-0.72, -0.62, 0.2], farElbow: 0.4,
      wrist: [0.2, 0.1], head: [0, 0.38], fists: 0, sink: 0.02,
    };
  },
  // Both fists driven down, the whole body behind them.
  roar(r) {
    const p = beat(r, 0.2, 0.45) + 0.85 * beat(r, 0.68, 0.45), done = smooth((r - 0.95) / 0.35);
    return {
      spine: [0.02 + 0.14 * p, 0, 0], chest: [-0.08 + 0.2 * p, 0, 0], ...both([0.62, lerp(lerp(-0.4, -0.78, done), -0.86, p), lerp(0.4, 0.12, p)]),
      nearElbow: lerp(lerp(1.95, 1.7, done), 1.45, p), farElbow: lerp(lerp(1.95, 1.7, done), 1.45, p), wrist: [0.9, 0], head: [-0.16, 0], fists: 1, sink: 0.05 + 0.07 * p,
    };
  },
};
export const CHEER_NAMES = Object.keys(CHEERS);

// Hands behind the head, eyes to the turf; then they fall away.
function despair(r) {
  const fall = smooth((r - 1.5) / 0.6), shake = 0.16 * Math.sin(r * 6) * beat(r, 1.4, 1.4);
  const mix = (a, b) => a.map((c, i) => lerp(c, b[i], fall));
  return {
    spine: [0.12, 0, 0], chest: [0.1, 0, 0], ...both(mix([0.95, 0.42, 0.3], [0.2, -0.95, 0.12])),
    nearElbowTo: mix([-0.3, 1, 0.1], [-0.3, 0.3, 1]), farElbowTo: mix([0.3, 1, 0.1], [0.3, 0.3, 1]),
    nearElbow: lerp(2.12, 0.4, fall), farElbow: lerp(2.12, 0.4, fall), wrist: [lerp(0.1, 0.9, fall), 0], head: [0.3, shake], fists: 0, sink: 0.05,
  };
}

/** Lay the reaction over `pose`; lowers the hips in `spec`. Returns how far the fists close. */
export function kickerReaction(pose, result, cheer, r, weight, spec, dims) {
  const v = result === "goal" ? (CHEERS[cheer] || CHEERS.roar)(r) : despair(r);
  authoredPose({
    spine: v.spine, chest: v.chest,
    nearArm: v.nearArm, nearElbowTo: v.nearElbowTo || [-0.3, 0.3, 1], nearElbow: v.nearElbow, nearWrist: v.wrist,
    farArm: v.farArm, farElbowTo: v.farElbowTo || [0.3, 0.3, 1], farElbow: v.farElbow, farWrist: v.wrist,
    nearLeg: [0, -1, 0], nearKnee: 0, farLeg: [0, -1, 0], farKnee: 0,
  }, 1, ID, drawn);
  eulerQuaternion(v.head[0] * 0.45, v.head[1] * 0.45, 0, drawn.quats[MOCAP_JOINTS.indexOf("neck")]);
  eulerQuaternion(v.head[0] * 0.55, v.head[1] * 0.55, 0, drawn.quats[MOCAP_JOINTS.indexOf("head")]);
  for (const j of UPPER) pose.quats[j].slerp(drawn.quats[j], weight);
  spec.pelvis.pos.y -= v.sink * dims.scale * weight;
  return v.fists * weight;
}
