import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LuminosityHighPassShader } from "three/addons/shaders/LuminosityHighPassShader.js";
import { createDeckGeometry } from "../src/three/stadium.js";
import { guardTexel } from "../src/three/goalkeeper-scene.js";

// One invalid pixel in the scene is blurred by the bloom into a black block
// covering half the picture. These keep the known sources out, and the guard in.
describe("replays do not flash black", () => {
  it("builds the stands without triangles that face nowhere", () => {
    const tiers = [
      { d0: 0, depth: 14, h0: 0.9, rise: 9.2, rows: 18 },
      { d0: 17, depth: 13, h0: 13.2, rise: 9.4, rows: 15 },
      { d0: 0, depth: 13, h0: 0.9, rise: 8.6, rows: 16 },
      { d0: 0, depth: 10, h0: 0.4, rise: 6, rows: 10 },
    ];
    for (const tier of tiers) {
      const { index, attributes } = createDeckGeometry(tier, 6);
      const used = index ? Array.from(index.array) : Array.from({ length: attributes.position.count }, (_, i) => i);
      expect(used.length).toBeGreaterThan(tier.rows * 12);
      const { normal } = attributes;
      const shortest = Math.min(...used.map((i) => Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))));
      expect(shortest).toBeGreaterThan(0.99);
    }
  });

  it("filters invalid pixels before the bloom blurs them", () => {
    const guarded = guardTexel(LuminosityHighPassShader.fragmentShader);
    expect(guarded).toContain("finiteTexel( texture2D( tDiffuse, vUv ) )");
    expect(() => guardTexel("void main(){}")).toThrow();
  });

  it("never raises a possibly negative pitch coordinate with pow()", () => {
    const stadium = readFileSync(new URL("../src/three/stadium.js", import.meta.url), "utf8");
    expect(stadium).not.toMatch(/pow\(\(?p\./);
  });
});
