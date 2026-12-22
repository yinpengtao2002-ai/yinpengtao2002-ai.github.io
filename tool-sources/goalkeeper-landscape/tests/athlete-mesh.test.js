import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BONES, HAIR_STYLES, REGION } from "../src/three/toy-body.js";
import { parseFigure } from "../src/three/toy-figure.js";

const file = readFileSync(new URL("../public/assets/athletes/figure.mesh", import.meta.url));
const figure = parseFigure(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const regions = (g) => new Set(Array.from({ length: g.attributes.aReg.count }, (_, v) => Math.round(g.attributes.aReg.getX(v))));

function expectSound(g) {
  const { position, normal } = g.attributes;
  expect(position.array.every(Number.isFinite)).toBe(true);
  for (let v = 0; v < normal.count; v++) expect(Math.hypot(normal.getX(v), normal.getY(v), normal.getZ(v))).toBeGreaterThan(0.5);
  expect(g.index.array.reduce((m, i) => Math.max(m, i), 0)).toBe(position.count - 1);
}

describe("the figure", () => {
  for (const name of ["player", "keeper"]) {
    it(`${name}: is whole, fully skinned and wears his kit`, () => {
      const g = figure[name];
      expectSound(g);
      const w = g.attributes.skinWeight.array, b = g.attributes.skinIndex.array;
      for (let v = 0; v < g.attributes.position.count; v++) {
        expect(w[v * 4] + w[v * 4 + 1] + w[v * 4 + 2] + w[v * 4 + 3]).toBe(255);
        expect(Math.max(b[v * 4], b[v * 4 + 1], b[v * 4 + 2], b[v * 4 + 3])).toBeLessThan(BONES.length);
      }
      const seen = regions(g);
      for (const piece of ["skin", "shirt", "shorts", "sock", "boot", "sole"]) expect(seen.has(REGION[piece]), piece).toBe(true);
      expect(seen.has(REGION.glove)).toBe(name === "keeper");
      for (const key of ["head", "headSize", "hem", "chest", "cuff", "sockTop"]) expect(g.userData[key], key).toBeDefined();
    });

    it(`${name}: no leg follows the other`, () => {
      const { position: p, skinIndex: i, skinWeight: w } = figure[name].attributes;
      for (let v = 0; v < p.count; v++) {
        if (p.getY(v) > 0.35) continue; // above it, the crotch of his shorts
        const other = p.getX(v) > 0 ? "R" : "L";
        for (let k = 0; k < 4; k++) if (w.getComponent(v, k) > 0.02) expect(BONES[i.getComponent(v, k)].endsWith(other)).toBe(false);
      }
    });
  }

  it("has a sound mesh for every hairstyle", () => {
    for (const style of HAIR_STYLES) {
      expectSound(figure.hair[style]);
      expect(regions(figure.hair[style]).has(REGION.hair)).toBe(true);
    }
  });
});
