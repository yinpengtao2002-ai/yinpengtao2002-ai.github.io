import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SphereGeometry, Vector3 } from "three";
import { CAST } from "../src/three/athlete-cast.js";
import { shapeFace } from "../src/three/athlete-face.js";
import { createSkull, groom, HAIR_STYLES } from "../src/three/hair-groom.js";
import { CHEER_NAMES } from "../src/game/reaction-motion.js";

const everyone = [...CAST.home, ...CAST.away, CAST.homeKeeper, CAST.awayKeeper];

describe("the cast", () => {
  it("gives every man his own face and a haircut that exists", () => {
    expect(new Set(everyone.map((p) => JSON.stringify(p.face))).size).toBe(everyone.length);
    for (const p of everyone) expect(HAIR_STYLES).toContain(p.hairStyle);
    for (const team of [CAST.home, CAST.away]) {
      expect(new Set(team.map((p) => p.hairStyle)).size).toBe(team.length);
      expect(new Set(team.map((p) => p.number)).size).toBe(team.length);
      for (const p of team) expect(CHEER_NAMES).toContain(p.cheer);
    }
  });

  it("bends a face believably and mirrored, and leaves the crown to the hair", () => {
    for (const { face } of everyone) {
      for (const [x, y, z] of [[0.03, 1.7, 0.09], [0.05, 1.64, 0.05], [0.01, 1.655, 0.112], [0.02, 1.6, 0.08]]) {
        const a = shapeFace(new Vector3(x, y, z), face);
        const b = shapeFace(new Vector3(-x, y, z), face);
        expect(a.distanceTo(new Vector3(x, y, z))).toBeLessThan(0.018);
        expect(a.x).toBeCloseTo(-b.x, 6);
      }
      expect(shapeFace(new Vector3(0.02, 1.8, 0.02), face).distanceTo(new Vector3(0.02, 1.8, 0.02))).toBeLessThan(0.0015);
    }
  });

  it("grows hair without a broken vertex, the same every time", () => {
    const head = new SphereGeometry(0.09, 48, 32);
    head.translate(0, 1.712, -0.012);
    const skull = createSkull(head);
    for (const p of everyone) {
      const options = { style: p.hairStyle, face: p.face, beard: p.beard, brows: p.brows, band: p.band, seed: p.seed };
      const made = groom(skull, options);
      for (const g of [made.hair, made.facial, made.band]) {
        if (!g) continue;
        for (const name of ["position", "normal"]) expect(g.attributes[name].array.every(Number.isFinite), `${p.hairStyle} ${name}`).toBe(true);
      }
      expect(made.hair.index.count).toBeGreaterThan(3000);
      expect(groom(skull, options).hair.attributes.position.array).toEqual(made.hair.attributes.position.array);
    }
  });

  it("drops a replay camera's shallow focus when play resumes", () => {
    const scene = readFileSync(new URL("../src/three/goalkeeper-scene.js", import.meta.url), "utf8");
    const framing = scene.slice(scene.indexOf("function applyRoleFraming()"));
    expect(framing.slice(0, 300)).toContain("camera.userData.lens = null");
  });
});
