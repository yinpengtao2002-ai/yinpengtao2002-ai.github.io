// Hair as sculpted locks in head space (chin ~ -0.01, crown ~ 0.235, face +Z).
import { ellipsoid, mix, smax, smin, smoothstep } from "../model/sdf.mjs";

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const C = [0, 0.125, -0.012]; // middle of the skull

// A lock: quadratic curve a→b→c, `w` half width, `flat` (>1 thins it along the
// skull's normal), widest at `belly`, running out to a point.
export function lock(a, b, c, w, { flat = 1.9, belly = 0.25, tip = 0.0008, n } = {}) {
  const N = 14, pts = [], rad = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    pts.push([0, 1, 2].map((k) => u * u * a[k] + 2 * u * t * b[k] + t * t * c[k]));
    rad.push(t < belly ? w * mix(0.55, 1, smoothstep(0, belly, t)) : Math.max(tip, w * Math.pow(1 - (t - belly) / (1 - belly), 0.82)));
  }
  const mid = pts[N >> 1], out = n || norm(add(mid, C, -1));
  // Which way is thin: away from the skull, or for upright blades across their bend.
  const T = norm(add(c, a, -1)), perp = (v) => add(v, T, -dot(v, T));
  const bend = perp(add(b, [0, 1, 2].map((k) => (a[k] + c[k]) / 2), -1)), o = perp(out);
  const normal = norm(add(o, bend, Math.hypot(...bend) > 1e-4 ? 0.6 * (1 - Math.hypot(...o)) * Math.sign(dot(o, bend) || 1) / Math.hypot(...bend) : 0));
  const R = Math.max(...pts.map((p) => Math.hypot(...add(p, mid, -1)))) + w * 1.2;
  return { pts, rad, normal, mid, R, flat };
}
function lockSdf(L, p) {
  const mx = p[0] - L.mid[0], my = p[1] - L.mid[1], mz = p[2] - L.mid[2], far = Math.sqrt(mx * mx + my * my + mz * mz) - L.R;
  if (far > 0.012) return far;
  if (!L.seg) L.seg = L.pts.slice(1).map((b, i) => { const a = L.pts[i], ab = add(b, a, -1), l = Math.hypot(...ab) || 1, T = ab.map((x) => x / l); return [...a, ...T, ...norm(add(L.normal, T, -dot(L.normal, T))), l, L.rad[i], L.rad[i + 1]]; });
  let best = 1;
  const f2 = L.flat * L.flat;
  for (const s of L.seg) {
    let x = p[0] - s[0], y = p[1] - s[1], z = p[2] - s[2], t = x * s[3] + y * s[4] + z * s[5];
    t = t < 0 ? 0 : t > s[9] ? s[9] : t;
    x -= t * s[3]; y -= t * s[4]; z -= t * s[5];
    const n = x * s[6] + y * s[7] + z * s[8], l2 = x * x + y * y + z * z, k = Math.sqrt(Math.max(0, l2 - n * n) + n * n * f2), r = s[10] + ((s[11] - s[10]) * t) / s[9];
    const d = k < 1e-6 ? -r / L.flat : Math.sqrt(l2) * (1 - r / k);
    if (d < best) best = d;
  }
  return best;
}
export function build(locks, cap, { k = 0.004, capK = 0.008, band } = {}) {
  return {
    sdf(p) {
      let d = 1;
      for (const L of locks) { const v = lockSdf(L, p); if (v < d + 0.02) d = smin(d, v, k); }
      return smin(d, cap(p), capK);
    },
    // 0 at the roots, 1 at the tips: for two-tone hair.
    tone(p) {
      let best = 1e9, t = 0;
      for (const L of locks) for (let i = 0; i < L.pts.length; i++) { const d = Math.hypot(...add(p, L.pts[i], -1)) - L.rad[i]; if (d < best) { best = d; t = i / (L.pts.length - 1); } }
      return t;
    },
    band,
  };
}
// A close cap over the skull above a hairline.
export const capOver = (face, out, hairline) => (p) => smax(face(p) - out(p), (hairline(p) - p[1]) * 0.5, 0.004);
// The same with a full, round crown on top.
const crownOver = (face, out, hairline, grow = 0) => (p) => smax(smin(face(p) - out(p), ellipsoid(p, [0, 0.125, -0.002], [0.104 + grow, 0.115 + grow, 0.107 + grow]), 0.02), (hairline(p) - p[1]) * 0.5, 0.005);
const mirror = (l) => l.flatMap(([a, b, c, w, o]) => [[a, b, c, w, o], [[-a[0], a[1], a[2]], [-b[0], b[1], b[2]], [-c[0], c[1], c[2]], w, o]]);
const make = (list) => list.map(([a, b, c, w, o]) => lock(a, b, c, w, o));

