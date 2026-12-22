import { describe, expect, it } from "vitest";
import { armShares, clavicleAnswer, ELBOW_X } from "../src/three/arm-rig.js";

const sum = (a) => a.reduce((x, y) => x + y, 0);

describe("arm rig", () => {
  it("hands the arm over from torso to wrist without gaps or jumps", () => {
    let last = null;
    for (let x = 0.14; x < 0.7; x += 0.002) {
      const bend = Math.min(1, Math.max(0, (x - ELBOW_X + 0.05) / 0.1));
      const s = Float32Array.from(armShares(x, 1.45, bend));
      s.forEach((w) => expect(w).toBeGreaterThanOrEqual(-1e-6));
      expect(sum(s)).toBeLessThanOrEqual(1 + 1e-6);
      if (last) s.forEach((w, i) => expect(Math.abs(w - last[i])).toBeLessThan(0.12));
      last = s;
    }
    expect(sum(armShares(0.14, 1.45, 0))).toBeCloseTo(0, 5);
    expect(sum(armShares(0.3, 1.45, 0))).toBeCloseTo(1, 5);
  });

  it("mirrors left and right", () => {
    expect([...armShares(-0.3, 1.45, 0)]).toEqual([...armShares(0.3, 1.45, 0)]);
  });

  it("answers the arm with the collar bone", () => {
    const hang = clavicleAnswer({ x: 0, y: -1, z: 0 }, {}), raised = clavicleAnswer({ x: 0.2, y: 0.95, z: 0 }, {});
    const reach = clavicleAnswer({ x: 0, y: 0, z: 1 }, {});
    expect(hang.lift).toBeLessThan(-0.1);
    expect(raised.lift).toBeGreaterThan(0.1);
    expect(reach.reach).toBeGreaterThan(0.8);
  });
});
