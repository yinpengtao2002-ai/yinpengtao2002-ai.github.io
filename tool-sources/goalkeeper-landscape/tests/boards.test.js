import { describe, expect, it } from "vitest";
import { BOARDS, BOARD_HEIGHT, bounceOffBoard } from "../src/config/boards.js";
import { advanceLingeringBalls } from "../src/game/three-game-runtime.js";
import { GOAL_CAGE_POINTS } from "../src/physics/goal-net-geometry.js";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";

const board = BOARDS[0]; // behind the goal
const FACE = board.z - 0.08 - 0.11;

async function fly(origin, velocity, seconds) {
  const world = await createRapierGoalkeeperWorld();
  world.launchShot({ origin, velocity, radius: 0.11 });
  const path = [];
  for (let i = 0; i < seconds * 120; i++) {
    world.step(1 / 120);
    path.push(world.getBallState());
  }
  world.dispose();
  return path;
}

describe("the advertising boards", () => {
  it("send a wide shot back onto the pitch, over firm ground", async () => {
    const path = await fly({ x: 4.6, y: 0.5, z: 3 }, { x: 0.5, y: 1.5, z: 22 }, 2.5);
    expect(path.at(-1).outcome).toBe("missed");
    expect(Math.max(...path.map((b) => b.position.z))).toBeLessThan(FACE + 0.08);
    expect(Math.min(...path.map((b) => b.position.y))).toBeGreaterThan(0.09);
    expect(Math.min(...path.map((b) => b.velocity.z))).toBeLessThan(-6);
    expect(path.at(-1).position.z).toBeLessThan(FACE - 3);
    expect(path.at(-1).boardContact.speed).toBeGreaterThan(20);
  });

  it("do not let a ball back through the goal net from behind", async () => {
    const rear = GOAL_CAGE_POINTS.rearBottomLeft.z;
    const path = await fly({ x: 1, y: 3.4, z: 4 }, { x: 0, y: -1.5, z: 20 }, 3);
    expect(path.at(-1).boardContact).toBeTruthy();
    for (const b of path.filter((_, i) => i > 60)) expect(b.position.z).toBeGreaterThan(rear);
  });

  it("are cleared by a high ball, which ends up in the crowd and not under it", async () => {
    const path = await fly({ x: 0, y: 3, z: 4 }, { x: 0, y: 6, z: 22 }, 3);
    expect(Math.max(...path.map((b) => b.position.z))).toBeGreaterThan(17.5);
    for (const b of path) {
      const row = 0.9 + ((b.position.z - 17.5) / 14) * 9.2;
      if (b.position.z > 17.9 && b.position.z < 31.5) expect(b.position.y).toBeGreaterThan(row - 0.1);
    }
  });

  it("stop a parried ball rolling on after the save", () => {
    let [ball] = [{ position: { x: 5, y: 0.11, z: 8 }, velocity: { x: 0, y: 0, z: 14 }, radius: 0.11, age: 0, duration: 5, outcome: "saved" }];
    let far = 0;
    for (let i = 0; i < 180; i++) {
      [ball] = advanceLingeringBalls([ball], 1 / 60);
      far = Math.max(far, ball.position.z);
    }
    expect(far).toBeGreaterThan(FACE - 0.3);
    expect(far).toBeLessThan(FACE + 0.01);
    expect(ball.position.z).toBeLessThan(FACE - 0.3);
  });

  it("bounce from either face and let balls past the ends and over the top", () => {
    for (const b of BOARDS) {
      const n = { x: Math.sin(b.yaw), z: Math.cos(b.yaw) };
      for (const side of [1, -1]) {
        const p = (d, y = 0.3) => ({ x: b.x + n.x * d * side, y, z: b.z + n.z * d * side });
        const v = { x: -n.x * 10 * side, y: 0, z: -n.z * 10 * side };
        const hit = bounceOffBoard(p(0.3), p(0.1), v, 0.11);
        expect((hit.velocity.x * n.x + hit.velocity.z * n.z) * side).toBeGreaterThan(4);
        expect(bounceOffBoard(p(0.3, 1.4), p(0.1, 1.4), v, 0.11)).toBeNull();
      }
    }
    expect(BOARD_HEIGHT).toBeLessThan(1.4);
  });
});
