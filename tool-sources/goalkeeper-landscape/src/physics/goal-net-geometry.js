import { SHOT_3D } from "../game/shot-3d-director.js";

// A stadium goal. The rules fix the opening, 7.32 by 2.44 m between the insides
// of the posts and the bar; the net hangs like a box behind it, held off the
// ground by two poles, so there is no second frame round the back.
export const GOAL_NET_GEOMETRY = {
  halfWidth: SHOT_3D.goalHalfWidth,
  rearHalfWidth: 3.72,
  height: SHOT_3D.goalHeight,
  netPlaneZ: SHOT_3D.netPlaneZ,
  rearHeight: 2.42,
  cageDepth: 2.0,
  frameRadius: 0.06,
  netSlack: 0.05,
  shellOffsetZ: 0.022,
  contactCooldown: 0.16,
};

function gridDivisions(length, targetCellSize) {
  return Math.max(1, Math.round(length / targetCellSize));
}

const TARGET_NET_CELL_SIZE = 0.12;

export const GOAL_NET_GRID = Object.freeze({
  targetCellSize: TARGET_NET_CELL_SIZE,
  widthDivisions: gridDivisions(GOAL_NET_GEOMETRY.halfWidth * 2, TARGET_NET_CELL_SIZE),
  depthDivisions: gridDivisions(GOAL_NET_GEOMETRY.cageDepth, TARGET_NET_CELL_SIZE),
  frontHeightDivisions: gridDivisions(GOAL_NET_GEOMETRY.height, TARGET_NET_CELL_SIZE),
  // As many as the side panels have, for the two are sewn together.
  rearHeightDivisions: gridDivisions(GOAL_NET_GEOMETRY.height, TARGET_NET_CELL_SIZE),
});

function point(x, y, z) {
  return Object.freeze({ x, y, z });
}

var rearZ = GOAL_NET_GEOMETRY.netPlaneZ + GOAL_NET_GEOMETRY.cageDepth;

export const GOAL_CAGE_POINTS = Object.freeze({
  frontBottomLeft: point(-GOAL_NET_GEOMETRY.halfWidth, 0, GOAL_NET_GEOMETRY.netPlaneZ),
  frontTopLeft: point(-GOAL_NET_GEOMETRY.halfWidth, GOAL_NET_GEOMETRY.height, GOAL_NET_GEOMETRY.netPlaneZ),
  frontTopRight: point(GOAL_NET_GEOMETRY.halfWidth, GOAL_NET_GEOMETRY.height, GOAL_NET_GEOMETRY.netPlaneZ),
  frontBottomRight: point(GOAL_NET_GEOMETRY.halfWidth, 0, GOAL_NET_GEOMETRY.netPlaneZ),
  rearBottomLeft: point(-GOAL_NET_GEOMETRY.rearHalfWidth, 0, rearZ),
  rearTopLeft: point(-GOAL_NET_GEOMETRY.rearHalfWidth, GOAL_NET_GEOMETRY.rearHeight, rearZ),
  rearTopRight: point(GOAL_NET_GEOMETRY.rearHalfWidth, GOAL_NET_GEOMETRY.rearHeight, rearZ),
  rearBottomRight: point(GOAL_NET_GEOMETRY.rearHalfWidth, 0, rearZ),
});

function segment(name, startName, endName) {
  return Object.freeze({
    name,
    start: GOAL_CAGE_POINTS[startName],
    end: GOAL_CAGE_POINTS[endName],
  });
}

export const GOAL_FRAME_SEGMENTS = Object.freeze([
  segment("crossbar", "frontTopLeft", "frontTopRight"),
  segment("front-left-post", "frontBottomLeft", "frontTopLeft"),
  segment("front-right-post", "frontBottomRight", "frontTopRight"),
]);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function getGoalRoofHeightAtZ(z) {
  var depth = clamp(
    (z - GOAL_NET_GEOMETRY.netPlaneZ) / GOAL_NET_GEOMETRY.cageDepth,
    0,
    1,
  );
  return GOAL_NET_GEOMETRY.height +
    (GOAL_NET_GEOMETRY.rearHeight - GOAL_NET_GEOMETRY.height) * depth;
}

export function getGoalSideHalfWidthAtZ(z) {
  var depth = clamp(
    (z - GOAL_NET_GEOMETRY.netPlaneZ) / GOAL_NET_GEOMETRY.cageDepth,
    0,
    1,
  );
  return GOAL_NET_GEOMETRY.halfWidth +
    (GOAL_NET_GEOMETRY.rearHalfWidth - GOAL_NET_GEOMETRY.halfWidth) * depth;
}

