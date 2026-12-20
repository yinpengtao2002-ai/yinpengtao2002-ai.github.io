// Offline mesh tools for the sculpted footballers: sparse surface nets over a
// signed-distance field, projection back onto the surface, and quadric edge
// collapse that keeps detail where the curvature is (face, hands, kit edges).

// ---------------------------------------------------------------------------
// Sparse surface nets

export function polygonize(sdf, bounds, h, { block = 8, margin = 0.004, log = () => {} } = {}) {
  const [min, max] = bounds;
  const nx = Math.ceil((max[0] - min[0]) / h);
  const ny = Math.ceil((max[1] - min[1]) / h);
  const nz = Math.ceil((max[2] - min[2]) / h);
  const B = block;
  const nbx = Math.ceil(nx / B), nby = Math.ceil(ny / B), nbz = Math.ceil(nz / B);
  const half = (h * B * Math.sqrt(3)) / 2;
  const blocks = new Map();
  const S = B + 1;
  const p = [0, 0, 0];
  let evaluated = 0;
  for (let bz = 0; bz < nbz; bz++) {
    for (let by = 0; by < nby; by++) {
      for (let bx = 0; bx < nbx; bx++) {
        p[0] = min[0] + (bx * B + B / 2) * h;
        p[1] = min[1] + (by * B + B / 2) * h;
        p[2] = min[2] + (bz * B + B / 2) * h;
        const d = sdf(p);
        if (Math.abs(d) > half + margin) continue;
        const vals = new Float32Array(S * S * S);
        for (let k = 0; k < S; k++) {
          for (let j = 0; j < S; j++) {
            for (let i = 0; i < S; i++) {
              p[0] = min[0] + (bx * B + i) * h;
              p[1] = min[1] + (by * B + j) * h;
              p[2] = min[2] + (bz * B + k) * h;
              vals[i + S * (j + S * k)] = sdf(p);
            }
          }
        }
        evaluated++;
        blocks.set(bx + nbx * (by + nby * bz), vals);
      }
    }
  }
  log(`  sampled ${evaluated} blocks`);

  const positions = [];
  const cellVertex = new Map();
  const cellKey = (i, j, k) => i + nx * (j + ny * k);
  const corner = new Float64Array(8);
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const OFF = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const cells = [];
  for (const [key, vals] of blocks) {
    const bx = key % nbx;
    const by = Math.floor(key / nbx) % nby;
    const bz = Math.floor(key / (nbx * nby));
    for (let k = 0; k < B; k++) {
      for (let j = 0; j < B; j++) {
        for (let i = 0; i < B; i++) {
          const gi = bx * B + i, gj = by * B + j, gk = bz * B + k;
          if (gi >= nx || gj >= ny || gk >= nz) continue;
          let neg = 0;
          for (let c = 0; c < 8; c++) {
            const o = OFF[c];
            corner[c] = vals[i + o[0] + S * (j + o[1] + S * (k + o[2]))];
            if (corner[c] < 0) neg++;
          }
          if (neg === 0 || neg === 8) continue;
          let sx = 0, sy = 0, sz = 0, n = 0;
          for (const [a, b] of EDGES) {
            const va = corner[a], vb = corner[b];
            if ((va < 0) === (vb < 0)) continue;
            const t = va / (va - vb);
            const oa = OFF[a], ob = OFF[b];
            sx += oa[0] + (ob[0] - oa[0]) * t;
            sy += oa[1] + (ob[1] - oa[1]) * t;
            sz += oa[2] + (ob[2] - oa[2]) * t;
            n++;
          }
          cellVertex.set(cellKey(gi, gj, gk), positions.length / 3);
          positions.push(min[0] + (gi + sx / n) * h, min[1] + (gj + sy / n) * h, min[2] + (gk + sz / n) * h);
          // Edges from the min corner along +x, +y, +z: store their signs.
          cells.push(gi, gj, gk, corner[0] < 0 ? 1 : 0, corner[1] < 0 ? 1 : 0, corner[2] < 0 ? 1 : 0, corner[4] < 0 ? 1 : 0);
        }
      }
    }
  }
  const indices = [];
  const quad = (a, b, c, d, flip) => {
    if (a == null || b == null || c == null || d == null) return;
    if (flip) [b, d] = [d, b];
    // Split along the shorter diagonal.
    const d1 = dist2(positions, a, c), d2 = dist2(positions, b, d);
    if (d1 <= d2) indices.push(a, b, c, a, c, d);
    else indices.push(a, b, d, b, c, d);
  };
  const V = (i, j, k) => cellVertex.get(cellKey(i, j, k));
  for (let c = 0; c < cells.length; c += 7) {
    const i = cells[c], j = cells[c + 1], k = cells[c + 2];
    const s0 = cells[c + 3];
    // +x edge: shared by cells (i, j-1..j, k-1..k)
    if (s0 !== cells[c + 4] && j > 0 && k > 0) quad(V(i, j - 1, k - 1), V(i, j, k - 1), V(i, j, k), V(i, j - 1, k), s0 === 0);
    if (s0 !== cells[c + 5] && i > 0 && k > 0) quad(V(i - 1, j, k - 1), V(i - 1, j, k), V(i, j, k), V(i, j, k - 1), s0 === 0);
    if (s0 !== cells[c + 6] && i > 0 && j > 0) quad(V(i - 1, j - 1, k), V(i, j - 1, k), V(i, j, k), V(i - 1, j, k), s0 === 0);
  }
  return { positions: Float64Array.from(positions), indices: Uint32Array.from(indices) };
}

