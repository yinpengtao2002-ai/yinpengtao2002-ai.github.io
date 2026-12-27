import { describe, expect, it } from "vitest";
import { createAthlete, KITS } from "../src/three/athlete-rig.js";
import { bakeGloveKeeper, poseGloveKeeper } from "../src/game/athlete-motion.js";
import { bakeReplayKeeper, ballOverlap } from "../src/game/replay-dive.js";
import { KEEPER_Z, SPOT } from "../src/game/penalty-kick.js";

const man = createAthlete({ kit: KITS.homeKeeper, height: 1.93, skeletonOnly: true });
const KICK = 2.2;

// The gloves wait at `wait`, then go to `hand` as the ball flies to `ball`.
function tape({ wait, hand, ball, speed = 20, at = KICK + 0.2 }) {
  const flight = (KEEPER_Z - 0.42 - SPOT.z) / speed;
  return Array.from({ length: 230 }, (_, i) => {
    const t = i / 60;
    const go = Math.min(1, Math.max(0, (t - at) / 0.12));
    const u = Math.max(0, (t - KICK) / flight);
    return {
      t,
      glove: { x: wait + (hand.x - wait) * go, y: 1.1 + (hand.y - 1.1) * go, z: KEEPER_Z - 0.42 },
      ball: { x: ball.x * u, y: SPOT.y + (ball.y - SPOT.y) * u, z: SPOT.z + (KEEPER_Z - 0.42 - SPOT.z) * u },
    };
  });
}
const goal = { contactTime: KICK, outcomeTime: KICK + 0.6, outcome: "goal", z0: KEEPER_Z, patience: Infinity };
const hipsAt = (baked, t) => {
  man.pose(poseGloveKeeper(man.lengths, baked, t));
  return man.joints.pelvis.position.x;
};

describe("where the replayed keeper waits", () => {
  it("is where the gloves waited, right up to the posts", () => {
    for (const wait of [-3, -1.8, 0, 1.2, 2.6]) {
      const frames = tape({ wait, hand: { x: wait, y: 1.1 }, ball: { x: wait > 0 ? wait - 1 : wait + 1, y: 1 } });
      const baked = bakeReplayKeeper(man, frames, goal);
      for (const t of [0.1, 1, KICK - 0.1]) expect(hipsAt(baked, t), `${wait} at ${t}`).toBeCloseTo(wait, 0);
      expect(Math.abs(hipsAt(baked, 1) - wait)).toBeLessThan(0.15);
    }
  });

  it("stays between the posts when the gloves hang outside them", () => {
    const baked = bakeReplayKeeper(man, tape({ wait: 4.2, hand: { x: 4.2, y: 1 }, ball: { x: 0, y: 1 } }), goal);
    expect(hipsAt(baked, 1)).toBeLessThan(3.3);
    expect(hipsAt(baked, 1)).toBeGreaterThan(2.9);
  });

  it("tempts the taker to the other side and is back in time to dive there", () => {
    const frames = tape({ wait: 2.6, hand: { x: -2.7, y: 0.9 }, ball: { x: -2.7, y: 0.9 } });
    const baked = bakeReplayKeeper(man, frames, goal);
    expect(hipsAt(baked, 0.3)).toBeGreaterThan(2.3);
    expect(baked.dive.t0).toBeGreaterThan(KICK - 0.15);
    man.pose(poseGloveKeeper(man.lengths, baked, baked.arrival));
    expect(Math.min(man.joints.wristL.matrixWorld.elements[12], man.joints.wristR.matrixWorld.elements[12])).toBeLessThan(-2.2);
  });
});

describe("the ball and the body the replay adds", () => {
  const swings = [];
  for (const side of [-1, 1]) {
    for (const x of [0.8, 1.5, 2.2, 2.8]) for (const y of [0.3, 0.9, 1.5, 2.1]) for (const past of [0.3, 0.7, 1.3]) swings.push({ x: side * x, y, past: side * past });
  }

  it("never meet when the gloves went past the ball", () => {
    let before = 0;
    for (const { x, y, past } of swings) {
      const frames = tape({ wait: 0, hand: { x: x + past, y: y + 0.05 }, ball: { x, y } });
      if (ballOverlap(man, bakeGloveKeeper(man.lengths, frames, goal), frames, goal).depth > 0.05) before++;
      const baked = bakeReplayKeeper(man, frames, goal);
      expect(ballOverlap(man, baked, frames, goal).depth, `${x},${y} past by ${past}`).toBeLessThan(0.03);
      // Still the same save: to the same side, no more than a stride from the gloves.
      expect(Math.sign(baked.dive.tx)).toBe(Math.sign(x));
      expect(Math.abs(baked.dive.ty - y)).toBeLessThan(0.9);
    }
    expect(before).toBeGreaterThan(swings.length * 0.3);
  });

  it("leaves a save alone that was clean already", () => {
    const frames = tape({ wait: 0, hand: { x: -2, y: 1 }, ball: { x: 2, y: 1 } });
    expect(bakeReplayKeeper(man, frames, goal).options.shift).toBeUndefined();
    const touch = { t: KICK + 0.5, point: { x: 1.6, y: 1, z: KEEPER_Z - 0.42 }, held: true };
    expect(bakeReplayKeeper(man, tape({ wait: 0, hand: { x: 1.6, y: 1 }, ball: { x: 1.6, y: 1 } }), { ...goal, outcome: "save", touch }).options.shift).toBeUndefined();
  });

  it("gives up in time on a slow computer, with something to show", () => {
    const frames = tape({ wait: 0, hand: { x: 2.8, y: 1 }, ball: { x: 1.5, y: 1 } });
    expect(bakeReplayKeeper(man, frames, { ...goal, patience: 0 }).dive).toBeTruthy();
  });
});