export function getGoalNetPocketVertex(localX, localY) {
  var halfWidth = GOAL_NET_GEOMETRY.rearHalfWidth;
  var height = GOAL_NET_GEOMETRY.rearHeight;
  var normalizedX = Math.min(1, Math.abs(localX) / halfWidth);
  var normalizedY = Math.min(1, Math.max(0, localY / height + 0.5));
  var horizontalPocket = Math.pow(Math.max(0, 1 - normalizedX * normalizedX), 0.72);
  var verticalPocket = Math.pow(Math.max(0, Math.sin(normalizedY * Math.PI)), 0.68);
  var pocket = horizontalPocket * verticalPocket;
  var wovenSlack = Math.sin(localX * 2.18 + normalizedY * 5.4) * 0.012 * pocket;

  return {
    x: clamp(
      localX + Math.sin(normalizedY * Math.PI * 2) * 0.012 * horizontalPocket,
      -halfWidth,
      halfWidth,
    ),
    y: clamp(
      localY - pocket * (0.045 + Math.sin(normalizedX * Math.PI) * 0.008),
      -height * 0.5,
      height * 0.5,
    ),
    z: GOAL_NET_GEOMETRY.cageDepth - GOAL_NET_GEOMETRY.shellOffsetZ -
      pocket * GOAL_NET_GEOMETRY.netSlack + wovenSlack,
  };
}

export function getGoalNetSurfacePoint(position) {
  var safeX = clamp(position?.x || 0, -GOAL_NET_GEOMETRY.rearHalfWidth, GOAL_NET_GEOMETRY.rearHalfWidth);
  var safeY = clamp(position?.y || 0, 0, GOAL_NET_GEOMETRY.rearHeight);
  var vertex = getGoalNetPocketVertex(safeX, safeY - GOAL_NET_GEOMETRY.rearHeight * 0.5);
  return {
    x: vertex.x,
    y: vertex.y + GOAL_NET_GEOMETRY.rearHeight * 0.5,
    z: GOAL_NET_GEOMETRY.netPlaneZ + GOAL_NET_GEOMETRY.shellOffsetZ + vertex.z,
  };
}

// ---------------------------------------------------------------------------
// The net as cloth. A ball sinks into it, the net stiffens as it stretches and
// takes the pace off, then hands the ball back slowly and lets it drop.

const PANELS = ["rear", "left", "right", "top"];
const STIFFNESS = 950; // 1/s^2 for a small push in the middle of a panel
const STIFFENING = 5;
const DEEPEST = 0.75; // metres; nothing goes further than this
const SUBSTEP = 1 / 960;

const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

const NORMAL = Object.freeze({
  rear: Object.freeze({ axis: "z", sign: 1 }),
  left: Object.freeze({ axis: "x", sign: -1 }),
  right: Object.freeze({ axis: "x", sign: 1 }),
  top: Object.freeze({ axis: "y", sign: 1 }),
});

/** Distance (m) of a point on a panel from the nearest cord the panel hangs from. */
export function getNetEdgeDistance(panel, point) {
  const depth = point.z - GOAL_NET_GEOMETRY.netPlaneZ;
  const along = Math.min(depth, GOAL_NET_GEOMETRY.cageDepth - depth);
  const side = getGoalSideHalfWidthAtZ(point.z) - Math.abs(point.x);
  const up = Math.min(point.y, getGoalRoofHeightAtZ(point.z) - point.y);
  if (panel === "rear") return Math.max(0, Math.min(side, up));
  return Math.max(0, panel === "top" ? Math.min(along, side) : Math.min(along, up));
}

// How far the net can give here compared with the middle of it.
function give(panel, point) {
  return 0.45 + 0.55 * smooth(getNetEdgeDistance(panel, point) / 0.9);
}

/** How deep (m) a ball that is inside the goal pushes a panel out; negative while it is clear of it. */
export function getNetDepth(panel, position, radius = 0.11) {
  if (panel === "rear") return position.z + radius - getGoalNetSurfacePoint(position).z;
  if (panel === "top") return position.y + radius - getGoalRoofHeightAtZ(position.z);
  return NORMAL[panel].sign * position.x + radius - getGoalSideHalfWidthAtZ(position.z);
}

function getPanelContactPoint(panel, position) {
  if (panel === "rear") return getGoalNetSurfacePoint(position);
  if (panel === "top") return { x: position.x, y: getGoalRoofHeightAtZ(position.z), z: position.z };
  return { x: NORMAL[panel].sign * getGoalSideHalfWidthAtZ(position.z), y: position.y, z: position.z };
}

