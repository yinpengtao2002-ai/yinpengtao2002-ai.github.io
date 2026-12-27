import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { GOAL_CAGE_POINTS, GOAL_NET_GEOMETRY } from "../src/physics/goal-net-geometry.js";
import { createGoalAndNet, createNetCloth } from "../src/three/goal-model.js";

const REAR = GOAL_CAGE_POINTS.rearBottomLeft.z;
const reach = (cloth, axis) => {
  let most = 0;
  for (let i = axis; i < cloth.moved.length; i += 3) if (Math.abs(cloth.moved[i]) > Math.abs(most)) most = cloth.moved[i];
  return most;
};
const inside = { type: "net", panel: "rear", point: { x: 0, y: 1.2, z: REAR }, inside: true };

// The ball goes `depth` past the rear panel in a tenth of a second, then away.
function shove(cloth, { at = { x: 0.5, y: 1.3 }, depth = 0.5, hz = 60 } = {}) {
  const from = REAR - 0.6;
  const n = Math.round(hz / 10);
  for (let i = 0; i <= n; i++) cloth.step(1 / hz, [{ key: "b", position: { ...at, z: from + (0.6 + depth - 0.11) * (i / n) }, contact: inside }]);
}

describe("the net as cloth", () => {
  it("is one piece: panels share the knots along their seams", () => {
    const cloth = createNetCloth();
    const separate = cloth.panels.reduce((n, p) => n + p.nodes.length, 0);
    const seams = 2 * (cloth.panels[0].rows + 1) + (cloth.panels[0].columns + 1) + 2 * (cloth.panels[3].rows + 1) - 2;
    expect(cloth.rest.length / 3).toBe(separate - seams);
  });

  it("wraps the outside of the ball, tied to posts, bar and ground", () => {
    const cloth = createNetCloth();
    shove(cloth);
    expect(reach(cloth, 2)).toBeGreaterThan(0.4);
    expect(reach(cloth, 2)).toBeLessThan(0.75);
    for (let i = 0; i < cloth.rest.length; i += 3) {
      if (cloth.rest[i + 1] > 0.02 && cloth.rest[i + 2] > GOAL_NET_GEOMETRY.netPlaneZ + 0.03) continue;
      expect(Math.hypot(...cloth.moved.slice(i, i + 3))).toBe(0);
    }
  });

  it("swings after the ball has gone, then hangs still again", () => {
    for (const hz of [30, 60, 120]) {
      const cloth = createNetCloth();
      shove(cloth, { hz });
      let back = 0;
      for (let i = 0; i < hz; i++) {
        cloth.step(1 / hz, []);
        back = Math.min(back, reach(cloth, 2));
        expect(Math.abs(reach(cloth, 2))).toBeLessThan(0.9);
      }
      expect(back).toBeLessThan(-0.02);
      for (let i = 0; i < 6 * hz && cloth.isAwake(); i++) cloth.step(1 / hz, []);
      expect(cloth.isAwake()).toBe(false);
      expect(reach(cloth, 2)).toBe(0);
    }
  });

  it("costs nothing while nothing touches it", () => {
    const cloth = createNetCloth();
    expect(cloth.step(1 / 60, [{ key: "b", position: { x: 0, y: 1, z: 2 }, contact: null }])).toBe(false);
    expect(cloth.isAwake()).toBe(false);
  });

  it("is knocked inwards by a ball on the outside of the side netting, once", () => {
    const cloth = createNetCloth();
    const contact = { type: "net", eventId: 1, impactCount: 1, panel: "right", point: { x: 3.72, y: 1, z: 5.6 }, strength: 10, inside: false };
    const ball = [{ key: "b", position: { x: 3.84, y: 1, z: 5.6 }, contact }];
    let most = 0;
    for (let i = 0; i < 10; i++) {
      cloth.step(1 / 60, ball);
      most = Math.min(most, reach(cloth, 0));
    }
    expect(most).toBeLessThan(-0.02);
    for (let i = 0; i < 400; i++) cloth.step(1 / 60, ball);
    expect(cloth.isAwake()).toBe(false);
  });
});

describe("the goal model", () => {
  it("draws the frame at its true thickness with nothing solid behind it but two thin poles", () => {
    const { group, supports } = createGoalAndNet();
    for (const name of ["crossbar", "left-post", "right-post"]) {
      const tube = group.getObjectByName("goal-frame-" + name);
      expect(tube.geometry.parameters.radiusTop).toBe(GOAL_NET_GEOMETRY.frameRadius);
    }
    const box = new THREE.Box3().setFromObject(supports);
    expect(box.max.z).toBeGreaterThan(REAR + 1);
    expect(box.max.z).toBeLessThan(12);
    for (const pole of supports.children.filter((c) => /pole/.test(c.name))) {
      expect(Math.abs(pole.position.x)).toBeGreaterThan(GOAL_NET_GEOMETRY.halfWidth);
      expect(pole.position.z).toBeGreaterThan(REAR + 0.8);
    }
  });

  it("is a single draw call for the whole net, faint in the middle of the keeper's own view", () => {
    const { net } = createGoalAndNet();
    const alpha = net.mesh.geometry.getAttribute("keeperAlpha");
    const position = net.mesh.geometry.getAttribute("position");
    for (let i = 0; i < alpha.count; i++) {
      expect(alpha.getX(i)).toBeLessThan(0.141);
      const middle = Math.abs(position.getX(i)) < 1.2 && position.getY(i) > 0.8 && position.getY(i) < 1.6 && position.getZ(i) > REAR - 0.2;
      if (middle) expect(alpha.getX(i)).toBeLessThan(0.05);
    }
    expect(net.mesh.material.depthWrite).toBe(false);
    expect(net.mesh.renderOrder).toBeLessThan(12);
  });
});
