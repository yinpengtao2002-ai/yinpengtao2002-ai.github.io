import { Vector3 } from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { AvatarKeeperBody } from "./avatar-keeper-body.js";
import { holdMargin } from "../game/ball-difficulty.js";
import { SHOT_3D } from "../game/shot-3d-director.js";
import { getGloveColliderLayout } from "../config/glove-anatomy.js";
import { BOARDS, BOARD_BOUNCE, BOARD_DEPTH, BOARD_HEIGHT } from "../config/boards.js";
import { GLOVE_3D } from "../input/glove-controller.js";
import { clamp, dot3, length3, normalize3, subtract3 } from "../math/vector.js";
import {
  GOAL_CAGE_POINTS,
  GOAL_FRAME_SEGMENTS,
  GOAL_NET_GEOMETRY,
  resolveGoalNetCollision,
  stopBehindNet,
} from "./goal-net-geometry.js";

export const RAPIER_GOAL = {
  halfWidth: SHOT_3D.goalHalfWidth,
  height: SHOT_3D.goalHeight,
  glovePlaneZ: GLOVE_3D.planeZ,
  netPlaneZ: SHOT_3D.netPlaneZ,
  backNetZ: GOAL_CAGE_POINTS.rearBottomLeft.z,
};

var rapierReady = null;

async function ensureRapier() {
  if (!rapierReady) {
    rapierReady =
      typeof window === "undefined"
        ? RAPIER.init({})
        : RAPIER.init({ module_or_path: "/vendor/rapier_wasm3d_bg.wasm" });
  }
  await rapierReady;
  return RAPIER;
}

function vector(value) {
  return { x: value.x, y: value.y, z: value.z };
}

function rotationFromYAxis(direction) {
  var dot = clamp(direction.y, -1, 1);
  if (dot < -0.999999) return { x: 1, y: 0, z: 0, w: 0 };
  var scale = Math.sqrt((1 + dot) * 2);
  return {
    x: direction.z / scale,
    y: 0,
    z: -direction.x / scale,
    w: scale * 0.5,
  };
}

function makeTarget(center) {
  var safeCenter = {
    x: clamp(center.x || 0, -GLOVE_3D.centerLimitX, GLOVE_3D.centerLimitX),
    y: clamp(center.y || 1.2, GLOVE_3D.minY, GLOVE_3D.maxY),
    z: center.z || GLOVE_3D.planeZ,
  };
  return {
    center: safeCenter,
    left: {
      x: safeCenter.x - GLOVE_3D.spread,
      y: safeCenter.y,
      z: safeCenter.z,
    },
    right: {
      x: safeCenter.x + GLOVE_3D.spread,
      y: safeCenter.y,
      z: safeCenter.z,
    },
  };
}

function closestPointOnSegment(point, start, end) {
  var segment = subtract3(end, start);
  var pointFromStart = subtract3(point, start);
  var lengthSquared = dot3(segment, segment);
  var t = lengthSquared === 0 ? 1 : clamp(dot3(pointFromStart, segment) / lengthSquared, 0, 1);
  return {
    t: t,
    point: {
      x: start.x + segment.x * t,
      y: start.y + segment.y * t,
      z: start.z + segment.z * t,
    },
  };
}

function closestPointsBetweenSegments(startA, endA, startB, endB) {
  var directionA = subtract3(endA, startA);
  var directionB = subtract3(endB, startB);
  var relativeStart = subtract3(startA, startB);
  var lengthA = dot3(directionA, directionA);
  var lengthB = dot3(directionB, directionB);
  var epsilon = 0.0000001;
  var positionA = 0;
  var positionB = 0;

  if (lengthA <= epsilon && lengthB <= epsilon) {
    return { pointA: vector(startA), pointB: vector(startB) };
  }
  if (lengthA <= epsilon) {
    positionB = clamp(dot3(directionB, relativeStart) / lengthB, 0, 1);
  } else {
    var projectionA = dot3(directionA, relativeStart);
    if (lengthB <= epsilon) {
      positionA = clamp(-projectionA / lengthA, 0, 1);
    } else {
      var projectionB = dot3(directionB, relativeStart);
      var crossProjection = dot3(directionA, directionB);
      var denominator = lengthA * lengthB - crossProjection * crossProjection;
      positionA = denominator > epsilon
        ? clamp((crossProjection * projectionB - projectionA * lengthB) / denominator, 0, 1)
        : 0;
      positionB = (crossProjection * positionA + projectionB) / lengthB;
      if (positionB < 0) {
        positionB = 0;
        positionA = clamp(-projectionA / lengthA, 0, 1);
      } else if (positionB > 1) {
        positionB = 1;
        positionA = clamp((crossProjection - projectionA) / lengthA, 0, 1);
      }
    }
  }

  return {
    pointA: {
      x: startA.x + directionA.x * positionA,
      y: startA.y + directionA.y * positionA,
      z: startA.z + directionA.z * positionA,
    },
    pointB: {
      x: startB.x + directionB.x * positionB,
      y: startB.y + directionB.y * positionB,
      z: startB.z + directionB.z * positionB,
    },
  };
}

function getGlovePartAxis(part) {
  var bodyPosition = part.body.translation();
  var center = {
    x: bodyPosition.x + part.offset.x,
    y: bodyPosition.y + part.offset.y,
    z: bodyPosition.z + part.offset.z,
  };
  var axisOffset = {
    x: (part.direction?.x || 0) * (part.halfLength || 0),
    y: (part.direction?.y || 0) * (part.halfLength || 0),
    z: (part.direction?.z || 0) * (part.halfLength || 0),
  };
  return {
    start: subtract3(center, axisOffset),
    end: {
      x: center.x + axisOffset.x,
      y: center.y + axisOffset.y,
      z: center.z + axisOffset.z,
    },
  };
}

function getNearestGlovePart(gloveParts, point) {
  var nearest = null;
  gloveParts.forEach((part) => {
    var axis = getGlovePartAxis(part);
    var closest = closestPointOnSegment(point, axis.start, axis.end).point;
    var delta = subtract3(point, closest);
    var distance = length3(delta);
    var surfaceDistance = Math.max(0, distance - part.radius);
    if (!nearest || surfaceDistance < nearest.surfaceDistance) {
      nearest = {
        part,
        center: closest,
        delta,
        distance,
        surfaceDistance,
      };
    }
  });
  return nearest;
}

