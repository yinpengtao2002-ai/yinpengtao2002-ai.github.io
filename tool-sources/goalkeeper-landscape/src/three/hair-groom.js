import * as THREE from "three";
import { shapeFace } from "./athlete-face.js";

// Hair grown strand by strand on the character's skull: thin ribbons combed
// along flow lines, gathered into locks, lit along their length. Works in the
// T-pose bind space of the head; the result hangs rigidly on the head bone.

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------------------
// The skull as distance from a point inside it, sampled by direction.

const CENTRE = new THREE.Vector3(0, 1.712, -0.012);
const COLS = 160, ROWS = 96;

export function createSkull(geometry) {
  const P = geometry.attributes.position, I = geometry.index;
  const tris = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < I.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(P, I.getX(i + k)).sub(CENTRE));
    if (Math.max(a.y, b.y, c.y) < -0.17) continue;
    const m = a.clone().add(b).add(c).divideScalar(3).normalize();
    const cos = Math.min(m.dot(a) / a.length(), m.dot(b) / b.length(), m.dot(c) / c.length());
    tris.push({ a: a.clone(), e1: b.clone().sub(a), e2: c.clone().sub(a), m, cos: cos - 1e-4 });
  }
  const radius = new Float32Array(COLS * ROWS);
  const d = new THREE.Vector3(), h = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Vector3();
  for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
    direction((k / COLS) * Math.PI * 2, (r / (ROWS - 1)) * Math.PI, d);
    let far = 0;
    for (const t of tris) {
      if (d.dot(t.m) < t.cos) continue;
      h.crossVectors(d, t.e2);
      const det = t.e1.dot(h);
      if (Math.abs(det) < 1e-12) continue;
      s.copy(t.a).negate();
      const u = s.dot(h) / det;
      if (u < -1e-3 || u > 1.001) continue;
      q.crossVectors(s, t.e1);
      const v = d.dot(q) / det;
      if (v < -1e-3 || u + v > 1.001) continue;
      const l = t.e2.dot(q) / det;
      if (l > far && l < 0.2) far = l;
    }
    radius[r * COLS + k] = far || 0.09;
  }
  // Long hair passes over the ears as over a smooth temple.
  for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
    direction((k / COLS) * Math.PI * 2, (r / (ROWS - 1)) * Math.PI, d);
    if (d.y < 0.35 && d.y > -0.75 && Math.abs(d.x) > 0.6 && d.z < 0.35) radius[r * COLS + k] = Math.min(radius[r * COLS + k], 0.0765 / Math.max(0.6, Math.abs(d.x)));
  }
  const at = (dir) => {
    const phi = Math.acos(Math.max(-1, Math.min(1, dir.y))) / Math.PI * (ROWS - 1);
    let th = (Math.atan2(dir.x, dir.z) / (Math.PI * 2)) * COLS;
    if (th < 0) th += COLS;
    const r0 = Math.min(ROWS - 2, Math.floor(phi)), k0 = Math.floor(th) % COLS, k1 = (k0 + 1) % COLS;
    const fr = phi - r0, fk = th - Math.floor(th);
    return mix(mix(radius[r0 * COLS + k0], radius[r0 * COLS + k1], fk), mix(radius[(r0 + 1) * COLS + k0], radius[(r0 + 1) * COLS + k1], fk), fr);
  };
  const dir = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), g1 = new THREE.Vector3(), g2 = new THREE.Vector3();
  return {
    // Puts p on the skin along its own direction; writes the outward normal.
    settle(p, normal) {
      dir.copy(p).sub(CENTRE).normalize();
      const r = at(dir);
      if (normal) {
        const e = 0.07;
        t1.set(0, 1, 0);
        if (Math.abs(dir.y) > 0.95) t1.set(1, 0, 0);
        t1.cross(dir).normalize();
        t2.crossVectors(dir, t1);
        const on = (axis, sign, out) => { out.copy(dir).addScaledVector(axis, e * sign).normalize(); return out.multiplyScalar(at(out)); };
        g1.copy(on(t1, 1, g1)).sub(on(t1, -1, q));
        g2.copy(on(t2, 1, g2)).sub(on(t2, -1, q));
        normal.crossVectors(g1, g2).normalize();
        if (normal.dot(dir) < 0) normal.negate();
      }
      return p.copy(dir).multiplyScalar(r).add(CENTRE);
    },
    clearance(p) {
      dir.copy(p).sub(CENTRE);
      const l = dir.length();
      return l - at(dir.divideScalar(l || 1));
    },
  };
}
function direction(theta, phi, out) {
  return out.set(Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta));
}

