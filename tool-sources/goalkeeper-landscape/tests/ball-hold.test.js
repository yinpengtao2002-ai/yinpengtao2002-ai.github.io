import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { bakeGloveKeeper, keeperDive, planKeeperDive, poseGloveKeeper } from "../src/game/athlete-motion.js";
import { canHold } from "../src/game/hold-motion.js";
import { chooseAiDive, KEEPER_Z, makeRandom, playerStrike } from "../src/game/penalty-kick.js";
import { holdMargin } from "../src/game/ball-difficulty.js";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import { createAthlete, KITS } from "../src/three/athlete-rig.js";
import { measureSelfPenetration } from "../src/three/self-collision.js";
import { getGloveHoldPlan, getSceneBallRenderPlan } from "../src/three/goalkeeper-scene.js";

const at = (athlete, joint, local = [0, 0, 0]) =>
  new Vector3(...local).multiplyScalar(athlete.lengths.scale).applyMatrix4(athlete.joints[joint].matrixWorld);

// Every kind of save, caught a little off the middle of the gloves.
const SAVES = [[2.8, 0.3], [2.6, 1.2], [2.9, 2.1], [-1.6, 0.8], [-3.2, 0.25], [0.3, 2.2], [0.2, 0.3], [0.4, 1.1], [0.9, 1.0], [-1.2, 1.4]];
const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, skeletonOnly: true });

function caughtSave(x, y) {
  const plan = planKeeperDive(keeper.lengths, 0, KEEPER_Z, { x, y }, 0.2, { arrival: 0.45 });
  const time = plan.t0 + plan.reachT;
  const ball = { x: x + 0.05, y: Math.max(0.12, y + 0.04), z: KEEPER_Z - 0.42 };
  return { plan, time, ball, outcome: { result: "save", time, caught: { time, ball } } };
}

