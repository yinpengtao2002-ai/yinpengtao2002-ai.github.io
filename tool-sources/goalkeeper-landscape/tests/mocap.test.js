import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { MOCAP_CLIPS, MOCAP_JOINTS, blendMocap, runPhase, sampleMocap } from "../src/game/mocap.js";
import { ATHLETE_JOINTS, createAthlete, KITS } from "../src/three/athlete-rig.js";
import { buildKickerPlan, poseKicker } from "../src/game/athlete-motion.js";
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

  it("drives the set position and the run-up, then hands the strike to the authored kick", () => {
    expect(poseKicker(athlete.lengths, plan, 0.3).overlay?.weight).toBeGreaterThan(0.5);
    expect(poseKicker(athlete.lengths, plan, plan.setTime + plan.runTime * 0.5).overlay?.weight).toBeGreaterThan(0.5);
    expect(poseKicker(athlete.lengths, plan, plan.contactTime).overlay).toBeUndefined();
  });

  it("keeps planted feet on their footprints from the run-up to the steps after the kick", () => {
    let worstPlanted = 0;
    let worst = 0;
    for (let k = 0; k <= 160; k++) {
      const t = plan.setTime + ((plan.runTime + 2.2) * k) / 160;
      const spec = poseKicker(athlete.lengths, plan, t, "goal");
      athlete.pose(spec);
      for (const side of ["L", "R"]) {
        const err = athlete.joints["ankle" + side].getWorldPosition(new Vector3()).distanceTo(spec["foot" + side].pos);
        worst = Math.max(worst, err);
        if (spec["foot" + side].pos.y < athlete.lengths.ankleHeight + 0.005) worstPlanted = Math.max(worstPlanted, err);
      }
    }
    // A planted foot never floats or slides off its footprint.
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