// ---------------------------------------------------------------------------
// Hairline: lowest height of hair at a depth z along the head. Shared with the
// skin shader (HAIRLINE_GLSL), which paints the clipped scalp underneath.

const LINE = [[-0.11, 1.63], [-0.08, 1.634], [-0.052, 1.67], [-0.044, 1.722], [-0.004, 1.722], [0.004, 1.688], [0.024, 1.688], [0.036, 1.712], [0.049, 1.742], [0.066, 1.762]];
export function hairline(ax, z) {
  if (z <= LINE[0][0]) return LINE[0][1];
  for (let i = 1; i < LINE.length; i++) {
    if (z < LINE[i][0]) return mix(LINE[i - 1][1], LINE[i][1], (z - LINE[i - 1][0]) / (LINE[i][0] - LINE[i - 1][0]));
  }
  return 1.762 + 0.004 * smooth(0.015, 0.042, ax);
}
export const HAIRLINE_GLSL = `float hairline(float ax, float z) {
  float y = ${LINE[0][1].toFixed(4)};
${LINE.slice(1).map(([z, y], i) => `  y = mix(y, ${y.toFixed(4)}, clamp((z - ${LINE[i][0].toFixed(4)}) / ${(z - LINE[i][0]).toFixed(4)}, 0.0, 1.0));`).join("\n")}
  return y + 0.004 * smoothstep(0.015, 0.042, ax) * step(0.066, z);
}`;

// ---------------------------------------------------------------------------
// Cuts. Each takes a root on the skull and says how the hair there behaves.
//   len, lift: metres; flow: direction it is combed; keep: chance it grows.

