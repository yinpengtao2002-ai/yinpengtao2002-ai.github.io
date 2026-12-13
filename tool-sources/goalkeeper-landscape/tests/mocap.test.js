import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { MOCAP_CLIPS, MOCAP_JOINTS, blendMocap, runPhase, sampleMocap } from "../src/game/mocap.js";
import { ATHLETE_JOINTS, createAthlete, KITS, bootSoleMinY, bootStudMinY } from "../src/three/athlete-rig.js";
import { buildKickerPlan, keeperDive, planKeeperDive, poseKeeperSave, poseKicker } from "../src/game/athlete-motion.js";
import { replayDepth } from "../src/three/match-actors.js";
import { GOAL_LINE_Z, KEEPER_Z, SPOT } from "../src/game/penalty-kick.js";

describe("motion capture clips", () => {
  it("covers every rig joint with the idle, walk, jog and sprint loops", () => {
    expect([...MOCAP_JOINTS].sort()).toEqual([...ATHLETE_JOINTS].sort());
    for (const name of ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop"]) {
      expect(MOCAP_CLIPS[name].frames).toBeGreaterThan(10);
    }
  });

  it("samples unit quaternions and loops seamlessly", () => {
    const a = sampleMocap("Jog_Fwd_Loop", 0.999);
    const b = sampleMocap("Jog_Fwd_Loop", 0.0);
    a.quats.forEach((q, i) => {
      expect(Math.abs(q.length() - 1)).toBeLessThan(1e-3);
      expect(q.angleTo(b.quats[i])).toBeLessThan(0.2);
    });
  });

  it("finds alternating footstrikes in the run loops", () => {
    for (const name of ["Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop"]) {
      const { L, R } = MOCAP_CLIPS[name].strikes;
      const gap = (((R - L) % 1) + 1) % 1;
      expect(gap).toBeGreaterThan(0.35);
      expect(gap).toBeLessThan(0.65);
    }
  });

  it("phase-locks each procedural footfall to the clip's footstrike for that foot", () => {
    const { L, R } = MOCAP_CLIPS.Jog_Fwd_Loop.strikes;
    expect(runPhase("Jog_Fwd_Loop", "L", 0)).toBeCloseTo(L, 5);
    expect(runPhase("Jog_Fwd_Loop", "R", 0) % 1).toBeCloseTo(R, 5);
    expect(runPhase("Jog_Fwd_Loop", "L", 1) % 1).toBeCloseTo(R, 5);
  });

  it("blends layers by weight", () => {
    const walk = sampleMocap("Walk_Loop", 0.3);
    const only = blendMocap([{ clip: "Walk_Loop", phase: 0.3, weight: 1 }, { clip: "Jog_Fwd_Loop", phase: 0.1, weight: 0 }]);
    only.quats.forEach((q, i) => expect(q.angleTo(walk.quats[i])).toBeLessThan(1e-4));
    expect(blendMocap([{ clip: "Walk_Loop", phase: 0, weight: 0 }])).toBeNull();
  });
});