/** Every panel a ball inside the goal is leaning on: [{ panel, depth, point }]. */
export function getNetPresses(position, radius = 0.11) {
  const out = [];
  for (const panel of PANELS) {
    const depth = getNetDepth(panel, position, radius);
    if (depth > 0) out.push({ panel, depth: Math.min(depth, DEEPEST), point: getPanelContactPoint(panel, position) });
  }
  return out;
}

export function isInsideCage(position) {
  return position.z >= GOAL_NET_GEOMETRY.netPlaneZ && position.z <= GOAL_CAGE_POINTS.rearBottomLeft.z &&
    Math.abs(position.x) <= getGoalSideHalfWidthAtZ(position.z) && position.y <= getGoalRoofHeightAtZ(position.z);
}

// The net pushes back on a ball inside it.
function pushBack(position, velocity, angularVelocity, radius, dt) {
  const steps = Math.max(1, Math.ceil(dt / SUBSTEP));
  const h = dt / steps;
  const hit = { panel: null, depth: 0, speed: 0 };
  for (let i = 0; i < steps; i += 1) {
    let grip = 0;
    for (const panel of PANELS) {
      const { axis, sign } = NORMAL[panel];
      const depth = getNetDepth(panel, position, radius);
      if (depth <= 0) continue;
      const soft = give(panel, position);
      let out = velocity[axis] * sign;
      if (out > hit.speed) {
        hit.speed = out;
        hit.panel = panel;
      }
      hit.panel ||= panel;
      hit.depth = Math.max(hit.depth, Math.min(depth, DEEPEST));
      if (out > 0) {
        const stretch = depth / soft;
        out = Math.max(0, out - (STIFFNESS / (soft * soft) * depth * (1 + STIFFENING * stretch * stretch) + 3 * out) * h);
      } else {
        // Slack cords have little left to give back.
        out += (-(0.15 + Math.min(1.9, 4.2 * depth)) - out) * (1 - Math.exp(-16 * h));
      }
      velocity[axis] = out * sign;
      const over = depth - DEEPEST * soft;
      if (over > 0) position[axis] -= over * sign;
      grip = Math.max(grip, Math.min(1, depth / 0.3));
    }
    if (grip > 0) {
      // The cords hold the ball, so it slides down rather than off.
      const drag = Math.exp(-(2 + 8 * grip) * h);
      const spin = Math.exp(-9 * h);
      for (const axis of ["x", "y", "z"]) angularVelocity[axis] *= spin;
      const pressed = PANELS.filter((panel) => getNetDepth(panel, position, radius) > 0).map((panel) => NORMAL[panel].axis);
      for (const axis of ["x", "y", "z"]) if (!pressed.includes(axis)) velocity[axis] *= drag;
    }
    for (const axis of ["x", "y", "z"]) position[axis] += velocity[axis] * h;
    if (position.y < radius) {
      position.y = radius;
      velocity.y = velocity.y < -0.6 ? -velocity.y * 0.5 : Math.max(0, velocity.y);
    }
  }
  return hit;
}

// From outside: into the side netting, or down onto the roof.
function bounceOff(previous, position, velocity, radius, dt) {
  const { netPlaneZ, halfWidth, height } = GOAL_NET_GEOMETRY;
  const rear = GOAL_CAGE_POINTS.rearBottomLeft.z;
  if (position.z < netPlaneZ || position.z > rear) return null;
  if (previous.z < netPlaneZ) {
    // In through the mouth is not from outside.
    const t = (netPlaneZ - previous.z) / Math.max(1e-6, position.z - previous.z);
    const x = previous.x + (position.x - previous.x) * t;
    const y = previous.y + (position.y - previous.y) * t;
    if (Math.abs(x) < halfWidth && y < height) return null;
  }
  const side = getGoalSideHalfWidthAtZ(position.z);
  const roof = getGoalRoofHeightAtZ(position.z);
  const near = (value) => value >= radius - 0.03;
  if (position.y < roof && near(Math.abs(previous.x) - getGoalSideHalfWidthAtZ(previous.z)) && Math.abs(position.x) < side + radius) {
    const sign = Math.sign(previous.x);
    const speed = Math.max(0, -sign * velocity.x);
    position.x = sign * (side + radius);
    velocity.x = sign * speed * 0.14;
    velocity.y *= 0.8;
    velocity.z *= 0.55;
    return { panel: sign < 0 ? "left" : "right", speed };
  }
  if (Math.abs(position.x) < side && near(previous.y - getGoalRoofHeightAtZ(previous.z)) && position.y < roof + radius) {
    const speed = Math.max(0, -velocity.y);
    position.y = roof + radius;
    velocity.y = speed > 0.8 ? speed * 0.16 : 0;
    const drag = speed > 0.8 ? 0.6 : Math.exp(-1.6 * dt);
    velocity.x *= drag;
    velocity.z *= drag;
    return { panel: "top", speed };
  }
  return null;
}