const top = (p, from = 1.735, to = 1.765) => smooth(from, to, p.y);
const CUTS = {
  // Swept-back volume with short, tapered sides.
  quiff: {
    count: 2300, clumps: 95, clump: 0.72, width: 0.0021, fade: [1.69, 1.765],
    grow(p, o) {
      const t = top(p, 1.728, 1.758), f = smooth(-0.06, 0.075, p.z);
      o.len = mix(0.007, mix(0.05, 0.082, f), t);
      o.lift = mix(0.002, mix(0.011, 0.031, f), t * smooth(0.074, 0.052, Math.abs(p.x + 0.004)));
      o.flow.set(-0.42 + p.x * 3.5, 0.05, mix(-0.5, -1, t)).addScaledVector(DOWN, 1.1 * (1 - t));
      o.arch = 0.62;
    },
  },
  // Choppy crop pushed forward over a mid fade.
  crop: {
    count: 2300, clumps: 170, clump: 0.8, width: 0.0021, fade: [1.7, 1.758],
    grow(p, o, r) {
      const t = top(p, 1.742, 1.77), f = smooth(-0.08, 0.06, p.z);
      o.len = mix(0.005, mix(0.03, 0.036, f) * (0.8 + 0.4 * r()), t);
      o.lift = mix(0.0016, 0.0105, t) * (0.8 + 0.5 * r());
      o.flow.set(p.x * 3 + (r() - 0.5) * 0.9, 0, 1).addScaledVector(DOWN, 1.2 * (1 - t));
      o.arch = 0.25;
    },
  },
  // Loose curls on top, tapered sides.
  curls: {
    count: 2600, clumps: 300, clump: 0.9, width: 0.0019, segments: 14, fade: [1.695, 1.752], curl: [0.0042, 2.4], gloss: 0.4, cap: 0.62,
    grow(p, o, r) {
      const t = top(p, 1.728, 1.758);
      o.len = mix(0.007, 0.03 + 0.012 * r(), t);
      o.lift = mix(0.002, 0.017 + 0.013 * r(), t);
      o.flow.set(p.x * 6 + (r() - 0.5) * 1.6, 0, mix(-0.6, 0.55, smooth(-0.05, 0.04, p.z)) + (r() - 0.5) * 1.2).addScaledVector(DOWN, 1 - t);
      o.arch = 0.1;
    },
  },
  // A strip of tight curls between clean-shaven sides.
  hawk: {
    count: 2400, clumps: 260, clump: 0.9, width: 0.0019, segments: 14, fade: [1.725, 1.768], curl: [0.0038, 2.6], gloss: 0.4, cap: 0.66,
    grow(p, o, r) {
      const w = smooth(0.051, 0.036, Math.abs(p.x)) * smooth(1.69, 1.73, p.y);
      o.keep = w;
      o.len = 0.034 * (0.75 + 0.5 * r());
      o.lift = (0.024 + 0.016 * r()) * w * smooth(-0.115, -0.05, p.z);
      o.flow.set((r() - 0.5) * 1.6, 0, 0.1 + (r() - 0.5) * 1.6);
      o.arch = 0;
    },
  },
  // Millimetre buzz cut.
  buzz: {
    count: 4200, clumps: 0, clump: 0, width: 0.0011, segments: 2, fade: [1.66, 1.715], gloss: 0.5,
    grow(p, o) {
      o.len = 0.0065; o.lift = 0.0032;
      o.flow.set(p.x * 2, 0, 1).addScaledVector(DOWN, 1 - top(p));
    },
  },
  // Curtains: centre-parted waves to the ears.
  waves: {
    count: 2500, clumps: 105, clump: 0.7, width: 0.0023, segments: 11, fade: [1.62, 1.66], wave: [0.0034, 1.5],
    grow(p, o, r) {
      const side = p.x >= 0.004 ? 1 : -1, off = Math.abs(p.x - 0.004), t = top(p, 1.70, 1.76);
      o.len = mix(0.045, 0.094, t) * (0.88 + 0.2 * r());
      o.lift = mix(0.008, 0.0185 + 0.006 * smooth(0.02, 0.07, p.z), t) * smooth(0, 0.012, off + 0.004);
      o.flow.set(side * 1.0, 0, mix(-0.55, 0.12, smooth(0.0, 0.07, p.z)));
      o.fall = 1.25;
      o.arch = 0.35;
    },
  },
  // Mid-length mane held off the face by a band, tucked behind the ears.
  mane: {
    count: 2600, clumps: 110, clump: 0.72, width: 0.0023, segments: 12, fade: [1.62, 1.66], wave: [0.0045, 1.7],
    grow(p, o, r) {
      const t = top(p, 1.70, 1.76), f = smooth(-0.02, 0.07, p.z);
      o.len = mix(0.055, 0.125, t) * (0.88 + 0.2 * r());
      o.lift = mix(0.007, mix(0.015, 0.02, f), t);
      o.flow.set(p.x * 7, 0, -1);
      o.fall = 1.0;
      o.arch = 0.2;
    },
  },
  // Long hair scraped back into a knot.
  bun: {
    count: 2300, clumps: 120, clump: 0.5, width: 0.0021, segments: 9, fade: [1.63, 1.66],
    grow(p, o, r) {
      // Every strand runs to the knot high on the back of the head.
      o.flow.copy(KNOT).sub(p);
      o.len = o.flow.length() * 1.04;
      o.lift = 0.0052 + 0.004 * r();
      o.arch = 0.3;
      o.aim = KNOT;
    },
  },
  // Slick undercut with length falling back.
  slick: {
    count: 2300, clumps: 120, clump: 0.66, width: 0.0021, fade: [1.715, 1.752],
    grow(p, o, r) {
      const t = top(p, 1.735, 1.758), f = smooth(-0.05, 0.07, p.z);
      o.len = mix(0.004, mix(0.06, 0.092, f), t) * (0.9 + 0.2 * r());
      o.lift = mix(0.0014, mix(0.009, 0.0165, f), t);
      o.flow.set(p.x * 5, 0, -1);
      o.arch = 0.45;
    },
  },
  braids: { rows: 9, fade: [1.62, 1.64], scalp: 0.5, gloss: 0.6 },
  // Locs, gathered on the crown and spilling over.
  locs: { locs: 130, fade: [1.695, 1.74], gloss: 0.5 },
  bald: { fade: [1.68, 1.74], scalp: 0.4 },
};
const DOWN = new THREE.Vector3(0, -1, 0);
const KNOT = new THREE.Vector3(0, 1.785, -0.086);
export const HAIR_STYLES = Object.keys(CUTS);
export const cutOf = (style) => CUTS[style] || CUTS.quiff;

// ---------------------------------------------------------------------------

