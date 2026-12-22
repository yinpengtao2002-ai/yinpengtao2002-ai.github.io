import * as THREE from "three";

// One sculpted head, many people: a small set of anatomical controls bends the
// base head (skin, eyes, hair roots alike) into distinct faces. All work is in
// the T-pose bind space of the character: metres, +Z forward, +X his left.

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (p, x, y, z, r) => {
  const d = ((Math.abs(p.x) - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2) / (r * r);
  return Math.exp(-d);
};

export const FACE_TOP = 1.53; // nothing below this height is touched

// face: jaw, chin, cheek, nose, noseWidth, brow, eyes, eyeTilt, lips, length,
// ears, neck. All are around 0; +-1 is a strong but believable change.
export function shapeFace(p, face = {}) {
  if (p.y < FACE_TOP) return p;
  const f = (k) => face[k] || 0;
  const ax = Math.abs(p.x), sx = Math.sign(p.x);
  const head = smooth(1.53, 1.6, p.y);
  const front = smooth(-0.03, 0.03, p.z);
  let { x, y, z } = p;
  // Lower face: length and width.
  if (p.y < 1.69) y += (p.y - 1.69) * 0.09 * f("length") * smooth(1.55, 1.6, p.y) * smooth(-0.05, 0.02, p.z);
  const jaw = smooth(1.57, 1.605, p.y) * (1 - smooth(1.63, 1.675, p.y));
  x *= 1 + 0.13 * f("jaw") * jaw * smooth(-0.045, 0, p.z) * (1 - 0.35 * smooth(0.06, 0.09, p.z));
  z += 0.0085 * f("chin") * bump(p, 0, 1.6, 0.088, 0.024);
  y -= 0.004 * f("chin") * bump(p, 0, 1.592, 0.085, 0.022);
  // Cheekbones out, hollows in underneath.
  const cheek = bump(p, 0.056, 1.678, 0.05, 0.02), hollow = bump(p, 0.052, 1.642, 0.052, 0.02);
  x += sx * (0.0052 * f("cheek") * cheek - 0.0048 * Math.max(0, f("cheek")) * hollow);
  z += 0.0024 * f("cheek") * cheek;
  // Nose: projection, bridge and wings.
  const nose = bump(p, 0, 1.668, 0.105, 0.024) * smooth(0.082, 0.096, p.z) * (1 - smooth(0.02, 0.03, ax));
  z += 0.011 * f("nose") * nose;
  y -= 0.004 * f("nose") * bump(p, 0, 1.652, 0.11, 0.015);
  x += p.x * 0.42 * f("noseWidth") * bump(p, 0.012, 1.654, 0.1, 0.014);
  // Brow ridge and eyes.
  z += 0.0048 * f("brow") * bump(p, 0.028, 1.7235, 0.088, 0.016);
  const eye = bump(p, 0.032, 1.698, 0.072, 0.019);
  y += (p.y - 1.698) * 0.24 * f("eyes") * eye + (ax - 0.032) * 0.16 * f("eyeTilt") * eye;
  x += sx * (ax - 0.032) * 0.12 * f("eyes") * eye;
  // Lips.
  const lip = bump(p, 0.008, 1.637, 0.094, 0.013);
  z += 0.0042 * f("lips") * lip;
  y += (p.y - 1.6375) * 0.5 * f("lips") * lip * front;
  // Ears lie closer or stand out; the neck grows with the build.
  const ear = smooth(0.076, 0.084, ax) * smooth(1.64, 1.66, p.y) * (1 - smooth(1.72, 1.74, p.y)) * (1 - front);
  x -= sx * (ax - 0.078) * 0.5 * f("earsIn") * ear;
  const neck = head * 0 + smooth(1.53, 1.56, p.y) * (1 - smooth(1.6, 1.64, p.y)) * (1 - smooth(0.02, 0.05, p.z));
  x *= 1 + 0.07 * f("neck") * neck;
  return p.set(x, y, z);
}

// A geometry sharing everything with the source except bent positions and
// normals. `aBind` keeps the unbent position, so painted features (hairline,
// lips, stubble) stay on the anatomy they belong to.
export function shapedGeometry(source, face) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, a);
  if (source.index) g.setIndex(source.index);
  g.boundingSphere = source.boundingSphere;
  const from = source.attributes.position, normals = source.attributes.normal;
  const pos = new Float32Array(from.count * 3), nor = new Float32Array(from.count * 3);
  const p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3();
  const du = new THREE.Vector3(), dv = new THREE.Vector3();
  const e = 0.0008;
  for (let i = 0; i < from.count; i++) {
    p.fromBufferAttribute(from, i);
    n.fromBufferAttribute(normals, i);
    if (p.y >= FACE_TOP) {
      // Carry the tangent plane through the deformation.
      t.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize();
      b.crossVectors(n, t);
      shapeFace(du.copy(p).addScaledVector(t, e), face);
      shapeFace(dv.copy(p).addScaledVector(b, e), face);
      shapeFace(q.copy(p), face);
      n.crossVectors(du.sub(q), dv.sub(q)).normalize();
      p.copy(q);
    }
    p.toArray(pos, i * 3);
    n.toArray(nor, i * 3);
  }
  g.setAttribute("aBind", from);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return g;
}