function getGoalLineCrossing(previousPosition, position, lineZ = RAPIER_GOAL.netPlaneZ) {
  if (!previousPosition || !position || previousPosition.z >= lineZ || position.z < lineZ) return null;
  const t = (lineZ - previousPosition.z) / (position.z - previousPosition.z);
  return {
    x: previousPosition.x + (position.x - previousPosition.x) * t,
    y: previousPosition.y + (position.y - previousPosition.y) * t,
    z: RAPIER_GOAL.netPlaneZ,
  };
}

function isWholeBallInsideGoalMouth(point, radius) {
  var margin = Math.max(0.06, radius * 0.9);
  // Bouncing on the line it can be pressed a little into the turf: still in.
  return Math.abs(point.x) <= RAPIER_GOAL.halfWidth - margin && point.y >= 0 && point.y <= RAPIER_GOAL.height - margin;
}

function getVisualPocketContact(previousPosition, ballPosition, gloveTarget, ballRadius) {
  if (!previousPosition || !ballPosition || !gloveTarget?.center) return null;
  var closest = closestPointOnSegment(gloveTarget.center, previousPosition, ballPosition);
  var delta = subtract3(closest.point, gloveTarget.center);
  var horizontalReach = GLOVE_3D.spread + GLOVE_3D.colliderRadius + ballRadius * 0.82;
  var verticalReach = delta.y < 0 ? 0.36 : 0.31;
  var zReach = ballRadius + 0.08;
  var normalizedPocket =
    (delta.x * delta.x) / (horizontalReach * horizontalReach) +
    (delta.y * delta.y) / (verticalReach * verticalReach);

  if (normalizedPocket > 1 || Math.abs(delta.z) > zReach) return null;

  var planarDistance = Math.hypot(delta.x, delta.y);
  return {
    part: { side: "both", part: "visual-pocket", radius: verticalReach },
    center: gloveTarget.center,
    point: closest.point,
    delta: delta,
    distance: Math.max(planarDistance, Math.abs(delta.z)),
    limit: Math.max(ballRadius + 0.2, planarDistance + 0.018),
  };
}

function getSaveAssistContact(previousPosition, ballPosition, gloveTarget, ballRadius, margin) {
  if (!previousPosition || !ballPosition || !gloveTarget?.center || margin <= 0) return null;
  var closest = closestPointOnSegment(gloveTarget.center, previousPosition, ballPosition);
  var delta = subtract3(closest.point, gloveTarget.center);
  var horizontalReach = GLOVE_3D.spread + GLOVE_3D.colliderRadius + ballRadius + margin + 0.015;
  var verticalBase = delta.y < 0 ? 0.36 : 0.31;
  var verticalReach = verticalBase + margin * 0.72;
  var zReach = ballRadius + 0.1;
  var normalizedReach =
    (delta.x * delta.x) / (horizontalReach * horizontalReach) +
    (delta.y * delta.y) / (verticalReach * verticalReach);

  if (normalizedReach > 1 || Math.abs(delta.z) > zReach) return null;

  var planarDistance = Math.hypot(delta.x, delta.y);
  return {
    part: { side: "both", part: "save-assist", radius: verticalReach },
    center: gloveTarget.center,
    point: closest.point,
    delta,
    distance: Math.max(planarDistance, Math.abs(delta.z)),
    limit: Math.max(ballRadius + 0.2, planarDistance + 0.018),
    assisted: true,
  };
}

class RapierGoalkeeperWorld {
  constructor(R) {
    this.R = R;
    this.world = new R.World({ x: 0, y: SHOT_3D.gravity, z: 0 });
    this.world.timestep = 1 / 120;
    this.ballBody = null;
    this.ballCollider = null;
    this.ballRadius = 0.11;
    this.ballPlan = null;
    this.outcome = "idle";
    this.lastContact = null;
    this.netContact = null;
    this.contactSequence = 0;
    this.deflectionAge = null;
    this.previousBallPosition = null;
    this.time = 0;
    this.gloveTarget = makeTarget({ x: 0, y: 1.2, z: GLOVE_3D.planeZ });
    this.lastGloveSample = this.nextGloveSample = this.gloveTarget;
    this.stepRemainder = 0;
    this.gloveVelocity = { x: 0, y: 0, z: 0 };
    this.gloveSwipeVelocity = { x: 0, y: 0, z: 0 };
    this.gloveSwipeMemory = 0;
    this.gloveRiseMemory = 0;
    this.saveAssist = { enabled: false, margin: 0 };
    this.gloveBodies = {};
    this.gloveParts = [];
    this.goalFrameColliders = [];
    this.createGloves();
    this.createGoalColliders();
    this.createFieldColliders();
    this.createBoardColliders();
  }

  createGloves() {
    ["left", "right"].forEach((side) => {
      var position = this.gloveTarget[side];
      var body = this.world.createRigidBody(
        this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(position.x, position.y, position.z),
      );
      this.gloveBodies[side] = body;
      getGloveColliderLayout(side).forEach((part) => {
        var desc = part.shape === "capsule"
          ? this.R.ColliderDesc.capsule(part.halfLength, part.radius)
            .setRotation(rotationFromYAxis(part.direction))
          : this.R.ColliderDesc.ball(part.radius);
        desc
          .setTranslation(part.offset.x, part.offset.y, part.offset.z)
          .setRestitution(0.3)
          .setFriction(0.48);
        var collider = this.world.createCollider(desc.setSensor(true), body);
        this.gloveParts.push({
          side: side,
          part: part.part,
          body: body,
          offset: part.offset,
          direction: part.direction,
          halfLength: part.halfLength,
          shape: part.shape,
          radius: part.radius,
          collider: collider,
        });
      });
    });
  }

  nextContactEventId() {
    this.contactSequence += 1;
    return this.contactSequence;
  }

