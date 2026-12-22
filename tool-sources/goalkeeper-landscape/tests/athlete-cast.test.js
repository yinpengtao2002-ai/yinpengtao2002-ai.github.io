import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAST } from "../src/three/athlete-cast.js";
import { HAIR_STYLES } from "../src/three/toy-body.js";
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

  it("drops a replay camera's shallow focus when play resumes", () => {
    const scene = readFileSync(new URL("../src/three/goalkeeper-scene.js", import.meta.url), "utf8");
    const framing = scene.slice(scene.indexOf("function applyRoleFraming()"));
    expect(framing.slice(0, 300)).toContain("camera.userData.lens = null");
  });
});
