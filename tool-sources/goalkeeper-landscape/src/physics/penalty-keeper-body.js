import { Quaternion, Vector3 } from "three";
import { KEEPER_PARTS, divingKeeper } from "../game/player-penalty.js";
import { keeperBone, keeperRig } from "../game/penalty-rig.js";

const vec = (p) => new Vector3(p.x, p.y, p.z);
const up = new Vector3(0, 1, 0),
  axisZ = new Vector3(0, 0, 1);
const rotation = (a) => new Quaternion().setFromAxisAngle(axisZ, a);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Unit impulse response of a critically damped spring, normalised at its peak.
function pulse(hit, clock, rate) {
  if (!hit) return 0;
  const t = (clock - hit.time) * rate;
  return t > 10 ? 0 : hit.load * t * Math.exp(1 - t);
}

export class PenaltyKeeperBody {
  constructor(world, R, floor, pose) {
    this.world = world;
    this.R = R;
    this.floor = floor;
    this.clock = 0;
    this.pose = pose;
    this.body = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(pose.x, pose.y, pose.z)
        .setRotation(rotation(pose.roll)),
    );
    this.parts = new Map();
    for (const [name, , a, b, r] of KEEPER_PARTS) {
      const start = new Vector3(...a),
        end = new Vector3(...b),
        delta = end.clone().sub(start);
      const center = start.lerp(end, 0.5),
        quat = new Quaternion().setFromUnitVectors(up, delta.clone().normalize());
      const c = world.createCollider(
        R.ColliderDesc.capsule(delta.length() / 2, r)
          .setDensity(235)
          .setTranslation(center.x, center.y, center.z)
          .setRotation(quat)
          .setFriction(0.72)
          .setRestitution(0.42),
        this.body,
      );
      this.parts.set(c.handle, {
        key: keeperBone(name),
        collider: c,
        center,
        quat,
        pos: new Vector3(),
        rot: new Quaternion(),
      });
    }
    this.command(pose);
  }

  articulate() {
    const rig = keeperRig(this.pose);
    if (rig === this.rig) return;
    this.rig = rig;
    for (const p of this.parts.values()) {
      const b = rig[p.key];
      p.collider.setTranslationWrtParent(p.pos.copy(p.center).applyQuaternion(b.rotation).add(b.position));
      p.collider.setRotationWrtParent(p.rot.multiplyQuaternions(b.rotation, p.quat));
    }
  }
  command(pose) {
    this.pose = { ...this.pose, ...pose };
    this.articulate();
    this.body.setNextKinematicTranslation(pose);
    this.body.setNextKinematicRotation(rotation(pose.roll));
  }
  drive(dive, time) {
    if (this.falling) return;
    const pose = divingKeeper(dive, time),
      age = time - dive.delay;
    if (dive.reach < 0.76) {
      // A central block is a weight transfer, not a sideways dive onto the turf.
      const t = clamp((age - 0.52) / 0.46, 0, 1),
        blend = t * t * (3 - 2 * t);
      const braced = { ...pose };
      for (const k of ["x", "y", "z", "roll", "stance"]) braced[k] += (dive.pose[k] - pose[k]) * blend;
      this.command(braced);
      return;
    }
    this.command(pose);
    if (age < 0.48) return;
    this.falling = true;
    this.side = dive.side;
    this.lastYSpeed = -0.3;
    this.body.setBodyType(this.R.RigidBodyType.Dynamic, true);
    this.body.setEnabledRotations(false, false, true, true);
    this.body.setEnabledTranslations(true, true, false, true);
    this.body.setLinearDamping(0.42);
    this.body.setAngularDamping(0.85);
    this.body.setLinvel({ x: dive.side * (0.46 + 0.44 * dive.reach), y: -0.3, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: -dive.side * (1.95 + 0.34 * dive.reach) }, true);
    for (const p of this.parts.values()) p.collider.setRestitution(0.04);
  }

  // Freeze the contact in the struck mesh's bind coordinates so the dent follows the limb.
  contact(handle, point, direction, load) {
    const bone = this.parts.get(handle).key,
      b = this.rig[bone];
    const q = this.body.rotation(),
      inverse = new Quaternion(q.x, q.y, q.z, q.w).invert();
    const boneInverse = b.rotation.clone().invert();
    return {
      bone,
      load,
      time: this.clock,
      point: vec(point)
        .sub(vec(this.body.translation()))
        .applyQuaternion(inverse)
        .sub(b.position)
        .applyQuaternion(boneInverse),
      direction: vec(direction).applyQuaternion(inverse).applyQuaternion(boneInverse).normalize(),
    };
  }
  strike(handle, point, direction, speedChange) {
    if (!this.ballHit) this.ballHit = this.contact(handle, point, direction, clamp(speedChange / 29, 0, 1));
  }
  afterStep(dt) {
    this.clock += dt;
    if (!this.falling && !this.ballHit) return;
    const next = { ...this.pose };
    if (this.falling) {
      const b = this.body,
        q = b.rotation(),
        p = b.translation();
      Object.assign(next, { x: p.x, y: p.y, z: p.z, roll: 2 * Math.atan2(q.z, q.w), stance: 0 });
      if (!this.floorHit) {
        this.world.contactPairsWith(this.floor, (other) => {
          if (this.floorHit || !this.parts.has(other.handle)) return;
          this.world.contactPair(this.floor, other, (m) => {
            if (this.floorHit || !m.numSolverContacts()) return;
            this.floorHit = this.contact(
              other.handle,
              m.solverContactPoint(0),
              up,
              clamp(-this.lastYSpeed / 4, 0.2, 1),
            );
            b.setLinearDamping(2);
            b.setAngularDamping(4);
          });
        });
      }
      this.lastYSpeed = b.linvel().y;
      if (this.floorHit) {
        const age = this.clock - this.floorHit.time;
        next.brace = 1 - Math.exp(-10 * age);
        // Absorb the landing through the planted arm and hip rather than cartwheeling over them.
        if (age < 0.85) {
          const w = b.angvel().z;
          const target = clamp((-this.side * 1.49 - next.roll) * 8, -2.6, 2.6);
          b.setAngvel({ x: 0, y: 0, z: w + (target - w) * (1 - Math.exp(-12 * dt)) }, true);
        }
      }
    }
    next.ballHit = this.ballHit;
    next.ballFlex = pulse(this.ballHit, this.clock, 16);
    next.floorHit = this.floorHit;
    next.floorFlex = pulse(this.floorHit, this.clock, 11);
    this.pose = next;
    this.articulate();
  }
}
