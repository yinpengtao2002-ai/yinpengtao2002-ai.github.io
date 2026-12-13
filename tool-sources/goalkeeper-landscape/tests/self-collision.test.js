import { describe, expect, it, beforeAll } from "vitest";
import { createAthlete, KITS } from "../src/three/athlete-rig.js";
import { measureSelfPenetration } from "../src/three/self-collision.js";
import { garmentCollisionProfile } from "../src/three/athlete-garments.js";
import {
  ensureGarmentShellLibrary,
  prepareGarmentShellSession,
  measureGarmentShellPenetrationSync,
} from "../src/three/garment-shell-measure.js";
import {
  buildKickerPlan,
  keeperDive,
  keeperReady,
  planKeeperDive,
  poseKicker,
  poseKeeperSave,
  poseGloveKeeper,
} from "../src/game/athlete-motion.js";
import { KEEPER_Z, SPOT } from "../src/game/penalty-kick.js";
import * as THREE from "three";
import { createMocapPose } from "../src/game/mocap.js";

function cloneSpec(spec) {
  if (!spec?.overlay?.pose) return spec;
  const pose = createMocapPose();
  for (let i = 0; i < spec.overlay.pose.quats.length; i++) pose.quats[i].copy(spec.overlay.pose.quats[i]);
  pose.bob = spec.overlay.pose.bob;
  return { ...spec, overlay: { ...spec.overlay, pose } };
}

function worstProxy(athlete, specs, resolve) {
  let deepest = 0;
  for (const spec of specs) {
    athlete.pose(resolve ? spec : { ...spec, selfCollision: false });
    deepest = Math.max(deepest, measureSelfPenetration(athlete));
  }
  return deepest;
}

function shellDepth(athlete, spec) {
  athlete.pose({ ...spec, selfCollision: false });
  return measureGarmentShellPenetrationSync(athlete).depth;
}

function maxJointDelta(athlete, spec) {
  athlete.pose({ ...spec, selfCollision: false });
  const posOff = {};
  const quatOff = {};
  for (const [name, j] of Object.entries(athlete.joints)) {
    posOff[name] = j.getWorldPosition(new THREE.Vector3()).clone();
    quatOff[name] = j.quaternion.clone();
  }
  athlete.pose(spec);
  let maxPos = 0;
  let maxAng = 0;
  for (const [name, j] of Object.entries(athlete.joints)) {
    maxPos = Math.max(maxPos, posOff[name].distanceTo(j.getWorldPosition(new THREE.Vector3())));
    maxAng = Math.max(maxAng, quatOff[name].angleTo(j.quaternion));
  }
  return { maxPos, maxAng };
}