  createGoalColliders() {
    var R = this.R;
    var radius = GOAL_NET_GEOMETRY.frameRadius;
    GOAL_FRAME_SEGMENTS.forEach((segment) => {
      var delta = subtract3(segment.end, segment.start);
      var length = length3(delta);
      var direction = normalize3(delta);
      var midpoint = {
        x: (segment.start.x + segment.end.x) * 0.5,
        y: (segment.start.y + segment.end.y) * 0.5,
        z: (segment.start.z + segment.end.z) * 0.5,
      };
      var body = this.world.createRigidBody(
        R.RigidBodyDesc.fixed().setTranslation(midpoint.x, midpoint.y, midpoint.z),
      );
      var collider = this.world.createCollider(
        R.ColliderDesc.cuboid(radius, length * 0.5, radius)
          .setRotation(rotationFromYAxis(direction))
          .setRestitution(0.72)
          .setFriction(0.3),
        body,
      );
      this.goalFrameColliders.push({
        name: segment.name,
        start: segment.start,
        end: segment.end,
        body,
        collider,
      });
    });
  }

  createFieldColliders() {
    // All the way out past the boards and under the front rows of the stands.
    var body = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(0, -0.25, -40));
    this.fieldCollider = this.world.createCollider(
      this.R.ColliderDesc.cuboid(48, 0.25, 72).setRestitution(0.16).setFriction(0.88),
      body,
    );
  }

  createBoardColliders() {
    this.boardColliders = new Set();
    const fixed = (desc, x, y, z) => {
      const body = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(x, y, z));
      return this.world.createCollider(desc, body);
    };
    for (const board of BOARDS) {
      const desc = this.R.ColliderDesc.cuboid(board.length / 2, BOARD_HEIGHT / 2, BOARD_DEPTH / 2)
        .setRotation({ x: 0, y: Math.sin(board.yaw / 2), z: 0, w: Math.cos(board.yaw / 2) })
        .setRestitution(BOARD_BOUNCE)
        .setRestitutionCombineRule(this.R.CoefficientCombineRule.Max)
        .setFriction(0.3);
      this.boardColliders.add(fixed(desc, board.x, BOARD_HEIGHT / 2, board.z).handle);
    }
    // The lower tier behind the goal (stadium.js): a ball blazed over the boards
    // ends up among the crowd, not underneath it.
    const front = 17.5, depth = 14, low = 1.2, rise = 9.2; // up to the seats
    const slope = Math.atan2(rise, depth);
    const half = 0.5;
    const tier = this.R.ColliderDesc.cuboid(43, half, Math.hypot(depth, rise) / 2)
      .setRotation({ x: Math.sin(-slope / 2), y: 0, z: 0, w: Math.cos(-slope / 2) })
      .setRestitution(0.1)
      .setRestitutionCombineRule(this.R.CoefficientCombineRule.Min)
      .setFriction(1);
    fixed(tier, 0, low + rise / 2 - half * Math.cos(slope), front + depth / 2 + half * Math.sin(slope));
    fixed(this.R.ColliderDesc.cuboid(43, low / 2, 0.2).setRestitution(0.2), 0, low / 2, front + 0.2);
  }

  dispose() {
    this.world.free();
  }

  resetBall() {
    this.stepRemainder = 0;
    this.goalEntry = null;
    this.lastFrameTime = -Infinity;
    this.boardContact = null;
    this.stoppedFor = 0;
    if (this.ballBody) {
      this.world.removeRigidBody(this.ballBody);
    }
    this.ballBody = null;
    this.ballCollider = null;
    this.ballPlan = null;
    this.outcome = "idle";
    this.lastContact = null;
    this.netContact = null;
    this.deflectionAge = null;
    this.hitFrame = false;
    this.reboundVerdict = null;
    this.previousBallPosition = null;
    this.time = 0;
    this.gloveSwipeVelocity = { x: 0, y: 0, z: 0 };
    this.gloveSwipeMemory = 0;
    this.gloveRiseMemory = 0;
  }

  launchShot(ballPlan) {
    this.resetBall();
    this.ballPlan = ballPlan;
    this.ballRadius = ballPlan.radius || 0.11;
    this.outcome = "live";
    this.time = 0;
    var bodyDesc = this.R.RigidBodyDesc.dynamic()
      .setTranslation(ballPlan.origin.x, ballPlan.origin.y, ballPlan.origin.z)
      .setLinvel(ballPlan.velocity.x, ballPlan.velocity.y, ballPlan.velocity.z)
      .setAngvel(ballPlan.angularVelocity || { x: 0, y: 0, z: 0 })
      .setLinearDamping(0.035)
      .setAngularDamping(0.08)
      .setCcdEnabled(true);
    this.ballBody = this.world.createRigidBody(bodyDesc);
    this.ballBody.setGravityScale(1, true);
    this.ballCollider = this.world.createCollider(
      this.R.ColliderDesc.ball(this.ballRadius).setRestitution(0.38).setFriction(0.62),
      this.ballBody,
    );
    this.previousBallPosition = vector(ballPlan.origin);
  }

  setGloveTarget(center) {
    this.nextGloveSample = makeTarget(center);
  }

  // Opponent keeper for the player's own penalties. `config` = {x0, z0} or null.
  setPenaltyKeeper(config) {
    if (!config) {
      this.opponent?.dispose();
      this.penaltyKeeper = this.opponent = null;
    } else if (!this.opponent) {
      this.opponent = new AvatarKeeperBody(this.world, this.R, config);
      this.penaltyKeeper = this.opponent.body;
    }
    return this.opponent;
  }

  drivePenaltyDive(target, startTime, options) {
    return this.opponent?.setDive(target, startTime, options) || null;
  }
  setPenaltyKeeperOutcome(outcome) { this.opponent?.setOutcome(outcome); }
  setPenaltyKeeperSplitStep(time) { if (this.opponent) this.opponent.splitAt = time; }
  setPenaltyKeeperTaunt(enabled) { if (this.opponent) this.opponent.tauntEnd = enabled ? null : this.opponent.clock; }
  getPenaltyPose() { return this.opponent ? { clock: this.opponent.clock, plan: this.opponent.plan, outcome: this.opponent.outcome, splitAt: this.opponent.splitAt, tauntEnd: this.opponent.tauntEnd } : null; }

  setSaveAssist(options = {}) {
    this.saveAssist = {
      enabled: Boolean(options.enabled),
      margin: clamp(Number(options.margin) || 0, 0, 0.35),
    };
  }

  updateGloves(dt) {
    var previousLeft = this.gloveBodies.left.translation();
    var previousCenter = {
      x: previousLeft.x + GLOVE_3D.spread,
      y: previousLeft.y,
      z: previousLeft.z,
    };
    var safeDt = Math.max(dt, 1 / 240);
    this.gloveVelocity = {
      x: (this.gloveTarget.center.x - previousCenter.x) / safeDt,
      y: (this.gloveTarget.center.y - previousCenter.y) / safeDt,
      z: (this.gloveTarget.center.z - previousCenter.z) / safeDt,
    };
    var planarSpeed = Math.hypot(this.gloveVelocity.x, this.gloveVelocity.y);
    this.gloveSwipeVelocity = planarSpeed > 0.5
      ? vector(this.gloveVelocity)
      : {
          x: this.gloveSwipeVelocity.x * 0.88,
          y: this.gloveSwipeVelocity.y * 0.88,
          z: this.gloveSwipeVelocity.z * 0.88,
        };
    this.gloveSwipeMemory = Math.max(planarSpeed, this.gloveSwipeMemory * 0.88);
    this.gloveRiseMemory = Math.max(Math.max(0, this.gloveVelocity.y), this.gloveRiseMemory * 0.86);
    this.gloveBodies.left.setNextKinematicTranslation(this.gloveTarget.left);
    this.gloveBodies.right.setNextKinematicTranslation(this.gloveTarget.right);
  }

  step(dt = 1 / 60) {
    const elapsed = Math.max(0, Math.min(dt, .05)), h = 1 / 120;
    if (!elapsed) return;
    const from = this.lastGloveSample.center, to = this.nextGloveSample.center;
    const moving = from.x !== to.x || from.y !== to.y || from.z !== to.z;
    this.stepRemainder += elapsed;
    while (this.stepRemainder + 1e-10 >= h) {
      this.stepRemainder -= h;
      const t = clamp(1 - this.stepRemainder / elapsed, 0, 1);
      // Moving the whole frame's travel in just its first physics tick would
      // give players on 30 Hz screens a much stronger slap than those on 120 Hz.
      this.gloveTarget = moving && t < 1 ? makeTarget({
        x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t,
        z: from.z + (to.z - from.z) * t,
      }) : this.nextGloveSample;
      const keeper = this.opponent;
      keeper?.advance(h);
      this.stepOnce(h);
    }
    this.lastGloveSample = this.nextGloveSample;
  }

  stepOnce(dt) {
    this.world.timestep = dt;
    this.updateGloves(dt);

    if (this.ballBody && this.outcome === "live" && !this.hitFrame && this.ballPlan?.curveForce) {
      var velocity = this.ballBody.linvel();
      this.ballBody.setLinvel(
        {
          x: velocity.x + (this.ballPlan.curveForce.x || 0) * dt,
          y: velocity.y + (this.ballPlan.curveForce.y || 0) * dt,
          z: velocity.z,
        },
        true,
      );
    }

    var previousPosition = this.ballBody ? vector(this.ballBody.translation()) : null;
    var previousVelocity = this.ballBody ? vector(this.ballBody.linvel()) : null;
    this.world.step();
    this.time += dt;

    if (!this.ballBody || this.outcome === "idle") return;

    if (this.outcome === "saved" && this.lastContact?.type === "catch") {
      this.ballBody.setGravityScale(0, true);
      // Caught off the middle, it rolls into the pocket rather than jumping there.
      this.catchOffset = this.catchOffset * Math.exp(-dt / 0.045);
      this.ballBody.setTranslation(
        {
          x: this.gloveTarget.center.x + this.catchSlip.x * this.catchOffset,
          y: this.gloveTarget.center.y + this.catchSlip.y * this.catchOffset,
          z: this.gloveTarget.center.z - this.ballRadius * 0.45,
        },
        true,
      );
      this.ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.previousBallPosition = vector(this.ballBody.translation());
      return;
    }

    if (this.outcome === "saved" && this.lastContact?.type === "keeper-catch") {
      this.ballBody.setTranslation(vector(this.opponent.heldBall()), true);
      this.previousBallPosition = vector(this.ballBody.translation());
      return;
    }

    var ballPosition = vector(this.ballBody.translation());
    var ballVelocity = vector(this.ballBody.linvel());

    if (this.outcome === "live" && this.penaltyKeeper) {
      this.world.contactPairsWith(this.ballCollider, other => {
        if (!this.opponent.parts.has(other.handle)) return;
        this.world.contactPair(this.ballCollider,other,manifold => {
          if (!manifold.numSolverContacts() || this.outcome !== "live") return;
          const point=manifold.solverContactPoint(0);
          const pace = length3(previousVelocity || ballVelocity);
          // One coming back off the frame hits him from behind.
          if (!this.reboundVerdict && this.opponent.catches(new Vector3().copy(ballPosition), pace)) {
            this.outcome = "saved";
            this.lastContact = {type:"keeper-catch",eventId:this.nextContactEventId(),
              point:vector(point),strength:pace};
            return;
          }
          this.outcome = "deflected";
          this.deflectionAge = 0;
          const delta=subtract3(previousVelocity,ballVelocity);
          let impulse=0;
          for(let i=0;i<manifold.numContacts();i++) impulse+=manifold.contactImpulse(i);
          this.opponent.strike(other.handle,point,length3(delta)>.01?delta:previousVelocity,
            impulse>0 ? impulse/this.ballBody.mass() : length3(delta));
          this.lastContact = {type:"keeper-body",eventId:this.nextContactEventId(),
            point:vector(point),strength:length3(previousVelocity || ballVelocity)};
        });
      });
    } else if (this.outcome === "live") {
      this.resolveGloveContact(previousPosition || this.previousBallPosition, ballPosition, ballVelocity);
    }

    if (this.lastContact?.type === "keeper-catch") {
      // From here on the ball goes wherever his arms take it.
      this.ballCollider.setEnabled(false);
      this.ballBody.setGravityScale(0, true);
      this.ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      return;
    }

    this.resolveFrameContact(previousPosition || this.previousBallPosition, previousVelocity, ballPosition, ballVelocity);
    const wasGoal = this.outcome === "goal";
    this.resolveGoalOrSave(previousPosition || this.previousBallPosition);
    if (!wasGoal && this.outcome === "goal") {
      // Predict the first turf impact on steep drops off the net. Keep live glove,
      // post and goal-line contacts on the original competitive solver settings.
      this.ballBody.setSoftCcdPrediction(this.ballRadius * .8);
    }
    if (wasGoal) this.bounceOffTurf(previousVelocity);
    this.resolveNetContact(previousPosition || this.previousBallPosition, dt);
    this.resolveBoardContact(previousPosition || this.previousBallPosition, previousVelocity);
    this.previousBallPosition = vector(this.ballBody.translation());
  }

  resolveBoardContact(previousPosition, previousVelocity) {
    if (!previousPosition || this.outcome === "goal" || this.netContact?.inside) return;
    const position = vector(this.ballBody.translation());
    if (position.z < 5 && position.z > -90 && Math.abs(position.x) < 20) return;
    const net = stopBehindNet(previousPosition, position, this.ballBody.linvel(), this.ballRadius);
    if (net) {
      this.ballBody.setTranslation(net.position, true);
      this.ballBody.setLinvel(net.velocity, true);
    }
    this.world.contactPairsWith(this.ballCollider, (other) => {
      if (!this.boardColliders.has(other.handle)) return;
      const speed = length3(subtract3(previousVelocity, vector(this.ballBody.linvel())));
      if (speed < 1.5 || this.time - (this.boardContact?.time ?? -1) < 0.15) return;
      this.boardContact = { eventId: this.nextContactEventId(), time: this.time, speed };
    });
  }

  // The predicted contact above can swallow a bounce whole, depending on where
  // in the tick it falls. Dropping out of the net, the ball always gets one.
  bounceOffTurf(before) {
    const velocity = this.ballBody.linvel();
    if (before.y > -0.6 || this.ballBody.translation().y > this.ballRadius + 0.02) return;
    if (velocity.y < before.y * 0.9 || velocity.y > -before.y * 0.45) return;
    this.ballBody.setLinvel({ x: velocity.x, y: -before.y * 0.45, z: velocity.z }, true);
  }

  resolveNetContact(previousPosition, dt) {
    if (!this.ballBody || (!["goal", "saved", "missed"].includes(this.outcome))) return;
    var result = resolveGoalNetCollision(
      {
        previousPosition,
        position: vector(this.ballBody.translation()),
        velocity: vector(this.ballBody.linvel()),
        angularVelocity: vector(this.ballBody.angvel()),
        radius: this.ballRadius,
        netContact: this.netContact,
        sourceContact: this.lastContact,
      },
      dt,
    );
    this.netContact = result.netContact;
    if (!result.collided) return;
    this.ballBody.setTranslation(result.position, true);
    this.ballBody.setLinvel(result.velocity, true);
    this.ballBody.setAngvel(result.angularVelocity, true);
  }

  resolveGloveContact(previousPosition, ballPosition, ballVelocity) {
    if (!previousPosition) return;
    var best = null;
    this.gloveParts.forEach((part) => {
      var axis = getGlovePartAxis(part);
      var closest = closestPointsBetweenSegments(previousPosition, ballPosition, axis.start, axis.end);
      var delta = subtract3(closest.pointA, closest.pointB);
      var distance = length3(delta);
      var geometricLimit = part.radius + this.ballRadius;
      var limit = geometricLimit + 0.018;
      if (distance <= limit && (!best || distance < best.distance)) {
        best = {
          part: part,
          center: closest.pointB,
          point: closest.pointA,
          delta: delta,
          distance: distance,
          limit: limit,
          geometricLimit: geometricLimit,
        };
      }
    });
    if (!best) {
      best = getVisualPocketContact(previousPosition, ballPosition, this.gloveTarget, this.ballRadius);
    }
    if (!best && this.saveAssist.enabled && ballVelocity.z > 1) {
      best = getSaveAssistContact(
        previousPosition,
        ballPosition,
        this.gloveTarget,
        this.ballRadius,
        this.saveAssist.margin,
      );
    }

    if (!best) return;

    if (best.part.side === "both") {
      var contactSource = best.part.part;
      var nearestPart = getNearestGlovePart(this.gloveParts, best.point);
      if (nearestPart) {
        var anatomicalLimit = nearestPart.part.radius + this.ballRadius;
        best = {
          ...best,
          part: nearestPart.part,
          center: nearestPart.center,
          delta: nearestPart.delta,
          distance: nearestPart.distance,
          geometricLimit: anatomicalLimit,
          limit: anatomicalLimit + (best.assisted ? this.saveAssist.margin : 0.018),
          contactSource,
        };
      }
    }

    var normal = best.distance < 0.0001 ? { x: 0, y: 0, z: -1 } : normalize3(best.delta);
    if (normal.z > -0.18) {
      normal = normalize3({
        x: normal.x * 0.45,
        y: normal.y * 0.45,
        z: -Math.max(0.52, Math.abs(normal.z)),
      });
    }

    var rawGloveSpeed = Math.hypot(this.gloveVelocity.x, this.gloveVelocity.y);
    var rememberedGloveSpeed = Math.hypot(this.gloveSwipeVelocity.x, this.gloveSwipeVelocity.y);
    var gloveSwipeSpeed = Math.min(34, Math.max(rawGloveSpeed, rememberedGloveSpeed, this.gloveSwipeMemory));
    var incomingSpeed = Math.max(0, ballVelocity.z - Math.min(0, this.gloveVelocity.z));
    var pocketClosest = closestPointOnSegment(this.gloveTarget.center, previousPosition, ballPosition);
    var pocketDelta = subtract3(pocketClosest.point, this.gloveTarget.center);
    var pocketPlanarDistance = Math.hypot(pocketDelta.x, pocketDelta.y);
    // An easy ball stays in the gloves even off their middle, unless they are
    // swung at it; the harder it is, the more exactly it has to be met, until
    // it can only be parried.
    var margin = holdMargin(ballPosition.x, ballPosition.y, length3(ballVelocity));
    var easy = margin >= 0 && pocketPlanarDistance < clamp(0.1 + margin * 0.05, 0.1, 0.34) && gloveSwipeSpeed < 14;
    var catchWindow = 0.18 * clamp(1 + margin / 9, 0, 1);
    var catchQuality = clamp(1 - pocketPlanarDistance / Math.max(0.01, catchWindow), 0, 1) * clamp(1 - gloveSwipeSpeed / 18, 0.35, 1);
    if (easy) catchQuality = Math.max(catchQuality, clamp(1 - pocketPlanarDistance / 0.6, 0.4, 1));

    // Square behind the ball: it would only come straight back off the palms, so
    // he keeps it. The harder the shot, the squarer the gloves have to be.
    var parry = this.getParry(best, normal, ballVelocity, incomingSpeed, gloveSwipeSpeed, rawGloveSpeed, pocketDelta);
    var square = gloveSwipeSpeed < 16 && Math.abs(pocketDelta.y) < 0.24 && parry.nextVelocity.z < 0 &&
      Math.abs(parry.nextVelocity.x) < -parry.nextVelocity.z * clamp(1 + margin * 0.06, 0.3, 1.1);
    if (square) catchQuality = Math.max(catchQuality, 0.6);

    if ((easy || square || (!best.assisted && catchQuality > 0.58)) && Math.abs(pocketDelta.z) <= this.ballRadius + (easy || square ? 0.2 : 0.13)) {
      var catchPosition = {
        x: pocketClosest.point.x,
        y: pocketClosest.point.y,
        z: this.gloveTarget.center.z - this.ballRadius * 0.45,
      };
      this.catchSlip = { x: pocketDelta.x, y: pocketDelta.y };
      this.catchOffset = 1;
      this.ballBody.setTranslation(catchPosition, true);
      this.ballBody.setGravityScale(0, true);
      this.ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.outcome = "saved";
      this.deflectionAge = null;
      this.lastContact = {
        eventId: this.nextContactEventId(),
        type: "catch",
        side: "both",
        part: "pocket",
        point: pocketClosest.point,
        ballCenter: vector(pocketClosest.point),
        gloveCenter: vector(this.gloveTarget.center),
        contactPoint: vector(this.gloveTarget.center),
        ballRadius: this.ballRadius,
        overlapDepth: this.ballRadius * 2 * catchQuality,
        normal: { x: 0, y: 0, z: -1 },
        strength: incomingSpeed * 0.42,
        catchQuality: catchQuality,
        gloveSpeed: gloveSwipeSpeed,
      };
      return;
    }

    var { nextVelocity, nextZ, softBlockSpeed, slapSpeed, sideParry, swipeFactor, effectiveGloveVelocity, useCurrentGloveVelocity } = parry;
    var contactStrength = softBlockSpeed + slapSpeed + Math.abs(sideParry) * 0.6 + gloveSwipeSpeed * (0.18 + swipeFactor * 1.25);

    var correctionZ = nextZ > 0 ? Math.abs(normal.z) * (best.limit + 0.012) : normal.z * (best.limit + 0.01);
    var corrected = {
      x: best.center.x + normal.x * (best.limit + 0.01),
      y: best.center.y + normal.y * (best.limit + 0.01),
      z: best.center.z + correctionZ,
    };
    this.ballBody.setTranslation(corrected, true);
    this.ballBody.setLinvel(nextVelocity, true);
    this.ballBody.setAngvel(
      {
        x: -8 - slapSpeed * 0.75 + effectiveGloveVelocity.y * 0.18,
        y: 9 + slapSpeed * 0.9 + effectiveGloveVelocity.x * 0.32,
        z: effectiveGloveVelocity.x * 0.18,
      },
      true,
    );
    this.outcome = "deflected";
    this.deflectionAge = 0;
    var impactSide = best.part.side;
    if (impactSide === "both") {
      impactSide = best.point.x < this.gloveTarget.center.x ? "left" : "right";
    }
    var impactGloveCenter = impactSide === "left"
      ? this.gloveTarget.left
      : impactSide === "right"
        ? this.gloveTarget.right
        : this.gloveTarget.center;
    var contactSurfaceCenter = best.part.side === "both" ? impactGloveCenter : best.center;
    var contactSurfaceRadius = best.part.side === "both" ? GLOVE_3D.colliderRadius : best.part.radius;
    var contactDirectionDelta = subtract3(best.point, contactSurfaceCenter);
    var contactDirection = length3(contactDirectionDelta) < 0.0001
      ? { x: 0, y: 0, z: -1 }
      : normalize3(contactDirectionDelta);
    var contactPoint = {
      x: contactSurfaceCenter.x + contactDirection.x * contactSurfaceRadius,
      y: contactSurfaceCenter.y + contactDirection.y * contactSurfaceRadius,
      z: contactSurfaceCenter.z + contactDirection.z * contactSurfaceRadius,
    };
    var replayBallCenter = null;
    if (best.contactSource === "visual-pocket") {
      var replayOverlap = Math.min(0.018, this.ballRadius * 0.16);
      var replayDistance = Math.max(0, contactSurfaceRadius + this.ballRadius - replayOverlap);
      replayBallCenter = {
        x: contactSurfaceCenter.x + contactDirection.x * replayDistance,
        y: contactSurfaceCenter.y + contactDirection.y * replayDistance,
        z: contactSurfaceCenter.z + contactDirection.z * replayDistance,
      };
    }
    this.lastContact = {
      eventId: this.nextContactEventId(),
      type: "glove",
      side: impactSide,
      part: best.part.part,
      contactSource: best.contactSource || null,
      point: best.point,
      ballCenter: vector(best.point),
      replayBallCenter: replayBallCenter ? vector(replayBallCenter) : null,
      gloveCenter: vector(impactGloveCenter),
      contactPoint: contactPoint,
      colliderCenter: vector(contactSurfaceCenter),
      colliderRadius: contactSurfaceRadius,
      colliderShape: best.part.shape || "assist-region",
      ballRadius: this.ballRadius,
      overlapDepth: Math.max(0, (best.geometricLimit || best.limit) - best.distance),
      normal: normal,
      strength: contactStrength,
      gloveSpeed: gloveSwipeSpeed,
      gloveMotion: vector(effectiveGloveVelocity),
      gloveMotionSource: useCurrentGloveVelocity ? "current" : rememberedGloveSpeed > 1 ? "follow-through" : "stationary",
      softBlockSpeed: softBlockSpeed,
      slapSpeed: slapSpeed,
      assisted: Boolean(best.assisted),
    };
  }

  // How the ball leaves the gloves when it is not held.
  getParry(best, normal, ballVelocity, incomingSpeed, gloveSwipeSpeed, rawGloveSpeed, pocketDelta) {
    var useCurrentGloveVelocity = rawGloveSpeed > 1;
    var sourceGloveVelocity = useCurrentGloveVelocity ? this.gloveVelocity : this.gloveSwipeVelocity;
    var sourceGloveSpeed = Math.hypot(sourceGloveVelocity.x, sourceGloveVelocity.y);
    var gloveVelocityScale = sourceGloveSpeed > gloveSwipeSpeed && sourceGloveSpeed > 0
      ? gloveSwipeSpeed / sourceGloveSpeed
      : 1;
    var effectiveGloveVelocity = {
      x: sourceGloveVelocity.x * gloveVelocityScale,
      y: sourceGloveVelocity.y * gloveVelocityScale,
      z: sourceGloveVelocity.z,
    };
    var swipeFactor = clamp((gloveSwipeSpeed - 6) / 18, 0, 1);
    var softBlockSpeed = clamp(incomingSpeed * 0.25 + 0.9, 5.6, 9.8);
    var slapSpeed = Math.min(14, gloveSwipeSpeed * 0.62) * swipeFactor;
    var lateralPush = 0.75 + gloveSwipeSpeed * (0.035 + swipeFactor * 0.045);
    var pocketOffsetFactor = clamp(Math.abs(pocketDelta.x) / 0.32, 0, 1);
    var brushThroughFactor = best.assisted
      ? 0
      : clamp((Math.abs(pocketDelta.x) - 0.29) / 0.16, 0, 1) * (1 - swipeFactor * 0.72);
    var sideDirection =
      swipeFactor > 0.25 && Math.abs(effectiveGloveVelocity.x) > 1
        ? Math.sign(effectiveGloveVelocity.x)
        : Math.sign(pocketDelta.x || normal.x || 1);
    var sideParry =
      sideDirection * (pocketOffsetFactor * (3.6 + incomingSpeed * 0.05) + swipeFactor * Math.min(2.6, gloveSwipeSpeed * 0.075));
    var awaySpeed = clamp(softBlockSpeed * (0.5 - pocketOffsetFactor * 0.24) + slapSpeed * (0.24 + swipeFactor * 0.06), 1.2, 7.6);
    var throughSpeed = incomingSpeed * (0.22 + brushThroughFactor * 0.34);
    var nextZ = best.assisted ? -Math.max(4.8, awaySpeed) : brushThroughFactor > 0.34 ? throughSpeed : -awaySpeed;
    var downwardPunch = 0.08 + incomingSpeed * 0.004 + slapSpeed * 0.006;
    var cushionedLift = incomingSpeed * 0.035 + slapSpeed * 0.055;
    var riseSpeed = Math.min(34, Math.max(Math.max(0, effectiveGloveVelocity.y), this.gloveRiseMemory));
    var upwardPalm = riseSpeed * (0.08 + swipeFactor * 0.09);
    var nextVelocity = {
      x: ballVelocity.x * 0.18 + normal.x * lateralPush + effectiveGloveVelocity.x * (0.04 + swipeFactor * 0.1) + sideParry,
      y:
        ballVelocity.y * 0.12 +
        normal.y * lateralPush * 0.35 +
        effectiveGloveVelocity.y * (0.04 + swipeFactor * 0.08) +
        cushionedLift +
        upwardPalm -
        downwardPunch,
      z: nextZ,
    };
    return { nextVelocity, nextZ, softBlockSpeed, slapSpeed, sideParry, swipeFactor, effectiveGloveVelocity, useCurrentGloveVelocity };
  }

  resolveGoalOrSave(previousPosition) {
    if (!this.ballBody || (this.outcome !== "live" && this.outcome !== "deflected")) return;
    var position = vector(this.ballBody.translation());
    var velocity = vector(this.ballBody.linvel());
    // Judge the opening where the ball passed, but don't score while its
    // trailing edge is still on the line and a last-ditch block is possible.
    if (position.z < RAPIER_GOAL.netPlaneZ) this.goalEntry = null;
    else this.goalEntry ||= getGoalLineCrossing(previousPosition, position);
    var crossedNet = getGoalLineCrossing(previousPosition, position, RAPIER_GOAL.netPlaneZ + this.ballRadius);
    // Off the woodwork it counts where it got in, not where it struck the post.
    var goalLineCrossing = (this.hitFrame && crossedNet) || this.goalEntry || crossedNet;
    var noGoal = (verdict) => this.reboundVerdict || verdict;

    if (this.outcome === "deflected" && crossedNet) {
      var gloveContact = this.lastContact;
      this.deflectionAge = null;

      if (!isWholeBallInsideGoalMouth(goalLineCrossing, this.ballRadius)) {
        this.outcome = noGoal("saved");
        this.lastContact = {
          ...(gloveContact || {}),
          saveResolution: "glove-deflected-outside-goal-mouth",
        };
        return;
      }

      this.outcome = "goal";
      this.lastContact = {
        eventId: this.nextContactEventId(),
        type: "net",
        point: goalLineCrossing,
        strength: Math.abs(velocity.z),
        sourceContactEventId: gloveContact?.eventId ?? null,
        sourceContactType: gloveContact?.type ?? null,
        reason: "deflection-crossed-goal-line",
      };
      return;
    }

    if (this.outcome === "live" && crossedNet) {
      if (!isWholeBallInsideGoalMouth(goalLineCrossing, this.ballRadius)) {
        this.outcome = "missed";
        this.lastContact = {
          type: "wide",
          point: goalLineCrossing,
          strength: Math.abs(velocity.z),
          reason: "whole-ball-outside-goal-mouth",
        };
        return;
      }

      this.outcome = "goal";
      this.lastContact = {
        eventId: this.nextContactEventId(),
        type: "net",
        point: goalLineCrossing,
        strength: Math.abs(velocity.z),
      };
      return;
    }

    if (
      this.outcome === "live" &&
      position.z > RAPIER_GOAL.netPlaneZ + 1.2 &&
      (Math.abs(position.x) > RAPIER_GOAL.halfWidth || position.y < 0 || position.y > RAPIER_GOAL.height)
    ) {
      this.outcome = "missed";
      this.lastContact = {
        type: "wide",
        point: position,
        strength: Math.abs(velocity.z),
      };
      return;
    }

    if (this.outcome === "deflected") {
      this.deflectionAge = (this.deflectionAge || 0) + this.world.timestep;
      var escaped =
        position.z < -0.25 ||
        (Math.abs(position.x) > RAPIER_GOAL.halfWidth + 0.55 && position.x * velocity.x >= 0) ||
        (position.y > RAPIER_GOAL.height + 0.6 && velocity.z < 0) ||
        position.y < -0.35;
      var travelingAwayFromGoal = velocity.z < -0.8 && position.z < RAPIER_GOAL.glovePlaneZ - 0.25;
      if (escaped && this.deflectionAge > 0.28) {
        this.outcome = noGoal("saved");
      } else if (travelingAwayFromGoal && this.deflectionAge > 0.32) {
        this.outcome = noGoal("saved");
        this.lastContact = {
          ...(this.lastContact || {}),
          saveResolution: "glove-deflected-away-from-goal",
        };
      }
    }
    if (this.outcome === "live" && this.hitFrame) {
      // Back off the frame and past the keeper: nothing left to knock it in.
      const past = velocity.z < 0 && (position.z < RAPIER_GOAL.glovePlaneZ - 0.25 || position.y > RAPIER_GOAL.height + 0.6);
      const outside = Math.abs(position.x) > RAPIER_GOAL.halfWidth + 0.55 && position.x * velocity.x >= 0;
      if (past || outside) this.outcome = noGoal("missed");
    }
    if (this.outcome !== "live" && this.outcome !== "deflected") return;
    const grounded = position.y <= this.ballRadius + .04 && Math.abs(velocity.y) < .38;
    const stopped = grounded && velocity.z < .025 && Math.hypot(velocity.x, velocity.z) < .32;
    this.stoppedFor = stopped ? this.stoppedFor + this.world.timestep : 0;
    const landed = !this.opponent?.falling || this.opponent.pose.landedFor > .24;
    const rollingAway = grounded && velocity.z < -.18 && position.z < RAPIER_GOAL.glovePlaneZ && this.deflectionAge > .75;
    const beyondField = Math.abs(position.x) > 9.5 || position.y < -.5;
    if ((landed && this.stoppedFor > .42) || rollingAway || beyondField || this.time >= 12) {
      this.outcome = noGoal(this.outcome === "deflected" ? "saved" : "missed");
    }
  }

  resolveFrameContact(previousPosition, previousVelocity, position, velocity) {
    if (!previousPosition || !this.ballBody) return;
    if (this.outcome !== "live" && this.outcome !== "deflected") return;
    if (Math.abs(position.z - RAPIER_GOAL.netPlaneZ) > .5) return;
    const strength = length3(subtract3(previousVelocity, velocity));
    if (strength < .75) return;
    let part, point, strongest = 0;
    this.world.contactPairsWith(this.ballCollider, other => {
      const frame = this.goalFrameColliders.find(f => f.collider.handle === other.handle);
      if (!frame) return;
      this.world.contactPair(this.ballCollider, other, m => {
        if (!m.numSolverContacts()) return;
        let impulse = 0;
        for (let i = 0; i < m.numContacts(); i++) impulse += m.contactImpulse(i);
        if (impulse <= strongest) return;
        strongest = impulse;
        part = frame.name.replace("front-", "");
        point = vector(m.solverContactPoint(0));
      });
    });
    if (!part || (this.lastContact?.part === part && this.time - this.lastFrameTime < .13)) return;
    this.lastFrameTime = this.time;
    this.hitFrame = true;

    this.lastContact = {
      type: "frame",
      eventId: this.nextContactEventId(),
      part: part,
      point: point,
      strength,
    };
    // From the spot a shot can clip the inside of the post and still cross.
    // Keep tracking forward rebounds; the goal-line check owns that verdict.
    if (velocity.z < -.5 || (velocity.z <= 0 && Math.abs(position.x) > RAPIER_GOAL.halfWidth && position.x * velocity.x > 0)) {
      // No goal as it stands, but it may still go in off the keeper's back.
      // (The player's own gloves let a rebound through, so there it is over.)
      this.reboundVerdict ||= this.outcome === "deflected" ? "saved" : "missed";
      if (!this.opponent) this.outcome = this.reboundVerdict;
    }
  }

  getBallState() {
    if (!this.ballBody) {
      return {
        live: false,
        outcome: this.outcome,
        position: null,
        velocity: null,
        angularVelocity: null,
        lastContact: this.lastContact,
        netContact: this.netContact,
      };
    }
    return {
      live: this.outcome === "live" || this.outcome === "deflected",
      outcome: this.outcome,
      hitFrame: this.hitFrame,
      position: vector(this.ballBody.translation()),
      velocity: vector(this.ballBody.linvel()),
      rotation: this.ballBody.rotation(),
      angularVelocity: vector(this.ballBody.angvel()),
      radius: this.ballRadius,
      lastContact: this.lastContact,
      netContact: this.netContact,
      boardContact: this.boardContact,
    };
  }

  getGloveState() {
    return {
      center: this.gloveTarget.center,
      left: this.gloveTarget.left,
      right: this.gloveTarget.right,
      velocity: this.gloveVelocity,
      parts: this.gloveParts.map((part) => {
        var bodyPosition = part.body.translation();
        return {
          side: part.side,
          part: part.part,
          center: {
            x: bodyPosition.x + part.offset.x,
            y: bodyPosition.y + part.offset.y,
            z: bodyPosition.z + part.offset.z,
          },
          radius: part.radius,
        };
      }),
    };
  }
}

export async function createRapierGoalkeeperWorld() {
  var R = await ensureRapier();
  return new RapierGoalkeeperWorld(R);
}
