import * as THREE from "three";

// Procedural modelling on top of the base character (all in its T-pose bind
// space, metres, +Z forward, +X the character's left):
//  * reshapeBody turns the stock "superhero" build into a footballer's: leaner
//    lats and chest, slimmer arms, neck, hands and thighs.
//  * buildGarments drapes real garments over that body: an untucked shirt that
//    hangs off the chest, loose shorts that flare at the hem, smooth boots and
//    padded keeper gloves. Each garment is a shell grown off the body surface,
//    smoothed so muscle detail no longer shows through the cloth, and skinned
//    with the body's own weights so it moves with the skeleton.

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const band = (v, a, b, f = 0.004) => smooth(a - f, a + f, v) * (1 - smooth(b - f, b + f, v));

// Same regions as the kit shader (see skinned-athlete.js).
export const KIT_REGIONS = {
  arm: (x, y) => (y > 1.33 ? 1 : 0) * smooth(0.2, 0.235, Math.abs(x)),
  collarTop: (x, z) => 1.545 - 0.05 * smooth(-0.01, 0.045, z) * (1 - smooth(0.035, 0.085, Math.abs(x))),
  sleeveEnd: (long) => (long ? 0.685 : 0.405),
  shirtHem: 0.945,
  shortsTop: 1.03,
  shortsHem: 0.69,
  bootTop: 0.128,
  gloveStart: 0.676,
};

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
    const arm = KIT_REGIONS.arm(v.x, v.y);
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

// ---------------------------------------------------------------------------
// Garment shells

function weld(pos) {
  const ids = new Int32Array(pos.count);
  const map = new Map();
  let next = 0;
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    let id = map.get(key);
    if (id === undefined) {
      id = next++;
      map.set(key, id);
    }
    ids[i] = id;
  }
  return { ids, count: next };
}