describe("self collision", () => {
  const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, skeletonOnly: true });
  const kicker = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: true });
  let visibleKeeper;
  let visibleKicker;

  beforeAll(async () => {
    await ensureGarmentShellLibrary();
    visibleKeeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, build: 1.04, skeletonOnly: false });
    visibleKicker = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: false });
    await prepareGarmentShellSession(visibleKeeper);
    await prepareGarmentShellSession(visibleKicker);
  });

  it("uses garment-shell collision extents (shirt / shorts / boots / gloves)", () => {
    const keeperProfile = garmentCollisionProfile({ longSleeves: true, keeper: true });
    const fieldProfile = garmentCollisionProfile({ longSleeves: false, keeper: false });
    expect(keeperProfile.keeper).toBe(true);
    expect(fieldProfile.keeper).toBe(false);
    expect(keeperProfile.torso[0][2][0]).toBeGreaterThan(0.17);
    expect(keeperProfile.torso[0][2][2]).toBeGreaterThan(0.125);
    const keeperHand = keeperProfile.armPoints.find((p) => p[0] === "hand");
    const fieldHand = fieldProfile.armPoints.find((p) => p[0] === "hand");
    expect(keeperHand[3]).toBeGreaterThan(fieldHand[3]);
    expect(keeperProfile.legPoints[0][3]).toBeGreaterThan(0.065);
    expect(keeperProfile.legPoints[2][3]).toBeGreaterThan(0.05);
    // Thickness-aware radii (flesh + garment), not a 1.2cm SKIN stand-in.
    expect(keeperProfile.armPoints[0][3]).toBeGreaterThan(0.06);
    expect(keeperProfile.armPoints.some((p) => p[0] === "shoulder" && p[1] === "elbow" && p[2] === 0.45)).toBe(true);
  });

  it("keeps procedural keeper saves from burying limbs in the kit", () => {
    let before = 0;
    let after = 0;
    for (const [x, y] of [[2.8, 0.3], [2.6, 1.2], [2.9, 2.1], [0.3, 2.2], [0.2, 0.3], [0.4, 1.1], [-1.6, 0.8], [-3.2, 0.25]]) {
      const plan = planKeeperDive(keeper.lengths, 0, KEEPER_Z, { x, y }, 0.2, { arrival: 0.45 });
      const specs = Array.from({ length: 61 }, (_, k) => keeperDive(keeper.lengths, plan, 0.2 + (3 * k) / 60, "save"));
      before = Math.max(before, worstProxy(keeper, specs, false));
      after = Math.max(after, worstProxy(keeper, specs, true));
    }
    expect(before).toBeGreaterThan(0.08);
    expect(after).toBeLessThan(0.22);
    expect(after).toBeLessThan(before);
  });

  it("keeps the set position and every kind of kick clean on the proxy", () => {
    const ready = Array.from({ length: 30 }, (_, k) => keeperReady(keeper.lengths, 0, KEEPER_Z, k * 0.1, { taunt: true }));
    expect(worstProxy(keeper, ready, true)).toBeLessThan(0.015);
    for (const [shotType, sd, foot] of [["drive", { x: 0.3, y: 0.05, z: 1 }, 1], ["side-foot", { x: -0.25, y: 0.02, z: 1 }, 1], ["chip", { x: 0, y: 0.2, z: 1 }, -1]]) {
      const plan = buildKickerPlan({ ball: SPOT, foot, shotDir: sd, power: 0.8, shotType, setTime: 0.7, feints: [{ type: "shimmy", at: 0.5, dir: 1 }] });
      const specs = Array.from({ length: 121 }, (_, k) => poseKicker(kicker.lengths, plan, (plan.endTime * k) / 120, "goal"));
      expect(worstProxy(kicker, specs, true)).toBeLessThan(0.045);
    }
  });

  it("TASK-08 shell measure is thickness-aware and save freeLegs match TASK-07", () => {
    // Ready pose must stay clear under thickness-aware radii (sanity for the measure).
    const ready = keeperReady(visibleKeeper.lengths, 0, KEEPER_Z, 0.5, {});
    expect(shellDepth(visibleKeeper, ready)).toBeLessThan(0.01);

    // TASK-07 freeLegs: airborne procedural feet follow Goalkeeper_Save (both sides).
    const dive = planKeeperDive(visibleKeeper.lengths, 0, KEEPER_Z, { x: 2.3, y: 1.1 }, 0.2);
    const flight = poseKeeperSave(visibleKeeper.lengths, dive, dive.t0 + 0.4, "save");
    expect(flight.overlay?.freeArms).toBe(true);
    expect(flight.overlay?.freeLegs?.L).toBe(true);
    expect(flight.overlay?.freeLegs?.R).toBe(true);
    const land = poseKeeperSave(visibleKeeper.lengths, dive, dive.t0 + dive.landT, "save");
    expect(land.overlay?.freeLegs?.L).toBeFalsy();
    expect(land.overlay?.freeLegs?.R).toBeFalsy();

    const jump = planKeeperDive(visibleKeeper.lengths, 0, KEEPER_Z, { x: 0.3, y: 2.1 }, 0.2);
    const jumpFlight = poseKeeperSave(visibleKeeper.lengths, jump, jump.t0 + 0.4, "save");
    expect(jump.kind).toBe("jump");
    expect(jumpFlight.overlay?.freeLegs?.L || jumpFlight.overlay?.freeLegs?.R).toBe(true);

    // freeArms frames: resolve on/off must not swing joints (no post-swing clearance).
    const spec = cloneSpec(flight);
    const { maxPos, maxAng } = maxJointDelta(visibleKeeper, spec);
    expect(maxPos).toBeLessThan(0.002);
    expect(maxAng).toBeLessThan(0.02);

    // Thickness-aware radii stay in garmentCollisionProfile (see first test:
    // armPoints[0][3] > 0.06). Clearance is baked into Goalkeeper_Save clip
    // quats (scripts/bake-garment-clearance.mjs) on real poseKeeperSave poses,
    // not by ignoring radius / shrinking the measure / post-swing.
    const diveDepth = shellDepth(visibleKeeper, cloneSpec(poseKeeperSave(visibleKeeper.lengths, dive, dive.t0 + 0.44, "save")));
    expect(diveDepth).toBeLessThan(0.006);
    const jumpPlan = planKeeperDive(visibleKeeper.lengths, 0, KEEPER_Z, { x: 0.15, y: 2.15 }, 0.2);
    const jumpDepth = shellDepth(visibleKeeper, cloneSpec(poseKeeperSave(visibleKeeper.lengths, jumpPlan, jumpPlan.t0 + 0.52, "save")));
    expect(jumpDepth).toBeLessThan(0.006);
    const lowPlan = planKeeperDive(visibleKeeper.lengths, 0, KEEPER_Z, { x: 2.2, y: 0.35 }, 0.2);
    expect(lowPlan.kind).toBe("low-dive");
    const lowDepth = shellDepth(visibleKeeper, cloneSpec(poseKeeperSave(visibleKeeper.lengths, lowPlan, lowPlan.t0 + 0.48, "save")));
    expect(lowDepth).toBeLessThan(0.006);
  }, 60000);

  it("TASK-08 kick contact uses freeArms without resolve swing", () => {
    const kickPlan = buildKickerPlan({
      ball: SPOT, foot: 1, shotDir: { x: 0.3, y: 0.05, z: 1 }, power: 0.9, shotType: "drive", setTime: 0.7, feints: [],
    });
    const contact = cloneSpec(poseKicker(visibleKicker.lengths, kickPlan, kickPlan.contactTime, "goal"));
    expect(contact.overlay?.freeArms).toBe(true);
    const { maxPos, maxAng } = maxJointDelta(visibleKicker, contact);
    expect(maxPos).toBeLessThan(0.002);
    expect(maxAng).toBeLessThan(0.02);
    // Contact window arm shell depth (thickness-aware) after clip bake.
    let worst = 0;
    for (let t = kickPlan.contactTime - 0.12; t <= kickPlan.contactTime + 0.08; t += 0.02) {
      worst = Math.max(worst, shellDepth(visibleKicker, cloneSpec(poseKicker(visibleKicker.lengths, kickPlan, t, "goal"))));
    }
    expect(worst).toBeLessThan(0.008);
  }, 30000);

  it("TASK-08 replay glove keeper still uses Goalkeeper_Save ownership", () => {
    const divePlan = planKeeperDive(visibleKeeper.lengths, 0, KEEPER_Z, { x: 2.3, y: 1.1 }, 0.2);
    const baked = {
      frames: [1],
      z0: KEEPER_Z,
      options: { outcomeTime: divePlan.t0 + divePlan.reachT, outcome: "save" },
      dive: divePlan,
    };
    const spec = cloneSpec(poseGloveKeeper(visibleKeeper.lengths, baked, divePlan.t0 + 0.4));
    expect(spec.overlay?.source).toBe("save");
    expect(spec.overlay?.freeArms).toBe(true);
    const { maxPos, maxAng } = maxJointDelta(visibleKeeper, spec);
    expect(maxPos).toBeLessThan(0.002);
    expect(maxAng).toBeLessThan(0.02);
  }, 30000);
});