function dist2(P, a, b) {
  const x = P[a * 3] - P[b * 3], y = P[a * 3 + 1] - P[b * 3 + 1], z = P[a * 3 + 2] - P[b * 3 + 2];
  return x * x + y * y + z * z;
}

export function gradient(sdf, p, e = 0.0005) {
  const q = [p[0], p[1], p[2]];
  const g = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    q[a] = p[a] + e;
    const d1 = sdf(q);
    q[a] = p[a] - e;
    const d0 = sdf(q);
    q[a] = p[a];
    g[a] = (d1 - d0) / (2 * e);
  }
  const l = Math.hypot(g[0], g[1], g[2]) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
}

// Neighbour lists from a triangle index buffer.
export function vertexNeighbours(n, indices) {
  const nb = Array.from({ length: n }, () => []);
  for (let f = 0; f < indices.length; f += 3) {
    for (let e = 0; e < 3; e++) {
      const a = indices[f + e], b = indices[f + ((e + 1) % 3)];
      if (!nb[a].includes(b)) nb[a].push(b);
      if (!nb[b].includes(a)) nb[b].push(a);
    }
  }
  return nb;
}

// Relax the surface-nets terracing (tangential smoothing), then project every
// vertex back onto the zero level set.
export function relaxAndProject(sdf, mesh, { iterations = 2, project = 3 } = {}) {
  const P = mesh.positions;
  const n = P.length / 3;
  const nb = vertexNeighbours(n, mesh.indices);
  const tmp = new Float64Array(P.length);
  const p = [0, 0, 0];
  for (let it = 0; it < iterations; it++) {
    for (let v = 0; v < n; v++) {
      const list = nb[v];
      if (!list.length) {
        tmp[v * 3] = P[v * 3];
        tmp[v * 3 + 1] = P[v * 3 + 1];
        tmp[v * 3 + 2] = P[v * 3 + 2];
        continue;
      }
      let x = 0, y = 0, z = 0;
      for (const u of list) {
        x += P[u * 3];
        y += P[u * 3 + 1];
        z += P[u * 3 + 2];
      }
      tmp[v * 3] = x / list.length;
      tmp[v * 3 + 1] = y / list.length;
      tmp[v * 3 + 2] = z / list.length;
    }
    for (let v = 0; v < n; v++) {
      p[0] = tmp[v * 3];
      p[1] = tmp[v * 3 + 1];
      p[2] = tmp[v * 3 + 2];
      for (let k = 0; k < project; k++) {
        const d = sdf(p);
        if (Math.abs(d) < 1e-5) break;
        const g = gradient(sdf, p);
        p[0] -= g[0] * d;
        p[1] -= g[1] * d;
        p[2] -= g[2] * d;
      }
      P[v * 3] = p[0];
      P[v * 3 + 1] = p[1];
      P[v * 3 + 2] = p[2];
    }
  }
  return mesh;
}

// ---------------------------------------------------------------------------
// Quadric edge-collapse decimation (Garland & Heckbert). `locked` vertices
// (kit seams) never move, so the borders between materials stay crisp.

