import { describe, expect, it } from "vitest";
import { Box3, Vector3 } from "three";
import { athleteSegments, createAthlete, KITS } from "../src/three/athlete-rig.js";
import {
  bakeGloveKeeper,
  buildKickerPlan,
  keeperDive,
  poseGloveKeeper,
  keeperReady,
  planKeeperDive,
  poseKicker,
} from "../src/game/athlete-motion.js";
import { AI_KEEPER_HEIGHT, AvatarKeeperBody } from "../src/physics/avatar-keeper-body.js";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import { GOAL_LINE_Z, KEEPER_Z, SPOT } from "../src/game/penalty-kick.js";

const GOAL_HEIGHT = 2.44;

function standingSpec(athlete) {
  const d = athlete.lengths;
  return {
    pelvis: { pos: new Vector3(0, d.pelvisHeight, 0), quat: athlete.joints.pelvis.quaternion.clone().identity() },
    spine: {}, chest: {}, neck: {}, head: {},
    handL: { pos: new Vector3(0.22, d.pelvisHeight + 0.05, 0), pole: new Vector3(1, 0, -1) },
    handR: { pos: new Vector3(-0.22, d.pelvisHeight + 0.05, 0), pole: new Vector3(-1, 0, -1) },
    footL: { pos: new Vector3(0.1, d.ankleHeight, 0), pole: new Vector3(0, 0, 1), toe: new Vector3(0, 0, 1) },
    footR: { pos: new Vector3(-0.1, d.ankleHeight, 0), pole: new Vector3(0, 0, 1), toe: new Vector3(0, 0, 1) },
  };
}

describe("athlete rig", () => {
  it("builds a full-size keeper in proportion with a 2.44 m goal", () => {
    const keeper = createAthlete({ kit: KITS.homeKeeper, height: AI_KEEPER_HEIGHT });
    keeper.pose(standingSpec(keeper));
    keeper.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(keeper.root);
    const standing = box.max.y - box.min.y;

    expect(standing).toBeGreaterThan(1.86);
    expect(standing).toBeLessThan(1.99);
    // Keeper height is close to the goal height, not a toy figure.
    expect(standing / GOAL_HEIGHT).toBeGreaterThan(0.76);
    // Hip height is roughly half the body; legs are not stubby.
    expect(keeper.lengths.hipHeight / standing).toBeGreaterThan(0.47);
    // Arms raised overhead reach the crossbar area.
    const reach = keeper.lengths.shoulderHeight + keeper.lengths.upperArm + keeper.lengths.forearm + keeper.lengths.hand;
    // Flat-footed fingertip reach of a 1.92 m keeper; the shoulder shrug and a
    // small hop take the gloves to the bar.
    expect(reach).toBeGreaterThan(2.25);
    expect(reach).toBeLessThan(2.6);
  });

  it("models gloves, boots and a numbered kit as separate parts", () => {
    const keeper = createAthlete({ kit: KITS.homeKeeper, height: 1.92, name: "k" });
    const names = [];
    keeper.root.traverse((n) => n.isMesh && names.push(n.name));
    for (const part of ["glove-latex", "glove-finger", "glove-thumb", "glove-cuff", "boot", "sole", "stud", "sock", "chest", "skull", "hair", "nose", "ear"]) {
      expect(names.some((n) => n.endsWith(part))).toBe(true);
    }
    const shooter = createAthlete({ kit: KITS.awayShooter, height: 1.8, name: "s" });
    const shooterNames = [];
    shooter.root.traverse((n) => n.isMesh && shooterNames.push(n.name));
    expect(shooterNames.some((n) => n.endsWith("glove-latex"))).toBe(false);
    expect(shooterNames.some((n) => n.endsWith("palm"))).toBe(true);
  });

  it("puts both hands on a reachable target with two-bone IK", () => {
    const keeper = createAthlete({ kit: KITS.homeKeeper, height: 1.92, skeletonOnly: true });
    const spec = keeperReady(keeper.lengths, 0, KEEPER_Z, 0);
    spec.handL.pos.set(-0.5, 1.35, KEEPER_Z - 0.4);
    spec.handR.pos.set(0.45, 1.6, KEEPER_Z - 0.35);
    keeper.pose(spec);
    const wl = keeper.joints.wristL.getWorldPosition(new Vector3());
    const wr = keeper.joints.wristR.getWorldPosition(new Vector3());
    expect(wl.distanceTo(spec.handL.pos)).toBeLessThan(0.01);
    expect(wr.distanceTo(spec.handR.pos)).toBeLessThan(0.01);
  });
});

