import { KEEPER_PARTS } from "./player-penalty.js";

const part = Object.fromEntries(KEEPER_PARTS.map(([key, , a, b]) => [key, { a, b }]));
export { part as keeperAnchors };

export function keeperBone(name) {
  const match = /^(sleeve|arm|glove|thigh|sock|boot)(-?1)$/.exec(name);
  if (!match) return "body";
  const bone = {
    sleeve: "shoulder",
    arm: "forearm",
    glove: "forearm",
    thigh: "hip",
    sock: "shin",
    boot: "shin",
  };
  return bone[match[1]] + match[2];
}

function pivot([x, y], angle, parent) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const dx = x - c * x + s * y,
    dy = y - s * x - c * y;
  if (!parent) return { angle, c, s, x: dx, y: dy };
  const total = angle + parent.angle;
  return {
    angle: total,
    c: Math.cos(total),
    s: Math.sin(total),
    x: parent.x + parent.c * dx - parent.s * dy,
    y: parent.y + parent.s * dx + parent.c * dy,
  };
}

// The renderer and the kinematic colliders use the same shoulder/elbow and hip/knee pivots.
export function keeperRig({ roll, stance = 0 }) {
  const reach = Math.min(1, Math.abs(roll) / 1.05);
  const bones = {};
  for (const s of [-1, 1]) {
    const leads = roll * s < 0;
    const shoulder = pivot(
      part["sleeve" + s].a,
      s * (-0.19 + (leads ? 2.23 : -0.5) * reach + 0.055 * stance),
    );
    const hip = pivot(part["thigh" + s].a, s * (leads ? -0.24 : 0.34) * reach);
    bones["shoulder" + s] = shoulder;
    bones["forearm" + s] = pivot(
      part["arm" + s].a,
      s * ((leads ? -0.93 : 1.48) * reach - 0.025 * stance),
      shoulder,
    );
    bones["hip" + s] = hip;
    bones["shin" + s] = pivot(part["sock" + s].a, -s * (leads ? 0.09 : 0.84) * reach, hip);
  }
  return bones;
}
