import assert from "node:assert/strict";
import { chooseDive, playerShot, readyKeeper, SIDE_DIVE_REACH } from "../src/game/player-penalty.js";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";

// Replay a case by passing its printed seed as the second argument, with count=1.
const count = Number(process.argv[2] ?? 160), firstSeed = Number(process.argv[3] ?? 7127371);
assert(Number.isSafeInteger(count) && count > 0, "count must be a positive integer");
assert(Number.isSafeInteger(firstSeed), "seed must be an integer");
const clocks = [[1/120], [1/30], [1/60], [1/144], [.04, 1/120, 1/45, 1/60]];
const totals = { goal: 0, saved: 0, missed: 0, wideDives: 0 };

for (let i = 0; i < count; i++) {
  const seed = (firstSeed + i) >>> 0;
  let x = seed;
  // Integer hash avoids near-identical first aim coordinates for adjacent seeds.
  const random = () => {
    let v = x = (x + 0x6d2b79f5) >>> 0;
    v = Math.imul(v ^ v >>> 15, v | 1);
    v ^= v + Math.imul(v ^ v >>> 7, v | 61);
    return ((v ^ v >>> 14) >>> 0) / 4294967296;
  };
  const ready = readyKeeper(random()*3), target = { x: (random()-.5)*8.6, y: .14+random()*2.94 };
  const shot = playerShot(target, random()*.85, random);
  const dive = chooseDive(shot, ready, random() < .5 ? "hard" : "extreme", random());
  const wide = dive.reach >= SIDE_DIVE_REACH;
  let reference;
  for (const clock of clocks) {
    const world = await createRapierGoalkeeperWorld(), bodies = world.world.bodies.len();
    try {
      world.setPenaltyKeeper(ready);
      world.drivePenaltyDive(dive);
      world.launchShot(shot);
      let frame = 0, time = 0, ball, pose;
      do {
        const dt = clock[frame++ % clock.length];
        time += dt;
        world.step(dt);
        ball = world.getBallState();
        pose = world.getPenaltyPose();
        assert(Number.isFinite(pose.x+pose.y+pose.roll+ball.position.z), "non-finite transform");
      } while (time < 12.1 && (time < 2.6 || ball.live));
      assert(["goal","missed","saved"].includes(ball.outcome), "shot never resolved");
      if (wide) {
        assert(pose.floorHit && pose.landedFor > .3, "trunk failed to land");
        assert(Math.abs(pose.roll) > .6 && pose.y < .55, "side dive never settled");
      }
      const signature = { outcome: ball.outcome, contact: ball.lastContact?.type, floor: pose.floorHit?.bone };
      if (reference) assert.deepEqual(signature, reference, "different call at another frame rate");
      else reference = signature;
      world.setPenaltyKeeper(null);
      world.resetBall();
      assert.equal(world.world.impulseJoints.len(), 0, "joint retained after reset");
      assert.equal(world.world.bodies.len(), bodies, "body retained after reset");
    } catch (cause) {
      throw new Error(`Penalty audit failed: seed=${seed}, frame intervals=${clock}`, { cause });
    } finally { world.dispose(); }
  }
  totals[reference.outcome]++;
  if (wide) totals.wideDives++;
}
console.log(JSON.stringify({ count, firstSeed, clocks: clocks.length, ...totals }));
