// Contact points are in bind space. Only vertices inside the struck patch move;
// a jersey print or a glove pad inside the patch follows the surface beneath it.
export function createKeeperImpactSkin(bones) {
  const originals = new WeakMap(),
    patches = new WeakMap();
  let active = [];
  function patch(hit, ground) {
    if (patches.has(hit)) return patches.get(hit);
    const g = bones[hit.bone].geometry,
      pos = g.attributes.position,
      normal = g.attributes.normal;
    if (!originals.has(g)) originals.set(g, { p: pos.array.slice(), n: normal.array.slice() });
    const { p, n } = originals.get(g),
      ids = [],
      shifts = [],
      slopes = [];
    const radius =
      hit.bone === "body"
        ? 0.19
        : hit.bone === "head"
          ? 0.082
          : hit.bone.startsWith("glove")
            ? 0.105
            : 0.129;
    const depth =
      (ground ? 0.76 : 1) * (hit.bone === "head" ? 0.012 : hit.bone.startsWith("boot") ? 0.018 : 0.041);
    const d = hit.direction;
    // The scoring collider is a capsule; project its contact onto the actual fabric/latex.
    let closest = Infinity,
      center = 0;
    for (let i = 0; i < p.length; i += 3) {
      const dist =
        (p[i] - hit.point.x) ** 2 + (p[i + 1] - hit.point.y) ** 2 + (p[i + 2] - hit.point.z) ** 2;
      if (dist < closest) {
        closest = dist;
        center = i;
      }
    }
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] - p[center],
        y = p[i + 1] - p[center + 1],
        z = p[i + 2] - p[center + 2];
      const u = 1 - (x * x + y * y + z * z) / (radius * radius);
      if (u <= 0) continue;
      const w = depth * u * u,
        dot = x * d.x + y * d.y + z * d.z;
      ids.push(i);
      shifts.push(
        w * (d.x + (0.2 * (x - dot * d.x)) / radius),
        w * (d.y + (0.2 * (y - dot * d.y)) / radius),
        w * (d.z + (0.2 * (z - dot * d.z)) / radius),
      );
      const slope = (4 * depth * u * (n[i] * d.x + n[i + 1] * d.y + n[i + 2] * d.z)) / (radius * radius);
      slopes.push(slope * x, slope * y, slope * z);
    }
    const result = { g, p, n, ids, shifts, slopes };
    patches.set(hit, result);
    return result;
  }
  function write(m, amount, reset) {
    const { g, p, n, ids, shifts, slopes } = m,
      pos = g.attributes.position,
      normal = g.attributes.normal;
    for (let j = 0; j < ids.length; j++) {
      const i = ids[j],
        k = j * 3;
      for (let c = 0; c < 3; c++) {
        if (reset) {
          pos.array[i + c] = p[i + c];
          normal.array[i + c] = n[i + c];
        } else {
          pos.array[i + c] += amount * shifts[k + c];
          normal.array[i + c] += amount * slopes[k + c];
        }
      }
    }
    pos.needsUpdate = normal.needsUpdate = true;
  }
  return function update({ ballHit, ballFlex, supports }) {
    if (!active.length && !(ballFlex > 0.001 || supports?.length)) return;
    const next = [];
    if (ballFlex > 0.001) next.push([patch(ballHit, false), ballFlex]);
    for (const {hit, compression} of supports || []) {
      if (compression > 0.001) next.push([patch(hit, true), compression]);
    }
    if (active.length === next.length && active.every(([m, a], i) => m === next[i][0] && a === next[i][1]))
      return;
    for (const [m] of active) write(m, 0, true);
    for (const [m, a] of next) write(m, a, false);
    active = next;
  };
}
