#!/usr/bin/env node
// Designs the kit, boots, gloves and hair of the two footballers and fits
// them to the base character's real anatomy.
//
//   node scripts/build-athletes.mjs [player|keeper] [voxel]  -> public/assets/athletes/*.mesh
//
// The body is turned into a distance field; blurring that field gives cloth
// that spans the hollows of the torso instead of shrink-wrapping it. Every
// garment, boot, glove and lock of hair is a layer of one field, meshed
// together, skinned with the body's own weights, and the skin it covers is
// cut away, so cloth and skin can never intersect.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clamp, ellipsoid, mix, noise3, roundBox, roundCone, smax, smin, smoothstep } from "./model/sdf.mjs";
import { decimate, gradient, polygonize, relaxAndProject, vertexNeighbours } from "./model/mesh.mjs";
import { Grid, loadBody } from "./model/body.mjs";

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "../public/assets/athletes");
export const REGION = {
  skin: 0, shirt: 1, trim: 2, shorts: 3, sock: 4, boot: 5, sole: 6, hair: 7, stud: 8, collar: 9,
  glovePalm: 10, gloveBack: 11, gloveStrap: 12, sockCuff: 13, bootKnit: 14, gloveFoam: 15,
};

const t00 = Date.now();
const log = (m) => console.log(`${((Date.now() - t00) / 1000).toFixed(1).padStart(6)} s  ${m}`);
const body = loadBody(ASSETS);
const coarse = new Grid(body.sdf, [0, -0.03, -0.21], [0.74, 1.74, 0.18], 0.007);
log("body field");
const headG = new Grid(body.sdf, [0, 1.5, -0.16], [0.14, 1.88, 0.16], 0.004);
const handG = new Grid(body.sdf, [0.6, 1.34, -0.16], [0.95, 1.52, 0.07], 0.0032);
log("head and hand fields");
const cm = (a, b, c) => [a / 100, b / 100, c / 100];
const torsoCloth = coarse.blur(cm(1.3, 3.6, 1.3));
const armCloth = coarse.blur(cm(3, 1, 1));
const hipCloth = coarse.blur(cm(1.2, 3, 1.4));
const tight = coarse.blur(cm(0.5, 1.2, 0.5));
log("cloth fields");
const at = (g, p) => g.at(p[0], p[1], p[2]);

const skinAt = (p) => {
  if (p[1] > 1.56) return at(headG, p);
  if (Math.abs(p[0]) > 0.64) return handG.at(Math.abs(p[0]), p[1], p[2]);
  return at(coarse, p);
};

// Superellipse tube cross-section as an approximate distance.
const oval = (a, b, ra, rb, e = 2.3) => (Math.pow(Math.pow(Math.abs(a / ra), e) + Math.pow(Math.abs(b / rb), e), 1 / e) - 1) * Math.min(ra, rb);
// Piecewise smooth table lookup.
const table = (xs, ys, x) => {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x > xs[i]) continue;
    const g = (k) => (ys[Math.min(ys.length - 1, k + 1)] - ys[Math.max(0, k - 1)]) / (xs[Math.min(xs.length - 1, k + 1)] - xs[Math.max(0, k - 1)]);
    const h = xs[i] - xs[i - 1], t = (x - xs[i - 1]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i - 1] + (t3 - 2 * t2 + t) * h * g(i - 1) + (3 * t2 - 2 * t3) * ys[i] + (t3 - t2) * h * g(i);
  }
  return ys[ys.length - 1];
};
// Cloth creases: rounded ridges with pinched valleys, along level lines of noise.
const ridge = (n) => { const r = 1 - Math.min(1, Math.abs(n) * 1.5); return r * r * (3 - 2 * r) - 0.35; };
function fan(p, cx, cy, seed, spokes, reach) {
  const s = p[0] > 0 ? 0 : 7.3, a = Math.abs(p[0]) - cx, b = p[1] - cy, r = Math.hypot(a, b);
  const fade = smoothstep(reach, reach * 0.25, r) * smoothstep(0.008, 0.045, r);
  // (Round a circle, not along the angle: that would leave a seam at half past nine.)
  return fade <= 0 ? 0 : fade * ridge(noise3((a / r) * spokes + seed, (b / r) * spokes + r * 5, r * 5 + seed * 3.1 + s + (p[2] > -0.03 ? 0 : 4.7)));
}

// ---------------------------------------------------------------------------
// Hair: tapered locks combed along flow lines over the skull.

