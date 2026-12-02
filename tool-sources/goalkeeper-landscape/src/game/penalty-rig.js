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
function kneeAt(hip, ankle, upper, lower, side, pole = v(side * 0.46, 0, -1)) {
  const axis = ankle.clone().sub(hip),
    length = axis.length();
  axis.normalize();
  const along = (upper ** 2 - lower ** 2 + length ** 2) / (2 * length);
  pole.addScaledVector(axis, -pole.dot(axis)).normalize();
  return hip
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, upper ** 2 - along ** 2)));
}

function yieldToHit(rot, anchor, hit, flex) {
  if (flex) {
    const torque = hit.point.clone().sub(anchor).cross(hit.direction);
    if (torque.lengthSq() > 0.00001) rot.multiply(spin(torque.normalize(), flex));
  }
  return rot;
}

let lastRoll, lastHeight, lastStance, lastBrace, lastHit, lastFlex, lastArmSink, lastHipSink, lastRig;
export function keeperRig({ roll, y: height, stance = 0, brace = 0, ballHit, ballFlex = 0, armSink = 0, hipSink = 0 }) {
  if (
    lastRoll === roll &&
    lastHeight === height &&
    lastStance === stance &&
    lastBrace === brace &&
    lastFlex === ballFlex &&
    armSink === lastArmSink &&
    hipSink === lastHipSink &&
    lastHit === ballHit
  )
    return lastRig;
  const reach = Math.min(1, Math.abs(roll) / 1.05),
    weight = setWeight(stance);
  const origin = v(0, 0, 0);
  const side = -Math.sign(roll);
  const torso = attach(
    origin,
    origin,
    yieldToHit(
      spin(zAxis, -0.055 * stance * (1 - reach) + side * 0.15 * armSink)
        .multiply(spin(yAxis, side * (0.29 * armSink + 0.12 * hipSink)))
        .multiply(spin(xAxis, -0.27 * (1 - reach) - 0.2 * hipSink)),
      origin,
      ballHit,
      ballHit?.bone === "body" ? 0.16 * ballFlex : 0,
    ),
  );
  const neck = v(0, 0.671, -0.05);
  const bones = {
    body: torso,
    head: attach(neck, transformed(neck, torso),
      spin(zAxis, side * .36 * armSink).multiply(spin(xAxis, -.105 * (1 - reach) - .17 * armSink))),
  };
  for (const s of [-1, 1]) {
    const leads = roll * s < 0,
      load = s * stance;
    const upper = bind["sleeve" + s],
      lower = bind["arm" + s],
      thigh = bind["thigh" + s],
      shin = bind["sock" + s];
    const shoulderAt = transformed(upper.start, torso);
    const armLoad = ["glove" + s, "forearm" + s, "shoulder" + s].includes(ballHit?.bone) ? ballFlex : 0;
    const shoulderAngle = s * (-0.19 + (leads ? 2.23 : -0.5) * reach - (leads ? 0.45 : 0.2) * brace);
    const elbowAngle = shoulderAngle + s * ((leads ? -0.93 : 1.48) * reach + (leads ? 0.96 : 0.35) * brace);
    const armPose = attach(
      upper.start,
      shoulderAt,
      yieldToHit(
        turn(upper, v(s * (0.15 + 0.013 * load), -0.19, -0.075)).slerp(spin(zAxis, shoulderAngle), reach),
        upper.start,
        ballHit,
        0.22 * armLoad,
      ),
    );
    // Once planted, fold the lower-side limbs into depth. An outstretched elbow
    // or boot otherwise props the entire torso above the turf like a side plank.
    if (leads && brace) {
      armPose.rotation.slerp(turn(upper, v(-s * (0.012 + .09 * armSink), 0.125, -0.19)), brace);
      armPose.position.copy(shoulderAt).sub(upper.start.clone().applyQuaternion(armPose.rotation));
    }
    const elbowAt = transformed(lower.start, armPose);
    const forearmPose = attach(
      lower.start,
      elbowAt,
      yieldToHit(
        turn(lower, v(s * 0.036, -0.127 + 0.018 * load, -0.215)).slerp(spin(zAxis, elbowAngle), reach),
        lower.start,
        ballHit,
        0.4 * armLoad,
      ),
    );
    if (leads && brace) {
      forearmPose.rotation.slerp(turn(lower, v(-s * 0.065, 0.19, 0.055 + .11 * armSink)), brace);
      forearmPose.position.copy(elbowAt).sub(lower.start.clone().applyQuaternion(forearmPose.rotation));
    }
    bones["shoulder" + s] = armPose;
    bones["forearm" + s] = forearmPose;
    bones["glove" + s] = attach(
      lower.end,
      transformed(lower.end, forearmPose),
      yieldToHit(
        spin(yAxis, s * 0.46)
          .multiply(spin(zAxis, -s * (1.97 - 0.1 * load)))
          .slerp(spin(zAxis, elbowAngle), reach),
        lower.end,
        ballHit,
        0.33 * armLoad,
      ),
    );

    const hipAt = transformed(thigh.start, torso);
    const ankleAt = v(s * 0.41 - weight.x, 0.088 - weight.y, 0.006 + s * 0.038);
    const knee = kneeAt(hipAt, ankleAt, thigh.length, shin.length, s);
    const hipAngle = s * ((leads ? -0.24 : 0.34) * reach + (leads ? 0.28 : -0.28) * brace),
      shinAngle = hipAngle - s * ((leads ? 0.09 : 0.84) * reach + 0.32 * brace);
    let hipPose = attach(
      thigh.start,
      hipAt,
      turn(thigh, knee.clone().sub(hipAt))
        .slerp(spin(zAxis, hipAngle), reach)
        .slerp(turn(thigh, v(s * 0.038, -0.26, -0.16)), leads ? brace : 0)
        .multiply(spin(xAxis, .62 * hipSink * (leads ? .4 : 1))),
    );
    let shinPose = attach(
      shin.start,
      transformed(shin.start, hipPose),
      turn(shin, ankleAt.clone().sub(knee))
        .slerp(spin(zAxis, shinAngle), reach)
        .slerp(turn(shin, v(-s * 0.055, -0.21, 0.23)), leads ? brace : 0)
        .multiply(spin(xAxis, -.92 * hipSink * (leads ? .45 : 1))),
    );
    let bootRoll = shinAngle * reach;
    const soleUp = v(Math.sin(roll), Math.cos(roll), 0);
    const ankle = transformed(shin.end, shinPose);
    const ankleHeight = height + ankle.dot(soleUp);
    const soleDepth = .088 * Math.abs(Math.cos(roll + bootRoll)) + .064 * Math.abs(Math.sin(roll + bootRoll));
    if (ankleHeight < soleDepth - .002) {
      // Keep the sole on the turf during low blocks. Rotate the two fixed-length
      // leg bones toward a reachable ankle, rather than lifting the entire player.
      const load = Math.min(1, (soleDepth - ankleHeight) / .085);
      bootRoll += (-roll - bootRoll) * load;
      const supportDepth = .088 * Math.abs(Math.cos(roll + bootRoll)) + .064 * Math.abs(Math.sin(roll + bootRoll));
      const axis = ankle.clone().sub(hipAt).normalize();
      const pole = transformed(shin.start, hipPose).sub(hipAt);
      pole.addScaledVector(axis, -pole.dot(axis)).normalize()
        .lerp(v(s * .24, 0, -1).addScaledVector(soleUp, .45).normalize(), load);
      ankle.addScaledVector(soleUp, Math.max(0, supportDepth + .001 - ankleHeight));
      const bend = kneeAt(hipAt, ankle, thigh.length, shin.length, s, pole);
      hipPose = attach(thigh.start, hipAt, turn(thigh, bend.clone().sub(hipAt)));
      const actualKnee = transformed(shin.start, hipPose);
      shinPose = attach(shin.start, actualKnee, turn(shin, ankle.clone().sub(actualKnee)));
    }
    bones["hip" + s] = hipPose;
    bones["shin" + s] = shinPose;
    bones["boot" + s] = attach(shin.end, transformed(shin.end, shinPose), spin(zAxis, bootRoll));
  }
  lastRoll = roll;
  lastHeight = height;
  lastStance = stance;
  lastHit = ballHit;
  lastFlex = ballFlex;
  lastBrace = brace;
  lastArmSink = armSink;
  lastHipSink = hipSink;
  lastRig = bones;
  return bones;
}
