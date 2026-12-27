import { describe, expect, it } from "vitest";
import {
  GOAL_CAGE_POINTS, GOAL_FRAME_SEGMENTS, GOAL_NET_GEOMETRY, GOAL_NET_GRID,
  getGoalNetPocketVertex, getGoalRoofHeightAtZ, getGoalSideHalfWidthAtZ, getNetDepth, resolveGoalNetCollision,
} from "../src/physics/goal-net-geometry.js";
import { GOAL_HALF_WIDTH, GOAL_HEIGHT } from "../src/game/penalty-kick.js";
import { GLOVE_3D } from "../src/input/glove-controller.js";
import { SCENE_TUNING } from "../src/three/goalkeeper-scene.js";

const { netPlaneZ, cageDepth, frameRadius, halfWidth, height } = GOAL_NET_GEOMETRY;
const REAR = GOAL_CAGE_POINTS.rearBottomLeft.z;
const R = 0.11;

// Lets a ball fly into the net and returns what it did there.
function fly(position, velocity, { hz = 120, seconds = 3 } = {}) {
  const dt = 1 / hz;
  let angularVelocity = { x: 0, y: 6, z: 0 };
  let netContact = null;
  const path = [];
  for (let i = 0; i < seconds * hz; i++) {
    const previousPosition = position;
    velocity = { ...velocity, y: velocity.y - 9.81 * dt };
    position = { x: position.x + velocity.x * dt, y: position.y + velocity.y * dt, z: position.z + velocity.z * dt };
    if (position.y < R) {
      position.y = R;
      velocity.y = velocity.y < -0.6 ? -velocity.y * 0.5 : 0;
    }
    ({ position, velocity, angularVelocity, netContact } = resolveGoalNetCollision(
      { previousPosition, position, velocity, angularVelocity, radius: R, netContact, sourceContact: { eventId: 7 } }, dt));
    path.push({ t: (i + 1) * dt, position, velocity, netContact });
  }
  return path;
}
const depthOf = (path) => Math.max(...path.map((f) => f.netContact?.depth || 0));

describe("the goal", () => {
  it("has the opening the rules ask for and a stadium net two metres deep", () => {
    expect(2 * (halfWidth - frameRadius)).toBeCloseTo(7.32, 6);
    expect(height - frameRadius).toBeCloseTo(2.44, 6);
    expect(frameRadius * 2).toBeLessThanOrEqual(0.12);
    expect(cageDepth).toBeGreaterThanOrEqual(1.8);
    expect(cageDepth).toBeLessThanOrEqual(2.4);
    expect(GOAL_HALF_WIDTH).toBe(halfWidth);
    expect(GOAL_HEIGHT).toBe(height);
    expect(getGoalRoofHeightAtZ(REAR)).toBe(GOAL_NET_GEOMETRY.rearHeight);
    expect(getGoalSideHalfWidthAtZ(REAR)).toBe(GOAL_NET_GEOMETRY.rearHalfWidth);
  });

  it("leaves the player's own view and glove control as they were", () => {
    expect(SCENE_TUNING.camera).toMatchObject({ fov: 26, position: { x: 0, y: 2.6, z: 16.4 }, lookAt: { x: 0, y: 1, z: -4 } });
    expect(GLOVE_3D).toMatchObject({ goalHalfWidth: 3.66, goalHeight: 2.44 });
    // The stretched net never comes near the camera behind it.
    expect(REAR + 0.75).toBeLessThan(SCENE_TUNING.camera.position.z - 8);
  });

  it("is only solid along the posts and the bar", () => {
    expect(GOAL_FRAME_SEGMENTS.map((s) => s.name)).toEqual(["crossbar", "front-left-post", "front-right-post"]);
  });

  it("hangs its rear panel exactly on the edges of the box, in 12 cm meshes", () => {
    const w = GOAL_NET_GEOMETRY.rearHalfWidth;
    const h = GOAL_NET_GEOMETRY.rearHeight / 2;
    for (const u of [-1, -0.5, 0, 0.5, 1]) {
      for (const [x, y] of [[u * w, h], [u * w, -h], [w, u * h], [-w, u * h]]) {
        const v = getGoalNetPocketVertex(x, y);
        expect(v.x).toBeCloseTo(x, 8);
        expect(v.y).toBeCloseTo(y, 8);
        expect(v.z).toBeCloseTo(cageDepth - GOAL_NET_GEOMETRY.shellOffsetZ, 8);
      }
    }
    for (const [length, cells] of [[2 * halfWidth, GOAL_NET_GRID.widthDivisions], [cageDepth, GOAL_NET_GRID.depthDivisions], [height, GOAL_NET_GRID.frontHeightDivisions]]) {
      expect(length / cells).toBeCloseTo(0.12, 2);
    }
    expect(GOAL_NET_GRID.rearHeightDivisions).toBe(GOAL_NET_GRID.frontHeightDivisions);
  });
});