function skullOut(x, y, z) {
  const e = 0.004, d = headG.at(x, y, z);
  const n = [headG.at(x + e, y, z) - headG.at(x - e, y, z), headG.at(x, y + e, z) - headG.at(x, y - e, z), headG.at(x, y, z + e) - headG.at(x, y, z - e)];
  if (x < 0) n[0] = -Math.abs(n[0]) * (headG.at(-x + e, y, z) > headG.at(-x - e, y, z) ? 1 : -1);
  const l = Math.hypot(...n) || 1;
  return { d, n: [n[0] / l, n[1] / l, n[2] / l] };
}
const onSkull = (x, z) => {
  let lo = 1.66, hi = 1.87;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (headG.at(x, m, z) > 0) hi = m; else lo = m; }
  return [x, lo, z];
};

// Height of the hair above the skull: the silhouette of the cut.
const CUTS = {
  // Side-parted quiff: tall at the front, flowing back and across.
  quiff(x, z) {
    const front = smoothstep(-0.05, 0.066, z);
    const u = (x + 0.004) / 0.069, part = smoothstep(0.063, 0.04, x);
    return mix(0.013, 0.034, front) * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 3.2)) * part * smoothstep(-0.112, -0.075, z);
  },
  // Combed-back undercut: sleek, a little lift at the hairline.
  slick(x, z) {
    const front = smoothstep(-0.04, 0.07, z);
    return mix(0.01, 0.018, front) * Math.sqrt(Math.max(0, 1 - Math.abs(x / 0.071) ** 3)) * smoothstep(-0.115, -0.08, z);
  },
};

function comb(style) {
  const height = CUTS[style], quiff = style === "quiff", locks = [];
  const rnd = (i, k) => noise3(i * 12.9 + 3.3, k * 7.7 + 1.1, i * 0.37 + k);
  let id = 0;
  const lock = (root, flow, len, r0, curl) => {
    const i = id++, N = 10, pts = [], rad = [];
    if (height(root[0], root[2]) < 0.006 || root[1] < 1.764) return;
    let q = root.slice();
    const dir = flow.map((v, k) => v + rnd(i, k) * 0.2), lift = 0.0035 + 0.004 * Math.max(0, rnd(i, 5));
    for (let s = 0; s <= N; s++) {
      const t = s / N, { d, n } = skullOut(q[0], q[1], q[2]);
      // Ride on the surface of the cut; tips lift away a touch.
      const h = height(q[0], q[2]) * 0.86 * smoothstep(-0.05, 0.22, t) + lift * t * t + 0.0005;
      if (s > 1 && (height(q[0], q[2]) < 0.006 || q[1] < (q[2] > 0 ? 1.764 : 1.735))) break;
      pts.push([q[0] + n[0] * (h - d), q[1] + n[1] * (h - d), q[2] + n[2] * (h - d)]);
      const dn = dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2];
      const tan = [dir[0] - n[0] * dn + curl * t, dir[1] - n[1] * dn, dir[2] - n[2] * dn];
      const l = Math.hypot(...tan) || 1, st = len / N;
      q = [0, 1, 2].map((k) => q[k] + (tan[k] / l) * st - n[k] * d);
    }
    if (pts.length < 3) return;
    for (let s = 0; s < pts.length; s++) rad.push(Math.max(0.0006, r0 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(0.1 + (s / (pts.length - 1)) * 0.9, 0.62))), 0.75)));
    const c = pts[pts.length >> 1];
    locks.push({ pts, rad, c, R: Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))) + r0 * 1.2 });
  };
  const rows = 12, cols = 15;
  for (let row = 0; row < rows; row++) {
    const v = row / (rows - 1), front = smoothstep(0.6, 0, v);
    for (let c = 0; c < cols; c++) {
      const k = row * 40 + c, u = (c + (row % 2) * 0.5) / (cols - 0.5);
      const x = quiff ? mix(0.05, -0.062, u) : mix(0.055, -0.055, u);
      const z = mix(0.082, -0.07, v) - Math.abs(x) * 0.42 * front + rnd(k, 8) * 0.005;
      const flow = quiff ? [-0.3 - 0.25 * u, 0, -1] : [x * 2.4, 0, -1];
      lock(onSkull(x + rnd(k, 9) * 0.002, z), flow, mix(0.055, 0.082, front), quiff ? 0.0056 : 0.0046, quiff ? -0.35 : 0);
    }
  }
  return {
    height,
    locks(p) {
      let d = 1;
      for (const L of locks) {
        const b = Math.hypot(p[0] - L.c[0], p[1] - L.c[1], p[2] - L.c[2]) - L.R;
        if (b > d + 0.002) continue;
        let e = 1;
        for (let i = 1; i < L.pts.length; i++) e = Math.min(e, roundCone(p, L.pts[i - 1], L.pts[i], L.rad[i - 1], L.rad[i]));
        d = smin(d, e, 0.0016);
      }
      return d;
    },
  };
}

// ---------------------------------------------------------------------------
// The layers of one character.