describe("kicker motion capture layer", () => {
  const plan = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.2, y: 0.05, z: 1 }, power: 0.7, shotType: "drive", setTime: 0.7 });
  const athlete = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: true });

  it("drives the set position and the run-up, then hands the strike to Anderson Rohr kick mocap", () => {
    expect(poseKicker(athlete.lengths, plan, 0.3).overlay?.weight).toBeGreaterThan(0.5);
    expect(poseKicker(athlete.lengths, plan, plan.setTime + plan.runTime * 0.5).overlay?.weight).toBeGreaterThan(0.5);
    const strike = poseKicker(athlete.lengths, plan, plan.contactTime);
    expect(strike.overlay?.source).toBe("kick");
    expect(strike.overlay?.clip).toMatch(/Kick/);
    expect(strike.overlay?.weight).toBeGreaterThan(0.5);
    // Right-footed drive: kicking leg is free for mocap; support foot stays on IK.
    expect(strike.overlay?.freeLegs).toEqual({ L: false, R: true });
  });

  it("applies kick-clip rotations to the kicking hip, not only the torso", () => {
    const strike = poseKicker(athlete.lengths, plan, plan.contactTime);
    athlete.pose(strike);
    const withLeg = athlete.joints.hipR.quaternion.clone();
    athlete.pose({ ...strike, overlay: { ...strike.overlay, freeLegs: { L: false, R: false } } });
    const ikOnly = athlete.joints.hipR.quaternion.clone();
    expect(withLeg.angleTo(ikOnly)).toBeGreaterThan(0.08);
  });

  it("routes hard drives to 11_Penalty_Kick_02 so that pack clip is reachable", () => {
    const hard = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.1, y: 0.05, z: 1 }, power: 0.9, shotType: "drive", setTime: 0.7 });
    const soft = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.1, y: 0.05, z: 1 }, power: 0.6, shotType: "drive", setTime: 0.7 });
    expect(poseKicker(athlete.lengths, hard, hard.contactTime).overlay?.clip).toBe("11_Penalty_Kick_02");
    expect(poseKicker(athlete.lengths, soft, soft.contactTime).overlay?.clip).toBe("09_Power_Kick");
  });

  it("keeps planted feet on their footprints from the run-up to the steps after the kick", () => {
    let worstPlanted = 0;
    let worst = 0;
    for (let k = 0; k <= 160; k++) {
      const t = plan.setTime + ((plan.runTime + 2.2) * k) / 160;
      const spec = poseKicker(athlete.lengths, plan, t, "goal");
      athlete.pose(spec);
      for (const side of ["L", "R"]) {
        // Mocap-owned swinging kick leg is not pinned to the procedural foot target.
        if (spec.overlay?.freeLegs?.[side]) continue;
        const err = athlete.joints["ankle" + side].getWorldPosition(new Vector3()).distanceTo(spec["foot" + side].pos);
        worst = Math.max(worst, err);
        if (spec["foot" + side].pos.y < athlete.lengths.ankleHeight + 0.005) worstPlanted = Math.max(worstPlanted, err);
      }
    }
    // A planted / IK foot never floats or slides off its footprint.
    expect(worstPlanted).toBeLessThan(0.05);
    expect(worst).toBeLessThan(0.1);
  });

  it("swings the captured arms in opposition through the run", () => {
    // Arms swing in opposition through the run.
    const swing = (time) => {
      athlete.pose(poseKicker(athlete.lengths, plan, time));
      const l = athlete.joints.wristL.getWorldPosition(new Vector3());
      const r = athlete.joints.wristR.getWorldPosition(new Vector3());
      return l.z - r.z;
    };
    const samples = Array.from({ length: 12 }, (_, i) => swing(plan.setTime + 0.4 + i * 0.06));
    expect(Math.max(...samples)).toBeGreaterThan(0.1);
    expect(Math.min(...samples)).toBeLessThan(-0.1);
  });
});

describe("replay depth for the player's saves", () => {
  it("puts the glove plane on the hands of a keeper standing on his line", () => {
    expect(replayDepth(3.15)).toBeCloseTo(KEEPER_Z - 0.42, 6);
    expect(replayDepth(SPOT.z)).toBeCloseTo(SPOT.z, 6);
    expect(replayDepth(GOAL_LINE_Z)).toBeCloseTo(GOAL_LINE_Z, 6);
    expect(replayDepth(6)).toBe(6);
    let prev = -Infinity;
    for (let z = SPOT.z; z <= GOAL_LINE_Z + 1; z += 0.05) {
      const d = replayDepth(z);
      expect(d).toBeGreaterThan(prev);
      prev = d;
    }
  });
});

describe("readable feints", () => {
  const athlete = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: true });
  const headX = (plan, t) => {
    athlete.pose(poseKicker(athlete.lengths, plan, t));
    return athlete.joints.head.getWorldPosition(new Vector3());
  };
  const base = { ball: SPOT, foot: 1, shotDir: { x: 0.25, y: 0.05, z: 1 }, power: 0.7, shotType: "drive", setTime: 0.7, approachAngle: 0.4, runDistance: 4.2 };

  it("sways the head and shoulders well off the running line in a body feint", () => {
    const plain = buildKickerPlan({ ...base });
    const feint = buildKickerPlan({ ...base, feints: [{ type: "shimmy", at: 0.4, dir: 1 }] });
    let widest = 0;
    for (let k = 0; k <= 40; k++) {
      const t = feint.setTime + feint.runTime * (0.3 + 0.35 * (k / 40));
      const lateral = new Vector3(feint.dirRun.z, 0, -feint.dirRun.x);
      widest = Math.max(widest, headX(feint, t).sub(headX(plain, t)).dot(lateral));
    }
    expect(widest).toBeGreaterThan(0.3);
  });

  it("dips the runner into a paradinha and pops him up in a stutter", () => {
    const plain = buildKickerPlan({ ...base });
    const stop = buildKickerPlan({ ...base, feints: [{ type: "paradinha", at: 0.85, duration: 0.45 }] });
    const holdT = stop.setTime + stop.table.find(([, s]) => s >= stop.runDistance * 0.86)[0] + 0.2;
    expect(headX(stop, holdT).y).toBeLessThan(headX(plain, plain.setTime + plain.runTime * 0.5).y - 0.03);
  });
});

