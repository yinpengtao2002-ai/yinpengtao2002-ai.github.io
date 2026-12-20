import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSculptedMesh, REGION } from "../src/three/sculpted-athlete.js";

const load = (name) => {
  const b = readFileSync(new URL(`../public/assets/athletes/${name}.mesh`, import.meta.url));
  return parseSculptedMesh(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

describe("designed kit meshes", () => {
  for (const name of ["player", "keeper"]) {
    it(`${name}: every vertex is fully skinned and every piece of kit is there`, () => {
      const { kit, bodyIndex, bodyAo, bones } = load(name);
      const n = kit.attributes.position.count;
      const w = kit.attributes.skinWeight.array;
      const b = kit.attributes.skinIndex.array;
      for (let v = 0; v < n; v++) {
        expect(w[v * 4] + w[v * 4 + 1] + w[v * 4 + 2] + w[v * 4 + 3]).toBe(255);
        expect(Math.max(b[v * 4], b[v * 4 + 1], b[v * 4 + 2], b[v * 4 + 3])).toBeLessThan(bones.length);
      }
      expect(kit.index.array.reduce((m, i) => Math.max(m, i), 0)).toBe(n - 1);
      expect(bodyIndex.reduce((m, i) => Math.max(m, i), 0)).toBeLessThan(bodyAo.length);
      const seen = new Set(Array.from({ length: n }, (_, v) => kit.attributes.aRegion.getX(v)));
      const pieces = ["shirt", "collar", "shorts", "sock", "boot", "sole", "stud", "hair"];
      // The keeper's cuffs disappear into his gloves.
      if (name === "player") pieces.push("trim");
      else pieces.push("glovePalm", "gloveBack", "gloveFoam", "gloveStrap");
      for (const piece of pieces) expect(seen.has(REGION[piece]), piece).toBe(true);
    });

    it(`${name}: every vertex faces somewhere`, () => {
      const { normal } = load(name).kit.attributes;
      for (let v = 0; v < normal.count; v++) {
        const length = Math.hypot(normal.getX(v), normal.getY(v), normal.getZ(v));
        expect(length).toBeGreaterThan(0.5);
      }
    });

    it(`${name}: neither sock nor boot follows the other leg`, () => {
      const { kit, bones } = load(name);
      const { position: p, skinIndex: i, skinWeight: w } = kit.attributes;
      for (let v = 0; v < p.count; v++) {
        if (p.getY(v) > 0.5) continue;
        const other = p.getX(v) > 0 ? "_r" : "_l";
        for (let k = 0; k < 4; k++) if (w.getComponent(v, k) > 0.02) expect(bones[i.getComponent(v, k)].endsWith(other)).toBe(false);
      }
    });
  }
});