function design(keeper) {
  const hemZ = (p) => (keeper ? 0.935 : 0.93) - 0.014 * smoothstep(0.02, -0.1, p[2]);
  const sleeveEnd = keeper ? 0.655 : 0.372;
  const cut = comb(keeper ? "slick" : "quiff");

  // Height of the neckline around the neck: scooped at the front for the
  // player, a snug high collar for the keeper. Shoulders lie below it.
  const neckline = (p) => {
    const ax = Math.abs(p[0]), front = smoothstep(-0.035, 0.05, p[2]), shoulder = 0.07 * smoothstep(0.08, 0.115, ax);
    return keeper
      ? mix(1.578, 1.553, front) + shoulder
      : mix(1.556, 1.506, front * smoothstep(0.085, 0.02, ax)) - 0.004 * front + shoulder;
  };
  // Distance below the collar edge along the cloth: the upper chest lies
  // nearly flat, so a little height there is a lot of cloth.
  const collar = (p) => (neckline(p) - p[1]) / mix(1, keeper ? 0.7 : 0.4, smoothstep(0.0, 0.05, p[2]) * smoothstep(0.1, 0.045, Math.abs(p[0])));

  function shirt(p) {
    const ax = Math.abs(p[0]);
    if (p[1] < 0.89 || p[1] > 1.72 || ax > sleeveEnd + 0.03) return 1;
    if (ax > 0.24 && p[1] < 1.3) return 1;
    const y = p[1];
    // Torso: spans chest to hip and hangs straight from there.
    const rx = table([0.9, 1.0, 1.12, 1.2, 1.3, 1.4], [0.181, 0.172, 0.156, 0.15, 0.166, 0.17], y);
    const zf = table([0.9, 1.0, 1.12, 1.22, 1.34, 1.42], [0.106, 0.112, 0.117, 0.12, 0.122, 0.1], y);
    const zb = table([0.9, 0.98, 1.08, 1.18, 1.3, 1.42], [-0.166, -0.162, -0.14, -0.127, -0.146, -0.15], y);
    const hull = oval(p[0], p[2] - (zf + zb) / 2, rx, (zf - zb) / 2, 2.35);
    const nape = smoothstep(1.45, 1.52, y);
    let torso = smin(mix(at(torsoCloth, p) - 0.0075, at(tight, p) - 0.0062, nape), hull + 0.07 * smoothstep(1.14, 1.38, y) + 0.4 * smoothstep(1.33, 1.5, y), 0.04);
    // Sleeves: a set-in tube that stands a little off the biceps.
    const arm = at(armCloth, p) - (keeper ? mix(0.0085, 0.005, smoothstep(0.5, 0.65, ax)) : mix(0.008, 0.0125, smoothstep(0.22, sleeveEnd, ax)));
    const w = smoothstep(0.16, 0.235, ax) * smoothstep(1.3, 1.36, y);
    let d = mix(torso, arm, w);
    // Always clear of the skin.
    d = Math.min(d, at(tight, p) - 0.0055);
    // Creases: drag lines from the armpits, compression at the waist, sleeve folds.
    let f = 0;
    f += 0.0062 * fan(p, 0.172, 1.375, 1.7, 2.6, 0.17) * (1 - w);
    const side = smoothstep(0.02, 0.15, ax);
    f += 0.0046 * ridge(noise3(p[0] * 7 + 2, (y + 0.45 * ax * (p[0] > 0 ? 1 : 0.6)) * 21, p[2] * 6)) * smoothstep(1.24, 1.12, y) * smoothstep(0.93, 0.99, y) * mix(0.45, 1, side);
    f += 0.0035 * ridge(noise3(p[0] * 17, y * 4.2 + 9, p[2] * 13)) * smoothstep(1.1, 0.95, y);
    f += 0.0012 * ridge(noise3(p[0] * 10 + 4, y * 12, p[2] * 8 + 3)) * smoothstep(1.2, 1.32, y) * smoothstep(1.46, 1.38, y) * (1 - w) * (p[2] < 0 ? 1 : 0.35);
    if (w > 0) {
      const th = Math.atan2(y - 1.44, p[2] + 0.07);
      const bunch = keeper ? Math.max(smoothstep(0.1, 0.0, Math.abs(ax - 0.46)), smoothstep(0.58, 0.64, ax), 0.35) : 1;
      f += (keeper ? 0.0032 : 0.0036) * w * bunch * ridge(noise3(ax * (keeper ? 34 : 22) + 0.8 * Math.sin(th + 1) + (p[0] > 0 ? 0 : 5), Math.cos(th) * 1.3, Math.sin(th) * 1.3));
    }
    const calm = smoothstep(0, 0.02, y - hemZ(p)) * smoothstep(0, 0.022, sleeveEnd - ax);
    d -= f * mix(0.25, 1, calm);
    // Stitched hem and ribbed cuff.
    d -= 0.0012 * (smoothstep(0.0165, 0.0145, y - hemZ(p)) + smoothstep(0.0165, 0.0145, sleeveEnd - ax) * w);
    d = smax(d, hemZ(p) - y, 0.0025);
    d = smax(d, ax - sleeveEnd, 0.0025);
    // Collar: a raised rib band below the edge.
    const c = collar(p), rib = keeper ? 0.024 : 0.0145;
    d -= 0.0016 * smoothstep(rib + 0.001, rib - 0.001, c);
    d = smax(d, p[1] - neckline(p), 0.0025);
    // The head field starts where the chin does; cloth stays off it.
    return smax(d, y - mix(1.59, 1.556, smoothstep(-0.03, 0.03, p[2])), 0.002);
  }

  const shortsHem = (p) => 0.662 + 0.004 * Math.sin(p[2] * 30);
  function shorts(p) {
    const ax = Math.abs(p[0]), y = p[1];
    if (y > 1.06 || y < 0.63 || ax > 0.26) return 1;
    const h = shortsHem(p), t = smoothstep(0.92, h, y);
    // One leg: hangs from the hip, slightly A-line, level hem above the knee.
    const cx = mix(0.104, 0.114, t), rx = mix(0.084, 0.0895, t), zc = mix(-0.032, -0.03, t), rz = mix(0.108, 0.1015, t);
    const leg = oval(ax - cx, p[2] - zc, rx, rz, 2.35) + 0.05 * smoothstep(0.86, 0.97, y);
    let d = smin(at(hipCloth, p) - 0.0065, leg, 0.018);
    d = Math.min(d, at(tight, p) - 0.005);
    let f = 0.0062 * fan(p, 0.012, 0.845, 3.9, 2.2, 0.2);
    f += 0.0048 * ridge(noise3(p[0] * 15, y * 4.4, p[2] * 15 + 6)) * smoothstep(0.86, 0.72, y);
    f += 0.004 * ridge(noise3(p[0] * 6, (y + 0.5 * ax) * 17, p[2] * 5 + 2)) * smoothstep(0.82, 0.9, y) * smoothstep(1.0, 0.94, y) * (p[2] > 0 ? 1 : 0.6);
    d -= f * smoothstep(-0.002, 0.03, y - h);
    d -= 0.0011 * smoothstep(0.0185, 0.0165, y - h);
    // Side vent.
    const vent = Math.max(ax < 0.15 ? 1 : 0, Math.abs(p[2] + 0.03) - 0.42 * Math.max(0, h + 0.034 - y));
    d = smax(d, -vent, 0.002);
    d = smax(d, h - y, 0.0025);
    return smax(d, y - 1.045, 0.003);
  }

  const sockTop = 0.497;
  function sock(p) {
    const y = p[1], ax = Math.abs(p[0]);
    if (y > sockTop + 0.02 || ax > 0.25) return 1;
    if (y < 0.06) return 1;
    let d = at(tight, p) - 0.0035;
    // Shin guard: a shield on the front of the shin with a readable edge.
    const g = oval(ax - 0.122, (y - 0.295) / 2.35, 0.047, 0.05, 2.6);
    if (p[2] > -0.07) d -= 0.0048 * smoothstep(0.004, -0.006, g);
    d -= 0.0016 * smoothstep(sockTop - 0.042, sockTop - 0.04, y);
    // Slight bunching above the boot.
    d -= 0.0022 * ridge(noise3(p[0] * 9, y * 48, p[2] * 9)) * smoothstep(0.2, 0.13, y);
    return smax(d, y - sockTop, 0.0025);
  }

  // Boot: lofted along its length; slim heel, arched waist, sharp toe.
  const Z = [-0.15, -0.142, -0.122, -0.09, -0.05, -0.01, 0.03, 0.068, 0.1, 0.122, 0.138, 0.145];
  const CX = [0.12, 0.12, 0.12, 0.1205, 0.1225, 0.1275, 0.132, 0.1335, 0.13, 0.125, 0.121, 0.12];
  const HW = [0.01, 0.022, 0.0335, 0.0375, 0.0375, 0.0415, 0.0485, 0.0515, 0.0465, 0.0365, 0.022, 0.007];
  const TOP = [0.058, 0.082, 0.1, 0.11, 0.112, 0.095, 0.0725, 0.055, 0.0435, 0.0355, 0.0285, 0.0225];
  const BOT = [0.026, 0.017, 0.0135, 0.0125, 0.015, 0.015, 0.0125, 0.0115, 0.0125, 0.015, 0.018, 0.0195];
  function bootShape(ax, y, z, grow = 0) {
    const zz = clamp(z, Z[0], Z[11]);
    const cx = table(Z, CX, zz), hw = table(Z, HW, zz) + grow, top = table(Z, TOP, zz), bot = table(Z, BOT, zz);
    const mid = mix(bot, top, 0.34);
    const up = y > mid;
    const dx = (ax - cx) / hw, dy = (y - mid) / (up ? top - mid : mid - bot);
    const e = up ? 1.9 : 2.5;
    const q = Math.pow(Math.pow(Math.abs(dx), up ? 2.2 : 2.5) + Math.pow(Math.abs(dy), e), 1 / (up ? 2.05 : 2.5));
    return Math.max((q - 1) * Math.min(hw, top - bot) * 0.8, Math.abs(z - zz) * 0.9 - 0.0005);
  }
  function boot(p) {
    const ax = Math.abs(p[0]), y = p[1], z = p[2];
    if (y > 0.16 || ax < 0.04 || ax > 0.22 || z > 0.18 || z < -0.18) return 1;
    let d = bootShape(ax, y, z);
    // Low knitted collar, higher at the heel.
    const ankle = at(tight, p) - 0.0065;
    const lip = 0.112 + 0.012 * smoothstep(-0.08, -0.13, z) - 0.016 * smoothstep(-0.12, -0.07, z) * smoothstep(-0.02, -0.07, z);
    d = smin(d, Math.max(ankle, y - lip), 0.012);
    d = smax(d, y - lip, 0.003);
    // Tongue and lace rows over the instep.
    const c = ax - table(Z, CX, z);
    if (z > -0.045 && z < 0.06) {
      const lane = smoothstep(-0.045, -0.03, z) * smoothstep(0.06, 0.045, z);
      d -= lane * (0.0016 * smoothstep(0.019, 0.016, Math.abs(c)) + 0.0017 * smoothstep(0.2, 0.75, Math.sin((z + 0.35 * Math.abs(c)) * 470)) * smoothstep(0.016, 0.012, Math.abs(c)));
    }
    // Strike zone ribs on the inside forefoot, moulded heel counter.
    if (z > 0.03 && y > 0.02) d -= 0.0007 * smoothstep(0.1, 0.9, Math.sin((z * 0.8 + y * 0.9) * 560)) * smoothstep(-0.006, -0.02, c) * smoothstep(0.125, 0.11, z) * smoothstep(0.03, 0.05, z);
    d -= 0.0011 * smoothstep(-0.088, -0.1, z - 0.3 * (y - 0.05)) * smoothstep(0.088, 0.074, y);
    return d;
  }
  function sole(p) {
    const ax = Math.abs(p[0]), y = p[1], z = p[2];
    if (y > 0.04 || ax < 0.04 || ax > 0.22 || z > 0.18 || z < -0.18) return 1;
    const zz = clamp(z, Z[0], Z[11]), bot = table(Z, BOT, zz);
    const mid = mix(bot, table(Z, TOP, zz), 0.34), plan = bootShape(ax, mid, z, 0.0005);
    return smax(plan, Math.abs(y - bot - 0.0035) - 0.0052, 0.0025);
  }
  const STUDS = [[0.096, 0.112, 0], [0.155, 0.1, 0], [0.087, 0.066, 0], [0.173, 0.056, 0], [0.093, 0.02, 0], [0.163, 0.01, 0], [0.101, -0.1, 1], [0.14, -0.1, 1], [0.103, -0.132, 1], [0.137, -0.132, 1]];
  function stud(p) {
    const ax = Math.abs(p[0]);
    if (p[1] > 0.03 || ax < 0.04) return 1;
    let d = 1;
    for (const [x, z, heel] of STUDS) {
      // Bladed at the front, conical at the heel.
      const q = [(ax - x) * (heel ? 1 : 0.62), p[1], p[2] - z];
      d = Math.min(d, roundCone(q, [0, 0.012, 0], [0, -0.0035, 0], 0.0062, 0.0042));
    }
    return d;
  }

  // Gloves: cut to the real hand, foam on the back, a wide strapped cuff.
  function glove(p) {
    const ax = Math.abs(p[0]);
    if (!keeper || ax < 0.6 || ax > 0.96 || p[1] < 1.33 || p[1] > 1.53) return 1;
    const g = handG.at(ax, p[1], p[2]);
    const back = smoothstep(1.447, 1.462, p[1]);
    const thumb = smoothstep(-0.01, 0.005, p[2]) * smoothstep(1.43, 1.415, p[1]);
    let d = g - mix(0.0056, 0.0062, back);
    if (ax < 0.9) {
      // Back-of-hand panel and finger spines.
      const panel = oval(ax - 0.757, p[2] + 0.06, 0.036, 0.036, 3);
      d -= 0.0035 * back * smoothstep(0.003, -0.004, panel);
      d -= 0.0022 * back * smoothstep(0.792, 0.8, ax) * smoothstep(-0.2, 0.5, Math.cos((ax - 0.8) * 250)) * (1 - thumb);
      d -= 0.001 * back * smoothstep(0.1, 0.6, Math.sin((ax + p[2] * 0.6) * 620)) * smoothstep(0.0, -0.004, panel);
    }
    const cuff = oval(p[1] - 1.449, p[2] + 0.066, mix(0.045, 0.037, smoothstep(0.635, 0.71, ax)), mix(0.05, 0.044, smoothstep(0.635, 0.71, ax)), 2.2);
    d = smin(d, Math.max(cuff, ax - 0.722), 0.012);
    // Strap.
    d -= 0.0026 * smoothstep(0.0165, 0.0145, Math.abs(ax - 0.686));
    return smax(d, 0.625 - ax, 0.003);
  }

  // Hair: the locks over a cap whose hairline recedes softly at the temples.
  const hairline = (p) => {
    const ax = Math.abs(p[0]);
    return p[2] > 0.02 ? mix(1.772, 1.785, smoothstep(0.02, 0.06, ax)) : mix(1.785, 1.762, smoothstep(0.02, -0.09, p[2]));
  };
  function hair(p) {
    const ax = Math.abs(p[0]);
    if (p[1] < 1.6 || ax > 0.13 || p[1] > 1.89) return 1;
    const g = at(headG, p);
    const { n } = skullOut(p[0], p[1], p[2]);
    // Read the cut's height at the foot of this point on the skull.
    const H = cut.height(p[0] - n[0] * g, p[2] - n[2] * g);
    const zone = hairline(p) - p[1];
    const cap = smax(g - H * 0.86 * smoothstep(-0.002, 0.02, -zone) - 0.0006, zone, 0.004);
    return smin(cap, smax(cut.locks(p), -g - 0.002, 0.002), 0.0018);
  }

  const layers = [["shirt", shirt], ["shorts", shorts], ["sock", sock], ["boot", boot], ["sole", sole], ["stud", stud], ["hair", hair]];
  if (keeper) layers.push(["glove", glove]);
  const kit = (p) => { let d = 1; for (const [, f] of layers) { const v = f(p); if (v < d) d = v; } return d; };
  // Openings close onto the body just under the real skin.
  const field = (p) => Math.min(kit(p), skinAt(p) + 0.003);

  function region(p, n) {
    let name = "skin", d = skinAt(p) + 0.003;
    for (const [l, f] of layers) { const v = f(p); if (v < d) { d = v; name = l; } }
    const ax = Math.abs(p[0]);
    if (name === "shirt") {
      if (collar(p) < (keeper ? 0.024 : 0.0145) || (keeper && p[1] > 1.525 && ax < 0.07)) return REGION.collar;
      return ax > sleeveEnd - 0.0155 ? REGION.trim : REGION.shirt;
    }
    if (name === "sock") return p[1] > sockTop - 0.041 ? REGION.sockCuff : REGION.sock;
    if (name === "boot") return p[1] > 0.094 || (Math.abs(ax - table(Z, CX, p[2])) < 0.0175 && p[2] < 0.052 && p[2] > -0.07 && n[1] > 0.2) ? REGION.bootKnit : REGION.boot;
    if (name === "glove") {
      if (ax < 0.7015) return Math.abs(ax - 0.686) < 0.0155 ? REGION.gloveStrap : REGION.gloveBack;
      if (n[1] < -0.25) return REGION.glovePalm;
      return oval(ax - 0.757, p[2] + 0.06, 0.036, 0.036, 3) < 0 || (ax > 0.796 && n[1] > 0.45) ? REGION.gloveFoam : REGION.gloveBack;
    }
    return REGION[name];
  }

  // Skin inside a garment can go, up to a margin at every opening.
  function covered(p) {
    const ax = Math.abs(p[0]), y = p[1], m = 0.02;
    if (y < 0.085 && y < 0.2) return true;
    if (y > 0.07 && y < sockTop - m && ax < 0.3) return true;
    if (ax < 0.3 && y > shortsHem(p) + 0.045 && y < 1.02) return true;
    if (y > 0.97 && ax < sleeveEnd - m && collar(p) > m) return true;
    if (keeper && ax > 0.65) return true;
    return false;
  }
  return { kit, field, region, covered, keeper };
}