describe("Anderson Rohr soccer clips", () => {
  it("registers kick and save clips with a kind mapping", async () => {
    const { MOCAP_CLIPS, SOCCER_CLIP_MAP, sampleMocapTime } = await import("../src/game/mocap.js");
    for (const name of ["08_Side_Foot_Kick", "09_Power_Kick", "10_Penalty_Kick_01", "11_Penalty_Kick_02", "15_Goalkeeper_Save_01", "16_Goalkeeper_Save_02", "17_Goalkeeper_Save_03"]) {
      expect(MOCAP_CLIPS[name].frames).toBeGreaterThan(10);
      expect(MOCAP_CLIPS[name].keyTime).toBeGreaterThan(0);
    }
    expect(SOCCER_CLIP_MAP["side-foot"]).toBe("08_Side_Foot_Kick");
    expect(SOCCER_CLIP_MAP.drive).toBe("09_Power_Kick");
    expect(SOCCER_CLIP_MAP["high-dive"]).toBe("17_Goalkeeper_Save_03");
    const pose = sampleMocapTime("09_Power_Kick", MOCAP_CLIPS["09_Power_Kick"].keyTime);
    pose.quats.forEach((q) => expect(Math.abs(q.length() - 1)).toBeLessThan(1e-3));
  });
});

describe("visible keeper save mocap", () => {
  it("lets Goalkeeper_Save dominate arms, pelvis orient and airborne legs; pelvis.pos stays procedural", async () => {
    const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, skeletonOnly: true, build: 1.04 });
    const plan = planKeeperDive(keeper.lengths, 0, 4.23, { x: 1.2, y: 1.4 }, 0.5);
    const at = plan.t0 + plan.reachT;
    const proc = keeperDive(keeper.lengths, plan, at, "save");
    const vis = poseKeeperSave(keeper.lengths, plan, at, "save");
    expect(vis.overlay?.source).toBe("save");
    expect(vis.overlay?.clip).toMatch(/Goalkeeper_Save/);
    expect(vis.overlay?.freeArms).toBe(true);
    expect(vis.overlay?.preserveIkArms).toBeFalsy();
    expect(vis.overlay?.skipPelvisOrient).toBeFalsy();
    expect(vis.overlay?.weight).toBeGreaterThan(0.9);
    // Spec still carries procedural targets (AvatarKeeperBody uses keeperDive, not this).
    expect(vis.handL.pos.distanceTo(proc.handL.pos)).toBeLessThan(1e-6);
    expect(vis.handR.pos.distanceTo(proc.handR.pos)).toBeLessThan(1e-6);
    expect(vis.pelvis.pos.distanceTo(proc.pelvis.pos)).toBeLessThan(1e-6);
    expect(vis.overlay?.freeLegs?.L || vis.overlay?.freeLegs?.R).toBe(true);

    // Procedural-only pose (no overlay) for comparison.
    keeper.pose(proc);
    const procShoulder = keeper.joints.shoulderR.quaternion.clone();
    const procPelvis = keeper.joints.pelvis.quaternion.clone();
    const procHip = keeper.joints.hipR.quaternion.clone();
    const procWrist = keeper.joints.wristR.getWorldPosition(new Vector3());

    keeper.pose(vis);
    const mocapShoulder = keeper.joints.shoulderR.quaternion.clone();
    const mocapPelvis = keeper.joints.pelvis.quaternion.clone();
    const mocapHip = keeper.joints.hipR.quaternion.clone();
    const mocapWrist = keeper.joints.wristR.getWorldPosition(new Vector3());

    expect(mocapShoulder.angleTo(procShoulder)).toBeGreaterThan(0.05);
    expect(mocapPelvis.angleTo(procPelvis)).toBeGreaterThan(0.05);
    expect(mocapHip.angleTo(procHip)).toBeGreaterThan(0.05);
    // Visible wrist diverges from procedural hand target — contact conflict is expected.
    expect(mocapWrist.distanceTo(proc.handR.pos)).toBeGreaterThan(0.05);
  });
});

