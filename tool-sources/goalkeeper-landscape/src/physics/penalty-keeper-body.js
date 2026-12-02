import { Quaternion, Vector3 } from "three";
import { KEEPER_PARTS, SIDE_DIVE_REACH, divingKeeper } from "../game/player-penalty.js";
import { keeperBone, keeperRig } from "../game/penalty-rig.js";
import { createLandingLimbs } from "./keeper-landing-limbs.js";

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
    this.support = new Map();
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
        key: keeperBone(name), radius: r,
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
    this.limbs?.followTrunk(rig);
    for (const p of this.parts.values()) {
      if (p.free) continue;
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
    if (dive.reach < SIDE_DIVE_REACH) {
      // A central block is a weight transfer, not a sideways dive onto the turf.
      const t = clamp((age - 0.52) / 0.46, 0, 1),
        blend = t * t * (3 - 2 * t);
      const braced = { ...pose };
      for (const k of ["x", "y", "z", "roll", "stance"]) braced[k] += (dive.pose[k] - pose[k]) * blend;
      if (age >= .5 && dive.lift > .16) {
        const drop = age - .5, g = -this.world.gravity.y, down = .14 * Math.PI / .5;
        const height = pose.y - dive.pose.y;
        const speedAtFloor = Math.sqrt(down * down + 2 * g * height);
        const landedFor = drop - (speedAtFloor - down) / g;
        braced.footLandedFor = Math.max(0, landedFor);
        // Continue the jump's downward velocity into a damped knee spring on contact.
        braced.y = landedFor < 0 ? pose.y - down * drop - .5 * g * drop * drop
          : dive.pose.y - (landedFor > .9 ? 0 : speedAtFloor * landedFor * Math.exp(-13 * landedFor));
      }
      this.command(braced);
      return;
    }
    this.command(pose);
    if (age < 0.48) return;
    this.falling = true;
    this.side = dive.side;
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
      b = this.pose.freeLimbs?.[bone] || this.rig[bone];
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

  groundResponse(next, dt) {
    const mass = this.body.mass();
    this.world.contactPairsWith(this.floor, (other) => {
      const part = this.parts.get(other.handle);
      if (!part) return;
      this.world.contactPair(this.floor, other, (m) => {
        if (!m.numSolverContacts()) return;
        let impulse = 0;
        for (let i = 0; i < m.numContacts(); i++) impulse += m.contactImpulse(i);
        if (impulse <= 0.001) return; // Speculative contacts do not bear weight.
        let pad = this.support.get(part);
        if (!pad) {
          const hit = this.contact(other.handle, m.solverContactPoint(0), up, clamp(impulse / mass, 0, 1));
          pad = { hit, amount: 0, speed: 0 };
          this.support.set(part, pad);
          if (!this.floorHit) {
            this.floorHit = hit;
            this.body.setLinearDamping(2);
            this.body.setAngularDamping(4);
          }
        }
        if (this.settledAt == null && /^(hip|body|shoulder)/.test(part.key)) this.settledAt = this.clock;
        pad.speed += Math.min(4, impulse / mass) * 8;
      });
    });
    next.supports = [];
    next.armSink = next.hipSink = 0;
    // A glove unloads after planting; the shoulder and hip remain compressed
    // under body weight. Use the same springs for collider padding, skin and rig.
    for (const [part, pad] of this.support) {
      pad.speed -= (26 * pad.speed + 170 * pad.amount) * dt;
      pad.amount = clamp(pad.amount + pad.speed * dt, 0, 1);
      if (pad.amount < 0.0005 && Math.abs(pad.speed) < .008) {
        part.collider.setRadius(part.radius);
        this.support.delete(part);
        continue;
      }
      const radius = part.radius * (1 - .12 * pad.amount);
      if (Math.abs(radius - part.collider.radius()) > .0002) part.collider.setRadius(radius);
      next.supports.push({ hit: pad.hit, compression: pad.amount });
      if (/^(shoulder|forearm|glove)/.test(part.key)) next.armSink = Math.max(next.armSink, pad.amount);
      if (/^(hip|shin|boot)/.test(part.key)) next.hipSink = Math.max(next.hipSink, pad.amount);
    }
    next.landedFor = this.settledAt == null ? 0 : this.clock - this.settledAt;
  }
  afterStep(dt) {
    this.clock += dt;
    if (!this.falling && !this.ballHit) return;
    // Rapier has just solved this rig. The next spring response becomes a
    // collider pose for the following tick; don't show it one tick early.
    const next = { ...this.pose, solvedRig: this.rig };
    if (this.falling) {
      const b = this.body,
        q = b.rotation(),
        p = b.translation();
      Object.assign(next, { x: p.x, y: p.y, z: p.z, roll: 2 * Math.atan2(q.z, q.w), stance: 0 });
      this.groundResponse(next, dt);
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
    this.pose = next;
    if (this.floorHit) {
      this.limbs ??= createLandingLimbs(this);
      next.freeLimbs = this.limbs.read();
    }
    this.articulate();
  }

  dispose() {
    this.limbs?.dispose();
    this.world.removeRigidBody(this.body);
  }
}