// ---------------------------------------------------------------------------

function bodyWeights(p, boneCount) {
  const h = body.closest(p), w = new Float32Array(boneCount);
  for (const [e, b] of [[0, h.u], [1, h.v], [2, h.w]]) {
    const v = body.I[h.f * 3 + e] * 4;
    for (let k = 0; k < 4; k++) w[body.joints[v + k]] += body.weights[v + k] * b;
  }
  return w;
}

function occlusion(field, p, n) {
  let o = 0, k = 1;
  for (const h of [0.004, 0.009, 0.018, 0.035, 0.065]) {
    const d = field([p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h]);
    o += k * Math.max(0, h - d) / h;
    k *= 0.82;
  }
  return clamp(1 - o * 0.42, 0.12, 1);
}

function build(name, keeper, h, faces) {
  const D = design(keeper);
  let mesh = polygonize(D.field, [[-0.97, -0.014, -0.2], [0.97, 1.89, 0.2]], h, { margin: 0.012 });
  log(`${name}: ${mesh.indices.length / 3} raw faces`);
  relaxAndProject(D.field, mesh, { iterations: 2, project: 2 });
  let P = mesh.positions, I = mesh.indices;
  const centre = (A, B, f) => [0, 1, 2].map((k) => (A[B[f * 3] * 3 + k] + A[B[f * 3 + 1] * 3 + k] + A[B[f * 3 + 2] * 3 + k]) / 3);
  // Keep only the kit; the body supplies the skin.
  const reg = new Uint8Array(I.length / 3), keep = [];
  for (let f = 0; f < reg.length; f++) { const c = centre(P, I, f); reg[f] = D.region(c, gradient(D.field, c, 0.0008)); }
  const vr = new Int16Array(P.length / 3).fill(-1), locked = new Uint8Array(P.length / 3);
  for (let f = 0; f < reg.length; f++) for (let k = 0; k < 3; k++) { const v = I[f * 3 + k]; if (vr[v] < 0) vr[v] = reg[f]; else if (vr[v] !== reg[f]) locked[v] = 1; }
  const nb = vertexNeighbours(P.length / 3, I);
  for (let it = 0; it < 8; it++) for (let v = 0; v < locked.length; v++) {
    if (!locked[v]) continue;
    const s = [0, 0, 0];
    let n = 0;
    for (const u of nb[v]) if (locked[u]) { for (let k = 0; k < 3; k++) s[k] += P[u * 3 + k]; n++; }
    if (n < 2) continue;
    const q = [0, 1, 2].map((k) => mix(P[v * 3 + k], s[k] / n, 0.5));
    const d = D.field(q), g = gradient(D.field, q);
    for (let k = 0; k < 3; k++) P[v * 3 + k] = q[k] - g[k] * clamp(d, -0.002, 0.002);
  }
  log(`${name}: regions`);
  for (let f = 0; f < reg.length; f++) if (reg[f] !== REGION.skin) keep.push(f);
  // Seam vertices stay put while the mesh is simplified around them.
  const sub = { positions: P, indices: Uint32Array.from(keep.flatMap((f) => [I[f * 3], I[f * 3 + 1], I[f * 3 + 2]])) };
  mesh = decimate(sub, faces, { locked });
  P = mesh.positions; I = mesh.indices;
  log(`${name}: ${I.length / 3} kit faces`);

  const pos = [], regs = [], idx = [], key = new Map(), src = [];
  for (let f = 0; f < I.length / 3; f++) {
    const c = centre(P, I, f), r = D.region(c, gradient(D.field, c, 0.0008));
    const rr = r === REGION.skin ? null : r;
    for (let k = 0; k < 3; k++) {
      const v = I[f * 3 + k], kk = v * 32 + (rr ?? 31);
      let id = key.get(kk);
      if (id == null) { id = pos.length / 3; key.set(kk, id); pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); regs.push(rr ?? -1); src.push(v); }
      idx.push(id);
    }
  }
  const nV = regs.length;
  // Faces whose centre slipped under the skin take the region next to them.
  for (let v = 0; v < nV; v++) if (regs[v] < 0) { const q = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], g = gradient(D.kit, q, 0.0008); regs[v] = D.region(q.map((x, k) => x + g[k] * 0.001), g) || REGION.shirt; }
  // Smooth normals, shared across seams where the surface is continuous.
  const N = new Float64Array(nV * 3), VN = new Float64Array(P.length);
  for (let f = 0; f < idx.length; f += 3) {
    const [a, b, c] = [idx[f] * 3, idx[f + 1] * 3, idx[f + 2] * 3];
    const u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), w = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) { N[v + k] += n[k]; VN[src[v / 3] * 3 + k] += n[k]; }
  }
  const unit = (A, o) => { const l = Math.hypot(A[o], A[o + 1], A[o + 2]) || 1; return [A[o] / l, A[o + 1] / l, A[o + 2] / l]; };
  const normals = [];
  const ao = [];
  for (let v = 0; v < nV; v++) {
    const a = unit(N, v * 3), b = unit(VN, src[v] * 3);
    const n = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.85 ? b : a;
    normals.push(...n);
    ao.push(occlusion(D.field, [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], n));
  }
  log(`${name}: normals and occlusion`);

  // Skin weights from the nearest skin, relaxed so cloth bridges the limbs.
  const bones = body.bones, nB = bones.length, nP = P.length / 3;
  const headBone = bones.indexOf("Head");
  const vertReg = new Int16Array(nP).fill(-1);
  src.forEach((v, i) => (vertReg[v] = regs[i]));
  let W = Array.from({ length: nP }, (_, v) => {
    if (vertReg[v] === REGION.hair) { const w = new Float32Array(nB); w[headBone] = 1; return w; }
    const w = bodyWeights([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], nB);
    // Nothing on one leg may follow the other.
    const s = P[v * 3] > 0 ? "_r" : "_l";
    if (P[v * 3 + 1] < 0.8) bones.forEach((b, i) => { if (b.endsWith(s)) w[i] = 0; });
    // Boots are stiff: foot only.
    if (P[v * 3 + 1] < 0.09) { const f = bones.indexOf(s === "_r" ? "foot_l" : "foot_r"), c = bones.indexOf(s === "_r" ? "calf_l" : "calf_r"); const t = smoothstep(0.075, 0.09, P[v * 3 + 1]); const cw = w[c] * t; w.fill(0); w[f] = 1 - cw; w[c] = cw; }
    return w;
  });
  const nb2 = vertexNeighbours(nP, I);
  for (let it = 0; it < 10; it++) {
    W = W.map((w, v) => {
      const r = vertReg[v];
      if (r !== REGION.shirt && r !== REGION.shorts) return w;
      const o = new Float32Array(nB);
      for (const u of nb2[v]) for (let b = 0; b < nB; b++) o[b] += W[u][b];
      for (let b = 0; b < nB; b++) o[b] = mix(w[b], o[b] / (nb2[v].length || 1), 0.5);
      return o;
    });
  }
  const skinIdx = new Uint8Array(nV * 4), skinW = new Uint8Array(nV * 4);
  for (let v = 0; v < nV; v++) {
    const top = [...W[src[v]]].map((w, b) => [b, w]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, t) => s + t[1], 0) || 1;
    const q = top.map((t) => Math.round((t[1] / sum) * 255));
    q[0] += 255 - q.reduce((a, b) => a + b, 0);
    top.forEach(([b], i) => { skinIdx[v * 4 + i] = b; skinW[v * 4 + i] = q[i]; });
  }

  // What is left of the body, with its own occlusion next to the kit.
  const B = body.P, hide = new Uint8Array(B.length / 3), bodyAo = new Uint8Array(B.length / 3).fill(255);
  for (let v = 0; v < hide.length; v++) {
    const p = [B[v * 3], B[v * 3 + 1], B[v * 3 + 2]];
    hide[v] = D.covered(p) ? 1 : 0;
    if (!hide[v]) bodyAo[v] = Math.round(255 * occlusion((q) => Math.min(D.kit(q), skinAt(q)), p, [body.N[v * 3], body.N[v * 3 + 1], body.N[v * 3 + 2]]));
  }
  const bodyIdx = [];
  for (let f = 0; f < body.I.length; f += 3) if (!(hide[body.I[f]] && hide[body.I[f + 1]] && hide[body.I[f + 2]])) bodyIdx.push(body.I[f], body.I[f + 1], body.I[f + 2]);
  write(join(ASSETS, `${name}.mesh`), { pos, normals, ao, regs, idx, skinIdx, skinW, bodyIdx, bodyAo });
  log(`${name}: ${nV} verts, ${idx.length / 3} kit + ${bodyIdx.length / 3} skin faces`);
}

