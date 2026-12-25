import { describe, expect, it } from "vitest";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import { KEEPER_Z, makeRandom, planStrike } from "../src/game/penalty-kick.js";

describe("shots off the frame against the opponent's keeper", () => {
  it("are goals exactly when the ball ends up over the line, also off the keeper's back", async () => {
    const random = makeRandom(7919);
    const between = (a, b) => a + (b - a) * random();
    const world = await createRapierGoalkeeperWorld();
    const offKeeper = { goal: 0, missed: 0 };
    const waits = [];
    let woodwork = 0;
    for (let i = 0; i < 420; i++) {
      const target = random() < 0.35
        ? { x: between(-3.4, 3.4), y: between(2.36, 2.52) }
        : { x: (random() < 0.5 ? 1 : -1) * between(3.55, 3.75), y: between(0.15, 2.3) };
      const strike = planStrike(target, between(15, 28), { curve: between(-14, 14), dip: -0.2 });
      world.resetBall();
      world.setPenaltyKeeper(null);
      const keeper = world.setPenaltyKeeper({ x0: 0, z0: KEEPER_Z });
      for (let k = 0; k < 20; k++) world.step(1 / 60);
      const start = keeper.clock + between(0, 0.12);
      world.launchShot(strike);
      const reach = Math.max(-3.3, Math.min(3.3, target.x + between(-0.4, 0.4)));
      world.drivePenaltyDive({ x: reach, y: Math.min(2.3, target.y) }, start, { arrival: strike.flightTime });

      const touched = [];
      let entered = false;
      let struck = 0;
      let decided = 0;
      let previous = null;
      for (let k = 1; k < 1450 && !(decided && k > decided + 120); k++) {
        world.step(1 / 120);
        const { position, outcome, lastContact } = world.getBallState();
        const type = lastContact?.type;
        if (type && touched.at(-1) !== type) touched.push(type);
        if (type === "frame" && !struck) struck = k;
        if (previous?.z < 4.76 && position.z >= 4.76 && Math.abs(position.x) < 3.55 && position.y < 2.33) entered = true;
        if (!decided && ["goal", "saved", "missed"].includes(outcome)) decided = k;
        previous = position;
      }
      if (!struck) continue;
      woodwork++;
      const { outcome, hitFrame } = world.getBallState();
      expect(hitFrame).toBe(true);
      expect(decided, `shot ${i} never decided`).toBeGreaterThan(0);
      expect(outcome === "goal", `shot ${i}: ${touched.join(" > ")} => ${outcome}`).toBe(entered);
      if (touched.indexOf("keeper-body") > touched.indexOf("frame")) offKeeper[outcome]++;
      if (outcome !== "goal") waits.push((decided - struck) / 120);
    }
    world.dispose();
    expect(woodwork).toBeGreaterThan(250);
    expect(offKeeper.goal).toBeGreaterThan(5);
    expect(offKeeper.missed).toBeGreaterThan(10);
    // Off the post and out is still called almost at once.
    waits.sort((a, b) => a - b);
    expect(waits[Math.floor(waits.length / 2)]).toBeLessThan(0.5);
  }, 30000);
});
