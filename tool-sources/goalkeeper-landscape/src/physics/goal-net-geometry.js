import { SHOT_3D } from "../game/shot-3d-director.js";

export const GOAL_NET_GEOMETRY = {
  halfWidth: SHOT_3D.goalHalfWidth,
  rearHalfWidth: 3.3,
  height: SHOT_3D.goalHeight,
  netPlaneZ: SHOT_3D.netPlaneZ,
  rearHeight: 2.24,
  cageDepth: 0.92,
  frameRadius: 0.06,
  netSlack: 0.12,
  shellOffsetZ: 0.022,
  anchorDepth: 0.035,
  pocketDepth: 0.84,
  bindingInset: 0.008,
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
  rearHeightDivisions: gridDivisions(GOAL_NET_GEOMETRY.rearHeight, TARGET_NET_CELL_SIZE),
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

function visualSegment(name, startName, endName) {
  return Object.freeze({
    ...segment(name, startName, endName),
    visualOnly: true,
  });
}

export const GOAL_RETURN_FRAME_SEGMENTS = Object.freeze([
  visualSegment("top-left-return", "frontTopLeft", "rearTopLeft"),
  visualSegment("top-right-return", "frontTopRight", "rearTopRight"),
  visualSegment("rear-left-upright", "rearBottomLeft", "rearTopLeft"),
  visualSegment("rear-right-upright", "rearBottomRight", "rearTopRight"),
  visualSegment("bottom-left-return", "frontBottomLeft", "rearBottomLeft"),
  visualSegment("bottom-right-return", "frontBottomRight", "rearBottomRight"),
  visualSegment("rear-base-rail", "rearBottomLeft", "rearBottomRight"),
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

function advanceNetContact(contact, dt) {
  if (!contact) return null;
  return {
    ...contact,
    age: (contact.age || 0) + Math.max(0, dt || 0),
    cooldown: Math.max(0, (contact.cooldown || 0) - Math.max(0, dt || 0)),
    fresh: false,
  };
}

function crossingTime(previousDistance, currentDistance) {
  if (previousDistance < -0.004 || currentDistance > 0) return null;
  var travel = previousDistance - currentDistance;
  return travel <= 0.000001 ? 0 : clamp(previousDistance / travel, 0, 1);
}

function interpolatePosition(previousPosition, position, t) {
  return {
    x: previousPosition.x + (position.x - previousPosition.x) * t,
    y: previousPosition.y + (position.y - previousPosition.y) * t,
    z: previousPosition.z + (position.z - previousPosition.z) * t,
  };
}

function isInsidePanelHeight(point, radius) {
  var roof = getGoalRoofHeightAtZ(point.z);
  return point.y >= radius * 0.35 && point.y <= roof + radius * 0.35;
}

function getNetCollisionCandidates(previousPosition, position, velocity, radius) {
  var candidates = [];
  var frontZ = GOAL_NET_GEOMETRY.netPlaneZ;
  var rearZ = GOAL_CAGE_POINTS.rearBottomLeft.z;
  var rearHalfWidth = GOAL_NET_GEOMETRY.rearHalfWidth;

  function addCandidate(panel, previousDistance, currentDistance, validPoint) {
    var t = crossingTime(previousDistance, currentDistance);
    if (t === null) return;
    var point = interpolatePosition(previousPosition, position, t);
    if (!validPoint(point)) return;
    candidates.push({ panel, point, t });
  }

  if ((velocity.z || 0) > 0.02) {
    var previousRearSurface = getGoalNetSurfacePoint(previousPosition).z;
    var currentRearSurface = getGoalNetSurfacePoint(position).z;
    addCandidate(
      "rear",
      previousRearSurface - (previousPosition.z + radius),
      currentRearSurface - (position.z + radius),
      (point) => Math.abs(point.x) <= rearHalfWidth + radius * 0.2 &&
        point.y >= 0 && point.y <= GOAL_NET_GEOMETRY.rearHeight + radius * 0.2,
    );
  }

  addCandidate(
    "left",
    previousPosition.x - radius + getGoalSideHalfWidthAtZ(previousPosition.z),
    position.x - radius + getGoalSideHalfWidthAtZ(position.z),
    (point) => point.z >= frontZ - radius * 0.2 &&
      point.z <= rearZ + radius * 0.2 && isInsidePanelHeight(point, radius),
  );

  addCandidate(
    "right",
    getGoalSideHalfWidthAtZ(previousPosition.z) - (previousPosition.x + radius),
    getGoalSideHalfWidthAtZ(position.z) - (position.x + radius),
    (point) => point.z >= frontZ - radius * 0.2 &&
      point.z <= rearZ + radius * 0.2 && isInsidePanelHeight(point, radius),
  );

  var previousRoofDistance = getGoalRoofHeightAtZ(previousPosition.z) - (previousPosition.y + radius);
  var currentRoofDistance = getGoalRoofHeightAtZ(position.z) - (position.y + radius);
  if (currentRoofDistance < previousRoofDistance - 0.0001) {
    addCandidate(
      "top",
      previousRoofDistance,
      currentRoofDistance,
      (point) => point.z >= frontZ - radius * 0.2 && point.z <= rearZ + radius * 0.2 &&
        Math.abs(point.x) <= getGoalSideHalfWidthAtZ(point.z) + radius * 0.2,
    );
  }

  return candidates.sort((a, b) => a.t - b.t);
}

function resolvePanelVelocity(panel, velocity) {
  var next = { ...velocity };
  if (panel === "rear") {
    var rearImpact = Math.max(0, velocity.z || 0);
    next.x *= 0.34;
    next.y *= 0.42;
    next.z = -Math.min(0.62, Math.max(0.18, rearImpact * 0.028));
  } else if (panel === "left" || panel === "right") {
    var sideImpact = Math.abs(velocity.x || 0);
    next.x = (panel === "left" ? 1 : -1) * Math.min(3.2, Math.max(0.35, sideImpact * 0.18));
    next.y *= 0.72;
    next.z *= 0.58;
  } else {
    var topImpact = Math.abs(velocity.y || 0);
    next.x *= 0.72;
    next.y = -Math.min(2.8, Math.max(0.35, topImpact * 0.2));
    next.z *= 0.58;
  }
  return next;
}

function clampBallToPanel(panel, position, radius) {
  var inset = radius + 0.004;
  if (panel === "rear") {
    position.z = getGoalNetSurfacePoint(position).z - inset;
  } else if (panel === "left") {
    position.x = -getGoalSideHalfWidthAtZ(position.z) + inset;
  } else if (panel === "right") {
    position.x = getGoalSideHalfWidthAtZ(position.z) - inset;
  } else {
    position.y = getGoalRoofHeightAtZ(position.z) - inset;
  }
  return position;
}

function getPanelContactPoint(panel, position) {
  if (panel === "rear") return getGoalNetSurfacePoint(position);
  if (panel === "left" || panel === "right") {
    return {
      x: (panel === "left" ? -1 : 1) * getGoalSideHalfWidthAtZ(position.z),
      y: position.y,
      z: position.z,
    };
  }
  return { x: position.x, y: getGoalRoofHeightAtZ(position.z), z: position.z };
}

function containScoredBallInGoal(position, velocity, radius, retainFront = true) {
  var nextPosition = { ...position };
  var nextVelocity = { ...velocity };
  var panels = [];
  var inset = radius + 0.004;
  var frontLimit = GOAL_NET_GEOMETRY.netPlaneZ + inset;

  if (retainFront && nextPosition.z < frontLimit) {
    nextPosition.z = frontLimit;
    nextVelocity.z = Math.min(0.42, Math.max(0.12, Math.abs(nextVelocity.z || 0) * 0.16));
    nextVelocity.x *= 0.78;
    nextVelocity.y *= 0.78;
    panels.push("front-retention");
  }

  var rearLimit = getGoalNetSurfacePoint(nextPosition).z - inset;
  if (nextPosition.z > rearLimit) {
    nextPosition.z = rearLimit;
    nextVelocity = resolvePanelVelocity("rear", nextVelocity);
    panels.push("rear");
  }

  var sideLimit = Math.max(radius, getGoalSideHalfWidthAtZ(nextPosition.z) - inset);
  if (nextPosition.x < -sideLimit) {
    nextPosition.x = -sideLimit;
    nextVelocity = resolvePanelVelocity("left", nextVelocity);
    panels.push("left");
  } else if (nextPosition.x > sideLimit) {
    nextPosition.x = sideLimit;
    nextVelocity = resolvePanelVelocity("right", nextVelocity);
    panels.push("right");
  }

  var roofLimit = getGoalRoofHeightAtZ(nextPosition.z) - inset;
  if (nextPosition.y > roofLimit) {
    nextPosition.y = roofLimit;
    nextVelocity = resolvePanelVelocity("top", nextVelocity);
    panels.push("top");
  }

  return {
    position: nextPosition,
    velocity: nextVelocity,
    panels,
  };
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

export function resolveGoalNetCollision(state, dt = 1 / 60) {
  var radius = Math.max(0.01, state.radius || 0.11);
  var position = { ...state.position };
  var previousPosition = state.previousPosition || position;
  var velocity = { ...state.velocity };
  var angularVelocity = { ...(state.angularVelocity || { x: 0, y: 0, z: 0 }) };
  var netContact = advanceNetContact(state.netContact, dt);
  var containment = state.trapInsideGoal
    ? containScoredBallInGoal(position, velocity, radius, Boolean(state.netContact))
    : null;
  if (containment?.panels.length) {
    position = containment.position;
    velocity = containment.velocity;
    angularVelocity.x *= 0.58;
    angularVelocity.y *= 0.58;
    angularVelocity.z *= 0.58;
    var containmentPanel = containment.panels.find((panelName) => panelName !== "front-retention") || "front-retention";
    if (containmentPanel === "front-retention") {
      return {
        position,
        velocity,
        angularVelocity,
        netContact,
        collided: true,
        panel: containmentPanel,
        secondaryPanel: null,
        feedbackSuppressed: true,
      };
    }

    var containmentContactPoint = getPanelContactPoint(containmentPanel, position);
    var containmentSuppressed = (netContact?.cooldown || 0) > 0;
    if (!containmentSuppressed) {
      netContact = {
        eventId: netContact?.eventId || makeNetContactEventId(state.sourceContact, containmentContactPoint),
        type: "net",
        panel: containmentPanel,
        point: containmentContactPoint,
        strength: Math.max(
          Math.abs(state.velocity?.x || 0),
          Math.abs(state.velocity?.y || 0),
          Math.abs(state.velocity?.z || 0),
        ),
        sourceContactEventId: state.sourceContact?.eventId ?? netContact?.sourceContactEventId ?? null,
        age: 0,
        cooldown: GOAL_NET_GEOMETRY.contactCooldown,
        fresh: true,
        impactCount: (netContact?.impactCount || 0) + 1,
      };
    }
    return {
      position,
      velocity,
      angularVelocity,
      netContact,
      collided: true,
      panel: containmentPanel,
      secondaryPanel: containment.panels.find((panelName) => panelName !== containmentPanel && panelName !== "front-retention") || null,
      feedbackSuppressed: containmentSuppressed,
    };
  }
  var candidates = getNetCollisionCandidates(previousPosition, position, velocity, radius);

  if (candidates.length === 0) {
    return { position, velocity, angularVelocity, netContact, collided: false, panel: null };
  }

  var collision = candidates[0];
  var panel = collision.panel;
  var suppressFeedback = (netContact?.cooldown || 0) > 0;
  var impactSpeed = panel === "rear"
    ? Math.max(0, velocity.z || 0)
    : panel === "top"
      ? Math.abs(velocity.y || 0)
      : Math.abs(velocity.x || 0);
  position = clampBallToPanel(panel, position, radius);
  velocity = resolvePanelVelocity(panel, velocity);
  var secondaryPanel = null;
  if (
    (panel === "left" || panel === "right") &&
    (velocity.z || 0) > 0.02 &&
    Math.abs(position.x) <= GOAL_NET_GEOMETRY.rearHalfWidth + radius &&
    position.z + radius >= getGoalNetSurfacePoint(position).z
  ) {
    position = clampBallToPanel("rear", position, radius);
    velocity = resolvePanelVelocity("rear", velocity);
    secondaryPanel = "rear";
  }
  if (state.trapInsideGoal) {
    var postCollisionContainment = containScoredBallInGoal(position, velocity, radius, true);
    position = postCollisionContainment.position;
    velocity = postCollisionContainment.velocity;
    secondaryPanel = secondaryPanel || postCollisionContainment.panels.find(
      (panelName) => panelName !== panel && panelName !== "front-retention",
    ) || null;
  }
  angularVelocity.x *= 0.58;
  angularVelocity.y *= 0.58;
  angularVelocity.z *= 0.58;

  var contactPoint = getPanelContactPoint(panel, position);

  if (suppressFeedback) {
    return {
      position,
      velocity,
      angularVelocity,
      netContact,
      collided: true,
      panel,
      secondaryPanel,
      feedbackSuppressed: true,
    };
  }

  var sourceContactEventId = state.sourceContact?.eventId ?? netContact?.sourceContactEventId ?? null;
  netContact = {
    eventId: netContact?.eventId || makeNetContactEventId(state.sourceContact, contactPoint),
    type: "net",
    panel,
    point: contactPoint,
    strength: impactSpeed,
    sourceContactEventId,
    age: 0,
    cooldown: GOAL_NET_GEOMETRY.contactCooldown,
    fresh: true,
    impactCount: (netContact?.impactCount || 0) + 1,
  };

  return { position, velocity, angularVelocity, netContact, collided: true, panel, secondaryPanel };
}