describe("a ball in the net", () => {
  const start = { x: 0.4, y: 1.3, z: netPlaneZ + 0.2 };

  it("sinks in, is stopped, and drops down inside the goal", () => {
    const path = fly(start, { x: 0, y: 1, z: 25 });
    const hit = path.find((f) => f.netContact);
    const deepest = path.reduce((a, b) => (b.position.z > a.position.z ? b : a));
    expect(depthOf(path)).toBeGreaterThan(0.35);
    // Not a wall: stopping takes it a few hundredths of a second and half a metre.
    expect(deepest.t - hit.t).toBeGreaterThan(0.025);
    expect(deepest.t - hit.t).toBeLessThan(0.15);
    const after = path.filter((f) => f.t > deepest.t);
    expect(Math.min(...after.map((f) => f.velocity.z))).toBeGreaterThan(-2.6);
    expect(Math.min(...after.map((f) => f.velocity.z))).toBeLessThan(-0.8);
    const end = path.at(-1);
    expect(end.position.y).toBeLessThan(0.3);
    expect(end.position.z).toBeGreaterThan(netPlaneZ + 0.6);
    expect(end.position.z).toBeLessThan(REAR);
    expect(end.netContact).toMatchObject({ eventId: "net:7", type: "net", panel: "rear", impactCount: 1, inside: true });
  });

  it("goes in deeper the harder it is hit, and never through", () => {
    const depths = [6, 14, 22, 30, 40].map((z) => depthOf(fly(start, { x: 0, y: 1, z })));
    for (let i = 1; i < depths.length; i++) expect(depths[i]).toBeGreaterThan(depths[i - 1]);
    expect(depths.at(-1)).toBeLessThanOrEqual(0.76);
    expect(depths[0]).toBeLessThan(depths[2] * 0.7);
  });

  it("does the same at any frame rate", () => {
    const ends = [30, 60, 144].map((hz) => {
      const path = fly(start, { x: 1, y: 1, z: 24 }, { hz });
      return { depth: depthOf(path), z: path.at(-1).position.z };
    });
    for (const end of ends) {
      expect(Math.abs(end.depth - ends[1].depth)).toBeLessThan(0.08);
      expect(Math.abs(end.z - ends[1].z)).toBeLessThan(0.3);
    }
  });

  it.each([
    ["left", { x: -3.2, y: 1, z: 5 }, { x: -12, y: 1, z: 14 }],
    ["right", { x: 3.2, y: 1, z: 5 }, { x: 12, y: 1, z: 14 }],
    ["top", { x: 0, y: 2, z: 5 }, { x: 0, y: 9, z: 14 }],
  ])("is held by the %s panel too", (panel, position, velocity) => {
    const path = fly(position, velocity);
    expect(path.find((f) => f.netContact).netContact.panel).toBe(panel);
    expect(depthOf(path)).toBeGreaterThan(0.03);
    for (const f of path) {
      for (const side of ["rear", "left", "right", "top"]) expect(getNetDepth(side, f.position, R)).toBeLessThan(0.76);
    }
    expect(path.at(-1).position.y).toBeLessThan(0.7);
  });

  it("stays in the goal wherever it goes in", () => {
    for (let x = -3.5; x <= 3.5; x += 0.7) {
      for (const y of [0.12, 0.9, 1.7, 2.3]) {
        for (const z of [9, 24]) {
          const end = fly({ x, y, z: netPlaneZ + 0.12 }, { x: x * 1.8, y: 1.2, z }).at(-1);
          expect(Math.abs(end.position.x), `${x},${y},${z}`).toBeLessThan(halfWidth + 0.1);
          expect(end.position.z).toBeGreaterThan(netPlaneZ);
          expect(end.position.z).toBeLessThan(REAR + 0.1);
          expect(end.position.y).toBeLessThan(1);
        }
      }
    }
  });

  it("flies past the outside of the posts and over the bar without touching anything", () => {
    for (const position of [{ x: halfWidth + 0.4, y: 1.2, z: 4.5 }, { x: 0, y: height + 0.6, z: 4.5 }]) {
      const path = fly(position, { x: 0, y: 1.5, z: 20 }, { seconds: 0.12 });
      expect(path.every((f) => f.netContact === null)).toBe(true);
      expect(path.at(-1).velocity.z).toBe(20);
    }
  });

  it("comes off the side netting and lands on the roof from outside", () => {
    const side = fly({ x: 4.7, y: 0.9, z: 4.7 }, { x: -9, y: 0, z: 12 }, { seconds: 1 });
    expect(side.some((f) => f.netContact?.panel === "right" && !f.netContact.inside)).toBe(true);
    expect(side.every((f) => f.position.x > halfWidth || f.position.z > REAR)).toBe(true);
    const roof = fly({ x: 1, y: 4, z: 4.8 }, { x: 0, y: -4, z: 2 }, { seconds: 1.5 });
    expect(roof.at(-1).position.y).toBeGreaterThan(GOAL_NET_GEOMETRY.rearHeight);
    expect(roof.at(-1).netContact).toMatchObject({ panel: "top", inside: false });
  });
});
