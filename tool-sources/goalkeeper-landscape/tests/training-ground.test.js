import { describe, expect, it } from "vitest";
import { getReadableBallScale } from "../src/three/goalkeeper-scene.js";

describe("ball readability", () => {
  it("keeps a distant shot legible in landscape while retaining its natural size near the glove", () => {
    const perPixel = 2 * Math.tan(34*Math.PI/180) / 390;
    const releaseScale = getReadableBallScale(0.72,28,perPixel,0.12);
    expect(2*0.12*releaseScale/(28*perPixel)).toBeCloseTo(5.5);
    expect(getReadableBallScale(1.32,6,perPixel,0.12)).toBe(1.32);
    expect(getReadableBallScale(0.72,28,perPixel*10,0.12)).toBeLessThan(2.5);
  });
});
