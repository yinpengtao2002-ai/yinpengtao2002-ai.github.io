import { expect, it } from "vitest";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import { KEEPER_PARTS, chooseDive, playerShot, readyKeeper } from "../src/game/player-penalty.js";
import { createPenaltyEnd } from "../src/three/penalty-end.js";
import { keeperRig } from "../src/game/penalty-rig.js";

it.each([-1, 1])("transfers weight from the landing glove to the shoulder and hip on side %i", async (side) => {
  const w = await createRapierGoalkeeperWorld(), end = createPenaltyEnd();
  try {
    const ready = readyKeeper(0), aim = {x: side * 2.8, y: 2.1, z: ready.z};
    const dive = chooseDive(playerShot(aim, .4, () => 0), ready, "hard", 0);
    const hip = end.group.getObjectByName("hip" + side);
    const original = hip.geometry.attributes.position.array.slice();
    let first, peakPalm = 0, rest;
    w.setPenaltyKeeper(ready);
    for (let i = 1; i <= 264; i++) {
      w.drivePenaltyDive(dive, i / 120);
      w.step(1 / 120);
      rest = w.getPenaltyPose();
      end.update({pose: rest, aim, phase: "flight", charge: 0});
      if (!first && rest.floorHit) first = rest.floorHit.bone;
      for (const {hit, compression} of rest.supports || []) {
        if (hit.bone === "glove" + side) peakPalm = Math.max(peakPalm, compression);
      }
    }
    expect(first).toBe("glove" + side);
    expect(peakPalm).toBeGreaterThan(.12);
    expect(rest.landedFor).toBeGreaterThan(.5);
    expect(rest.supports.filter(s => s.compression > .03).map(s => s.hit.bone)).toEqual(
      expect.arrayContaining(["shoulder" + side, "hip" + side]));
    const loaded = keeperRig(rest), unloaded = keeperRig({...rest, armSink: 0, hipSink: 0});
    expect(loaded.body.rotation.angleTo(unloaded.body.rotation)).toBeGreaterThan(.03);
    expect(loaded["shin" + -side].rotation.angleTo(unloaded["shin" + -side].rotation)).toBeGreaterThan(.04);
    const skin = hip.geometry.attributes.position.array;
    expect(skin.some((n, i) => Math.abs(n - original[i]) > .002)).toBe(true);
    end.update({pose: ready, aim, phase: "aim", charge: 0});
    expect(skin).toEqual(original);
  } finally { end.dispose(); w.dispose(); }
});

it("lands in the same place at 30, 60, 120 and 144 Hz", async () => {
  const poses = [];
  for (const hz of [120, 30, 60, 144]) {
    const w = await createRapierGoalkeeperWorld();
    try {
      const ready = readyKeeper(.4), shot = playerShot({x: 2.6, y: 2.1}, .5, () => 0);
      const dive = chooseDive(shot, ready, "hard", 0);
      w.setPenaltyKeeper(ready); w.launchShot(shot);
      for(let i=1;i<=2*hz;i++){ w.drivePenaltyDive(dive, i/hz); w.step(1/hz); }
      poses.push(w.getPenaltyPose());
    } finally { w.dispose(); }
  }
  for (const p of poses.slice(1)) {
    expect(p.x).toBeCloseTo(poses[0].x, 4);
    expect(p.y).toBeCloseTo(poses[0].y, 4);
    expect(p.floorHit.time).toBeCloseTo(poses[0].floorHit.time, 5);
  }
});

it("gives the free limbs their own inertia on landing and removes every joint on the next turn", async () => {
  const w = await createRapierGoalkeeperWorld();
  try {
    const count = () => w.world.bodies.len(), initial = count();
    const ready = readyKeeper(0), shot = playerShot({x: -2.8, y: 2.1}, .35, () => 0);
    const dive = chooseDive(shot, ready, "hard", 0);
    w.setPenaltyKeeper(ready); w.drivePenaltyDive(dive);
    for (let i=0;i<246;i++) w.step(1/120);
    const pose = w.getPenaltyPose();
    expect(w.world.impulseJoints.len()).toBe(4);
    expect(count()).toBe(initial + 5);
    for (const bone of ["hip1", "shin1", "boot1", "shoulder1", "forearm1", "glove1"]) {
      expect(pose.freeLimbs[bone]).toBeDefined();
      expect(pose.freeLimbs[bone].position.length()).toBeLessThan(2);
    }
    w.setPenaltyKeeper(null);
    expect(count()).toBe(initial);
    expect(w.world.impulseJoints.len()).toBe(0);
  } finally { w.dispose(); }
});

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

it("absorbs a high central jump through the knees and returns to ready height", async () => {
  const w = await createRapierGoalkeeperWorld();
  try {
    const ready=readyKeeper(0),shot=playerShot({x:0,y:2.3},.4,()=>0);
    w.setPenaltyKeeper(ready); w.drivePenaltyDive(chooseDive(shot,ready,"hard",0));
    let apex=0,minimum=ready.y;
    for(let i=1;i<=264;i++){
      w.step(1/120);
      const p=w.getPenaltyPose();apex=Math.max(apex,p.y);
      if(p.footLandedFor>0)minimum=Math.min(minimum,p.y);
      expect(p.floorHit).toBeFalsy();
    }
    expect(apex-ready.y).toBeGreaterThan(.4);
    expect(ready.y-minimum).toBeGreaterThan(.075);
    expect(ready.y-minimum).toBeLessThan(.16);
    expect(w.getPenaltyPose().y).toBeCloseTo(ready.y,4);
  } finally {w.dispose();}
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
