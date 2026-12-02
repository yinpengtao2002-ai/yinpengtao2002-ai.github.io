import { Quaternion, Vector3 } from "three";
import { keeperAnchors } from "../game/penalty-rig.js";

const vec = p => new Vector3(p.x, p.y, p.z);
const quat = p => new Quaternion(p.x, p.y, p.z, p.w);
const at = (anchor, bone) => anchor.clone().applyQuaternion(bone.rotation).add(bone.position);

// The reach stays player-readable in flight. On first turf impact the unplanted
// arm and leg inherit the pelvis velocity and move on four limited Rapier hinges.
export function createLandingLimbs(keeper) {
  const {world, R, body, rig, parts, side} = keeper;
  const worldQ = quat(body.rotation()), origin = vec(body.translation()), freeSide = -side;
  const segments = [], roots = [];
  function segment(keys, anchor, parent, axis, min, max, target, resistance) {
    const pivot = at(anchor, rig[keys[0]]);
    const place = pivot.clone().applyQuaternion(worldQ).add(origin);
    const velocity = body.velocityAtPoint(place), omega = body.angvel();
    const actor = world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(place.x, place.y, place.z).setRotation(worldQ)
      .setLinvel(velocity.x, velocity.y, velocity.z).setAngvel(omega)
      .setAdditionalSolverIterations(3).setLinearDamping(.5).setAngularDamping(2));
    const offsets = {};
    for (const p of [...parts.values()]) {
      if (!keys.includes(p.key)) continue;
      const b = rig[p.key], center = at(p.center, b).sub(pivot);
      const desc = R.ColliderDesc.capsule(p.collider.halfHeight(), p.radius)
        .setDensity(235).setFriction(.76).setRestitution(.035)
        .setTranslation(center.x, center.y, center.z)
        .setRotation(b.rotation.clone().multiply(p.quat));
      parts.delete(p.collider.handle);
      world.removeCollider(p.collider, true);
      p.collider = world.createCollider(desc, actor);
      p.free = true;
      parts.set(p.collider.handle, p);
      offsets[p.key] = {position: b.position.clone().sub(pivot), rotation: b.rotation.clone()};
    }
    const joint = world.createImpulseJoint(R.JointData.revolute(
      parent ? pivot.clone().sub(parent.pivot) : pivot, new Vector3(), axis.normalize()),
      parent?.actor || body, actor, true);
    joint.setContactsEnabled(false);
    joint.setLimits(min, max);
    joint.configureMotorPosition(target, resistance, 3);
    if (!parent) roots.push({joint, anchor, key: keys[0]});
    const seg = {actor, pivot, offsets};
    segments.push(seg);
    return seg;
  }
  const anchor = name => new Vector3(...keeperAnchors[name + freeSide].a);
  const names = (...keys) => keys.map(k => k + freeSide);
  const hip = segment(names("hip"), anchor("thigh"), null, new Vector3(.24, .32 * side, 1),
    side > 0 ? -.18 : -.96, side > 0 ? .96 : .18, side * .32, 14);
  segment(names("shin","boot"), anchor("sock"), hip, new Vector3(1, 0, .22 * side),
    -.94, .12, -.36, 12);
  const shoulder = segment(names("shoulder"), anchor("sleeve"), null, new Vector3(.22, .35 * side, 1),
    -.72, .72, -side * .15, 13);
  segment(names("forearm","glove"), anchor("arm"), shoulder, new Vector3(1, 0, .37 * side),
    -.7, .61, .24, 10);
  return {
    followTrunk(nextRig) {
      for (const {joint, anchor, key} of roots) joint.setAnchor1(at(anchor, nextRig[key]));
    },
    read() {
      const inverse = quat(body.rotation()).invert(), root = vec(body.translation()), out = {};
      for (const {actor, offsets} of segments) {
        const q = inverse.clone().multiply(quat(actor.rotation()));
        const p = vec(actor.translation()).sub(root).applyQuaternion(inverse);
        for (const [key, offset] of Object.entries(offsets)) {
          out[key] = {rotation: q.clone().multiply(offset.rotation),
            position: offset.position.clone().applyQuaternion(q).add(p)};
        }
      }
      return out;
    },
    dispose() { for (const {actor} of segments) world.removeRigidBody(actor); },
  };
}