class Strands {
  constructor(face) {
    this.face = face;
    this.pos = []; this.nor = []; this.tan = []; this.hair = []; this.idx = [];
  }
  vertex(p, n, t, along, shade, occlusion) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.tan.push(t.x, t.y, t.z);
    this.hair.push(along, shade, occlusion);
    return this.pos.length / 3 - 1;
  }
  // A flat, tapering ribbon that lies along the given normals.
  ribbon(points, normals, width, shade, occlusion, roll = 0) {
    const pts = points.map((p) => shapeFace(p.clone(), this.face));
    const t = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3();
    let prev = null;
    for (let i = 0; i < pts.length; i++) {
      const k = i / (pts.length - 1);
      t.copy(pts[Math.min(pts.length - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
      n.copy(normals[i]).addScaledVector(t, -normals[i].dot(t)).normalize();
      b.crossVectors(t, n);
      if (roll) { n.applyAxisAngle(t, roll); b.applyAxisAngle(t, roll); }
      const w = width * 0.5 * (0.62 + 0.38 * smooth(0, 0.25, k)) * (1 - 0.86 * smooth(0.45, 1, k));
      const o = typeof occlusion === "function" ? occlusion(k) : occlusion;
      const l = this.vertex(v.copy(pts[i]).addScaledVector(b, w), n.clone().addScaledVector(b, 0.45).normalize(), t, k, shade, o);
      const r = this.vertex(v.copy(pts[i]).addScaledVector(b, -w), n.clone().addScaledVector(b, -0.45).normalize(), t, k, shade, o);
      if (prev) this.idx.push(prev[0], prev[1], l, prev[1], r, l);
      prev = [l, r];
    }
  }
  tube(points, radii, shade, sides = 6, occlusion = 1) {
    const pts = points.map((p) => shapeFace(p.clone(), this.face));
    const t = new THREE.Vector3(), a = new THREE.Vector3(1, 0, 0), b = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3();
    let prev = null;
    for (let i = 0; i < pts.length; i++) {
      t.copy(pts[Math.min(pts.length - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
      a.addScaledVector(t, -a.dot(t));
      if (a.lengthSq() < 1e-4) a.set(0, 0, 1).addScaledVector(t, -t.z);
      a.normalize();
      b.crossVectors(t, a);
      const ring = [];
      for (let s = 0; s < sides; s++) {
        const an = (s / sides) * Math.PI * 2;
        n.copy(a).multiplyScalar(Math.cos(an)).addScaledVector(b, Math.sin(an));
        ring.push(this.vertex(v.copy(pts[i]).addScaledVector(n, radii(i / (pts.length - 1))), n, t, i / (pts.length - 1), shade, occlusion));
      }
      if (prev) for (let s = 0; s < sides; s++) {
        const s1 = (s + 1) % sides;
        this.idx.push(prev[s], prev[s1], ring[s], prev[s1], ring[s1], ring[s]);
      }
      prev = ring;
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("aAlong", new THREE.Float32BufferAttribute(this.tan, 3));
    g.setAttribute("aHair", new THREE.Float32BufferAttribute(this.hair, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// A dark lining at the depth of the inner hair, so no scalp shows through.
function lining(out, skull, cut, rnd) {
  const o = { len: 0, lift: 0, arch: 0, keep: 1, flow: new THREE.Vector3() }, W = 44, H = 26;
  const p = new THREE.Vector3(), n = new THREE.Vector3(), ids = [];
  for (let r = 0; r <= H; r++) for (let k = 0; k < W; k++) {
    direction((k / W) * Math.PI * 2, (r / H) * 2.05, p).add(CENTRE);
    skull.settle(p, n);
    const over = p.y - hairline(Math.abs(p.x), p.z);
    Object.assign(o, { keep: 1, lift: 0 });
    cut.grow(p, o, () => 0.4);
    const h = o.lift * (cut.cap ?? 0.4) * o.keep * smooth(cut.curl ? 0.001 : 0.008, cut.curl ? 0.017 : 0.034, over);
    if (over < 0.001 || h < 0.0022) { ids.push(-1); continue; }
    ids.push(out.vertex(shapeFace(p.addScaledVector(n, h), out.face), n, new THREE.Vector3(0, 0, 1), 0, 0.25 + 0.2 * rnd(), cut.curl ? 0.34 : 0.5));
  }
  for (let r = 0; r < H; r++) for (let k = 0; k < W; k++) {
    const k1 = (k + 1) % W, q = [ids[r * W + k], ids[r * W + k1], ids[(r + 1) * W + k], ids[(r + 1) * W + k1]];
    if (q[0] >= 0 && q[2] >= 0 && q[3] >= 0) out.idx.push(q[0], q[2], q[3]);
    if (q[0] >= 0 && q[3] >= 0 && q[1] >= 0) out.idx.push(q[0], q[3], q[1]);
  }
}

function growCut(out, skull, cut, rnd) {
  lining(out, skull, cut, rnd);
  const N = cut.segments || 7;
  const grow = { len: 0, lift: 0, arch: 0, keep: 1, fall: 0, aim: null, flow: new THREE.Vector3() };
  const n = new THREE.Vector3(), q = new THREE.Vector3(), step = new THREE.Vector3(), side = new THREE.Vector3();
  const make = (root, layer, phase) => {
    Object.assign(grow, { keep: 1, fall: 0, aim: null, arch: 0 });
    cut.grow(root, grow, rnd);
    if (grow.keep < 0.999 && rnd() > grow.keep) return null;
    const pts = [], nors = [];
    q.copy(root);
    const flow = grow.flow.clone().normalize(), { len, lift, arch, fall, aim } = grow;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      skull.settle(q, n);
      const h = 0.0008 + lift * layer * smooth(-0.05, 0.42, t) * (1 - arch * smooth(0.5, 1, t));
      const p = q.clone().addScaledVector(n, h);
      if (cut.curl) {
        side.crossVectors(n, flow).normalize();
        const a = phase + t * cut.curl[1] * Math.PI * 2, r = cut.curl[0] * smooth(0, 0.3, t) * Math.min(1, len / 0.03);
        p.addScaledVector(side, Math.cos(a) * r).addScaledVector(n, Math.sin(a) * r * 0.8);
      } else if (cut.wave) {
        side.crossVectors(n, flow).normalize();
        p.addScaledVector(side, Math.sin(phase + t * cut.wave[1] * Math.PI * 2) * cut.wave[0] * t);
      }
      pts.push(p);
      nors.push(n.clone());
      if (aim) step.copy(aim).sub(q); else step.copy(flow).addScaledVector(DOWN, fall * t * 1.6);
      step.addScaledVector(n, -step.dot(n));
      if (step.lengthSq() < 1e-8) break;
      q.addScaledVector(step.normalize(), len / N);
    }
    return pts.length > 2 ? { root: root.clone(), pts, nors, len } : null;
  };
  const roots = (count) => {
    const list = [];
    const p = new THREE.Vector3();
    for (let i = 0, guard = 0; i < count && guard < count * 12; guard++) {
      const y = 1 - 1.5 * rnd(), a = rnd() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - y * y));
      p.set(Math.sin(a) * r, y, Math.cos(a) * r).add(CENTRE);
      skull.settle(p, null);
      const over = p.y - hairline(Math.abs(p.x), p.z) - 0.003 * (rnd() - 0.3);
      if (over < 0 || p.y < cut.fade[0] - 0.004) continue;
      list.push(p.clone());
      i++;
    }
    return list;
  };
  const guides = roots(cut.clumps || 0).map((r) => make(r, 1, rnd() * 6.28)).filter(Boolean);
  for (const root of roots(cut.count)) {
    let guide = null, best = 1;
    for (const g of guides) { const d = g.root.distanceToSquared(root); if (d < best) { best = d; guide = g; } }
    const layer = 0.45 + 0.55 * Math.sqrt(rnd());
    const s = make(root, layer, guide ? guide.phase ??= rnd() * 6.28 : rnd() * 6.28);
    if (!s) continue;
    if (guide && guide.pts.length === s.pts.length && s.len > 0.018) {
      const flyaway = rnd() < 0.05 ? 0.3 : 1;
      for (let i = 1; i < s.pts.length; i++) {
        const t = i / (s.pts.length - 1);
        s.pts[i].lerp(guide.pts[i], cut.clump * flyaway * Math.pow(t, 0.75));
        const c = skull.clearance(s.pts[i]);
        if (c < 0.0008) s.pts[i].addScaledVector(s.nors[i], 0.0008 - c);
      }
    }
    // Clipped hair is mostly painted; only a fine nap stands out of it.
    const short = s.len < 0.012;
    if (short && cut.segments !== 2 && rnd() > smooth(cut.fade[0], cut.fade[1], root.y)) continue;
    out.ribbon(s.pts, s.nors, short && cut.segments !== 2 ? 0.0009 : cut.width * (0.8 + 0.4 * rnd()), short ? 0.4 + 0.3 * rnd() : rnd(),
      (t) => (short ? 0.9 : mix(0.32, 1, smooth(0.45, 0.95, layer)) * mix(0.55, 1, smooth(0, 0.4, t))), (rnd() - 0.5) * 0.7);
  }
}

// Three interlaced strands along a path.
function plait(out, path, normals, radius, turns, rnd) {
  const curve = new THREE.CatmullRomCurve3(path), nc = new THREE.CatmullRomCurve3(normals);
  const steps = Math.max(18, Math.round(turns * 9));
  const t = new THREE.Vector3(), n = new THREE.Vector3(), b = new THREE.Vector3();
  for (let k = 0; k < 3; k++) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, a = u * turns * Math.PI * 2 + (k * Math.PI * 2) / 3;
      curve.getTangentAt(u, t); nc.getPoint(u, n).normalize(); b.crossVectors(t, n).normalize();
      const r = radius * (1 - 0.35 * smooth(0.8, 1, u));
      pts.push(curve.getPointAt(u).addScaledVector(b, Math.sin(a) * r * 0.85).addScaledVector(n, r * (0.75 + 0.45 * Math.sin(2 * a))));
    }
    out.tube(pts, (u) => radius * 0.62 * (0.35 + 0.65 * smooth(0, 0.05, u)) * (1 - 0.6 * smooth(0.9, 1, u)), 0.3 + 0.5 * rnd(), 5, 0.95);
  }
}

function growBraids(out, skull, cut, rnd) {
  for (let r = 0; r < cut.rows; r++) {
    const u = (r / (cut.rows - 1)) * 2 - 1;
    const pts = [], nors = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, n = new THREE.Vector3();
      // From the hairline over the crown to a gather at the nape.
      const a = mix(mix(0.42, 0.12, Math.abs(u)), Math.PI * 0.86, t);
      const lat = u * mix(1.12, 0.36, smooth(0.45, 1, t)) * mix(0.62, 1, smooth(0, 0.25, t));
      const p = new THREE.Vector3(Math.sin(lat), Math.cos(lat) * Math.sin(a), Math.cos(lat) * Math.cos(a)).add(CENTRE);
      skull.settle(p, n);
      pts.push(p.addScaledVector(n, 0.0018)); nors.push(n);
    }
    const end = pts[pts.length - 1], back = new THREE.Vector3(0, 0.1, -1).normalize();
    for (let i = 1; i <= 4; i++) { pts.push(end.clone().add(new THREE.Vector3(u * 0.004 * i, -0.012 * i, -0.0035 * i))); nors.push(back.clone()); }
    plait(out, pts, nors, 0.0056, 13, rnd);
  }
}

function growLocs(out, skull, cut, rnd) {
  const knot = new THREE.Vector3(0, 1.812, -0.058);
  for (let i = 0; i < cut.locs; i++) {
    const a = i * 2.39996, k = Math.sqrt((i + 0.5) / cut.locs), n = new THREE.Vector3(), m = new THREE.Vector3();
    const p = new THREE.Vector3(Math.sin(a) * k, 1.05 - k * 0.78, Math.cos(a) * k).add(CENTRE);
    skull.settle(p, n);
    if (p.y < hairline(Math.abs(p.x), p.z) + 0.001 || p.y < 1.735) continue;
    // Pulled over the skull to a tie at the back of the crown, then falling free.
    const over = [];
    for (let j = 0; j <= 4; j++) {
      const q = p.clone().lerp(knot, (j / 4) * 0.94);
      skull.settle(q, m);
      over.push(q.addScaledVector(m, 0.0024 + (0.004 + 0.008 * rnd()) * (j / 4)));
    }
    const away = (rnd() - 0.5) * 2.6, w = rnd() * 6, len = 0.055 + 0.045 * rnd();
    const fan = new THREE.Vector3(Math.sin(away), 0, -Math.cos(away) * 0.9).normalize();
    const tie = knot.clone().add(new THREE.Vector3(0, 0.01, -0.012));
    over.push(tie, tie.clone().addScaledVector(fan, len * 0.35).add(new THREE.Vector3(0, 0.016 + 0.012 * rnd(), 0)),
      tie.clone().addScaledVector(fan, len * 0.72).add(new THREE.Vector3(0, -0.004, 0)), tie.clone().addScaledVector(fan, len * 0.86).add(new THREE.Vector3(0, -len * 0.55, 0)));
    out.tube(new THREE.CatmullRomCurve3(over).getPoints(26), (u) => 0.0043 * (1 + 0.13 * Math.sin(u * 75 + w)) * (0.75 + 0.25 * smooth(0, 0.1, u)) * (1 - 0.4 * smooth(0.9, 1, u)), rnd(), 7, 0.9);
  }
}

function growBun(out, rnd) {
  const c = KNOT.clone().add(new THREE.Vector3(0, 0.012, -0.02)), axis = new THREE.Vector3(0, 0.45, -1).normalize();
  const e1 = new THREE.Vector3(1, 0, 0), e2 = new THREE.Vector3().crossVectors(axis, e1);
  // Coils of hair wound round the knot.
  for (let i = 0; i < 300; i++) {
    const lat = (rnd() - 0.42) * 2.3, R = 0.0235 * (0.86 + 0.17 * rnd()), start = rnd() * 6.28, sweep = 1.5 + rnd() * 1.4;
    const pts = [], nors = [];
    for (let k = 0; k <= 8; k++) {
      const a = start + (sweep * k) / 8, l = lat + 0.35 * Math.sin(a * 1.5 + 1);
      const n = e1.clone().multiplyScalar(Math.cos(a) * Math.cos(l)).addScaledVector(e2, Math.sin(a) * Math.cos(l)).addScaledVector(axis, Math.sin(l));
      nors.push(n); pts.push(c.clone().addScaledVector(n, R));
    }
    out.ribbon(pts, nors, 0.0028, rnd(), 0.6 + 0.4 * rnd());
  }
}

// Brows and beard: short hairs that follow the face.
function growBrows(out, skull, brows, rnd) {
  const n = new THREE.Vector3();
  const weight = brows.weight ?? 1;
  for (const s of [-1, 1]) for (let i = 0; i < 210; i++) {
    const u = rnd(), x = mix(0.0125, 0.0585, u);
    const mid = 1.7098 + (0.0074 + 0.0024 * (brows.arch || 0)) * smooth(0, 0.7, u) ** 0.8 - 0.0078 * smooth(0.6, 1, u) ** 1.3;
    const thick = 0.0029 * weight * mix(0.85, 1, smooth(0, 0.2, u)) * (1 - 0.72 * smooth(0.55, 1, u));
    const p = new THREE.Vector3(s * x, mid + (rnd() * 2 - 1) * thick, 0.08);
    const dir = new THREE.Vector3(s * mix(0.5, 1, smooth(0, 0.25, u)), mix(0.85, -0.18, smooth(0, 0.6, u)) - (p.y - mid) * 120, 0).normalize();
    const pts = [], nors = [];
    for (let k = 0; k <= 3; k++) {
      const q = p.clone().addScaledVector(dir, (0.0085 * k) / 3);
      skull.settle(q, n);
      pts.push(q.addScaledVector(n, 0.0007 + 0.0009 * Math.sin((k / 3) * Math.PI)));
      nors.push(n.clone());
    }
    out.ribbon(pts, nors, 0.0008, rnd() * 0.6, 0.85);
  }
}

export function beardMask(ax, y, z) {
  const jaw = smooth(1.676, 1.655, y - 0.032 * smooth(0.045, 0.07, ax) * smooth(0.05, 0.012, z)) * smooth(1.582, 1.596, y) * smooth(-0.014, 0.01, z);
  const lip = Math.hypot(ax / 0.029, (y - 1.6375) / 0.0105);
  const nose = Math.hypot(ax / 0.019, (y - 1.662) / 0.0125);
  return jaw * smooth(0.95, 1.2, lip) * smooth(0.85, 1.15, nose);
}
function growBeard(out, skull, beard, rnd) {
  const n = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0, guard = 0; i < 2600 * beard.density && guard < 40000; guard++) {
    const y = mix(-0.82, -0.2, rnd()), a = (rnd() - 0.5) * 3.7, r = Math.sqrt(1 - y * y);
    p.set(Math.sin(a) * r, y, Math.cos(a) * r).add(CENTRE);
    skull.settle(p, n);
    const ax = Math.abs(p.x), m = beardMask(ax, p.y, p.z);
    if (rnd() > m) continue;
    if (beard.shape === "goatee" && (ax > 0.03 || p.z < 0.06)) continue;
    i++;
    const len = beard.length * (0.7 + 0.6 * rnd()) * (0.55 + 0.45 * smooth(0.06, 0.02, ax));
    const dir = new THREE.Vector3(p.x * 7, -1, 0.25);
    const pts = [], nors = [];
    for (let k = 0; k <= 3; k++) {
      const q = p.clone().addScaledVector(dir, 0);
      dir.addScaledVector(n, -dir.dot(n)).normalize();
      q.addScaledVector(dir, (len * k) / 3).addScaledVector(n, 0.0004 + len * 0.42 * Math.sin((k / 3) * 1.8));
      pts.push(q); nors.push(n.clone());
    }
    out.ribbon(pts, nors, 0.0008, 0.2 + 0.6 * rnd(), 0.85);
  }
}

function headband(skull, band) {
  // An elastic band across the hairline, running back over the ears.
  const g = new THREE.TorusGeometry(1, 0.1, 8, 96), pos = g.attributes.position, nor = g.attributes.normal;
  const p = new THREE.Vector3(), n = new THREE.Vector3(), ring = [];
  for (let j = 0; j <= 96; j++) {
    const a = (j / 96) * Math.PI * 2, front = smooth(-1, 1, Math.cos(a));
    p.set(Math.sin(a) * 0.09, mix(0.022, 0.05, front), Math.cos(a) * 0.09).add(CENTRE);
    skull.settle(p, n);
    n.y *= 0.4;
    ring.push([p.clone(), n.clone().normalize()]);
  }
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 96; j++) {
    const k = i * 97 + j, c = (i / 8) * Math.PI * 2, [q, m] = ring[j];
    const round = Math.sign(Math.cos(c)) * Math.sqrt(Math.abs(Math.cos(c)));
    p.copy(q).addScaledVector(m, (band.over || 0.004) + 0.0016 * round);
    p.y += Math.sin(c) * band.width * 0.5;
    pos.setXYZ(k, p.x, p.y, p.z);
    n.copy(m).multiplyScalar(Math.cos(c)).setY(m.y * Math.cos(c) + Math.sin(c) * 0.7).normalize();
    nor.setXYZ(k, n.x, n.y, n.z);
  }
  g.computeBoundingSphere();
  return g;
}

// -> { hair, brows, band }: geometries in the head's bind space.
export function groom(skull, { style = "quiff", face = {}, beard = null, brows = {}, band = null, seed = 7, thin = 1 } = {}) {
  const rnd = random(seed * 7919 + 13);
  const cut = cutOf(style);
  const hair = new Strands(face);
  // `thin` grows fewer but wider strands, for slow graphics.
  if (cut.grow) growCut(hair, skull, thin < 1 ? { ...cut, count: Math.round(cut.count * thin), width: cut.width / Math.sqrt(thin), segments: Math.min(cut.segments || 5, cut.curl ? 9 : 5) } : cut, rnd);
  if (style === "bun") growBun(hair, rnd);
  if (cut.rows) growBraids(hair, skull, cut, rnd);
  if (cut.locs) growLocs(hair, skull, cut, rnd);
  const facial = new Strands(face);
  growBrows(facial, skull, brows, rnd);
  if (beard?.length) growBeard(facial, skull, thin < 1 ? { ...beard, density: beard.density * thin } : beard, rnd);
  return { hair: hair.idx.length ? hair.geometry() : null, facial: facial.geometry(), band: band ? headband(skull, band) : null };
}

// ---------------------------------------------------------------------------
// Light runs along a hair, not across it: two shifted highlights per lamp.

export function createHairMaterial(uniforms, { facial = false } = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
  material.name = facial ? "facial-hair" : "head-hair";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aAlong; attribute vec3 aHair;\nvarying vec3 vAlong; varying vec3 vHair;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHair = aHair; vAlong = normalMatrix * aAlong;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uHair, uHairTip; uniform float uGloss;\nvarying vec3 vAlong; varying vec3 vHair;")
      // Both faces of a ribbon show the outward normal of the head.
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal *= faceDirection;\nnonPerturbedNormal = normal;")
      .replace("#include <color_fragment>", `#include <color_fragment>
  diffuseColor.rgb = mix(uHair, ${facial ? "uHair" : "uHairTip"}, smoothstep(0.35, 1.0, vHair.x)) * mix(0.68, 1.28, vHair.y) * vHair.z;`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 T = normalize(vAlong), V = normalize(vViewPosition);
    vec3 glint = vec3(0.0);
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      vec3 L = directionalLights[i].direction, H = normalize(L + V);
      float facing = clamp(dot(normal, L) * 0.8 + 0.35, 0.0, 1.0);
      float a = dot(normalize(T + normal * (0.1 + 0.12 * vHair.y)), H), b = dot(normalize(T - normal * 0.12), H);
      glint += directionalLights[i].color * facing * (0.05 * pow(max(0.0, 1.0 - a * a), 48.0) + diffuseColor.rgb * 0.5 * pow(max(0.0, 1.0 - b * b), 14.0));
    }
    reflectedLight.directSpecular = reflectedLight.directSpecular * 0.25 + glint * uGloss * vHair.z * vHair.z;
  }
  #endif`)
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= vHair.z;");
  };
  material.customProgramCacheKey = () => material.name;
  return material;
}
