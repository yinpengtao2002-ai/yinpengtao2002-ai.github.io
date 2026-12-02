import { describe, expect, it } from "vitest";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import {
  playerShot,
  readyKeeper,
  chooseDive,
  divingKeeper,
  PENALTY_SPOT,
} from "../src/game/player-penalty.js";

describe("player penalty", () => {
  it("changes shot speed without moving the spot or changing the aimed corner", () => {
    const target = { x: 2.9, y: 1.95 };
    const tap = playerShot(target, 0),
      drive = playerShot(target, 1);
    expect(tap.origin).toEqual(PENALTY_SPOT);
    expect(drive.target).toEqual(tap.target);
    expect(drive.target.z - drive.origin.z).toBe(11);
    expect(drive.velocity.z).toBeGreaterThan(tap.velocity.z);
    const pose = readyKeeper(0),
      dive = chooseDive(drive, pose, "hard", 0.12);
    expect(divingKeeper(dive, 0)).toEqual(pose);
    expect(divingKeeper(dive, 0.65).x).toBeGreaterThan(1);
  });

  it.each([
    [2.9, 1.91, "goal"],
    [-3, 1.1, "goal"],
    [4.65, 1.3, "missed"],
    [0, 3.55, "missed"],
    [0, 1.12, "saved"],
  ])(
    "settles a shot aimed at (%s, %s) as %s in Rapier",
    async (x, y, result) => {
      const physics = await createRapierGoalkeeperWorld();
      try {
        physics.setPenaltyKeeper(readyKeeper(0));
        physics.launchShot(playerShot({ x, y }, 0.6));
        let ball;
        for (let i = 0; i < 480; i++) {
          physics.step(1 / 120);
          ball = physics.getBallState();
          if (!ball.live) break;
        }
        expect(ball.outcome).toBe(result);
        if (result === "saved")
          expect(ball.lastContact.type).toBe("keeper-body");
        physics.setPenaltyKeeper(null);
        expect(physics.penaltyKeeper).toBeNull();
      } finally {
        physics.dispose();
      }
    },
  );
});