export function decimate(mesh, targetFaces, { locked = null, log = () => {} } = {}) {
  const P = Float64Array.from(mesh.positions);
  const nV = P.length / 3;
  const F = Int32Array.from(mesh.indices);
  const nF = F.length / 3;
  const alive = new Uint8Array(nF).fill(1);
  const vAlive = new Uint8Array(nV).fill(1);
  const version = new Uint32Array(nV);
  const Q = new Float64Array(nV * 10);
  const vFaces = Array.from({ length: nV }, () => []);
  for (let f = 0; f < nF; f++) for (let e = 0; e < 3; e++) vFaces[F[f * 3 + e]].push(f);

  const faceNormal = (a, b, c, out) => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    out[0] = uy * vz - uz * vy;
    out[1] = uz * vx - ux * vz;
    out[2] = ux * vy - uy * vx;
    return out;
  };
  const nrm = [0, 0, 0];
  for (let f = 0; f < nF; f++) {
    const a = F[f * 3], b = F[f * 3 + 1], c = F[f * 3 + 2];
    faceNormal(a, b, c, nrm);
    const l = Math.hypot(nrm[0], nrm[1], nrm[2]);
    if (l < 1e-14) continue;
    const area = l / 2;
    const nx = nrm[0] / l, ny = nrm[1] / l, nz = nrm[2] / l;
    const d = -(nx * P[a * 3] + ny * P[a * 3 + 1] + nz * P[a * 3 + 2]);
    const q = [nx * nx, nx * ny, nx * nz, nx * d, ny * ny, ny * nz, ny * d, nz * nz, nz * d, d * d];
    for (const v of [a, b, c]) for (let i = 0; i < 10; i++) Q[v * 10 + i] += q[i] * area;
  }

  const cost = (q, x, y, z) =>
    q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x +
    q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const qs = new Float64Array(10);
  const target = [0, 0, 0];
  function evaluate(u, v) {
    for (let i = 0; i < 10; i++) qs[i] = Q[u * 10 + i] + Q[v * 10 + i];
    const lu = locked && locked[u], lv = locked && locked[v];
    if (lu && lv) return Infinity;
    if (lu || lv) {
      const w = lu ? u : v;
      target[0] = P[w * 3];
      target[1] = P[w * 3 + 1];
      target[2] = P[w * 3 + 2];
      return cost(qs, target[0], target[1], target[2]);
    }
    // Solve for the optimal point; fall back to the best of the ends and middle.
    const a = qs[0], b = qs[1], c = qs[2], d = qs[4], e = qs[5], f = qs[7];
    const det = a * (d * f - e * e) - b * (b * f - c * e) + c * (b * e - c * d);
    if (Math.abs(det) > 1e-12) {
      const r0 = -qs[3], r1 = -qs[6], r2 = -qs[8];
      const x = (r0 * (d * f - e * e) - b * (r1 * f - e * r2) + c * (r1 * e - d * r2)) / det;
      const y = (a * (r1 * f - e * r2) - r0 * (b * f - c * e) + c * (b * r2 - r1 * c)) / det;
      const z = (a * (d * r2 - r1 * e) - b * (b * r2 - r1 * c) + r0 * (b * e - c * d)) / det;
      // Only trust the optimum near the edge.
      const mx = (P[u * 3] + P[v * 3]) / 2, my = (P[u * 3 + 1] + P[v * 3 + 1]) / 2, mz = (P[u * 3 + 2] + P[v * 3 + 2]) / 2;
      const el = Math.sqrt(dist2(P, u, v));
      if (Math.hypot(x - mx, y - my, z - mz) < el * 1.5) {
        target[0] = x;
        target[1] = y;
        target[2] = z;
        return cost(qs, x, y, z);
      }
    }
    let best = Infinity;
    for (const t of [0, 0.5, 1]) {
      const x = P[u * 3] + (P[v * 3] - P[u * 3]) * t;
      const y = P[u * 3 + 1] + (P[v * 3 + 1] - P[u * 3 + 1]) * t;
      const z = P[u * 3 + 2] + (P[v * 3 + 2] - P[u * 3 + 2]) * t;
      const cst = cost(qs, x, y, z);
      if (cst < best) {
        best = cst;
        target[0] = x;
        target[1] = y;
        target[2] = z;
      }
    }
    return best;
  }

  // Binary heap of edge candidates.
  const hc = [], hu = [], hv = [], hs = [], hx = [], hy = [], hz = [];
  const heap = [];
  const less = (i, j) => hc[heap[i]] < hc[heap[j]];
  const swap = (i, j) => {
    const t = heap[i];
    heap[i] = heap[j];
    heap[j] = t;
  };
  function push(u, v) {
    if (u === v) return;
    const c = evaluate(u, v);
    if (!Number.isFinite(c)) return;
    const id = hc.length;
    hc.push(c);
    hu.push(u);
    hv.push(v);
    hs.push(version[u] + version[v] * 65536);
    hx.push(target[0]);
    hy.push(target[1]);
    hz.push(target[2]);
    heap.push(id);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(i, p)) break;
      swap(i, p);
      i = p;
    }
  }
  function pop() {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && less(l, m)) m = l;
        if (r < heap.length && less(r, m)) m = r;
        if (m === i) break;
        swap(i, m);
        i = m;
      }
    }
    return top;
  }
  const neighbours = (v) => {
    const s = new Set();
    for (const f of vFaces[v]) {
      if (!alive[f]) continue;
      for (let e = 0; e < 3; e++) s.add(F[f * 3 + e]);
    }
    s.delete(v);
    return s;
  };
  for (let f = 0; f < nF; f++) {
    for (let e = 0; e < 3; e++) {
      const a = F[f * 3 + e], b = F[f * 3 + ((e + 1) % 3)];
      if (a < b) push(a, b);
    }
  }

  let faces = nF;
  const n0 = [0, 0, 0], n1 = [0, 0, 0];
  const saved = [0, 0, 0];
  let steps = 0;
  while (faces > targetFaces && heap.length) {
    const id = pop();
    let u = hu[id], v = hv[id];
    if (!vAlive[u] || !vAlive[v]) continue;
    if (hs[id] !== version[u] + version[v] * 65536) continue;
    // Keep the locked end.
    if (locked && locked[u]) [u, v] = [v, u];
    // u is removed, v is kept and moved to the target.
    const nu = neighbours(u), nv = neighbours(v);
    if (!nu.has(v)) continue;
    let common = 0;
    for (const w of nu) if (nv.has(w)) common++;
    if (common !== 2) continue;
    const tx = hx[id], ty = hy[id], tz = hz[id];
    // Reject flips and slivers.
    let ok = true;
    for (const w of [u, v]) {
      saved[0] = P[w * 3];
      saved[1] = P[w * 3 + 1];
      saved[2] = P[w * 3 + 2];
    }
    const old = [P[u * 3], P[u * 3 + 1], P[u * 3 + 2], P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    for (const w of [u, v]) {
      for (const f of vFaces[w]) {
        if (!alive[f]) continue;
        const a = F[f * 3], b = F[f * 3 + 1], c = F[f * 3 + 2];
        if ((a === u || b === u || c === u) && (a === v || b === v || c === v)) continue;
        faceNormal(a, b, c, n0);
        P[u * 3] = tx; P[u * 3 + 1] = ty; P[u * 3 + 2] = tz;
        P[v * 3] = tx; P[v * 3 + 1] = ty; P[v * 3 + 2] = tz;
        faceNormal(a, b, c, n1);
        const l0 = Math.hypot(n0[0], n0[1], n0[2]), l1 = Math.hypot(n1[0], n1[1], n1[2]);
        let quality = 0;
        if (l1 > 1e-14) {
          const e2 = dist2(P, a, b) + dist2(P, b, c) + dist2(P, c, a);
          quality = (2 * Math.sqrt(3) * l1) / e2;
        }
        P[u * 3] = old[0]; P[u * 3 + 1] = old[1]; P[u * 3 + 2] = old[2];
        P[v * 3] = old[3]; P[v * 3 + 1] = old[4]; P[v * 3 + 2] = old[5];
        if (l0 < 1e-14) continue;
        if ((n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]) / (l0 * (l1 || 1)) < 0.3 || quality < 0.12) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
    }
    if (!ok) continue;
    // Collapse u into v.
    P[v * 3] = tx;
    P[v * 3 + 1] = ty;
    P[v * 3 + 2] = tz;
    for (let i = 0; i < 10; i++) Q[v * 10 + i] += Q[u * 10 + i];
    for (const f of vFaces[u]) {
      if (!alive[f]) continue;
      const a = F[f * 3], b = F[f * 3 + 1], c = F[f * 3 + 2];
      if (a === v || b === v || c === v) {
        alive[f] = 0;
        faces--;
        continue;
      }
      for (let e = 0; e < 3; e++) if (F[f * 3 + e] === u) F[f * 3 + e] = v;
      vFaces[v].push(f);
    }
    vAlive[u] = 0;
    vFaces[u] = [];
    vFaces[v] = vFaces[v].filter((f) => alive[f]);
    version[v]++;
    for (const w of neighbours(v)) {
      version[w]++;
    }
    for (const w of neighbours(v)) {
      push(v, w);
      for (const x of neighbours(w)) if (x !== v) push(w, x);
    }
    if (++steps % 50000 === 0) log(`  decimate: ${faces} faces`);
  }
  // Compact.
  const remap = new Int32Array(nV).fill(-1);
  const pos = [];
  const idx = [];
  for (let f = 0; f < nF; f++) {
    if (!alive[f]) continue;
    for (let e = 0; e < 3; e++) {
      const v = F[f * 3 + e];
      if (remap[v] < 0) {
        remap[v] = pos.length / 3;
        pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      }
      idx.push(remap[v]);
    }
  }
  return { positions: Float64Array.from(pos), indices: Uint32Array.from(idx), remap };
}