describe("keeper save feet stay on or above the pitch", () => {
  it("keeps boot+sole mesh vertices on/above y=0 and plants after landT", () => {
    // Acceptance measures boot+sole mesh VERTEX min Y (not world AABB, not
    // ankle). AABB under-reads when the boot rotates and left landed feet
    // floating. Studs are reported separately and must not go below y=0.
    const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, build: 1.04 });
    const targets = [
      { x: 2.3, y: 1.1 },   // dive (Vera sample)
      { x: 3.0, y: 0.25 },  // low-dive
      { x: 1.0, y: 2.0 },   // high-dive
      { x: 0.3, y: 2.1 },   // jump
      { x: 0.3, y: 1.0 },   // block
    ];
    for (const tgt of targets) {
      const plan = planKeeperDive(keeper.lengths, 0, 4.23, tgt, 0);
      for (let a = 0; a <= plan.landT + 0.4; a += 0.04) {
        const vis = poseKeeperSave(keeper.lengths, plan, plan.t0 + a, "save");
        keeper.pose(vis);
        if (a + 1e-4 >= plan.landT) {
          expect(vis.overlay?.freeLegs?.L).toBeFalsy();
          expect(vis.overlay?.freeLegs?.R).toBeFalsy();
        }
        // Sole plant only runs on visible save-mocap frames (overlay.source
        // "save"). Frames before the dive / after the mocap fades are the
        // baseline procedural pose, which AvatarKeeperBody also uses; those
        // are left untouched so the collision capsules match the baseline.
        const saveMocap = vis.overlay?.source === "save" && vis.overlay.weight > 1e-3;
        if (!saveMocap) continue;
        for (const side of ["L", "R"]) {
          const soleY = bootSoleMinY(keeper, side);
          const studY = bootStudMinY(keeper, side);
          expect(soleY).toBeGreaterThanOrEqual(0);
          expect(studY).toBeGreaterThanOrEqual(-1e-4);
          const free = Boolean(vis.overlay?.freeLegs?.[side]);
          // After landT both feet must plant (card: 落地后再贴地). Mid-flight
          // trail feet can be marked non-free while the pelvis is still too
          // high for IK to reach the pitch — do not require that plant.
          if (!free && a + 1e-4 >= plan.landT) {
            expect(soleY).toBeLessThanOrEqual(0.02);
          }
        }
      }
    }
  });
});

describe("kicker strike boot soles stay on or above the pitch", () => {
  it("keeps support and swing-foot boot+sole mesh vertices on/above y=0 at contact", () => {
    const kicker = createAthlete({ kit: KITS.awayShooter, height: 1.81 });
    for (const shotType of ["side-foot", "drive", "chip"]) {
      const plan = buildKickerPlan({
        ball: SPOT,
        foot: 1,
        shotDir: { x: 0.2, y: 0.05, z: 1 },
        power: shotType === "drive" ? 0.9 : 0.6,
        shotType,
        feints: [],
      });
      for (let t = plan.contactTime - 0.2; t <= plan.contactTime + 0.25; t += 0.04) {
        const spec = poseKicker(kicker.lengths, plan, t);
        kicker.pose(spec);
        for (const side of ["L", "R"]) {
          expect(bootSoleMinY(kicker, side)).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});

describe("free-leg mocap is deterministic", () => {
  const legs = ["hipL", "kneeL", "ankleL", "hipR", "kneeR", "ankleR"];
  const sameLegs = (a, b) => legs.every((n) => a.joints[n].quaternion.toArray().every((v, i) => v === b[n][i]));
  const snap = (a) => Object.fromEntries(legs.map((n) => [n, a.joints[n].quaternion.toArray()]));

  it("repeat pose keeps free-leg rotations identical after a different history", () => {
    const athlete = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: true });
    const plan = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.2, y: 0.05, z: 1 }, power: 0.7, shotType: "drive", setTime: 0.7 });
    for (let t = 0; t < plan.contactTime; t += 0.05) athlete.pose(poseKicker(athlete.lengths, plan, t));
    const strike = poseKicker(athlete.lengths, plan, plan.contactTime);
    expect(strike.overlay?.freeLegs?.R).toBe(true);
    athlete.pose(strike);
    const first = snap(athlete);
    athlete.pose(strike);
    expect(sameLegs(athlete, first)).toBe(true);

    const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, skeletonOnly: true, build: 1.04 });
    const dive = planKeeperDive(keeper.lengths, 0, 4.23, { x: 1.2, y: 1.4 }, 0.5);
    for (let a = 0; a < dive.reachT; a += 0.03) keeper.pose(poseKeeperSave(keeper.lengths, dive, dive.t0 + a, "save"));
    const vis = poseKeeperSave(keeper.lengths, dive, dive.t0 + dive.reachT, "save");
    keeper.pose(vis);
    const saveFirst = snap(keeper);
    keeper.pose(vis);
    expect(sameLegs(keeper, saveFirst)).toBe(true);
  });
});