function write(file, m) {
  const nV = m.regs.length;
  if (nV > 65535) throw new Error("too many vertices");
  const min = [9, 9, 9], max = [-9, -9, -9];
  m.pos.forEach((x, i) => { min[i % 3] = Math.min(min[i % 3], x); max[i % 3] = Math.max(max[i % 3], x); });
  const head = Buffer.from(JSON.stringify({ version: 2, vertices: nV, indices: m.idx.length, bodyIndices: m.bodyIdx.length, bodyVertices: m.bodyAo.length, min, max, bones: body.bones }));
  const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
  const raw = (a) => pad(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(head.length);
  const nrm = new Int8Array(nV * 4);
  for (let v = 0; v < nV; v++) { for (let k = 0; k < 3; k++) nrm[v * 4 + k] = Math.round(m.normals[v * 3 + k] * 127); nrm[v * 4 + 3] = Math.round(m.ao[v] * 127); }
  writeFileSync(file, Buffer.concat([
    pad(Buffer.concat([Buffer.from("ATH2"), len, head])),
    raw(Uint16Array.from(m.pos, (x, i) => Math.round(((x - min[i % 3]) / (max[i % 3] - min[i % 3])) * 65535))),
    raw(nrm), raw(m.skinIdx), raw(m.skinW), raw(Uint8Array.from(m.regs)), raw(Uint16Array.from(m.idx)), raw(Uint16Array.from(m.bodyIdx)), raw(m.bodyAo),
  ]));
}

const only = process.argv[2], voxel = Number(process.argv[3]) || 0.0022;
const faces = Number(process.argv[4]) || 46000;
if (!only || only === "player") build("player", false, voxel, faces);
if (!only || only === "keeper") build("keeper", true, voxel, faces);
void ellipsoid; void roundBox;
