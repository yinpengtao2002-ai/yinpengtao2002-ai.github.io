import { describe, expect, it } from "vitest";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import {
  playerShot,
  readyKeeper,
  chooseDive,
  divingKeeper,
  PENALTY_SPOT,
  strikeSpread,
  canShowKickScore,
} from "../src/game/player-penalty.js";

describe("player penalty", () => {
  it("shows a wide dive landing before the scoreboard, without delaying a standing block", () => {
    const kick = { elapsed: .55, dive: { reach: 2 }, pose: {} };
    expect(canShowKickScore(kick)).toBe(false);
    expect(canShowKickScore({...kick, pose: {landedFor: .08}})).toBe(false);
    expect(canShowKickScore({...kick, pose: {landedFor: .45}})).toBe(true);
    expect(canShowKickScore({...kick, dive: {reach: .35}})).toBe(true);
    expect(canShowKickScore({...kick, elapsed: 2})).toBe(true);
  });
  it("changes shot speed without moving the spot or the intended corner", () => {
    const target = { x: 2.9, y: 1.95 };
    const tap = playerShot(target, 0, () => 0),
      drive = playerShot(target, 1, () => 0);
    expect(tap.origin).toEqual(PENALTY_SPOT);
    expect(drive.target).toEqual(tap.target);
    expect(drive.target.z - drive.origin.z).toBe(11);
    expect(drive.velocity.z).toBeGreaterThan(tap.velocity.z);
    const pose = readyKeeper(0),
      dive = chooseDive(drive, pose, "hard", 0.12);
    expect(divingKeeper(dive, 0)).toEqual(pose);
    expect(divingKeeper(dive, 0.65).x).toBeGreaterThan(1);
  });

  it("opens a bounded accuracy ellipse under power, especially at the posts", () => {
    const corner = { x: 3.55, y: 2.32 };
    const quick = strikeSpread(corner, 0),
      full = strikeSpread(corner, 1);
    expect(full.x).toBeGreaterThan(quick.x * 3);
    expect(full.y).toBeGreaterThan(strikeSpread({ x: 0, y: 1.2 }, 1).y);
    for (let i = 0; i < 100; i++) {
      let n = 0;
      const sample = () => [i / 100, ((i * 31) % 100) / 100][n++];
      const shot = playerShot(corner, 1, sample);
      expect(shot.aim).toMatchObject(corner);
      expect(
        Math.hypot((shot.target.x - corner.x) / full.x, (shot.target.y - corner.y) / full.y),
      ).toBeLessThanOrEqual(1.00001);
      expect(n).toBe(2);
    }
    const draw = (angle) => {
      const nums = [0.999, angle];
      return playerShot(corner, 1, () => nums.shift());
    };
    expect(draw(0).target.x).toBeGreaterThan(3.8);
    expect(draw(0.25).target.y).toBeGreaterThan(2.6);
    const centralAim = { x: 0, y: 1.2 };
    const read = (angle) => {
      const draws = [0.99, angle];
      return chooseDive(
        playerShot(centralAim, 1, () => draws.shift()),
        readyKeeper(0),
        "hard",
        0,
      );
    };
    expect(read(0)).toEqual(read(0.5));
  });

  it.each([
    [0, "missed"],
    [0.5, "goal"],
  ])(
    "lets the same full-power near-post aim physically miss or score (bearing %s)",
    async (angle, outcome) => {
      const physics = await createRapierGoalkeeperWorld();
      try {
        physics.setPenaltyKeeper(readyKeeper(0));
        const draws = [0.99, angle];
        physics.launchShot(playerShot({ x: 3.42, y: 1.3 }, 1, () => draws.shift()));
        for (let i = 0; i < 480 && physics.getBallState().live; i++) physics.step(1 / 120);
        expect(physics.getBallState().outcome).toBe(outcome);
      } finally {
        physics.dispose();
      }
    },
  );

  it.each([
    [2.9, 1.91, "goal"],
    [-3, 1.1, "goal"],
    [4.65, 1.3, "missed"],
    [0, 3.55, "missed"],
    [0, 1.12, "saved"],
  ])("settles a shot aimed at (%s, %s) as %s in Rapier", async (x, y, result) => {
    const physics = await createRapierGoalkeeperWorld();
    try {
      physics.setPenaltyKeeper(readyKeeper(0));
      physics.launchShot(playerShot({ x, y }, 0.6, () => 0));
      let ball;
      for (let i = 0; i < 480; i++) {
        physics.step(1 / 120);
        ball = physics.getBallState();
        if (!ball.live) break;
      }
      expect(ball.outcome).toBe(result);
      if (result === "saved") expect(ball.lastContact.type).toBe("keeper-body");
      physics.setPenaltyKeeper(null);
      expect(physics.penaltyKeeper).toBeNull();
    } finally {
      physics.dispose();
    }
  });
});