export const HAIR = {
  // One big ice-cream swirl of a fringe.
  wave({ face }) {
    const hairline = (p) => mix(mix(0.03, 0.09, smoothstep(-0.065, 0.02, p[2])), 0.135, smoothstep(0.03, 0.06, p[2]));
    const cap = capOver(face, () => 0.013, hairline), F = { flat: 1.35, belly: 0.4, tip: 0.004 };
    return build(make([
      [[-0.05, 0.175, 0.06], [0.0, 0.25, 0.125], [0.086, 0.142, 0.085], 0.037, F], [[-0.03, 0.2, 0.03], [0.02, 0.292, 0.086], [0.1, 0.206, 0.036], 0.04, F], [[-0.03, 0.2, -0.01], [-0.005, 0.3, 0.02], [0.07, 0.268, -0.034], 0.042, F],
      [[-0.056, 0.17, 0.05], [-0.1, 0.17, 0.09], [-0.1, 0.098, 0.06], 0.026, F], [[-0.05, 0.19, 0.0], [-0.105, 0.226, 0.01], [-0.124, 0.17, -0.026], 0.034, F],
      [[0.076, 0.15, 0.01], [0.114, 0.13, 0.012], [0.106, 0.066, 0.006], 0.026, F], [[-0.08, 0.14, -0.01], [-0.115, 0.12, -0.005], [-0.107, 0.06, -0.012], 0.026, F],
      [[0.02, 0.19, -0.02], [0.05, 0.262, -0.08], [0.1, 0.186, -0.13], 0.044, F], [[-0.025, 0.19, -0.02], [-0.06, 0.258, -0.08], [-0.104, 0.172, -0.13], 0.044, F],
      [[0.0, 0.18, -0.05], [0.0, 0.22, -0.145], [0.012, 0.106, -0.158], 0.046, F], [[0.05, 0.14, -0.05], [0.1, 0.15, -0.11], [0.074, 0.05, -0.132], 0.04, F], [[-0.05, 0.14, -0.05], [-0.1, 0.15, -0.11], [-0.07, 0.046, -0.134], 0.04, F],
      [[0.0, 0.11, -0.07], [0.0, 0.1, -0.134], [0.004, 0.018, -0.118], 0.04, F],
    ]), cap, { k: 0.008, capK: 0.012 });
  },
  // A cushion of curls over a sweatband.
  curls({ face }) {
    const hairline = (p) => mix(mix(0.045, 0.1, smoothstep(-0.065, 0.02, p[2])), 0.142, smoothstep(0.03, 0.06, p[2]));
    const balls = [];
    for (let i = 0; i < 46; i++) { const y = 1 - (i + 0.5) / 46, r = Math.sqrt(1 - y * y * 0.9), f = i * 2.39996; balls.push([Math.cos(f) * r * 0.079, 0.178 + y * 0.07, Math.sin(f) * r * 0.079 - 0.004]); }
    const top = (p) => { let d = ellipsoid(p, [0, 0.175, -0.004], [0.088, 0.075, 0.088]); for (const c of balls) d = smin(d, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - 0.0215, 0.005); return smax(d, 0.15 - p[1], 0.01); };
    const cap = (p) => smin(capOver(face, () => 0.0075, hairline)(p), top(p), 0.008);
    return build([], cap, { band: (p) => smax(Math.abs(face(p) - 0.0125) - 0.0055, Math.abs(p[1] - 0.139 - 0.05 * (p[2] - 0.09)) - 0.0125, 0.006) });
  },
  // Clipped close all over.
  crop({ face }) {
    const hairline = (p) => mix(mix(0.03, 0.092, smoothstep(-0.065, 0.02, p[2])), 0.142, smoothstep(0.03, 0.06, p[2]));
    // Chunky tufts, growing out from a whorl at the back of the crown.
    const tilt = -0.42, l = [];
    const on = (th, ph, r) => {
      const x = Math.sin(th) * Math.sin(ph), y = Math.cos(th), z = Math.sin(th) * Math.cos(ph);
      return [x * r, 0.125 + (y * Math.cos(tilt) - z * Math.sin(tilt)) * r * 1.06, -0.004 + (y * Math.sin(tilt) + z * Math.cos(tilt)) * r];
    };
    [[0.12, 3], [0.5, 7], [0.92, 11], [1.34, 13], [1.74, 13]].forEach(([th, n], ring) => {
      for (let i = 0; i < n; i++) {
        const ph = ((i + (ring % 2) * 0.5) / n) * Math.PI * 2, swirl = 0.22;
        const tip = on(th + 0.44, ph + swirl, 0.113);
        if (tip[1] < hairline(tip) - 0.012) continue;
        l.push([on(th - 0.14, ph, 0.1), on(th + 0.2, ph + swirl * 0.4, 0.133), tip, 0.027, { flat: 1.3, belly: 0.45, tip: 0.006 }]);
      }
    });
    return build(make(l), crownOver(face, () => 0.009, hairline), { k: 0.003, capK: 0.006 });
  },
  // Shaved sides, one thick scalloped crest from brow to nape.
  hawk({ face }) {
    const hairline = (p) => mix(mix(0.04, 0.1, smoothstep(-0.065, 0.02, p[2])), 0.15, smoothstep(0.03, 0.06, p[2]));
    const cap = capOver(face, () => 0.0045, hairline);
    const crest = (p) => {
      const y = p[1] - 0.12, r = Math.hypot(y, p[2]), a = Math.atan2(-p[2], y); // 0 at the crown, + to the nape
      const h = 0.078 * smoothstep(-1.12, -0.5, a) * smoothstep(2.35, 1.0, a) * (1 + 0.13 * Math.cos((a + 0.1) * 9));
      const u = Math.min(1, Math.max(0, (r - 0.1) / Math.max(0.02, h)));
      return smax(r - 0.098 - h, Math.abs(p[0]) - mix(0.036, 0.019, u), 0.016) * 0.8;
    };
    return build([], (p) => smin(cap(p), smax(smax(crest(p), 0.075 - Math.hypot(p[1] - 0.12, p[2]), 0.01), (-0.72 - Math.atan2(-p[2], p[1] - 0.12)) * 0.1, 0.012), 0.012));
  },
  // A long bob parted in the middle, held by a band.
  mane({ face }) {
    const hairline = (p) => mix(mix(0.02, 0.09, smoothstep(-0.065, 0.02, p[2])), 0.158, smoothstep(0.03, 0.06, p[2]));
    const cap = capOver(face, () => 0.014, hairline), F = { flat: 1.4, belly: 0.55, tip: 0.012 };
    return build(make(mirror([
      [[0.004, 0.226, 0.03], [0.07, 0.258, 0.06], [0.108, 0.14, 0.03], 0.036, F], [[0.06, 0.19, -0.01], [0.126, 0.18, -0.01], [0.118, 0.02, -0.012], 0.036, F],
      [[0.04, 0.2, -0.03], [0.11, 0.2, -0.07], [0.106, 0.0, -0.07], 0.044, F], [[0.02, 0.19, -0.05], [0.05, 0.21, -0.13], [0.052, -0.014, -0.118], 0.046, F],
      [[0.0, 0.225, 0.02], [0.04, 0.262, -0.03], [0.05, 0.18, -0.12], 0.044, F],
    ])), cap, { k: 0.008, capK: 0.012, band: (p) => smax(Math.abs(face(p) - 0.02) - 0.0065, Math.abs(p[1] - 0.146 - 0.05 * (p[2] - 0.09)) - 0.0115, 0.006) });
  },
  // Pulled back tight into a round knot.
  bun({ face }) {
    const hairline = (p) => mix(mix(0.03, 0.095, smoothstep(-0.065, 0.02, p[2])), 0.148, smoothstep(0.03, 0.06, p[2]));
    const cap = crownOver(face, () => 0.0095, hairline);
    // Strands drawn up into the knot.
    const strands = (p) => 0.0045 * Math.abs(Math.sin(Math.atan2(p[0], p[2] + 0.047) * 9)) * smoothstep(0.03, 0.07, Math.hypot(p[0], p[2] + 0.047));
    const knot = (p) => smin(cap(p) + strands(p), Math.min(ellipsoid(p, [0, 0.274, -0.05], [0.052, 0.046, 0.052]), ellipsoid(p, [0, 0.236, -0.044], [0.034, 0.02, 0.034])), 0.006);
    return build([], knot);
  },
  // Combed straight back in broad strands.
  slick({ face }) {
    const hairline = (p) => mix(mix(0.03, 0.095, smoothstep(-0.065, 0.02, p[2])), 0.15, smoothstep(0.03, 0.06, p[2]));
    const cap = capOver(face, () => 0.01, hairline), F = { flat: 1.4, belly: 0.4, tip: 0.012 }, l = [];
    for (let i = -2; i <= 2; i++) { const x = i * 0.033, d = 0.012 * i * i * 0.5; l.push([[x, 0.176 - d * 0.6, 0.075 - d], [x * 1.25, 0.27 - d * 2.2, 0.04], [x * 1.2, 0.2 - d * 1.6, -0.1], 0.031, F]); }
    for (let i = -1; i <= 1; i++) l.push([[i * 0.05, 0.2, -0.05], [i * 0.07, 0.19, -0.135], [i * 0.05, 0.05, -0.125], 0.04, F]);
    return build(make(l), cap, { k: 0.006, capK: 0.01 });
  },
  // Short thick spikes, thrown forward and up.
  spikes({ face }) {
    const hairline = (p) => mix(mix(0.03, 0.09, smoothstep(-0.065, 0.02, p[2])), 0.146, smoothstep(0.03, 0.06, p[2]));
    const cap = capOver(face, () => 0.012, hairline), F = { flat: 1.15, belly: 0.3, tip: 0.005 }, l = [];
    for (const [n, tilt, r, off] of [[1, 0, 0.074, 0], [6, 0.62, 0.07, 0.3], [9, 1.12, 0.056, 0]]) for (let i = 0; i < n; i++) {
      const f = off + (i / n) * Math.PI * 2, d = [Math.sin(tilt) * Math.sin(f), Math.cos(tilt), Math.sin(tilt) * Math.cos(f)];
      if (d[2] > 0.8 && d[1] < 0.5) continue;
      const a = [d[0] * 0.05, 0.13 + d[1] * 0.05, d[2] * 0.05 - 0.004], b = add(a, d, 0.05 + r * 0.35), c = add(a, norm(add(d, [0.12, 0.3, 0.25])), 0.05 + r);
      l.push([a, b, c, 0.038, F]);
    }
    return build(make(l), cap, { k: 0.008, capK: 0.012 });
  },
};
