import { Quaternion, Vector3 } from "three";
import { athleteSegments, createAthlete, KITS } from "../three/athlete-rig.js";
import { keeperDive, keeperReady, planKeeperDive } from "../game/athlete-motion.js";
import { canHold } from "../game/hold-motion.js";

const up = new Vector3(0, 1, 0);
const dir = new Vector3();
const mid = new Vector3();
const quat = new Quaternion();
const palmL = new Vector3();
const palmR = new Vector3();

export const AI_KEEPER_HEIGHT = 1.92;
export const AI_KEEPER_BUILD = 1.04;

// The opponent keeper's collision body. Every limb is a kinematic capsule that
// follows the same procedural animation the player sees on screen, so a save
// happens exactly where the rendered glove, arm, boot or body meets the ball.
export class AvatarKeeperBody {
  constructor(world, R, options = {}) {
    this.world = world;
    this.R = R;
    this.athlete = createAthlete({ kit: KITS.awayKeeper, height: AI_KEEPER_HEIGHT, build: AI_KEEPER_BUILD, skeletonOnly: true, name: "keeper-physics" });
    this.dims = this.athlete.lengths;
    this.x0 = options.x0 ?? 0;
    this.z0 = options.z0 ?? 4.23;
    this.clock = 0;
    this.plan = null;
    this.splitAt = null;
    this.tauntEnd = null;
    this.outcome = null;
    this.ballHit = null;
    this.caught = null;
    this.parts = new Map();
    this.segments = [];
    this.pose(0);
    athleteSegments(this.athlete, this.segments);
    for (const [key, a, b, radius] of this.segments) {
      const length = Math.max(0.02, a.distanceTo(b));
      const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      const collider = world.createCollider(
        R.ColliderDesc.capsule(length / 2, radius).setFriction(0.7).setRestitution(key.startsWith("glove") ? 0.32 : 0.45),
        body,
      );
      this.parts.set(collider.handle, { key, body, collider, radius });
    }
    this.body = this.parts.values().next().value.body;
    this.sync(true);
  }

  pose(time) {
    const spec = this.plan
      ? keeperDive(this.dims, this.plan, time, this.outcome)
      : keeperReady(this.dims, this.x0, this.z0, time, { splitAt: this.splitAt, taunt: true, tauntEnd: this.tauntEnd });
    this.athlete.pose(spec);
  }

  sync(teleport = false) {
    athleteSegments(this.athlete, this.segments);
    let i = 0;
    for (const part of this.parts.values()) {
      const [, a, b] = this.segments[i++];
      mid.addVectors(a, b).multiplyScalar(0.5);
      dir.subVectors(b, a);
      if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
      quat.setFromUnitVectors(up, dir.normalize());
      if (teleport) {
        part.body.setTranslation(mid, true);
        part.body.setRotation(quat, true);
      } else {
        part.body.setNextKinematicTranslation(mid);
        part.body.setNextKinematicRotation(quat);
      }
    }
  }

  setDive(target, startTime, options = {}) {
    this.plan = planKeeperDive(this.dims, this.x0, this.z0, target, startTime, {
      ...options,
      stance: { splitAt: this.splitAt, taunt: true, tauntEnd: this.tauntEnd },
    });
    return this.plan;
  }

  setOutcome(outcome) {
    this.outcome = outcome && this.caught ? { ...outcome, caught: this.caught } : outcome;
  }

  // First touch: a ball that comes cleanly between both gloves stays there,
  // whether it is they, the forearms or the chest that stop it.
  catches(handle, ball, speed) {
    if (!this.plan || this.outcome || !/^(glove|forearm|body)/.test(this.parts.get(handle)?.key)) return false;
    palmL.set(0, -0.09, 0.02).multiplyScalar(this.dims.scale).applyMatrix4(this.athlete.joints.wristL.matrixWorld);
    palmR.set(0, -0.09, 0.02).multiplyScalar(this.dims.scale).applyMatrix4(this.athlete.joints.wristR.matrixWorld);
    mid.addVectors(palmL, palmR).multiplyScalar(0.5);
    if (!canHold(this.plan.kind, palmL.distanceTo(ball), palmR.distanceTo(ball), mid.distanceTo(ball), speed)) return false;
    this.caught = { time: this.clock, ball: { x: ball.x, y: ball.y, z: ball.z } };
    this.setOutcome({ result: "save", time: this.clock });
    return true;
  }

  /** Where the ball he is holding is now. */
  heldBall() {
    return this.athlete.ball || this.caught?.ball || null;
  }

  advance(dt) {
    this.clock += dt;
    this.pose(this.clock);
    this.sync(false);
  }

  strike(handle, point, direction, speedChange) {
    if (this.ballHit) return;
    const part = this.parts.get(handle);
    this.ballHit = { bone: part?.key || "body", time: this.clock, load: Math.min(1, speedChange / 29), point, direction };
  }

  afterStep() {}

  dispose() {
    for (const part of this.parts.values()) this.world.removeRigidBody(part.body);
    this.parts.clear();
  }
}