describe("holding on to the ball", () => {
  it("depends on pace and angle: slow or central balls are held, fast ones in the corner are not", () => {
    expect(holdMargin(0, 1.2, 26)).toBeGreaterThan(0);
    expect(holdMargin(0.6, 0.3, 22)).toBeGreaterThan(0);
    expect(holdMargin(0.8, 0.2, 25)).toBeLessThan(0); // hard past the boots: a leg, not a hug
    expect(holdMargin(3, 0.3, 14)).toBeGreaterThan(0);
    expect(holdMargin(1.6, 1, 19)).toBeGreaterThan(0);
    expect(holdMargin(3, 0.3, 19)).toBeLessThan(0);
    expect(holdMargin(-2.8, 2.1, 22)).toBeLessThan(0);
    // Never easier for being further away or faster.
    for (let x = 0; x < 3.6; x += 0.1) expect(holdMargin(x + 0.1, 1, 20)).toBeLessThanOrEqual(holdMargin(x, 1, 20));
    expect(canHold(0.2, 0.2, 0.15, 1)).toBe(true);
    expect(canHold(0.1, 0.5, 0.25, 1)).toBe(false); // one hand
    expect(canHold(0.2, 0.2, 0.15, -1)).toBe(false);
  });

  it("holds every easy kick he has read, the same way every time", async () => {
    const world = await createRapierGoalkeeperWorld();
    const random = makeRandom(31);
    let easy = 0, hard = 0;
    for (let i = 0; i < 90; i++) {
      const kick = playerStrike({ yaw: (random() * 2 - 1) * 0.5, loft: 0.05 + random() * 0.75 }, 0.05 + random() * 0.7, 0.09, random);
      const body = world.setPenaltyKeeper({ x0: 0, z0: KEEPER_Z });
      for (let j = 0; j < 20; j++) world.step(1 / 60);
      const dive = chooseAiDive(kick, "medium", random);
      world.drivePenaltyDive(dive.target, body.clock + dive.delay, { arrival: dive.arrival });
      world.launchShot(kick.strike);
      let last = null;
      for (let j = 0; j < 150 && !world.getBallState().lastContact; j++) {
        last = world.getBallState();
        world.step(1 / 60);
      }
      const { x, y, z } = last.velocity;
      const margin = holdMargin(last.position.x, last.position.y, Math.hypot(x, y, z));
      const type = world.getBallState().lastContact?.type;
      if (dive.guessRight && margin > 0.5 && !["frame", undefined].includes(type)) { easy++; expect(type).toBe("keeper-catch"); }
      if (margin < -0.5) { hard++; expect(type).not.toBe("keeper-catch"); }
      world.setPenaltyKeeper(null);
      world.resetBall();
    }
    expect(easy).toBeGreaterThan(20);
    expect(hard).toBeGreaterThan(5);
    world.dispose();
  });

  it("starts where the ball was caught, and never lets it jump or leave his arms", () => {
    for (const [x, y] of SAVES) {
      const { plan, time, ball, outcome } = caughtSave(x, y);
      keeper.pose(keeperDive(keeper.lengths, plan, time - 1 / 240, outcome));
      expect(keeper.ball).toBeNull();
      let last = null;
      for (let i = 1; i <= 360; i++) {
        const t = time + i / 120;
        keeper.pose(keeperDive(keeper.lengths, plan, t, outcome));
        keeper.root.updateMatrixWorld(true);
        const now = keeper.ball.clone();
        if (!last) expect(now.distanceTo(new Vector3(ball.x, ball.y, ball.z))).toBeLessThan(0.08);
        // No faster than arms can bring it in (falling with him is no effort),
        // and never into the turf.
        const own = now.clone().sub(at(keeper, "pelvis"));
        if (last) expect(own.distanceTo(last) * 120).toBeLessThan(6);
        expect(now.y).toBeGreaterThan(0.11);
        last = own;
        if (t > time + 0.6) {
          // In front of a round belly, no further.
          expect(now.distanceTo(at(keeper, "chest", [0, 0.035, 0]))).toBeLessThan(0.29);
          for (const side of ["L", "R"]) expect(now.distanceTo(at(keeper, "wrist" + side))).toBeLessThan(0.24);
        }
      }
    }
  });

  it("brings it in without a limb through his body or a snap of head or elbow", () => {
    for (const [x, y] of SAVES) {
      const { plan, time, outcome } = caughtSave(x, y);
      const track = { head: [], elbowL: [], elbowR: [], wristL: [], wristR: [] };
      for (let i = 0; i <= 360; i++) {
        keeper.pose(keeperDive(keeper.lengths, plan, time + i / 120, outcome));
        expect(measureSelfPenetration(keeper)).toBeLessThan(0.012);
        for (const joint of Object.keys(track)) track[joint].push(at(keeper, joint));
      }
      for (const p of Object.values(track)) {
        for (let i = 2; i < p.length; i++) {
          const kick = p[i].clone().sub(p[i - 1]).sub(p[i - 1].clone().sub(p[i - 2])).length() * 120 * 120;
          expect(kick).toBeLessThan(1100);
        }
      }
    }
  });

  it("stands up again with the ball in his arms after a dive", () => {
    const { plan, time, outcome } = caughtSave(2.6, 1.2);
    keeper.pose(keeperDive(keeper.lengths, plan, time + 2.6, outcome));
    expect(keeper.joints.pelvis.position.y).toBeGreaterThan(keeper.lengths.pelvisHeight * 0.85);
    expect(keeper.ball.y).toBeGreaterThan(keeper.lengths.pelvisHeight * 1.15);
  });

  it("replays the player's own catch the same way, and a parry without one", () => {
    const touch = { t: 1.5, point: { x: 1.9, y: 1.1, z: KEEPER_Z - 0.42 } };
    const frames = Array.from({ length: 120 }, (_, i) => ({ t: i / 60, glove: { x: Math.min(1.9, Math.max(0, i - 60) * 0.08), y: 1.1, z: KEEPER_Z - 0.42 }, ball: { x: 1, y: 0.5, z: i / 20 } }));
    const bake = (held) => bakeGloveKeeper(keeper.lengths, frames, { contactTime: 1, outcomeTime: 1.52, outcome: "save", z0: KEEPER_Z, touch: { ...touch, held } });
    keeper.pose(poseGloveKeeper(keeper.lengths, bake(true), 1.51));
    expect(keeper.ball.distanceTo(new Vector3(touch.point.x, touch.point.y, touch.point.z))).toBeLessThan(0.1);
    keeper.pose(poseGloveKeeper(keeper.lengths, bake(false), 1.9));
    expect(keeper.ball).toBeNull();
  });

  it("lets the opposing keeper catch a clean one in the live match", async () => {
    const world = await createRapierGoalkeeperWorld();
    const body = world.setPenaltyKeeper({ x0: 0, z0: KEEPER_Z });
    world.step(1 / 60);
    const flight = 0.55;
    world.drivePenaltyDive({ x: 0.2, y: 1.2 }, body.clock, { arrival: flight });
    const from = { x: 0.2, y: 1.2, z: KEEPER_Z - 0.42 - 18 * flight };
    world.launchShot({ origin: from, velocity: { x: 0, y: 4.905 * flight, z: 18 }, radius: 0.11 });
    let ball;
    for (let i = 0; i < 60 && world.getBallState().outcome === "live"; i++) world.step(1 / 60);
    ball = world.getBallState();
    expect(ball.lastContact.type).toBe("keeper-catch");
    expect(ball.outcome).toBe("saved");
    // The runtime reports the save back to him; he must not drop the ball for it.
    world.setPenaltyKeeperOutcome({ result: "save", time: body.clock });
    for (let i = 0; i < 90; i++) world.step(1 / 60);
    ball = world.getBallState();
    expect(ball.outcome).toBe("saved");
    expect(new Vector3().copy(ball.position).distanceTo(body.heldBall())).toBeLessThan(1e-4);
    expect(new Vector3().copy(ball.position).distanceTo(at(body.athlete, "chest"))).toBeLessThan(0.32);
    world.dispose();
  });

  it("keeps a caught ball in the player's gloves as the only ball in view", () => {
    const ball = { live: false, outcome: "saved", position: { x: 0, y: 1, z: 3 }, lastContact: { type: "catch" } };
    const old = { position: { x: 2, y: 0.11, z: 2 }, outcome: "saved", lastContact: { type: "glove" } };
    const plan = getSceneBallRenderPlan({ ball, lingeringBalls: [old], director: { phase: "live", currentShot: { shotId: 4 } } });
    expect(plan.activeBall.position).toEqual(ball.position);
    expect(plan.lingeringBalls).toHaveLength(0);
    expect(getGloveHoldPlan(0)).toEqual({ shift: { x: 0, y: -0, z: -0 }, gap: 1, turn: 0, lean: 0 });
    expect(getGloveHoldPlan(1).gap).toBeLessThan(0.7);
  });
});
