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

const table = (rows, x, k) => {
  if (x <= rows[0][0]) return rows[0][k];
  for (let i = 1; i < rows.length; i++) {
    if (x <= rows[i][0]) return rows[i - 1][k] + ((rows[i][k] - rows[i - 1][k]) * (x - rows[i - 1][0])) / (rows[i][0] - rows[i - 1][0]);
  }
  return rows[rows.length - 1][k];
};

// ---------------------------------------------------------------------------
// Shoulders and arms
//
// The stock deltoid stands 8 cm above the joint and the arm hangs below its
// own bone. In a T-pose that reads as muscle; with the arms down it swings out
// into a square shoulder pad with a notch behind it. The arm is re-centred on
// the bone here and the deltoid becomes a cap of even depth round the joint,
// so it keeps the same outline wherever the arm goes.

export const SHOULDER = { x: 0.212, y: 1.4555, z: -0.0654 };

// Along the arm: stock [top, bottom, front, back] from the bone, then ours.
const ARM_FORM = [
  [0.20, 0.083, -0.066, 0.058, -0.088, 0.056, -0.064, 0.055, -0.062],
  [0.24, 0.073, -0.072, 0.052, -0.084, 0.055, -0.063, 0.053, -0.061],
  [0.26, 0.059, -0.073, 0.051, -0.081, 0.053, -0.062, 0.052, -0.059],
  [0.28, 0.045, -0.077, 0.052, -0.079, 0.051, -0.061, 0.050, -0.057],
  [0.30, 0.034, -0.080, 0.053, -0.075, 0.049, -0.060, 0.049, -0.055],
  [0.34, 0.029, -0.079, 0.053, -0.063, 0.045, -0.057, 0.048, -0.051],
  [0.38, 0.027, -0.074, 0.050, -0.059, 0.043, -0.053, 0.046, -0.049],
  [0.42, 0.030, -0.060, 0.044, -0.060, 0.041, -0.049, 0.041, -0.050],
  [0.46, 0.040, -0.052, 0.026, -0.064, 0.041, -0.049, 0.032, -0.052],
  [0.49, 0.049, -0.071, 0.028, -0.056, 0.043, -0.054, 0.030, -0.049],
  [0.52, 0.043, -0.068, 0.028, -0.061, 0.040, -0.053, 0.029, -0.050],
  [0.57, 0.034, -0.060, 0.028, -0.055, 0.033, -0.049, 0.027, -0.047],
  [0.62, 0.027, -0.038, 0.026, -0.045, 0.027, -0.037, 0.026, -0.042],
  [0.66, 0.021, -0.033, 0.023, -0.033, 0.021, -0.033, 0.023, -0.033],
];
// The line from neck to shoulder point, stock and ours, above the joint.
const SLOPE = [
  [0.07, 0.125, 0.122], [0.08, 0.111, 0.108], [0.10, 0.084, 0.088], [0.12, 0.063, 0.074],
  [0.14, 0.059, 0.066], [0.16, 0.070, 0.061], [0.18, 0.078, 0.058], [0.20, 0.083, 0.056],
];

function sculptArms(pos, index, normal) {
  const n = pos.count, P = pos.array;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], ax = Math.abs(x);
    if (P[i * 3 + 1] < 1.3 || ax < 0.07 || ax > 0.66) continue;
    let dy = P[i * 3 + 1] - SHOULDER.y, dz = P[i * 3 + 2] - SHOULDER.z;
    const arm = smooth(0.19, 0.225, ax);
    if (arm > 0) {
      const f = (k) => table(ARM_FORM, ax, k);
      const fit = (d, hi, lo, HI, LO) => (HI + LO) / 2 + ((d - (hi + lo) / 2) * (HI - LO)) / (hi - lo);
      const y = fit(dy, f(1), f(2), f(5), f(6)), z = fit(dz, f(3), f(4), f(7), f(8));
      if (arm < 1 && dy > 0) dy *= table(SLOPE, ax, 2) / table(SLOPE, ax, 1);
      dy += (y - dy) * arm;
      dz += (z - dz) * arm;
    } else if (dy > 0) dy *= table(SLOPE, ax, 2) / table(SLOPE, ax, 1);
    P[i * 3 + 1] = SHOULDER.y + dy;
    P[i * 3 + 2] = SHOULDER.z + dz;
  }
  // Soften what is left of the bodybuilder: relax the skin over the shoulder,
  // the arm and the armpit. Seam copies of a vertex move together.
  const weld = new Map(), id = new Int32Array(n), first = [];
  for (let i = 0; i < n; i++) {
    const k = [0, 1, 2].map((c) => Math.round(P[i * 3 + c] * 2e4)).join();
    if (!weld.has(k)) { weld.set(k, weld.size); first.push(i); }
    id[i] = weld.get(k);
  }
  const near = first.map(() => new Set());
  for (let f = 0; f < index.count; f += 3) {
    const t = [id[index.getX(f)], id[index.getX(f + 1)], id[index.getX(f + 2)]];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) near[t[a]].add(t[b]);
  }
  const strength = first.map((i) => {
    const ax = Math.abs(P[i * 3]), y = P[i * 3 + 1];
    return smooth(0.09, 0.15, ax) * (1 - smooth(0.52, 0.62, ax)) * smooth(1.32, 1.38, y) * (1 - 0.45 * smooth(0.27, 0.36, ax));
  });
  let q = first.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  // Out and back in (Taubin), so the limb keeps its girth.
  for (const step of [0.55, -0.5, 0.55, -0.5, 0.55, -0.4]) {
    q = q.map((p, i) => {
      if (strength[i] <= 0) return p;
      const m = [0, 0, 0];
      for (const j of near[i]) for (let c = 0; c < 3; c++) m[c] += q[j][c] / near[i].size;
      return p.map((v, c) => v + (m[c] - v) * step * strength[i]);
    });
  }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = q[id[i]][c];
  if (!normal) return;
  // Light the new surface, not the old one.
  const sum = first.map(() => new THREE.Vector3());
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < index.count; f += 3) {
    const t = [index.getX(f), index.getX(f + 1), index.getX(f + 2)];
    a.fromArray(P, t[0] * 3); b.fromArray(P, t[1] * 3); c.fromArray(P, t[2] * 3);
    b.sub(a).cross(c.sub(a));
    for (const v of t) sum[id[v]].add(b);
  }
  for (let i = 0; i < n; i++) {
    const ax = Math.abs(P[i * 3]);
    const w = P[i * 3 + 1] > 1.3 ? smooth(0.08, 0.13, ax) * (1 - smooth(0.63, 0.67, ax)) : 0;
    if (w <= 0) continue;
    a.fromBufferAttribute(normal, i).lerp(b.copy(sum[id[i]]).normalize(), w).normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
  }
  normal.needsUpdate = true;
}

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
  sculptArms(pos, geometry.index, geometry.attributes.normal);
  pos.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData.footballerBuild = true;
}

