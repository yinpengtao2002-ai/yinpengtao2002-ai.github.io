import { describe, expect, it } from "vitest";
import { createCrowd, createFanGeometry, FAN_HAIR, FAN_TALL } from "../src/three/crowd.js";

const palette = { home: ["#ff7a1a", "#ffffff", "#1d2a4d"], away: ["#2a5bd7", "#ffffff"], neutral: ["#444444"] };
const seats = Array.from({ length: 400 }, (_, i) => ({
  x: (i % 40) - 20, y: 1 + Math.floor(i / 40) * 0.4, z: 18 + Math.floor(i / 40), yaw: Math.PI, side: i < 360 ? 1 : -1, near: i < 360 ? Math.floor(i / 40) : undefined,
}));

describe("the crowd", () => {
  it("models every haircut as a whole figure, near and far", () => {
    for (const style of FAN_HAIR) for (const fine of [true, false]) {
      const g = createFanGeometry(style, fine);
      for (const name of Object.keys(g.attributes)) expect(Array.from(g.attributes[name].array).every(Number.isFinite), `${style} ${name}`).toBe(true);
      g.computeBoundingBox();
      expect(g.boundingBox.min.y).toBeLessThan(0.2);
      expect(g.boundingBox.max.y).toBeGreaterThan(FAN_TALL * 0.8);
    }
  });

  it("gives the seats behind the goal real figures, and cards when the graphics are weak", () => {
    const crowd = createCrowd(seats, { renderer: null, palette, middle: 0, detail: false });
    const [flat, solid] = crowd.group.children.slice(-2);
    expect([flat.visible, solid.visible, solid.children.length]).toEqual([true, false, 0]);
    crowd.setDetail(true);
    expect([flat.visible, solid.visible]).toEqual([false, true]);
    const fans = solid.children.filter((m) => m.name === "stadium-fans").reduce((n, m) => n + m.geometry.instanceCount, 0);
    expect(fans).toBe(360);
    crowd.dispose();
  });
});