describe("goalkeeper motion", () => {
  it("dives, stretches to the ball and lands on the turf", () => {
    const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, skeletonOnly: true });
    const plan = planKeeperDive(keeper.lengths, 0, KEEPER_Z, { x: 2.3, y: 1.1 }, 0);
    expect(plan.kind).toBe("dive");
    keeper.pose(keeperDive(keeper.lengths, plan, plan.reachT));
    const hand = keeper.joints.wristR.getWorldPosition(new Vector3());
    expect(hand.x).toBeGreaterThan(1.9);
    expect(Math.abs(hand.y - 1.1)).toBeLessThan(0.35);
    const pelvisAir = keeper.joints.pelvis.position.y;
    keeper.pose(keeperDive(keeper.lengths, plan, plan.landT + 0.3));
    const pelvisLanded = keeper.joints.pelvis.position.y;
    expect(pelvisLanded).toBeLessThan(0.3);
    expect(pelvisAir).toBeGreaterThan(pelvisLanded + 0.3);
  });

  it("chooses a jump for high central shots and a smother for low central shots", () => {
    const d = createAthlete({ height: 1.92, skeletonOnly: true }).lengths;
    expect(planKeeperDive(d, 0, KEEPER_Z, { x: 0.3, y: 2.1 }, 0).kind).toBe("jump");
    expect(planKeeperDive(d, 0, KEEPER_Z, { x: -0.2, y: 0.3 }, 0).kind).toBe("smother");
    expect(planKeeperDive(d, 0, KEEPER_Z, { x: 3.0, y: 0.25 }, 0).kind).toBe("low-dive");
    expect(planKeeperDive(d, 0, KEEPER_Z, { x: -2.8, y: 2.0 }, 0).kind).toBe("high-dive");
  });

  it("gets up to celebrate a save and stays down after a goal", () => {
    const keeper = createAthlete({ height: 1.92, skeletonOnly: true });
    const plan = planKeeperDive(keeper.lengths, 0, KEEPER_Z, { x: -2.4, y: 0.8 }, 0);
    keeper.pose(keeperDive(keeper.lengths, plan, 3, { result: "save", time: 0.6 }));
    const celebrating = keeper.joints.pelvis.position.y;
    keeper.pose(keeperDive(keeper.lengths, plan, 3, { result: "goal", time: 0.6 }));
    const dejected = keeper.joints.pelvis.position.y;
    expect(celebrating).toBeGreaterThan(0.8);
    expect(dejected).toBeLessThan(0.35);
  });
});

describe("replay keeper built from the player's gloves", () => {
  function recording() {
    const frames = [];
    for (let t = 0; t <= 3.4; t += 1 / 60) {
      // Restless mouse before the kick, then one committed move to the right.
      let x = Math.sin(t * 7) * 1.1 + Math.sin(t * 2.3) * 0.5;
      let y = 1.1 + Math.sin(t * 5) * 0.25;
      if (t >= 2.2) {
        const u = Math.min(1, (t - 2.2) / 0.25);
        x = x * (1 - u) + 2.4 * u;
        y = y * (1 - u) + 1.0 * u;
      }
      const ballZ = t < 2.0 ? SPOT.z : SPOT.z + (t - 2.0) * 20;
      frames.push({ t, glove: { x, y, z: 3.15 }, ball: { x: 0, y: 0.5, z: ballZ } });
    }
    return frames;
  }

  it("turns pre-kick mouse jitter into shuffling and only the last move into a dive", () => {
    const keeper = createAthlete({ height: 1.93, skeletonOnly: true });
    const z0 = KEEPER_Z + 0.05;
    const baked = bakeGloveKeeper(keeper.lengths, recording(), { contactTime: 2.0, outcomeTime: 2.8, outcome: "save", z0 });
    expect(baked.dive).toBeTruthy();
    expect(baked.dive.t0).toBeGreaterThan(2.1);
    expect(baked.dive.t0).toBeLessThan(2.4);
    expect(baked.dive.tx).toBeCloseTo(2.4, 1);

    // During the jitter the keeper stays set: upright, hands near his body.
    for (const t of [0.4, 0.9, 1.3, 1.8]) {
      keeper.pose(poseGloveKeeper(keeper.lengths, baked, t));
      const pelvis = keeper.joints.pelvis.position;
      const hand = keeper.joints.wristR.getWorldPosition(new Vector3());
      expect(pelvis.y).toBeGreaterThan(0.6);
      expect(Math.abs(hand.x - pelvis.x)).toBeLessThan(0.75);
    }

    // Lucas 2026-12-13 acceptance (via Thomas_Leader): 「画面跟动作捕捉，手可以不
    // 对齐原来的接触点，碰撞和判定不动」. The baseline asserted visible poseGloveKeeper
    // wrist world x > 1.8 at ball arrival. That visible-wrist check is intentionally
    // dropped under the new standard — not to make the test pass. Procedural
    // keeperDive handR.pos.x > 1.8 remains as a collision / plan-side check only;
    // it does NOT mean the visible wrist is still on that target. Visible save must
    // still come from Goalkeeper_Save mocap (freeArms, overlay.source === "save").
    const proc = keeperDive(keeper.lengths, baked.dive, baked.arrival, { result: "save", time: baked.options.outcomeTime });
    expect(proc.handR.pos.x).toBeGreaterThan(1.8); // plan / collision side only
    const vis = poseGloveKeeper(keeper.lengths, baked, baked.arrival);
    expect(vis.overlay?.source).toBe("save");
    expect(vis.overlay?.clip).toMatch(/Goalkeeper_Save/);
    expect(vis.overlay?.freeArms).toBe(true);
    expect(vis.overlay?.preserveIkArms).toBeFalsy();
    expect(vis.overlay?.skipPelvisOrient).toBeFalsy();
    keeper.pose(vis);
    // Visible wrist may diverge from the procedural hand target.
    const visWrist = keeper.joints.wristR.getWorldPosition(new Vector3());
    expect(visWrist.distanceTo(proc.handR.pos)).toBeGreaterThan(0.05);
  });
});

