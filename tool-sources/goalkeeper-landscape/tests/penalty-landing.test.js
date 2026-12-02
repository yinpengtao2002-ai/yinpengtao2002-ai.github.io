import { expect, it } from "vitest";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import { KEEPER_PARTS, chooseDive, playerShot, readyKeeper } from "../src/game/player-penalty.js";
import { createPenaltyEnd } from "../src/three/penalty-end.js";
import { keeperRig } from "../src/game/penalty-rig.js";

it.each([-1, 1])(
  "carries a wide dive through free fall, floor contact and rest on side %s",
  async (side) => {
    const world = await createRapierGoalkeeperWorld();
    try {
      const ready = readyKeeper(0);
      const dive = chooseDive(playerShot({ x: 3 * side, y: 2.25 }, 0.4), ready, "hard", 0);
      world.setPenaltyKeeper(ready);
      let apex = 0,
        firstFloor,
        late;
      for (let i = 1; i <= 300; i++) {
        world.drivePenaltyDive(dive, i / 120);
        world.step(1 / 120);
        const pose = world.getPenaltyPose();
        apex = Math.max(apex, pose.y);
        if (pose.floorHit && !firstFloor) firstFloor = pose;
        if (i === 240) late = pose;
        expect(pose.ballHit).toBeFalsy();
      }
      const rest = world.getPenaltyPose();
      expect(firstFloor).toBeDefined();
      expect(apex - rest.y).toBeGreaterThan(0.45);
      expect(Math.abs(rest.roll)).toBeGreaterThan(1.03);
      expect(rest.y).toBeLessThan(0.34);
      expect(Math.hypot(rest.x - late.x, rest.y - late.y)).toBeLessThan(0.04);
      expect(rest.floorHit).toBe(firstFloor.floorHit);
      world.setPenaltyKeeper(null);
      world.setPenaltyKeeper(ready);
      expect(world.getPenaltyPose().floorHit).toBeFalsy();
    } finally {
      world.dispose();
    }
  },
);

it.each([-1, 1])(
  "flexes only the struck wrist, with a stronger response to a faster ball (%s)",
  async (side) => {
    const peaks = [];
    for (const speed of [7, 21]) {
      const world = await createRapierGoalkeeperWorld();
      try {
        world.setPenaltyKeeper(readyKeeper(0));
        world.step(1 / 120);
        const name = "glove" + side;
        const p = world.penaltyKeeper.collider(KEEPER_PARTS.findIndex(([n]) => n === name)).translation();
        world.launchShot({
          origin: { x: p.x + side * 0.025, y: p.y - 0.025, z: p.z - 0.6 },
          radius: 0.075,
          velocity: { x: 0, y: 0.24, z: speed },
        });
        let peak = 0;
        for (let i = 0; i < 60; i++) {
          world.step(1 / 120);
          const pose = world.getPenaltyPose();
          if (pose.ballHit) {
            expect(pose.ballHit.bone).toBe(name);
            const rig = keeperRig(pose),
              ready = keeperRig(readyKeeper(0));
            expect(rig["glove" + -side].rotation.angleTo(ready["glove" + -side].rotation)).toBeLessThan(
              0.00001,
            );
          }
          peak = Math.max(peak, pose.ballFlex || 0);
        }
        peaks.push(peak);
      } finally {
        world.dispose();
      }
    }
    expect(peaks[0]).toBeGreaterThan(0.05);
    expect(peaks[1]).toBeGreaterThan(peaks[0] * 1.4);
  },
);

it("regains a planted stance after a central block rather than falling on its side", async () => {
  const world = await createRapierGoalkeeperWorld();
  try {
    const ready = readyKeeper(0.16),
      dive = chooseDive(playerShot({ x: 0, y: 0.8 }, 0.3), ready, "hard", 0);
    world.setPenaltyKeeper(ready);
    for (let frame = 1; frame <= 60; frame++) {
      world.drivePenaltyDive(dive, frame / 30);
      world.step(1 / 30);
    }
    const pose = world.getPenaltyPose();
    expect(pose.roll).toBeCloseTo(0, 6);
    expect(pose.y).toBeCloseTo(ready.y, 6);
    expect(pose.floorHit).toBeFalsy();
  } finally {
    world.dispose();
  }
});

it("dents the actually struck mesh, then restores its undeformed vertices", async () => {
  const world = await createRapierGoalkeeperWorld(),
    end = createPenaltyEnd();
  try {
    const pose = readyKeeper(0),
      aim = { x: 0, y: 1.06, z: 4.65 };
    world.setPenaltyKeeper(pose);
    world.launchShot(playerShot(aim, 0.6, () => 0));
    const mesh = end.group.getObjectByName("body"),
      pos = mesh.geometry.attributes.position;
    const rest = pos.array.slice();
    let peak = 0,
      hit;
    for (let i = 0; i < 220; i++) {
      world.step(1 / 120);
      const current = world.getPenaltyPose();
      if (current.ballHit) {
        expect(current.ballHit.bone).toBe("body");
        if (hit) expect(current.ballHit).toBe(hit);
        hit = current.ballHit;
      }
      end.update({ pose: current, aim, phase: "flight", charge: 0 });
      if (current.ballFlex > 0.1)
        for (let j = 0; j < rest.length; j++) peak = Math.max(peak, Math.abs(pos.array[j] - rest[j]));
    }
    expect(hit).toBeDefined();
    expect(peak).toBeGreaterThan(0.007);
    expect(peak).toBeLessThan(0.06);
    expect(pos.array).toEqual(rest);
  } finally {
    end.dispose();
    world.dispose();
  }
});
