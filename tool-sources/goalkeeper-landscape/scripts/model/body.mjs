// The base character (Quaternius Universal Base Characters, CC0) as a smooth
// signed-distance field plus the skinning data of its surface.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { reshapeBody } from "../../src/three/athlete-build.js";

export function loadBody(dir) {
  const g = JSON.parse(readFileSync(`${dir}/athlete.gltf`));
  const bin = readFileSync(`${dir}/athlete.bin`);
  const read = (i) => {
    const a = g.accessors[i], b = g.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const C = { 5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array, 5125: Uint32Array }[a.componentType];
    const o = bin.byteOffset + (b.byteOffset || 0) + (a.byteOffset || 0);
    return new C(bin.buffer.slice(o, o + a.count * n * C.BYTES_PER_ELEMENT));
  };
  const mesh = g.meshes.find((m) => g.materials[m.primitives[0].material].name === "MI_Superhero_Male");
  const pr = mesh.primitives[0];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(read(pr.attributes.POSITION), 3));
  geo.setIndex(new THREE.BufferAttribute(read(pr.indices), 1));
  reshapeBody(geo);
  const P = geo.attributes.position.array, I = geo.index.array, nV = P.length / 3;
  // Smooth normals shared across UV seams.
  const weld = new Map(), id = new Int32Array(nV);
  for (let v = 0; v < nV; v++) {
    const k = [0, 1, 2].map((c) => Math.round(P[v * 3 + c] * 2e4)).join();
    if (!weld.has(k)) weld.set(k, weld.size);
    id[v] = weld.get(k);
  }
  const acc = new Float64Array(weld.size * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let f = 0; f < I.length; f += 3) {
    const t = [I[f], I[f + 1], I[f + 2]];
    a.fromArray(P, t[0] * 3); b.fromArray(P, t[1] * 3); c.fromArray(P, t[2] * 3);
    const n = e1.subVectors(b, a).cross(e2.subVectors(c, a)).clone().normalize();
    const pts = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const u = pts[(k + 1) % 3].clone().sub(pts[k]), w = pts[(k + 2) % 3].clone().sub(pts[k]);
      const ang = u.lengthSq() && w.lengthSq() ? u.angleTo(w) : 0;
      for (let q = 0; q < 3; q++) acc[id[t[k]] * 3 + q] += n.getComponent(q) * ang;
    }
  }
  const N = new Float32Array(nV * 3);
  for (let v = 0; v < nV; v++) {
    const o = id[v] * 3, l = Math.hypot(acc[o], acc[o + 1], acc[o + 2]) || 1;
    for (let q = 0; q < 3; q++) N[v * 3 + q] = acc[o + q] / l;
  }
  return {
    P, I, N, joints: read(pr.attributes.JOINTS_0), weights: read(pr.attributes.WEIGHTS_0),
    bones: g.skins[0].joints.map((j) => g.nodes[j].name), ...closestPoint(P, I, N),
  };
}

