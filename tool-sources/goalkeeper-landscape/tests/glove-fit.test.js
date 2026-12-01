import { expect, it } from "vitest";
import { createGloveMesh } from "../src/three/procedural-assets.js";

it("rounds each fingertip outwards and keeps its crown inside the rolled latex edge", () => {
  const glove = createGloveMesh("left");
  for (const name of ["index", "middle", "ring", "little"]) {
    const mesh = glove.getObjectByName("glove-latex-finger-wrap-" + name);
    mesh.geometry.computeBoundingBox();
    const { max } = mesh.geometry.boundingBox;
    const vertices = mesh.geometry.attributes.position;
    let crown = 0;
    for (let i = 0; i < vertices.count; i++) {
      if (vertices.getY(i) >= max.y - 0.001) {
        crown++;
        expect(Math.abs(vertices.getX(i))).toBeLessThan(max.x * 0.55);
      }
    }
    expect(crown).toBeGreaterThan(0);
  }
});