// garment: { id, weight(x, y, z) -> 0..1, offset(x, y, z, nx, ny, nz) -> metres,
//            minOffset, iterations }
function buildShell(geometry, welded, garment) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const index = geometry.index.array;
  const n = pos.count;
  const inRegion = new Float32Array(n);
  for (let i = 0; i < n; i++) inRegion[i] = garment.weight(pos.getX(i), pos.getY(i), pos.getZ(i));
  // Triangles touching the region (one ring beyond it so nothing is left bare).
  const tris = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t];
    const b = index[t + 1];
    const c = index[t + 2];
    if (Math.max(inRegion[a], inRegion[b], inRegion[c]) > 0.5) tris.push(a, b, c);
  }
  if (!tris.length) return null;
  const used = new Map();
  const verts = [];
  for (const v of tris) {
    if (!used.has(v)) {
      used.set(v, verts.length);
      verts.push(v);
    }
  }
  // Shell positions on welded vertices.
  const W = welded.count;
  const sx = new Float32Array(W);
  const sy = new Float32Array(W);
  const sz = new Float32Array(W);
  const bx = new Float32Array(W);
  const by = new Float32Array(W);
  const bz = new Float32Array(W);
  const nx = new Float32Array(W);
  const ny = new Float32Array(W);
  const nz = new Float32Array(W);
  const minOff = new Float32Array(W);
  const active = new Uint8Array(W);
  for (const v of verts) {
    const w = welded.ids[v];
    active[w] = 1;
    bx[w] = pos.getX(v);
    by[w] = pos.getY(v);
    bz[w] = pos.getZ(v);
    nx[w] += nor.getX(v);
    ny[w] += nor.getY(v);
    nz[w] += nor.getZ(v);
  }
  for (let w = 0; w < W; w++) {
    if (!active[w]) continue;
    const l = Math.hypot(nx[w], ny[w], nz[w]) || 1;
    nx[w] /= l;
    ny[w] /= l;
    nz[w] /= l;
    const off = garment.offset(bx[w], by[w], bz[w], nx[w], ny[w], nz[w]);
    const floor = typeof garment.minOffset === "function" ? garment.minOffset(bx[w], by[w], bz[w]) : garment.minOffset;
    minOff[w] = Math.min(off, floor);
    sx[w] = bx[w] + nx[w] * off;
    sy[w] = by[w] + ny[w] * off;
    sz[w] = bz[w] + nz[w] * off;
  }
  // Adjacency on the welded mesh.
  const neighbours = Array.from({ length: W }, () => []);
  for (let t = 0; t < tris.length; t += 3) {
    const a = welded.ids[tris[t]];
    const b = welded.ids[tris[t + 1]];
    const c = welded.ids[tris[t + 2]];
    neighbours[a].push(b, c);
    neighbours[b].push(a, c);
    neighbours[c].push(a, b);
  }
  // Drape: relax the shell (cloth bridges over muscle detail) while keeping it
  // outside the body.
  const tx = new Float32Array(W);
  const ty = new Float32Array(W);
  const tz = new Float32Array(W);
  for (let it = 0; it < garment.iterations; it++) {
    for (let w = 0; w < W; w++) {
      if (!active[w]) continue;
      const list = neighbours[w];
      if (!list.length) {
        tx[w] = sx[w];
        ty[w] = sy[w];
        tz[w] = sz[w];
        continue;
      }
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (const o of list) {
        ax += sx[o];
        ay += sy[o];
        az += sz[o];
      }
      const k = 0.5;
      tx[w] = sx[w] + (ax / list.length - sx[w]) * k;
      ty[w] = sy[w] + (ay / list.length - sy[w]) * k;
      tz[w] = sz[w] + (az / list.length - sz[w]) * k;
    }
    for (let w = 0; w < W; w++) {
      if (!active[w]) continue;
      const d = (tx[w] - bx[w]) * nx[w] + (ty[w] - by[w]) * ny[w] + (tz[w] - bz[w]) * nz[w];
      const lift = d < minOff[w] ? minOff[w] - d : 0;
      sx[w] = tx[w] + nx[w] * lift;
      sy[w] = ty[w] + ny[w] * lift;
      sz[w] = tz[w] + nz[w] * lift;
    }
  }
  // Smooth shell normals (area weighted, shared across UV seams).
  const fx = new Float32Array(W);
  const fy = new Float32Array(W);
  const fz = new Float32Array(W);
  for (let t = 0; t < tris.length; t += 3) {
    const a = welded.ids[tris[t]];
    const b = welded.ids[tris[t + 1]];
    const c = welded.ids[tris[t + 2]];
    const ux = sx[b] - sx[a];
    const uy = sy[b] - sy[a];
    const uz = sz[b] - sz[a];
    const vx = sx[c] - sx[a];
    const vy = sy[c] - sy[a];
    const vz = sz[c] - sz[a];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    for (const w of [a, b, c]) {
      fx[w] += cx;
      fy[w] += cy;
      fz[w] += cz;
    }
  }
  const m = verts.length;
  const out = {
    position: new Float32Array(m * 3),
    normal: new Float32Array(m * 3),
    body: new Float32Array(m * 3),
    bodyNormal: new Float32Array(m * 3),
    uv: new Float32Array(m * 2),
    skinIndex: new Uint16Array(m * 4),
    skinWeight: new Float32Array(m * 4),
    garment: new Float32Array(m).fill(garment.id),
    index: new Uint32Array(tris.length),
  };
  const uv = geometry.attributes.uv;
  const si = geometry.attributes.skinIndex;
  const sw = geometry.attributes.skinWeight;
  verts.forEach((v, j) => {
    const w = welded.ids[v];
    const l = Math.hypot(fx[w], fy[w], fz[w]) || 1;
    out.position.set([sx[w], sy[w], sz[w]], j * 3);
    out.normal.set([fx[w] / l, fy[w] / l, fz[w] / l], j * 3);
    out.body.set([bx[w], by[w], bz[w]], j * 3);
    out.bodyNormal.set([nor.getX(v), nor.getY(v), nor.getZ(v)], j * 3);
    if (uv) out.uv.set([uv.getX(v), uv.getY(v)], j * 2);
    out.skinIndex.set([si.getX(v), si.getY(v), si.getZ(v), si.getW(v)], j * 4);
    out.skinWeight.set([sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)], j * 4);
  });
  for (let t = 0; t < tris.length; t++) out.index[t] = used.get(tris[t]);
  return out;
}