// Closest point on the Phong-tessellated surface through a small BVH.
function closestPoint(P, I, N) {
  const nF = I.length / 3;
  const order = Int32Array.from({ length: nF }, (_, i) => i);
  const cen = new Float32Array(nF * 3);
  for (let f = 0; f < nF; f++) for (let k = 0; k < 3; k++) cen[f * 3 + k] = (P[I[f * 3] * 3 + k] + P[I[f * 3 + 1] * 3 + k] + P[I[f * 3 + 2] * 3 + k]) / 3;
  const nodes = [];
  const make = (lo, hi) => {
    const n = { b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], lo, hi, l: null, r: null };
    for (let i = lo; i < hi; i++) for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) {
      const x = P[I[order[i] * 3 + e] * 3 + k];
      if (x < n.b[k]) n.b[k] = x;
      if (x > n.b[k + 3]) n.b[k + 3] = x;
    }
    nodes.push(n);
    if (hi - lo > 6) {
      const ext = [0, 1, 2].map((k) => n.b[k + 3] - n.b[k]), ax = ext.indexOf(Math.max(...ext));
      order.subarray(lo, hi).sort((x, y) => cen[x * 3 + ax] - cen[y * 3 + ax]);
      const m = (lo + hi) >> 1;
      n.l = make(lo, m); n.r = make(m, hi);
    }
    return n;
  };
  const root = make(0, nF);
  const boxD = (n, p) => {
    let s = 0;
    for (let k = 0; k < 3; k++) { const d = Math.max(n.b[k] - p[k], 0, p[k] - n.b[k + 3]); s += d * d; }
    return s;
  };
  const hit = { d2: 0, f: 0, u: 0, v: 0, w: 0 };
  function tri(f, p) {
    const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3;
    const abx = P[b] - P[a], aby = P[b + 1] - P[a + 1], abz = P[b + 2] - P[a + 2];
    const acx = P[c] - P[a], acy = P[c + 1] - P[a + 1], acz = P[c + 2] - P[a + 2];
    const apx = p[0] - P[a], apy = p[1] - P[a + 1], apz = p[2] - P[a + 2];
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    let v, w;
    if (d1 <= 0 && d2 <= 0) { v = 0; w = 0; } else {
      const bpx = p[0] - P[b], bpy = p[1] - P[b + 1], bpz = p[2] - P[b + 2];
      const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { v = 1; w = 0; } else {
        const cpx = p[0] - P[c], cpy = p[1] - P[c + 1], cpz = p[2] - P[c + 2];
        const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
        if (d6 >= 0 && d5 <= d6) { v = 0; w = 1; }
        else if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); w = 0; }
        else if (vb <= 0 && d2 >= 0 && d6 <= 0) { v = 0; w = d2 / (d2 - d6); }
        else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6); v = 1 - w; }
        else { const s = 1 / (va + vb + vc); v = vb * s; w = vc * s; }
      }
    }
    const x = P[a] + abx * v + acx * w - p[0], y = P[a + 1] + aby * v + acy * w - p[1], z = P[a + 2] + abz * v + acz * w - p[2];
    const q = x * x + y * y + z * z;
    if (q < hit.d2) { hit.d2 = q; hit.f = f; hit.u = 1 - v - w; hit.v = v; hit.w = w; }
  }
  function visit(n, p) {
    if (!n.l) { for (let i = n.lo; i < n.hi; i++) tri(order[i], p); return; }
    const a = boxD(n.l, p), b = boxD(n.r, p);
    const [x, dx, y, dy] = a < b ? [n.l, a, n.r, b] : [n.r, b, n.l, a];
    if (dx < hit.d2) visit(x, p);
    if (dy < hit.d2) visit(y, p);
  }
  const closest = (p) => { hit.d2 = 1e9; visit(root, p); return hit; };
  const n = [0, 0, 0], q = [0, 0, 0];
  function sdf(p) {
    const h = closest(p), B = [h.u, h.v, h.w];
    n[0] = n[1] = n[2] = q[0] = q[1] = q[2] = 0;
    for (let e = 0; e < 3; e++) { const o = I[h.f * 3 + e] * 3; for (let k = 0; k < 3; k++) { n[k] += N[o + k] * B[e]; q[k] += P[o + k] * B[e]; } }
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    // Phong tessellation: average of the projections onto the vertex planes.
    let cx = 0, cy = 0, cz = 0;
    for (let e = 0; e < 3; e++) {
      const o = I[h.f * 3 + e] * 3;
      const t = (q[0] - P[o]) * N[o] + (q[1] - P[o + 1]) * N[o + 1] + (q[2] - P[o + 2]) * N[o + 2];
      cx -= t * N[o] * B[e]; cy -= t * N[o + 1] * B[e]; cz -= t * N[o + 2] * B[e];
    }
    const dx = p[0] - q[0] - 0.75 * cx, dy = p[1] - q[1] - 0.75 * cy, dz = p[2] - q[2] - 0.75 * cz;
    const s = (dx * n[0] + dy * n[1] + dz * n[2]) / l;
    const d = Math.sqrt(h.d2);
    return d < 0.004 ? s : Math.sign(s || 1) * Math.max(d, Math.min(Math.abs(s), d * 1.2));
  }
  return { closest, sdf };
}

// Regular grid of a field (mirrored in x), optionally blurred, with trilinear
// lookup. Blurring the body's field is what turns skin into draped cloth.
export class Grid {
  constructor(fn, min, max, h) {
    this.min = min; this.h = h;
    this.n = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / h) + 1);
    const [nx, ny, nz] = this.n;
    this.v = new Float32Array(nx * ny * nz);
    for (let k = 0, o = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, o++) this.v[o] = fn([min[0] + i * h, min[1] + j * h, min[2] + k * h]);
  }
  blur(sigma) {
    const out = Object.create(Grid.prototype);
    Object.assign(out, this, { v: this.v.slice() });
    const [nx, ny] = this.n, stride = [1, nx, nx * ny];
    for (let ax = 0; ax < 3; ax++) {
      const s = sigma[ax] / this.h;
      if (s < 0.05) continue;
      const R = Math.ceil(s * 3), ker = [];
      let sum = 0;
      for (let i = -R; i <= R; i++) { const w = Math.exp((-i * i) / (2 * s * s)); ker.push(w); sum += w; }
      const src = out.v, dst = new Float32Array(src.length), n = this.n[ax], st = stride[ax];
      for (let o = 0; o < src.length; o++) {
        const c = Math.floor(o / st) % n;
        let t = 0;
        for (let i = -R; i <= R; i++) {
          let d = c + i;
          // Reflect at the x = 0 symmetry plane, clamp elsewhere.
          if (d < 0) d = ax === 0 && this.min[0] === 0 ? -d : 0;
          if (d >= n) d = n - 1;
          t += src[o + (d - c) * st] * ker[i + R];
        }
        dst[o] = t / sum;
      }
      out.v = dst;
    }
    return out;
  }
  at(x, y, z) {
    const [nx, ny, nz] = this.n, h = this.h;
    if (this.min[0] === 0 && x < 0) x = -x;
    const fx = Math.min(Math.max((x - this.min[0]) / h, 0), nx - 1.001), fy = Math.min(Math.max((y - this.min[1]) / h, 0), ny - 1.001), fz = Math.min(Math.max((z - this.min[2]) / h, 0), nz - 1.001);
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, o = i + nx * (j + ny * k), V = this.v, a = nx, b = nx * ny;
    const c00 = V[o] + (V[o + 1] - V[o]) * u, c10 = V[o + a] + (V[o + a + 1] - V[o + a]) * u;
    const c01 = V[o + b] + (V[o + b + 1] - V[o + b]) * u, c11 = V[o + a + b] + (V[o + a + b + 1] - V[o + a + b]) * u;
    const c0 = c00 + (c10 - c00) * v, c1 = c01 + (c11 - c01) * v;
    return c0 + (c1 - c0) * w;
  }
}
