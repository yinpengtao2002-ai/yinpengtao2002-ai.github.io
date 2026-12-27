import { describe, expect, it } from "vitest";
import { createAthlete, KITS } from "../src/three/athlete-rig.js";
import { measureSelfPenetration } from "../src/three/self-collision.js";
import { buildKickerPlan, keeperDive, keeperReady, planKeeperDive, poseKicker } from "../src/game/athlete-motion.js";
import { KEEPER_Z, SPOT } from "../src/game/penalty-kick.js";

function worst(athlete, specs, resolve) {
  let deepest = 0;
  for (const spec of specs) {
    athlete.pose(resolve ? spec : { ...spec, selfCollision: false });
    deepest = Math.max(deepest, measureSelfPenetration(athlete));
  }
  return deepest;
}

describe("self collision", () => {
  const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, skeletonOnly: true });
  const kicker = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: true });

  it("keeps the keeper's limbs out of his body through every kind of save", () => {
    let before = 0;
    let after = 0;
    for (const [x, y, margin] of [[2.8, 0.3], [2.6, 1.2], [2.9, 2.1], [0.3, 2.2], [0.2, 0.3], [0.4, 1.1], [-1.6, 0.8], [-3.2, 0.25],
      [0.9, 1.0], [-1.2, 1.5, -3], [0.4, 0.15, -3], [-1.1, 0.3, -3], [0.2, 2.2, -3], [3.1, 2.1, -3], [-3.1, 1.2, -3], [3.2, 0.2, -3]]) {
      const plan = planKeeperDive(keeper.lengths, 0, KEEPER_Z, { x, y }, 0.2, { arrival: 0.45, margin });
      const specs = Array.from({ length: 61 }, (_, k) => keeperDive(keeper.lengths, plan, 0.2 + (3 * k) / 60, "save"));
      before = Math.max(before, worst(keeper, specs, false));
      after = Math.max(after, worst(keeper, specs, true));
    }
    // Reaching up asks the big head to duck between the arms; that much it can.
    expect(before).toBeLessThan(0.2);
    expect(after).toBeLessThan(0.01);
  });

  it("keeps the set position and every kind of kick clean", () => {
    const ready = Array.from({ length: 30 }, (_, k) => keeperReady(keeper.lengths, 0, KEEPER_Z, k * 0.1, { taunt: true }));
    expect(worst(keeper, ready, true)).toBeLessThan(0.01);
    for (const [shotType, sd, foot] of [["drive", { x: 0.3, y: 0.05, z: 1 }, 1], ["side-foot", { x: -0.25, y: 0.02, z: 1 }, 1], ["chip", { x: 0, y: 0.2, z: 1 }, -1]]) {
      const plan = buildKickerPlan({ ball: SPOT, foot, shotDir: sd, power: 0.8, shotType, setTime: 0.7, feints: [{ type: "shimmy", at: 0.5, dir: 1 }] });
      const specs = Array.from({ length: 121 }, (_, k) => poseKicker(kicker.lengths, plan, (plan.endTime * k) / 120, "goal"));
      expect(worst(kicker, specs, true)).toBeLessThan(0.02);
    }
  });
});