function mergeShells(shells) {
  const list = shells.filter(Boolean);
  const total = list.reduce((s, x) => s + x.garment.length, 0);
  const totalIdx = list.reduce((s, x) => s + x.index.length, 0);
  const g = new THREE.BufferGeometry();
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const body = new Float32Array(total * 3);
  const bodyNormal = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const skinIndex = new Uint16Array(total * 4);
  const skinWeight = new Float32Array(total * 4);
  const garment = new Float32Array(total);
  const index = new Uint32Array(totalIdx);
  let v = 0;
  let k = 0;
  for (const s of list) {
    const n = s.garment.length;
    position.set(s.position, v * 3);
    normal.set(s.normal, v * 3);
    body.set(s.body, v * 3);
    bodyNormal.set(s.bodyNormal, v * 3);
    uv.set(s.uv, v * 2);
    skinIndex.set(s.skinIndex, v * 4);
    skinWeight.set(s.skinWeight, v * 4);
    garment.set(s.garment, v);
    for (let i = 0; i < s.index.length; i++) index[k + i] = s.index[i] + v;
    v += n;
    k += s.index.length;
  }
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("aBody", new THREE.BufferAttribute(body, 3));
  g.setAttribute("aBodyNormal", new THREE.BufferAttribute(bodyNormal, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
  g.setAttribute("aGarment", new THREE.BufferAttribute(garment, 1));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export const GARMENT = { shirt: 0, shorts: 1, boots: 2, gloves: 3 };

const garmentCache = new WeakMap();

// options: { longSleeves, keeper }
export function buildGarments(bodyGeometry, options) {
  const key = (options.longSleeves ? "L" : "S") + (options.keeper ? "K" : "O");
  let perBody = garmentCache.get(bodyGeometry);
  if (!perBody) {
    perBody = { welded: weld(bodyGeometry.attributes.position), variants: new Map() };
    garmentCache.set(bodyGeometry, perBody);
  }
  if (perBody.variants.has(key)) return perBody.variants.get(key);
  const R = KIT_REGIONS;
  const sleeveEnd = R.sleeveEnd(options.longSleeves);
  const shirt = buildShell(bodyGeometry, perBody.welded, {
    id: GARMENT.shirt,
    weight(x, y, z) {
      const arm = R.arm(x, y);
      const ax = Math.abs(x);
      const torso = (1 - arm) * band(y, R.shirtHem - 0.07, R.collarTop(x, z));
      const sleeve = arm * (1 - smooth(sleeveEnd - 0.004, sleeveEnd + 0.004, ax));
      return Math.max(torso, sleeve);
    },
    offset(x, y, z) {
      const arm = R.arm(x, y);
      const ax = Math.abs(x);
      if (arm > 0.5) {
        // Sleeves: roomy at the shoulder, flared at a short-sleeve hem, snug cuff.
        const toHem = smooth(sleeveEnd - 0.12, sleeveEnd, ax);
        return options.longSleeves ? 0.012 + 0.004 * toHem : 0.016 + 0.016 * toHem;
      }
      const neck = 1 - smooth(R.collarTop(x, z) - 0.05, R.collarTop(x, z) - 0.015, y);
      // Below the chest the shirt falls straight instead of following the waist.
      const hang = 0.026 * smooth(1.28, 0.98, y) + 0.012 * smooth(0.99, 0.91, y);
      return 0.008 + 0.008 * neck + hang * neck;
    },
    // Where it hangs over the waistband the shirt always stays outside the
    // shorts (whose shell sits up to ~2 cm off the hips).
    minOffset: (x, y) => 0.008 + 0.022 * smooth(1.1, 1.03, y),
    iterations: 10,
  });
  const shorts = buildShell(bodyGeometry, perBody.welded, {
    id: GARMENT.shorts,
    weight(x, y) {
      return (1 - R.arm(x, y)) * band(y, R.shortsHem, R.shortsTop);
    },
    offset(x, y) {
      const ax = Math.abs(x);
      // Loose legs that flare towards the hem; tighter at the crotch.
      const flare = smooth(0.9, 0.7, y) * (0.35 + 0.65 * smooth(0.03, 0.1, ax));
      return 0.012 + 0.03 * flare;
    },
    minOffset: 0.01,
    iterations: 8,
  });
  const boots = buildShell(bodyGeometry, perBody.welded, {
    id: GARMENT.boots,
    weight(x, y) {
      return (1 - R.arm(x, y)) * (1 - smooth(R.bootTop - 0.004, R.bootTop + 0.004, y));
    },
    offset(x, y) {
      return 0.006 + 0.004 * smooth(0.1, 0.13, y);
    },
    minOffset: 0.004,
    iterations: 14,
  });
  const gloves = options.keeper
    ? buildShell(bodyGeometry, perBody.welded, {
        id: GARMENT.gloves,
        weight(x, y) {
          return R.arm(x, y) * smooth(R.gloveStart - 0.004, R.gloveStart + 0.004, Math.abs(x));
        },
        offset(x) {
          const ax = Math.abs(x);
          // Padded palm and backhand, slimmer fingers, chunky wrist strap.
          return 0.011 + 0.008 * (1 - smooth(0.8, 0.84, ax)) + 0.006 * (1 - smooth(0.69, 0.72, ax));
        },
        minOffset: 0.009,
        iterations: 5,
      })
    : null;
  const geometry = mergeShells([shirt, shorts, boots, gloves]);
  perBody.variants.set(key, geometry);
  return geometry;
}

// ---------------------------------------------------------------------------
// Self-collision extents derived from the garment shell offsets above.
// These are the outer-surface thicknesses used by self-collision.js so the
// collider matches the shirt / shorts / boots / gloves shells rather than the
// slimmer undressed skeleton. Values are metres at the 1.81 m bind scale.

export function garmentCollisionProfile(options = {}) {
  const longSleeves = Boolean(options.longSleeves);
  const keeper = Boolean(options.keeper);
  // Shirt shell: torso hang avg ~0.030 at the waist, ~0.016 on the chest;
  // short-sleeve flare up to ~0.032 at the hem, long sleeve ~0.012–0.016.
  // Shorts: ~0.012–0.022 at the hip, flare ~0.020–0.040 toward the hem.
  // Boots: ~0.006–0.010. Keeper gloves: ~0.011–0.025 padded palm / strap.
  return {
    longSleeves,
    keeper,
    // Joint-local half extents (x lateral, y along bone, z depth) for the
    // shirt outer surface on pelvis / spine / chest.
    torso: [
      ["pelvis", [0, 0.0, 0.038], [0.185, 0.125, 0.14]],
      ["spine", [0, 0.1, 0.018], [0.175, 0.115, 0.145]],
      ["chest", [0, 0.08, -0.015], [0.175, 0.135, 0.145]],
    ],
    head: ["head", [0, 0.1, 0.025], 0.115],
    // Limb sample radii = flesh + local garment only (not the opposing shirt).
    // Mid-upper-arm samples keep short-sleeve / long-sleeve flare in the proxy;
    // shell-surface tests (garment-shell-measure.js) are the authority for
    // raised-arm frames where a shoulder→elbow segment can sit near the chest.
    armPoints: keeper
      ? [
          ["shoulder", "elbow", 0.45, 0.055 + 0.014],
          ["elbow", null, 0, 0.055 + 0.014],
          ["elbow", "wrist", 0.5, 0.048 + 0.018],
          ["wrist", null, 0, 0.045 + 0.022],
          ["hand", null, 0, 0.05 + 0.022],
        ]
      : [
          ["shoulder", "elbow", 0.4, 0.055 + (longSleeves ? 0.014 : 0.028)],
          ["elbow", null, 0, 0.055 + (longSleeves ? 0.014 : 0)],
          ["elbow", "wrist", 0.5, 0.048 + (longSleeves ? 0.01 : 0)],
          ["wrist", null, 0, 0.045],
          ["hand", null, 0, 0.05],
        ],
    legPoints: [
      ["knee", null, 0, 0.065 + 0.022],
      ["knee", "ankle", 0.5, 0.062 + 0.006],
      ["ankle", null, 0, 0.05 + 0.01],
      ["toe", null, 0, 0.048 + 0.01],
    ],
    thighRadiusForArm: 0.095 + 0.022,
    thighRadiusForLeg: 0.098 + 0.022,
    shinRadius: 0.065 + 0.006,
    footRadius: 0.05 + 0.01,
  };
}
