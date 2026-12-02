import { Quaternion, Vector3 } from "three";
import { KEEPER_PARTS, setWeight } from "./player-penalty.js";

const v = (x, y, z) => new Vector3(x, y, z);
export const keeperAnchors = Object.fromEntries(KEEPER_PARTS.map(([name, , a, b]) => [name, { a, b }]));
const bind = Object.fromEntries(
  KEEPER_PARTS.map(([name, , a, b]) => {
    const delta = v(...b).sub(v(...a));
    return [name, { start: v(...a), end: v(...b), length: delta.length(), axis: delta.normalize() }];
  }),
);
const xAxis = v(1, 0, 0),
  yAxis = v(0, 1, 0),
  zAxis = v(0, 0, 1);
const spin = (axis, angle) => new Quaternion().setFromAxisAngle(axis, angle);
const turn = (bone, direction) => new Quaternion().setFromUnitVectors(bone.axis, direction.normalize());
const transformed = (point, bone) => point.clone().applyQuaternion(bone.rotation).add(bone.position);
function attach(anchor, destination, rotation) {
  return { rotation, position: destination.clone().sub(anchor.clone().applyQuaternion(rotation)) };
}

export function keeperBone(name) {
  if (name === "head") return "head";
  const match = /^(sleeve|arm|glove|thigh|sock|boot)(-?1)$/.exec(name);
  if (!match) return "body";
  const keys = {
    sleeve: "shoulder",
    arm: "forearm",
    glove: "glove",
    thigh: "hip",
    sock: "shin",
    boot: "boot",
  };
  return keys[match[1]] + match[2];
}

// Solve the two fixed-length leg segments against a planted ankle.
// Bend toward the pitch and slightly outward rather than sideways like a paper figure.
function kneeAt(hip, ankle, upper, lower, side) {
  const axis = ankle.clone().sub(hip),
    length = axis.length();
  axis.normalize();
  const along = (upper ** 2 - lower ** 2 + length ** 2) / (2 * length);
  const pole = v(side * 0.46, 0, -1);
  pole.addScaledVector(axis, -pole.dot(axis)).normalize();
  return hip
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, upper ** 2 - along ** 2)));
}

let lastRoll, lastStance, lastRig;
export function keeperRig({ roll, stance = 0 }) {
  if (lastRoll === roll && lastStance === stance) return lastRig;
  const reach = Math.min(1, Math.abs(roll) / 1.05),
    weight = setWeight(stance);
  const origin = v(0, 0, 0);
  const torso = attach(
    origin,
    origin,
    spin(zAxis, -0.055 * stance * (1 - reach)).multiply(spin(xAxis, -0.27 * (1 - reach))),
  );
  const neck = v(0, 0.671, -0.05);
  const bones = {
    body: torso,
    head: attach(neck, transformed(neck, torso), spin(xAxis, -0.105 * (1 - reach))),
  };
  for (const s of [-1, 1]) {
    const leads = roll * s < 0,
      load = s * stance;
    const upper = bind["sleeve" + s],
      lower = bind["arm" + s],
      thigh = bind["thigh" + s],
      shin = bind["sock" + s];
    const shoulderAt = transformed(upper.start, torso);
    const shoulderAngle = s * (-0.19 + (leads ? 2.23 : -0.5) * reach);
    const elbowAngle = shoulderAngle + s * (leads ? -0.93 : 1.48) * reach;
    const armPose = attach(
      upper.start,
      shoulderAt,
      turn(upper, v(s * (0.15 + 0.013 * load), -0.19, -0.075)).slerp(spin(zAxis, shoulderAngle), reach),
    );
    const elbowAt = transformed(lower.start, armPose);
    const forearmPose = attach(
      lower.start,
      elbowAt,
      turn(lower, v(s * 0.036, -0.127 + 0.018 * load, -0.215)).slerp(spin(zAxis, elbowAngle), reach),
    );
    bones["shoulder" + s] = armPose;
    bones["forearm" + s] = forearmPose;
    bones["glove" + s] = attach(
      lower.end,
      transformed(lower.end, forearmPose),
      spin(yAxis, s * 0.46)
        .multiply(spin(zAxis, -s * (1.97 - 0.1 * load)))
        .slerp(spin(zAxis, elbowAngle), reach),
    );

    const hipAt = transformed(thigh.start, torso);
    const ankleAt = v(s * 0.41 - weight.x, 0.088 - weight.y, 0.006 + s * 0.038);
    const knee = kneeAt(hipAt, ankleAt, thigh.length, shin.length, s);
    const hipAngle = s * (leads ? -0.24 : 0.34) * reach,
      shinAngle = hipAngle - s * (leads ? 0.09 : 0.84) * reach;
    const hipPose = attach(
      thigh.start,
      hipAt,
      turn(thigh, knee.clone().sub(hipAt)).slerp(spin(zAxis, hipAngle), reach),
    );
    const shinPose = attach(
      shin.start,
      transformed(shin.start, hipPose),
      turn(shin, ankleAt.clone().sub(knee)).slerp(spin(zAxis, shinAngle), reach),
    );
    bones["hip" + s] = hipPose;
    bones["shin" + s] = shinPose;
    bones["boot" + s] = attach(shin.end, transformed(shin.end, shinPose), spin(zAxis, shinAngle * reach));
  }
  lastRoll = roll;
  lastStance = stance;
  lastRig = bones;
  return bones;
}