describe("penalty taker motion", () => {
  it("runs up, plants beside the ball and meets it with the kicking foot at contact", () => {
    const kicker = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: true });
    const plan = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.2, y: 0.05, z: 1 }, power: 0.8, shotType: "drive", feints: [] });
    kicker.pose(poseKicker(kicker.lengths, plan, 0));
    const start = kicker.joints.pelvis.position.clone();
    expect(start.distanceTo(new Vector3(SPOT.x, start.y, SPOT.z))).toBeGreaterThan(2.5);

    kicker.pose(poseKicker(kicker.lengths, plan, plan.contactTime));
    const kickFoot = kicker.joints.ankleR.getWorldPosition(new Vector3());
    const plantFoot = kicker.joints.ankleL.getWorldPosition(new Vector3());
    const ball = new Vector3(SPOT.x, 0.11, SPOT.z);
    expect(kickFoot.distanceTo(ball)).toBeLessThan(0.3);
    expect(plantFoot.distanceTo(ball)).toBeLessThan(0.45);
    expect(plantFoot.y).toBeLessThan(0.12);
  });

  it("lets a paradinha or stutter visibly change the run-up timing", () => {
    const base = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0, y: 0, z: 1 }, power: 0.7, feints: [], setTime: 0.5 });
    const pause = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0, y: 0, z: 1 }, power: 0.7, feints: [{ type: "paradinha", at: 0.86, duration: 0.4 }], setTime: 0.5 });
    const stutter = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0, y: 0, z: 1 }, power: 0.7, feints: [{ type: "stutter", at: 0.4, span: 0.2 }], setTime: 0.5 });
    expect(pause.contactTime - base.contactTime).toBeGreaterThan(0.3);
    expect(stutter.contactTime).toBeGreaterThan(base.contactTime + 0.08);
  });
});

describe("avatar keeper body", () => {
  it("keeps every collider on the animated limb it belongs to", async () => {
    const world = await createRapierGoalkeeperWorld();
    const keeper = world.setPenaltyKeeper({ x0: 0, z0: KEEPER_Z });
    expect(keeper).toBeInstanceOf(AvatarKeeperBody);
    world.drivePenaltyDive({ x: 2.4, y: 1.0 }, 0.05);
    for (let i = 0; i < 40; i++) world.step(1 / 60);
    const segments = athleteSegments(keeper.athlete);
    let index = 0;
    for (const part of keeper.parts.values()) {
      const [, a, b] = segments[index++];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const t = part.body.translation();
      expect(Math.hypot(t.x - mid.x, t.y - mid.y, t.z - mid.z)).toBeLessThan(0.08);
    }
    world.dispose();
  });

  it("saves a ball struck at the diving keeper and concedes one struck to the other corner", async () => {
    const { planStrike } = await import("../src/game/penalty-kick.js");
    async function run(diveX, ballX) {
      const world = await createRapierGoalkeeperWorld();
      world.setPenaltyKeeper({ x0: 0, z0: KEEPER_Z });
      const strike = planStrike({ x: ballX, y: 0.9 }, 19);
      const arrival = strike.flightTime * ((KEEPER_Z - 0.42 + 6.35) / 11) + 0.05;
      world.drivePenaltyDive({ x: diveX, y: 0.9 }, -0.05, { arrival });
      world.launchShot(strike);
      for (let i = 0; i < 360 && world.getBallState().outcome === "live"; i++) world.step(1 / 120);
      for (let i = 0; i < 360 && !["goal", "saved", "missed"].includes(world.getBallState().outcome); i++) world.step(1 / 120);
      const outcome = world.getBallState().outcome;
      world.dispose();
      return outcome;
    }
    expect(await run(1.8, 1.8)).toBe("saved");
    expect(await run(-1.8, 2.9)).toBe("goal");
  });
});

void GOAL_LINE_Z;
