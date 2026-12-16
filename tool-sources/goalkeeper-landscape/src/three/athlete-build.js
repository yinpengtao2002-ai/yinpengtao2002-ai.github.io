import * as THREE from "three";

// Turns the stock "superhero" build of the base character into a footballer's:
// leaner lats and chest, slimmer arms, neck, hands and thighs. Works in the
// T-pose bind space (metres, +Z forward, +X the character's left). Used at
// load time and by scripts/build-athletes.mjs, so kit and body always match.

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const band = (v, a, b, f = 0.004) => smooth(a - f, a + f, v) * (1 - smooth(b - f, b + f, v));

const armWeight = (x, y) => (y > 1.33 ? 1 : 0) * smooth(0.2, 0.235, Math.abs(x));

// ---------------------------------------------------------------------------
// Body re-proportioning

const ARM_AXIS = { y: 1.452, z: -0.067 };
const LEG_AXIS = { x: 0.118, z: -0.046 };

export function reshapeBody(geometry) {
  if (geometry.userData.footballerBuild) return;
  const pos = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ax = Math.abs(v.x);
    const sx = Math.sign(v.x) || 1;
    const arm = armWeight(v.x, v.y);
    const torso = 1 - arm;
    // Torso: narrower lats and ribcage, flatter chest, slimmer waist.
    if (v.y > 0.96 && v.y < 1.56) {
      const upper = smooth(1.02, 1.3, v.y) * (1 - smooth(1.5, 1.56, v.y));
      const w = 1 - torso * (0.035 + 0.075 * upper);
      v.x *= w;
      if (v.z > -0.02) v.z = -0.02 + (v.z + 0.02) * (1 - torso * 0.07 * smooth(1.18, 1.36, v.y));
      else v.z = -0.02 + (v.z + 0.02) * (1 - torso * 0.06 * upper);
    }
    // Trapezius and neck: lower, thinner.
    if (torso > 0.5 && v.y > 1.44 && v.y < 1.64) {
      const neck = (1 - smooth(0.06, 0.12, ax)) * smooth(1.47, 1.53, v.y);
      v.x *= 1 - 0.12 * neck;
      v.z = -0.025 + (v.z + 0.025) * (1 - 0.1 * neck);
      v.y -= 0.014 * smooth(0.06, 0.12, ax) * (1 - smooth(0.16, 0.22, ax)) * band(v.y, 1.46, 1.56, 0.03);
    }
    // Arms: smaller deltoids, slimmer upper arms and forearms, smaller hands.
    if (arm > 0) {
      let k = 1;
      if (ax < 0.34) k = 1 - 0.12 * smooth(0.2, 0.27, ax);
      else if (ax < 0.47) k = 0.86;
      else if (ax < 0.69) k = 0.86 + 0.05 * smooth(0.47, 0.6, ax);
      if (ax < 0.69) {
        const dy = v.y - ARM_AXIS.y;
        const dz = v.z - ARM_AXIS.z;
        v.y = ARM_AXIS.y + dy * (1 - (1 - k) * arm);
        v.z = ARM_AXIS.z + dz * (1 - (1 - k) * arm);
      } else {
        const hx = 0.69;
        const s = 0.9;
        v.x = sx * (hx + (ax - hx) * s);
        v.y = ARM_AXIS.y + (v.y - ARM_AXIS.y) * s;
        v.z = ARM_AXIS.z + (v.z - ARM_AXIS.z) * s;
      }
    }
    // Thighs and calves: leaner, the inner thighs no longer touching.
    if (torso > 0.5 && v.y < 0.98) {
      const thigh = smooth(0.52, 0.62, v.y) * (1 - smooth(0.9, 0.98, v.y));
      const calf = smooth(0.15, 0.25, v.y) * (1 - smooth(0.42, 0.5, v.y));
      const k = 1 - 0.08 * thigh - 0.05 * calf;
      const cx = sx * LEG_AXIS.x;
      v.x = cx + (v.x - cx) * k;
      v.z = LEG_AXIS.z + (v.z - LEG_AXIS.z) * k;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData.footballerBuild = true;
}

