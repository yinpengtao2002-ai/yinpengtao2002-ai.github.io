// Sculpts one part of the figure: "player" or "keeper" (body and kit, without
// hair) or "hair:<style>". Every part is a signed-distance layer in the bind
// pose (arms held out by ARM_OUT), meshed, simplified and skinned to its joints.
// Run through build.mjs.
import { writeFileSync } from "node:fs";
import { clamp, ellipsoid, mix, roundBox, roundCone, smax, smin, smoothstep } from "../model/sdf.mjs";
import { decimate, gradient, polygonize, relaxAndProject, vertexNeighbours } from "../model/mesh.mjs";
import { ARM_OUT, BONES, REGION } from "../../src/three/toy-body.js";
import { FORM as S } from "./form.mjs";
import { HAIR } from "./hair.mjs";

const [part, output, detail] = process.argv.slice(2);
const J = S.joints, keeper = part === "keeper", hairOnly = part.startsWith("hair:");
const q = Number(detail) || 1;
const t0 = Date.now(), log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s ${part} ${m}`);

// ---- helpers ---------------------------------------------------------------
const table = (rows, x, k) => {
  const n = rows.length;
  if (x <= rows[0][0]) return rows[0][k];
  if (x >= rows[n - 1][0]) return rows[n - 1][k];
  let i = 1;
  while (x > rows[i][0]) i++;
  const X = (j) => rows[clamp(j, 0, n - 1)][0], Y = (j) => rows[clamp(j, 0, n - 1)][k];
  const g = (j) => (Y(j + 1) - Y(j - 1)) / (X(j + 1) - X(j - 1) || 1);
  const h = X(i) - X(i - 1), t = (x - X(i - 1)) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * Y(i - 1) + (t3 - 2 * t2 + t) * h * g(i - 1) + (3 * t2 - 2 * t3) * Y(i) + (t3 - t2) * h * g(i);
};
const oval = (a, b, ra, rb, e) => {
  const u = Math.abs(a / ra), v = Math.abs(b / rb), k = Math.pow(Math.pow(u, e) + Math.pow(v, e), 1 / e);
  const l = Math.hypot(a, b);
  return k < 1e-6 ? -Math.min(ra, rb) : Math.max((k - 1) * Math.min(ra, rb), l - l / k);
};
// Body of rows [y, half width, front z, back z, exponent], capped at both ends.
function loft(rows, x, y, z, round = 0.01) {
  const yy = clamp(y, rows[0][0], rows[rows.length - 1][0]);
  const w = table(rows, yy, 1), f = table(rows, yy, 2), b = table(rows, yy, 3), e = rows[0].length > 4 ? table(rows, yy, 4) : 2.3;
  const d = oval(x, z - (f + b) / 2, w, (f - b) / 2, e);
  return smax(d, Math.abs(y - (rows[0][0] + rows[rows.length - 1][0]) / 2) - (rows[rows.length - 1][0] - rows[0][0]) / 2, round);
}
const cosA = Math.cos(ARM_OUT), sinA = Math.sin(ARM_OUT);
// Into the hanging frame of the (left) arm: y runs down from the shoulder.
const toArm = (ax, y, z) => { const dx = ax - J.shoulder[0], dy = y - J.shoulder[1]; return [dx * cosA + dy * sinA, -dx * sinA + dy * cosA, z - J.shoulder[2]]; };
const ARM = J.upper + J.fore;

// ---- limbs -----------------------------------------------------------------
const armU = (s) => (s < J.upper ? s / J.upper : 1 + (s - J.upper) / J.fore);
const legU = (y) => (y > J.knee ? (J.hip[1] - y) / (J.hip[1] - J.knee) : 1 + (J.knee - y) / (J.knee - J.ankle));
function limb(rows, u, a, b) {
  const uu = clamp(u, rows[0][0], rows[rows.length - 1][0]);
  return oval(a - table(rows, uu, 3), b - table(rows, uu, 4), table(rows, uu, 1), table(rows, uu, 2), 2.15);
}
function armSkin(ax, y, z, grow = 0) {
  const [x, ay, az] = toArm(ax, y, z), s = -ay;
  let d = limb(S.arm, armU(s), x, az) - grow;
  d = smax(d, -s - 0.02, 0.01);
  return smax(d, s - ARM - 0.02 * S.handK, 0.012);
}
function hand(ax, y, z, glove) {
  const [x0, ay, z0] = toArm(ax, y, z), k = S.handK * (glove ? S.gloveK : 1);
  const p = [x0 / k, (-ay - ARM) / k, z0 / k];
  if (p[1] < -0.12 || p[1] > 0.26) return 1;
  const g = glove ? 0.0075 : 0;
  // A palm that widens to the knuckles, four fingers with a relaxed curl, a thumb.
  const w = mix(0.028, 0.0375, smoothstep(0.0, 0.08, p[1]));
  let d = roundBox([p[0], p[1] - 0.05, p[2] - 0.002], [0, 0, 0], [w + g, 0.05, 0.0135 + g], 0.013 + g);
  d = smin(d, roundCone(p, [0.018, 0.02, 0.009], [0.03, 0.048, 0.012], 0.015 + g, 0.012 + g), 0.015);
  const open = glove ? 0.35 : S.fist, spread = glove ? 1.5 : 1;
  const F = [[0.0275, 0.07, 0.0089], [0.0092, 0.078, 0.0092], [-0.0092, 0.073, 0.0088], [-0.0265, 0.057, 0.0079]];
  for (const [i, [fx, len, r]] of F.entries()) {
    let a = 0.12 * open, px = fx * (glove ? 1.18 : 1), py = 0.092, pz = 0.002;
    const lean = (1.5 - i) * 0.035 * spread;
    let fd = 1;
    for (let j = 0; j < 3; j++) {
      const l = len * [0.44, 0.31, 0.25][j];
      a += [0.35, 0.75, 0.55][j] * open;
      const nx = px + Math.sin(lean) * l, ny = py + Math.cos(a) * l, nz = pz + Math.sin(a) * l;
      fd = smin(fd, roundCone(p, [px, py, pz], [nx, ny, nz], r * (1 - j * 0.07) + g, r * (1 - (j + 1) * 0.07) + g), 0.004);
      [px, py, pz] = [nx, ny, nz];
    }
    d = smin(d, fd, 0.007);
  }
  const T = [[0.026, 0.028, 0.012], [0.05, 0.058, 0.026], [0.056, 0.092, 0.034]];
  d = smin(d, smin(roundCone(p, T[0], T[1], 0.0135 + g, 0.0108 + g), roundCone(p, T[1], T[2], 0.0108 + g, 0.0088 + g), 0.004), 0.012);
  return d * k;
}

// ---- head ------------------------------------------------------------------
const H = S.head, HO = [0, J.head[1] + H.lift, J.head[2] + H.z];
const toHead = (p) => [p[0] / H.k, (p[1] - HO[1]) / H.k, (p[2] - HO[2]) / H.k];
function skull(h) {
  let d = loft(H.rows, Math.abs(h[0]), h[1], h[2], 0.012);
  for (const [a, b, ra, rb, k] of H.nose) d = smin(d, roundCone([h[0], h[1], h[2]], a, b, ra, rb), k);
  return d;
}
function face(h) {
  const ax = Math.abs(h[0]), d = skull(h);
  // Ears: a tilted shell with its hollow.
  const E = H.ear, ez = h[2] - E.at[2], ey = h[1] - E.at[1], c = Math.cos(0.2), s = Math.sin(0.2);
  const e = [ax - E.at[0] - 0.28 * Math.max(-0.02, -ez), ey * c - ez * s, ez * c + ey * s];
  let ear = ellipsoid(e, [0, 0, 0], [0.011 * E.k, 0.031 * E.k, 0.0195 * E.k]);
  ear = smax(ear, -ellipsoid(e, [0.011 * E.k, 0.004, 0.003], [0.0085 * E.k, 0.02 * E.k, 0.0115 * E.k]), 0.004);
  return smin(d, ear, 0.006);
}
const neck = (p, g = 0) => roundCone(p, [0, S.neck.y0, S.neck.z0], [0, HO[1] + 0.02 * H.k, S.neck.z1], S.neck.r0 + g, S.neck.r1 + g);
const headSkin = (p) => {
  const h = toHead(p);
  const f = p[1] > HO[1] - 0.06 * H.k ? face(h) * H.k : 1;
  const n = smax(neck(p), S.collar.y - 0.045 * S.size - p[1], 0.005);
  return smin(f, n, S.neck.blend);
};

// ---- clothes ---------------------------------------------------------------
const sleeveEnd = keeper ? ARM - 0.02 : S.sleeve.end;
function shirt(p) {
  const ax = Math.abs(p[0]), y = p[1], z = p[2];
  if (y < S.torso[0][0] - 0.05 || y > S.collar.y + 0.08) return 1;
  let d = loft(S.torso, ax, y, z, 0.012);
  const Y = S.yoke;
  d = smin(d, roundCone([ax, y, z], [Y.x0, J.shoulder[1] + Y.y0, J.shoulder[2] + 0.004], [J.shoulder[0] - Y.in, J.shoulder[1] + Y.y1, J.shoulder[2]], Y.r0, Y.r1), Y.k);
  const [x, ay, az] = toArm(ax, y, z), s = -ay, T = S.sleeve;
  const u = clamp((s + 0.02) / (sleeveEnd + 0.02), 0, 1);
  let tube = keeper
    ? limb(S.arm, armU(s), x, az) - mix(T.r0 - table(S.arm, 0.1, 1), 0.0075, smoothstep(0, 0.55, u))
    : Math.hypot(x, az) - mix(T.r0, T.r1, smoothstep(0, 1, u));
  tube += S.cap * smoothstep(0.05 * S.size, -0.02 * S.size, s);
  const w = smoothstep(-0.02, 0.07, s) * smoothstep(0.16, 0.12, Math.hypot(x, az));
  tube = smax(tube, -s - 0.012 * S.size, 0.03 * S.size);
  tube = smax(tube, s - sleeveEnd, 0.004);
  d = smin(d, tube, S.armpit * smoothstep(sleeveEnd, sleeveEnd * 0.5, s) + 0.001);
  d -= S.hem * (smoothstep(S.sleeve.cuff + 0.002, S.sleeve.cuff - 0.002, sleeveEnd - s) * w + smoothstep(S.sleeve.cuff + 0.002, S.sleeve.cuff - 0.002, y - S.torso[0][0]) * (1 - w));
  // Neck opening.
  const c = S.collar, plane = y - c.y + c.tilt * (z - S.neck.z0);
  d = smax(d, plane, 0.006);
  return d;
}
function collar(p) {
  const c = S.collar, plane = p[1] - c.y + c.tilt * (p[2] - S.neck.z0), h = keeper ? c.high : c.band;
  if (Math.abs(plane) > h + 0.05) return 1;
  let r = neck(p, c.out);
  const ring = Math.abs(r) - c.thick;
  return smax(ring, Math.abs(plane - h * 0.5 + c.sink) - h * 0.5 - c.sink * 0.5, 0.005);
}
function shorts(p) {
  const ax = Math.abs(p[0]), y = p[1], z = p[2], T = S.shorts;
  if (y > T.top + 0.03 || y < T.hem - 0.03) return 1;
  let hipD = loft(T.hips, ax, y, z, 0.02);
  const v = smoothstep(J.hip[1], T.hem, y);
  const leg = smax(oval(ax - mix(T.x0, T.x1, v), z - mix(T.z0, T.z1, v), mix(T.rx0, T.rx1, v), mix(T.rz0, T.rz1, v), 2.35), y - J.hip[1] + 0.02, 0.03);
  let d = smin(hipD, leg, T.k);
  d -= S.hem * smoothstep(S.sleeve.cuff + 0.002, S.sleeve.cuff - 0.002, y - T.hem);
  // A gap between the legs and a slanted hem, higher at the sides.
  // Tucked inside the shirt.
  if (y > S.torso[0][0] - 0.01) d = smax(d, loft(S.torso, ax, Math.max(y, S.torso[0][0] + 0.001), z, 0.001) + mix(0.0, 0.009, smoothstep(S.torso[0][0] - 0.01, S.torso[0][0] + 0.004, y)), 0.004);
  return smax(d, T.hem + 0.012 * S.size * smoothstep(T.x1, T.x1 + T.rx1, ax) - y, 0.004);
}
function legSkin(p) {
  const ax = Math.abs(p[0]), y = p[1];
  if (y > S.shorts.hem + 0.09 || y < S.sock.top - 0.05) return 1;
  let d = limb(S.leg, legU(y), ax - J.hip[0], p[2] - J.hip[2]);
  d = smin(d, ellipsoid([ax, y, p[2]], [J.hip[0], J.knee + 0.012 * S.size, J.hip[2] + S.knee.z], S.knee.r), 0.02);
  return smax(smax(d, y - S.shorts.hem - 0.05 * S.size, 0.01), S.sock.top - 0.03 - y, 0.01);
}
function sock(p) {
  const ax = Math.abs(p[0]), y = p[1], K = S.sock;
  if (y > K.top + 0.03 || y < J.ankle - 0.05) return 1;
  let d = limb(S.leg, legU(y), ax - J.hip[0], p[2] - J.hip[2]) - K.out;
  // A rolled cuff on top.
  d -= K.roll * smoothstep(K.cuff + 0.002, K.cuff - 0.002, K.top - y);
  return smax(smax(d, y - K.top, 0.006), J.ankle - 0.02 - y, 0.01);
}
const BZ = [-0.15, -0.142, -0.122, -0.09, -0.05, -0.01, 0.03, 0.068, 0.1, 0.122, 0.138, 0.145];
const bootRow = [0.12, 0.12, 0.12, 0.1205, 0.1225, 0.1275, 0.132, 0.1335, 0.13, 0.125, 0.121, 0.12].map((c, i) => [
  BZ[i], c, [0.01, 0.022, 0.0335, 0.0375, 0.0375, 0.0415, 0.0485, 0.0515, 0.0465, 0.0365, 0.022, 0.007][i],
  [0.058, 0.082, 0.1, 0.11, 0.112, 0.095, 0.0725, 0.056, 0.0455, 0.0385, 0.0315, 0.0245][i],
  [0.026, 0.017, 0.0135, 0.0125, 0.015, 0.015, 0.0125, 0.0115, 0.0125, 0.015, 0.018, 0.0195][i]]);
const toBoot = (p) => { const k = S.boot.k; return [(Math.abs(p[0]) - J.hip[0]) / (k * S.boot.wide) + 0.12, p[1] / k, (p[2] - J.hip[2]) / k - 0.067]; };
function bootShape(b, grow = 0, soleOnly = false) {
  const zz = clamp(b[2], BZ[0], BZ[11]), cx = table(bootRow, zz, 1), hw = table(bootRow, zz, 2) + grow, top = table(bootRow, zz, 3), bot = table(bootRow, zz, 4);
  const mid = mix(bot, top, 0.34), y = soleOnly ? mid : b[1], up = y > mid;
  const dx = (b[0] - cx) / hw, dy = (y - mid) / (up ? top - mid : mid - bot);
  const v = Math.pow(Math.pow(Math.abs(dx), up ? 2.2 : 2.5) + Math.pow(Math.abs(dy), up ? 1.9 : 2.5), 1 / (up ? 2.05 : 2.5));
  return Math.max((v - 1) * Math.min(hw, top - bot) * 0.8, Math.abs(b[2] - zz) * 0.9 - 0.0005);
}
function boot(p) {
  const b = toBoot(p), k = S.boot.k;
  if (b[1] > 0.19 || Math.abs(b[0] - 0.12) > 0.1) return 1;
  let d = bootShape(b);
  const ax = Math.abs(p[0]);
  const shaft = (limb(S.leg, legU(Math.max(p[1], J.ankle * 0.6)), ax - J.hip[0], p[2] - J.hip[2]) - S.sock.out - 0.0035 * S.size) / k;
  const lip = S.boot.lip + 0.012 * smoothstep(-0.08, -0.13, b[2]);
  d = smin(d, smax(shaft, 0.04 - b[1], 0.02), 0.016);
  d = smax(d, b[1] - lip, 0.004);
  return d * k;
}
function sole(p) {
  const b = toBoot(p), k = S.boot.k;
  if (b[1] > 0.04 || Math.abs(b[0] - 0.12) > 0.1) return 1;
  const bot = table(bootRow, clamp(b[2], BZ[0], BZ[11]), 4);
  let d = smax(bootShape(b, 0.002, true), Math.abs(b[1] - bot - 0.0045) - 0.0075, 0.003);
  for (const [x, z] of [[0.096, 0.11], [0.152, 0.098], [0.09, 0.05], [0.17, 0.045], [0.1, -0.1], [0.14, -0.1]]) d = smin(d, roundCone([b[0], b[1], b[2]], [x, 0.012, z], [x, -0.002, z], 0.0085, 0.006), 0.003);
  return d * k;
}
function glove(p) {
  if (!keeper) return 1;
  const ax = Math.abs(p[0]), [x, ay, az] = toArm(ax, p[1], p[2]), s = -ay - ARM, k = S.handK;
  if (s < -0.11 * k - 0.03) return 1;
  let d = hand(ax, p[1], p[2], true);
  const cuff = smax(oval(x, az, mix(0.043, 0.034, smoothstep(-0.05, 0.02, s / k)) * k, mix(0.036, 0.028, smoothstep(-0.05, 0.02, s / k)) * k, 2.3), Math.abs(s / k + 0.018) * k - 0.042 * k, 0.006);
  const strap = smax(oval(x, az, 0.0425 * k, 0.0355 * k, 2.3), Math.abs(s / k + 0.012) * k - 0.0135 * k, 0.003);
  return Math.min(smin(d, cuff, 0.014 * k), strap);
}

// ---- hair, brows and extras: designed locks --------------------------------
const hairStyle = hairOnly ? part.slice(5) : S.hair[part];
const hairSet = HAIR[hairStyle]({ face: skull });
const hair = (p) => { const h = toHead(p); return h[1] < -0.12 || Math.abs(h[0]) > 0.24 || h[1] > 0.45 ? 1 : hairSet.sdf(h) * H.k; };
const band = (p) => { if (!hairSet.band) return 1; const h = toHead(p); return h[1] < 0.02 || h[1] > 0.26 ? 1 : hairSet.band(h) * H.k; };

const armAll = (p) => (p[1] < J.shoulder[1] - (ARM + 0.4 * S.handK) ? 1 : smax(armSkin(Math.abs(p[0]), p[1], p[2]), sleeveEnd - 0.03 + toArm(Math.abs(p[0]), p[1], p[2])[1], 0.004));
// [name, region, surface, voxel, faces]
const layers = [
  ["head", REGION.skin, headSkin, S.headVoxel, 1700],
  ["leg", REGION.skin, legSkin, 0.0075, 700],
  ["shirt", REGION.shirt, shirt, 0.0042, 3000],
  ["collar", REGION.trim, collar, 0.0036, 700],
  ["shorts", REGION.shorts, shorts, 0.0042, 1700],
  ["sock", REGION.sock, sock, 0.0042, 1300],
  ["boot", REGION.boot, boot, 0.003, 2600],
  ["sole", REGION.sole, sole, 0.0032, 1300],
  keeper ? ["glove", REGION.glove, glove, 0.003, 4200] : ["arm", REGION.skin, (p) => smin(armAll(p), hand(Math.abs(p[0]), p[1], p[2], false), 0.016 * S.handK), 0.003, 3600],
];
const hairLayers = [["hair", REGION.hair, hair, S.hairVoxel, 3400]];
if (hairSet.band) hairLayers.push(["band", REGION.band, band, 0.003, 700]);
const making = hairOnly ? hairLayers : layers;
const SKIP = { head: "collar shirt", arm: "shirt", leg: "shorts shirt", collar: "head" };
const whole = (p, name) => { let d = 1; for (const l of [...layers, ...hairLayers]) if (!(SKIP[name] || "").includes(l[0])) d = Math.min(d, l[2](p)); return d; };

// ---- skinning --------------------------------------------------------------
const B = Object.fromEntries(BONES.map((b, i) => [b, i]));
function weights(layer, p) {
  const w = new Float32Array(BONES.length), side = p[0] >= 0 ? "L" : "R", ax = Math.abs(p[0]), y = p[1], s0 = S.size;
  if (layer === "hair" || layer === "band" ) { w[B.head] = 1; return w; }
  if (layer === "head" || layer === "collar") { const t = smoothstep(S.collar.y + 0.012 * s0, HO[1] + 0.012 * s0, y), c = smoothstep(S.collar.y + 0.05 * s0, S.collar.y - 0.015 * s0, y); w[B.head] = t * (1 - c); w[B.chest] = c; w[B.neck] = (1 - t) * (1 - c); return w; }
  const [ex, ay, az] = toArm(ax, y, p[2]), s = -ay;
  if (layer === "arm" || layer === "glove" || layer === "shirt") {
    let a = 1;
    if (layer === "shirt") a = smoothstep(-0.055 * s0, 0.06 * s0, s) * smoothstep(0.2 * s0, 0.095 * s0, Math.hypot(ex, az));
    const e = smoothstep(J.upper - 0.045 * s0, J.upper + 0.045 * s0, s), h = smoothstep(ARM - 0.02 * s0, ARM + 0.012 * s0, s);
    const cuff = layer === "glove" ? smoothstep(ARM - 0.05 * s0, ARM - 0.005 * s0, s) : h;
    w[B["shoulder" + side]] = a * (1 - e); w[B["elbow" + side]] = a * e * (1 - cuff); w[B["wrist" + side]] = a * e * cuff;
    if (a < 1) {
      const c = (1 - a) * smoothstep(J.shoulder[0] * 0.25, J.shoulder[0] * 0.8, ax) * smoothstep(J.chest + 0.02 * s0, J.shoulder[1] - 0.02 * s0, y) * 0.75;
      const r = 1 - a - c, u = smoothstep(J.spine + 0.03 * s0, J.chest + 0.02 * s0, y), v = smoothstep(J.pelvis - 0.02 * s0, J.spine + 0.02 * s0, y);
      w[B["clav" + side]] += c; w[B.chest] += r * u; w[B.spine] += r * (1 - u) * v; const hp = r * (1 - u) * (1 - v), hh = smoothstep(J.hip[1] + 0.02 * s0, J.hip[1] - 0.12 * s0, y), l = smoothstep(-0.03 * s0, 0.03 * s0, p[0]);
      w[B.pelvis] += hp * (1 - hh); w[B.hipL] += hp * hh * l; w[B.hipR] += hp * hh * (1 - l);
    }
    return w;
  }
  if (layer === "boot" || layer === "sole") { const t = smoothstep(J.ankle - 0.005 * s0, J.ankle + 0.03 * s0, y); w[B["knee" + side]] = t; w[B["ankle" + side]] = 1 - t; return w; }
  // Shorts, thighs, shins.
  const T = S.shorts, hip = layer === "shorts" ? smoothstep(J.hip[1] + 0.02 * s0, J.hip[1] - 0.12 * s0, y) : 1;
  const across = layer === "shorts" ? smoothstep(-0.03 * s0, 0.03 * s0, p[0]) : p[0] >= 0 ? 1 : 0;
  const k = layer === "shorts" ? 0.12 * smoothstep(T.hem + 0.05 * s0, T.hem, y) : smoothstep(J.knee + 0.05 * s0, J.knee - 0.045 * s0, y);
  const a = layer === "sock" ? smoothstep(J.ankle + 0.035 * s0, J.ankle, y) : 0;
  w[B.pelvis] = 1 - hip;
  for (const [n, m] of [["L", across], ["R", 1 - across]]) { w[B["hip" + n]] = hip * m * (1 - k); w[B["knee" + n]] = hip * m * k * (1 - a); w[B["ankle" + n]] = hip * m * k * a; }
  return w;
}

// ---- build -----------------------------------------------------------------
const out = { pos: [], nor: [], reg: [], idx: [], si: [], sw: [] };
const sizes = S.bounds;
for (const [name, region, f, voxel, faces] of making) {
  const h = voxel * q * (S.voxelK || 1);
  let m = polygonize(f, sizes, h, { margin: 0.02 * S.size + 0.004 });
  if (!m.indices.length) { log(`${name}: empty`); continue; }
  relaxAndProject(f, m, { iterations: 3, project: 2 });
  const raw = m.indices.length / 3;
  if (faces) m = decimate(m, faces, {});
  const n = m.positions.length / 3, base = out.reg.length / 4;
  const eps = name === "hair" ? 0.0006 : 0.0012;
  let W = Array.from({ length: n }, (_, v) => weights(name, [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]]));
  if (name === "shirt" || name === "shorts") {
    const nb = vertexNeighbours(n, m.indices);
    for (let it = 0; it < 6; it++) W = W.map((w, v) => { const o = new Float32Array(w.length); for (const u of nb[v]) for (let b = 0; b < o.length; b++) o[b] += W[u][b] / nb[v].length; for (let b = 0; b < o.length; b++) o[b] = 0.5 * (o[b] + w[b]); return o; });
  }
  for (let v = 0; v < n; v++) {
    const p = [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]], g = gradient(f, p, eps);
    out.pos.push(...p);
    out.nor.push(...g);
    let o = 0, k = 1;
    for (const r of [0.006, 0.014, 0.03, 0.055]) { const d = whole([p[0] + g[0] * r, p[1] + g[1] * r, p[2] + g[2] * r], name); o += k * Math.max(0, r - d) / r; k *= 0.8; }
    const arm = name === "shirt" || name === "arm" || name === "glove" ? -toArm(Math.abs(p[0]), p[1], p[2])[1] : 0;
    const armness = name === "shirt" ? W[v][B.shoulderL] + W[v][B.shoulderR] + W[v][B.elbowL] + W[v][B.elbowR] : 0;
    out.reg.push(region, clamp(1 - o * (name === "head" ? 0.24 : 0.45), 0, 1), arm, name === "hair" ? hairSet.tone(toHead(p)) : armness);
    const top = [...W[v]].map((w, b) => [b, w]).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, t) => s + t[1], 0) || 1;
    for (const [b, w] of top) { out.si.push(b); out.sw.push(w / sum); }
  }
  { // calm the occlusion so it never shows the triangles
    const nb = vertexNeighbours(n, m.indices);
    for (let it = 0; it < 4; it++) { const a = Array.from({ length: n }, (_, v) => { let s = 0; for (const u of nb[v]) s += out.reg[(base + u) * 4 + 1]; return (s / (nb[v].length || 1) + out.reg[(base + v) * 4 + 1]) / 2; }); a.forEach((x, v) => (out.reg[(base + v) * 4 + 1] = x)); }
  }
  for (const i of m.indices) out.idx.push(i + base);
  log(`${name}: ${raw} → ${m.indices.length / 3}`);
}
const nV = out.reg.length / 4;
const min = [9, 9, 9], max = [-9, -9, -9];
out.pos.forEach((x, i) => { min[i % 3] = Math.min(min[i % 3], x); max[i % 3] = Math.max(max[i % 3], x); });
const head = Buffer.from(JSON.stringify({
  v: nV, i: out.idx.length, min, max,
  form: { head: HO, headSize: H.k, hem: S.torso[0][0], chest: S.torso[4][1], cuff: S.sleeve.end - S.sleeve.cuff, sockTop: S.sock.top },
}));
const u32 = Buffer.alloc(4); u32.writeUInt32LE(head.length);
const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
const raw = (a) => pad(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
const sw = new Uint8Array(nV * 4);
for (let v = 0; v < nV; v++) { let s = 0; for (let k = 0; k < 4; k++) s += sw[v * 4 + k] = Math.round(out.sw[v * 4 + k] * 255); sw[v * 4] += 255 - s; }
writeFileSync(output, Buffer.concat([
  pad(Buffer.concat([u32, head])),
  raw(Uint16Array.from(out.pos, (x, i) => Math.round(((x - min[i % 3]) / (max[i % 3] - min[i % 3])) * 65535))),
  raw(Int16Array.from(out.nor, (x) => Math.round(x * 32767))),
  raw(Int16Array.from(out.reg, (x, i) => Math.round(x * [1, 30000, 20000, 30000][i % 4]))),
  raw(Uint8Array.from(out.si)), raw(sw), raw(Uint16Array.from(out.idx)),
]));
log(`${nV} vertices, ${out.idx.length / 3} faces`);