// The back of the net from outside: a ball that comes back off the boards drops
// down behind the goal instead of passing through it.
export function stopBehindNet(previous, position, velocity, radius) {
  const rear = GOAL_CAGE_POINTS.rearBottomLeft.z + radius;
  if (velocity.z >= 0 || previous.z < rear - 0.004 || position.z >= rear) return null;
  if (Math.abs(position.x) > GOAL_NET_GEOMETRY.rearHalfWidth || position.y > GOAL_NET_GEOMETRY.rearHeight) return null;
  return {
    position: { ...position, z: rear },
    velocity: { x: velocity.x * 0.5, y: velocity.y * 0.6, z: -velocity.z * 0.12 },
  };
}

function makeNetContactEventId(sourceContact, point) {
  if (sourceContact?.eventId !== undefined && sourceContact?.eventId !== null) {
    return "net:" + String(sourceContact.eventId);
  }
  return [
    "net",
    Math.round((point.x || 0) * 20),
    Math.round((point.y || 0) * 20),
    Math.round((point.z || 0) * 20),
  ].join(":");
}

/**
 * One tick of a ball against the net. `state` holds where it was
 * (`previousPosition`) and where free flight has taken it (`position`), with
 * its velocity. The returned `netContact` must come back in the next tick: its
 * `inside` tells a ball stretching the net from one lying behind the goal.
 */
export function resolveGoalNetCollision(state, dt = 1 / 60) {
  const radius = Math.max(0.01, state.radius || 0.11);
  const previous = state.previousPosition || state.position;
  let position = { ...state.position };
  const velocity = { ...state.velocity };
  const angularVelocity = { ...(state.angularVelocity || { x: 0, y: 0, z: 0 }) };
  let netContact = state.netContact
    ? {
        ...state.netContact,
        age: (state.netContact.age || 0) + dt,
        cooldown: Math.max(0, (state.netContact.cooldown || 0) - dt),
        depth: 0,
        fresh: false,
      }
    : null;
  const free = { position, velocity, angularVelocity, netContact, collided: false, panel: null };

  const wasInside = netContact?.inside || isInsideCage(previous);
  if (netContact?.inside && position.z < GOAL_NET_GEOMETRY.netPlaneZ - radius) {
    netContact.inside = false; // rolled out again
    return free;
  }

  let hit;
  if (wasInside) {
    const touching = PANELS.some((panel) => getNetDepth(panel, position, radius) > 0 || getNetDepth(panel, previous, radius) > 0);
    if (!touching) {
      // Loose netting on the grass slows a ball that rolls over it.
      if (!netContact?.inside || position.y > radius + 0.03 || Math.abs(velocity.y) > 0.3) return free;
      const drag = Math.exp(-0.9 * dt);
      velocity.x *= drag;
      velocity.z *= drag;
      return { ...free, collided: true, feedbackSuppressed: true };
    }
    // Over again from where it was, now with the net in the way.
    const onTurf = position.y <= radius + 0.01;
    position = { ...previous };
    if (onTurf) position.y = Math.max(radius, state.position.y);
    hit = pushBack(position, velocity, angularVelocity, radius, dt);
    if (!hit.panel) return { ...free, position };
  } else {
    hit = bounceOff(previous, position, velocity, radius, dt);
    if (!hit) return free;
    hit.depth = 0;
  }

  const again = !netContact || (netContact.cooldown <= 0 && hit.speed > 1.5 && !(state.netContact.depth > 0));
  if (again) {
    const point = getPanelContactPoint(hit.panel, position);
    netContact = {
      eventId: netContact?.eventId || makeNetContactEventId(state.sourceContact, point),
      type: "net",
      panel: hit.panel,
      point,
      strength: hit.speed,
      sourceContactEventId: state.sourceContact?.eventId ?? netContact?.sourceContactEventId ?? null,
      age: 0,
      cooldown: GOAL_NET_GEOMETRY.contactCooldown,
      fresh: true,
      impactCount: (netContact?.impactCount || 0) + 1,
    };
  }
  netContact.inside = wasInside;
  netContact.depth = hit.depth;
  return { position, velocity, angularVelocity, netContact, collided: true, panel: hit.panel, feedbackSuppressed: !again };
}
