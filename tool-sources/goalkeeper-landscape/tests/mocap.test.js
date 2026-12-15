import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { MOCAP_CLIPS, MOCAP_JOINTS, blendMocap, createMocapPose, mirrorMocapPose, runPhase, sampleMocap, sampleMocapTime } from "../src/game/mocap.js";
import { ATHLETE_JOINTS, createAthlete, KITS, bootSoleMinY } from "../src/three/athlete-rig.js";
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

  it("drives the set position and the run-up, then hands the strike to a captured kick", () => {
    expect(poseKicker(athlete.lengths, plan, 0.3).overlay?.weight).toBeGreaterThan(0.5);
    expect(poseKicker(athlete.lengths, plan, plan.setTime + plan.runTime * 0.5).overlay?.weight).toBeGreaterThan(0.5);
    const strike = poseKicker(athlete.lengths, plan, plan.contactTime);
    expect(strike.overlay?.source).toBe("kick");
    expect(strike.overlay?.clip).toMatch(/Kick/);
    expect(strike.overlay?.weight).toBeGreaterThan(0.9);
    // Right-footed: the kicking leg swings with the capture, the plant leg stays on IK.
    expect(strike.overlay.freeLegs.R).toBeGreaterThan(0.9);
    expect(strike.overlay.freeLegs.L).toBe(0);
  });

  it("puts the boot on the ball at contact for either foot and every strike", () => {
    for (const foot of [1, -1]) {
      for (const [shotType, power] of [["side-foot", 0.6], ["drive", 0.6], ["drive", 0.9], ["chip", 0.6]]) {
        const p = buildKickerPlan({ ball: SPOT, foot, shotDir: { x: 0.2, y: 0.05, z: 1 }, power, shotType, setTime: 0.7, feints: [] });
        const spec = poseKicker(athlete.lengths, p, p.contactTime);
        athlete.pose(spec);
        const k = foot > 0 ? "R" : "L";
        expect(athlete.joints["ankle" + k].getWorldPosition(new Vector3()).distanceTo(spec["foot" + k].pos)).toBeLessThan(0.01);
      }
    }
  });

  it("routes hard drives to 11_Penalty_Kick_02 and softer ones to 09_Power_Kick", () => {
    const hard = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.1, y: 0.05, z: 1 }, power: 0.9, shotType: "drive", setTime: 0.7 });
    const soft = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.1, y: 0.05, z: 1 }, power: 0.6, shotType: "drive", setTime: 0.7 });
    expect(poseKicker(athlete.lengths, hard, hard.contactTime).overlay?.clip).toBe("11_Penalty_Kick_02");
    expect(poseKicker(athlete.lengths, soft, soft.contactTime).overlay?.clip).toBe("09_Power_Kick");
  });

  it("moves every joint smoothly from the run-up through the follow-through", () => {
    const joints = ["pelvis", "head", "wristL", "wristR", "kneeL", "kneeR", "ankleL", "ankleR"];
    const dt = 1 / 120;
    for (const foot of [1, -1]) {
      for (const [shotType, power] of [["side-foot", 0.6], ["drive", 0.6], ["drive", 0.9], ["chip", 0.6]]) {
        const p = buildKickerPlan({ ball: SPOT, foot, shotDir: { x: 0.25, y: 0.05, z: 1 }, power, shotType, setTime: 0.7, feints: [] });
        const hist = [];
        let worst = 0;
        for (let t = p.setTime + 0.2; t < p.contactTime + 1.2; t += dt) {
          athlete.pose(poseKicker(athlete.lengths, p, t, "goal"));
          hist.push(joints.map((j) => athlete.joints[j].getWorldPosition(new Vector3())));
          if (hist.length < 3) continue;
          const [x, y, z] = hist.slice(-3);
          for (let i = 0; i < joints.length; i++) {
            worst = Math.max(worst, x[i].clone().add(z[i]).sub(y[i].clone().multiplyScalar(2)).length() / (dt * dt));
          }
        }
        // m/s^2: a hand-over that pops a limb shows up as several thousand.
        expect(worst).toBeLessThan(1000);
      }
    }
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

describe("captured soccer kicks", () => {
  it("registers the four kicks with the striking foot and contact frame measured from the motion", () => {
    expect(MOCAP_CLIPS["09_Power_Kick"].foot).toBe("L");
    for (const name of ["08_Side_Foot_Kick", "10_Penalty_Kick_01", "11_Penalty_Kick_02"]) expect(MOCAP_CLIPS[name].foot).toBe("R");
    expect(MOCAP_CLIPS["09_Power_Kick"].keyFrame).toBe(25);
    const pose = sampleMocapTime("09_Power_Kick", MOCAP_CLIPS["09_Power_Kick"].keyTime);
    pose.quats.forEach((q) => expect(Math.abs(q.length() - 1)).toBeLessThan(1e-3));
  });

  it("turns the head only once, shared between neck and head", () => {
    const head = MOCAP_JOINTS.indexOf("head");
    const neck = MOCAP_JOINTS.indexOf("neck");
    for (const name of ["08_Side_Foot_Kick", "09_Power_Kick", "10_Penalty_Kick_01", "11_Penalty_Kick_02"]) {
      const clip = MOCAP_CLIPS[name];
      for (let f = 0; f < clip.frames; f += 5) {
        const pose = sampleMocapTime(name, f / clip.fps);
        const total = pose.quats[neck].clone().multiply(pose.quats[head]);
        expect(2 * Math.acos(Math.min(1, Math.abs(total.w)))).toBeLessThan(0.6);
      }
    }
  });

  it("mirrors a pose through the body's midline", () => {
    const pose = createMocapPose();
    const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4);
    const pitch = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.3);
    pose.quats[0].copy(yaw).multiply(pitch);
    pose.quats[MOCAP_JOINTS.indexOf("hipL")].setFromAxisAngle(new Vector3(0, 0, 1), 0.5);
    const m = mirrorMocapPose(pose);
    const expected = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.4).multiply(pitch);
    expect(m.quats[0].angleTo(expected)).toBeLessThan(1e-5);
    const hipR = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.5);
    expect(m.quats[MOCAP_JOINTS.indexOf("hipR")].angleTo(hipR)).toBeLessThan(1e-5);
  });
});

describe("kicker strike boot soles stay on or above the pitch", () => {
  it("keeps support and swing-foot boot+sole mesh vertices on/above y=0 around contact", () => {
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
        kicker.pose(poseKicker(kicker.lengths, plan, t));
        for (const side of ["L", "R"]) expect(bootSoleMinY(kicker, side)).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("captured legs are deterministic", () => {
  it("poses the same strike identically whatever came before", () => {
    const legs = ["hipL", "kneeL", "ankleL", "hipR", "kneeR", "ankleR"];
    const snap = (a) => legs.map((n) => a.joints[n].quaternion.toArray());
    const athlete = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: true });
    const plan = buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.2, y: 0.05, z: 1 }, power: 0.7, shotType: "drive", setTime: 0.7 });
    // The pose layer is shared scratch, so the spec is rebuilt each time.
    athlete.pose(poseKicker(athlete.lengths, plan, plan.contactTime));
    const first = snap(athlete);
    for (let t = 0; t < plan.contactTime; t += 0.05) athlete.pose(poseKicker(athlete.lengths, plan, t));
    athlete.pose(poseKicker(athlete.lengths, plan, plan.contactTime));
    snap(athlete).forEach((q, i) => q.forEach((v, k) => expect(v).toBeCloseTo(first[i][k], 9)));
  });
});
