import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { bootSoleMinY, createAthlete, KITS } from "../src/three/athlete-rig.js";
import { bakeGloveKeeper, buildKickerPlan, chooseSave, planKeeperDive, poseGloveKeeper, poseKeeperSave, poseKicker } from "../src/game/athlete-motion.js";
import { GOAL_HALF_WIDTH, KEEPER_Z, SPOT } from "../src/game/penalty-kick.js";

// What makes the actions read as a person using force: where the speed comes
// from, when it peaks, whether a body in the air obeys gravity, and whether
// anything freezes, folds the wrong way or goes through the turf.

const DT = 1 / 240;
const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, build: 1.04, skeletonOnly: true });
const kicker = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: true });
const at = (athlete, joint) => athlete.joints[joint].getWorldPosition(new Vector3());
const knee = (athlete, side) => 2 * Math.acos(Math.min(1, Math.abs(athlete.joints["knee" + side].quaternion.w)));

const SAVES = [[2.3, 1.1, 0.45], [-3.1, 0.3, 0.42], [2.9, 2.1, 0.5], [-1.6, 0.8, 0.3], [1.5, 1.2, 0.25], [0.3, 2.2, 0.4], [0.2, 0.3, 0.4], [-0.4, 1.1, 0.4],
  // Balls to keep out rather than hold (margin below zero), and a step to the side.
  [0.9, 1.0, 0.35], [-1.25, 1.5, 0.4, -3], [0.4, 0.15, 0.25, -3], [-1.0, 0.2, 0.4, -3], [1.3, 0.5, 0.45, -3], [0.2, 2.2, 0.4, -3], [-0.6, 2.0, 0.35, -3], [3.2, 2.1, 0.5, -3], [-3.1, 1.2, 0.45, -3], [3.2, 0.2, 0.45, -3]];
const planSave = ([x, y, arrival, margin]) => planKeeperDive(keeper.lengths, 0, KEEPER_Z, { x, y }, 0, { arrival, margin });
const poseSave = (plan, t, result) => keeper.pose(poseKeeperSave(keeper.lengths, plan, t, result ? { result, time: plan.reachT } : null));

function track(athlete, pose, from, to, joints) {
  const out = Object.fromEntries(joints.map((j) => [j, []]));
  for (let t = from; t < to; t += DT) {
    pose(t);
    for (const j of joints) out[j].push(at(athlete, j));
  }
  return out;
}
const jerkiest = (points) => {
  let worst = 0;
  for (let i = 2; i < points.length; i++) {
    worst = Math.max(worst, points[i].clone().add(points[i - 2]).addScaledVector(points[i - 1], -2).length() / DT ** 2);
  }
  return worst;
};

describe("the strike", () => {
  const plan = (over = {}) => buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.2, y: 0.05, z: 1 }, power: 0.85, shotType: "drive", setTime: 0.7, feints: [], ...over });
  const boot = (p, from, to) => track(kicker, (t) => kicker.pose(poseKicker(kicker.lengths, p, p.contactTime + t)), from, to, ["ankleR"]).ankleR;

  it("whips the boot through the ball at full speed instead of parking it there", () => {
    const p = plan();
    const path = boot(p, -0.3, 0.2);
    const speed = path.slice(1).map((v, i) => v.distanceTo(path[i]) / DT);
    const contact = Math.round(0.3 / DT);
    expect(speed[contact]).toBeGreaterThan(15);
    const fastest = speed.indexOf(Math.max(...speed));
    expect(Math.abs(fastest - contact) * DT).toBeLessThan(0.045);
    // A hard drive is struck harder than a chip.
    const soft = boot(plan({ shotType: "chip", power: 0.1 }), -0.02, 0.02);
    expect(soft[5].distanceTo(soft[4]) / DT).toBeLessThan(speed[contact] - 3);
  });

  it("winds up from behind with a folded knee and the hips leading the knee", () => {
    const p = plan();
    const pose = (t) => kicker.pose(poseKicker(kicker.lengths, p, p.contactTime + t));
    pose(-0.12);
    const back = at(kicker, "ankleR");
    expect(SPOT.z - back.z).toBeGreaterThan(kicker.lengths.pelvisHeight);
    expect(back.y).toBeGreaterThan(kicker.lengths.pelvisHeight * 0.6);
    expect(knee(kicker, "R")).toBeGreaterThan(1.6);
    pose(-0.05);
    // The thigh is already coming through while the shin still trails.
    const thigh = at(kicker, "kneeR").z - at(kicker, "hipR").z;
    const shin = at(kicker, "ankleR").z - at(kicker, "kneeR").z;
    expect(thigh).toBeGreaterThan(shin + 0.25);
    pose(0.07);
    expect(knee(kicker, "R")).toBeLessThan(0.45);
  });

  it("carries the taker off the ground and on past the ball", () => {
    const p = plan();
    const pose = (t) => kicker.pose(poseKicker(kicker.lengths, p, p.contactTime + t));
    pose(0.24);
    expect(at(kicker, "ankleL").y).toBeGreaterThan(kicker.lengths.ankleHeight + 0.08);
    expect(at(kicker, "ankleR").y).toBeGreaterThan(kicker.lengths.pelvisHeight * 0.9);
    pose(-0.17);
    const before = at(kicker, "pelvis").z;
    pose(0.8);
    expect(at(kicker, "pelvis").z - before).toBeGreaterThan(1.5);
  });
});

describe("the dive", () => {
  const dives = SAVES.slice(0, 5);

  it("flies like a thrown body: constant speed across, gravity down", () => {
    for (const save of dives) {
      const plan = planSave(save);
      const path = track(keeper, (t) => poseSave(plan, t), plan.reachT * 0.72, plan.landT - 0.03, ["pelvis"]).pelvis;
      const n = path.length - 1;
      const span = n * DT;
      const across = (a, b) => Math.abs(path[b].x - path[a].x) / ((b - a) * DT);
      const half = Math.floor(n / 2);
      // Only the goal's edge may take speed off him, and nothing adds any.
      const slowing = across(0, half) - across(half, n);
      expect(slowing).toBeGreaterThan(-0.15);
      if (Math.abs(save[0]) < 2) expect(slowing).toBeLessThan(0.15);
      // Sagitta of the parabola gives the acceleration.
      const sag = path[half].y - (path[0].y + (path[n].y - path[0].y) * (half / n));
      expect((2 * sag) / (half * DT * (span - half * DT))).toBeCloseTo(9.81, 0);
    }
  });

  it("never lands out beside the goal, however wildly the gloves were swung", () => {
    const farthest = (pose, from) => {
      let x = 0;
      for (let t = from; t < from + 2.4; t += 0.04) {
        pose(t);
        for (const j of ["pelvis", "head"]) x = Math.max(x, Math.abs(at(keeper, j).x));
      }
      return x;
    };
    for (const start of [-1.6, 0, 1.6]) {
      for (const end of [-4.28, -3.4, -2, 2, 3.4, 4.28]) {
        for (const y of [0.3, 1.1, 2.1]) {
          const frames = Array.from({ length: 240 }, (_, i) => {
            const t = i / 60;
            const u = Math.min(1, Math.max(0, (t - 2.25) / 0.15));
            return { t, glove: { x: start + (end - start) * u, y: 1.1 + (y - 1.1) * u, z: 3.8 }, ball: { x: 0, y, z: t < 2 ? SPOT.z : SPOT.z + (t - 2) * 19 } };
          });
          const baked = bakeGloveKeeper(keeper.lengths, frames, { contactTime: 2, outcomeTime: 2.8, outcome: "goal", z0: KEEPER_Z });
          expect(Math.sign(baked.dive.tx)).toBe(Math.sign(end));
          expect(farthest((t) => keeper.pose(poseGloveKeeper(keeper.lengths, baked, t)), baked.dive.t0)).toBeLessThan(GOAL_HALF_WIDTH + 0.25);
          // ...and he gets there on human legs, not at the speed of a mouse.
          const steps = track(keeper, (t) => keeper.pose(poseGloveKeeper(keeper.lengths, baked, t)), baked.dive.t0, baked.dive.t0 + 1, ["pelvis"]).pelvis;
          expect(Math.max(...steps.slice(1).map((p, i) => Math.abs(p.x - steps[i].x) / DT))).toBeLessThan(6);
        }
      }
    }
  });

  describe("waiting for the kick while the player's gloves wander", () => {
    const booted = createAthlete({ kit: KITS.awayKeeper, height: 1.92, build: 1.04 });
    const bake = (gloveX) => {
      const frames = Array.from({ length: 280 }, (_, i) => {
        const t = i / 60;
        return { t, glove: { x: t < 3.1 ? gloveX(t) : 2, y: 1.1, z: 3.8 }, ball: { x: 2, y: 1, z: t < 3 ? SPOT.z : SPOT.z + (t - 3) * 19 } };
      });
      return bakeGloveKeeper(booted.lengths, frames, { contactTime: 3, outcomeTime: 3.6, outcome: "goal", z0: KEEPER_Z });
    };
    const watch = (baked, to) => {
      const out = [];
      for (let t = 0; t < to; t += 1 / 120) {
        booted.pose(poseGloveKeeper(booted.lengths, baked, t));
        out.push({ hips: at(booted, "pelvis"), L: at(booted, "ankleL"), R: at(booted, "ankleR"), soleL: bootSoleMinY(booted, "L"), soleR: bootSoleMinY(booted, "R") });
      }
      return out;
    };
    const slow = (t) => 3 * Math.sin(t * 2.2);

    it("lifts one boot at a time and never skates on the other", () => {
      const seen = watch(bake(slow), 2.65);
      const travel = Math.max(...seen.map((f) => f.hips.x)) - Math.min(...seen.map((f) => f.hips.x));
      expect(travel).toBeGreaterThan(0.5);
      expect(Math.max(...seen.map((f) => Math.max(f.soleL, f.soleR)))).toBeGreaterThan(0.025);
      for (let i = 1; i < seen.length; i++) {
        expect(Math.min(seen[i].soleL, seen[i].soleR)).toBeLessThan(0.02);
        expect(seen[i].L.distanceTo(seen[i].R)).toBeGreaterThan(0.3);
        for (const side of ["L", "R"]) {
          if (seen[i]["sole" + side] < 0.008) expect(Math.abs(seen[i][side].x - seen[i - 1][side].x) * 120).toBeLessThan(1);
        }
      }
    });

    it("stands his ground when the gloves are only waved about", () => {
      const xs = watch(bake((t) => 3 * Math.sin(t * 9)), 2.65).map((f) => f.hips.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.45);
    });

    it("moves his weight smoothly and is set when the ball is struck", () => {
      for (const path of [slow, (t) => [-3, 3, 0, -2, 2.6, -1][Math.floor(t / 0.45) % 6], (t) => (t < 1.2 ? -2.5 : 2.5)]) {
        const baked = bake(path);
        const hips = watch(baked, 3).map((f) => f.hips.x);
        for (let i = 2; i < hips.length; i++) expect(Math.abs(hips[i] - 2 * hips[i - 1] + hips[i - 2]) * 120 ** 2).toBeLessThan(25);
        expect(Math.abs(hips[hips.length - 1] - hips[hips.length - 12])).toBeLessThan(0.06);
      }
    });
  });

  it("stretches to the ball with the far knee driven up, not like a plank", () => {
    for (const save of dives) {
      const plan = planSave(save);
      poseSave(plan, plan.reachT);
      const near = save[0] > 0 ? "R" : "L";
      const far = near === "R" ? "L" : "R";
      expect(knee(keeper, far)).toBeGreaterThan(knee(keeper, near) + 0.6);
      const hands = at(keeper, "wristL").add(at(keeper, "wristR")).multiplyScalar(0.5);
      const chest = at(keeper, "chest");
      expect(Math.sign(save[0]) * (hands.x - chest.x)).toBeGreaterThan(0.4);
    }
  });

  it("lies with the hands in front of him, never behind the head", () => {
    for (const save of dives) {
      const plan = planSave(save);
      for (const result of ["save", "goal"]) {
        for (let t = plan.landT; t < plan.landT + 2.2; t += 0.02) {
          poseSave(plan, t, result);
          for (const side of ["L", "R"]) {
            // Measured from the chest, so turning to look at the ball is free.
            const hand = keeper.joints.chest.worldToLocal(at(keeper, "wrist" + side));
            expect(hand.z).toBeGreaterThan(-0.06);
          }
        }
      }
    }
  });
});

describe("the choice of save", () => {
  const kind = (x, y, hold) => { const c = chooseSave(x, y, hold); return c.reach ? c.kind + " " + c.reach : c.kind; };

  it("goes with where the ball is and whether it can be held", () => {
    expect(kind(0.1, 1.1, true)).toBe("block");
    expect(kind(0.1, 0.2, true)).toBe("smother");
    expect(kind(0.3, 2.2, true)).toBe("jump");
    expect(kind(0.3, 2.2, false)).toBe("punch");
    expect(kind(0.5, 0.2, false)).toBe("leg");
    expect(kind(1.0, 0.3, false)).toBe("leg");
    expect(kind(1.0, 0.3, true)).toBe("low-dive");
    expect(kind(1.0, 1.0, true)).toBe("lunge");
    expect(kind(1.8, 1.0, false)).toBe("dive");
    expect(kind(3.0, 0.2, false)).toBe("low-dive lower");
    expect(kind(3.0, 2.1, false)).toBe("high-dive upper");
    expect(kind(3.0, 2.1, true)).toBe("high-dive");
  });

  it("keeps his feet on the grass for a near ball and leaves it for a far one", () => {
    const airborne = (save) => {
      const plan = planSave(save);
      const path = track(keeper, (t) => poseSave(plan, t), 0, plan.reachT + 0.2, ["ankleL", "ankleR"]);
      return Math.max(...path.ankleL.map((p, i) => Math.min(p.y, path.ankleR[i].y)));
    };
    for (const near of [[0.9, 1.0, 0.35], [-1.0, 0.2, 0.4, -3], [0.4, 0.15, 0.25, -3]]) expect(airborne(near)).toBeLessThan(0.2);
    for (const far of [[2.3, 1.1, 0.45], [-3.1, 1.2, 0.45, -3]]) expect(airborne(far)).toBeGreaterThan(0.25);
  });

  it("puts the boot behind a low ball beside him and a glove in front of it", () => {
    for (const save of [[0.5, 0.15, 0.3, -3], [-1.0, 0.2, 0.4, -3], [1.2, 0.45, 0.45, -3]]) {
      const plan = planSave(save);
      poseSave(plan, plan.reachT);
      const side = save[0] > 0 ? "R" : "L";
      const ball = new Vector3(save[0], save[1], KEEPER_Z - 0.42);
      expect(Math.abs(at(keeper, "ankle" + side).x - ball.x)).toBeLessThan(0.16);
      expect(at(keeper, "ankle" + side).z).toBeGreaterThan(ball.z);
      expect(at(keeper, "wrist" + side).distanceTo(ball)).toBeLessThan(0.34);
    }
  });

  it("stretches one arm for a ball he can only touch, both for one he can hold", () => {
    const arms = (save) => {
      const plan = planSave(save);
      poseSave(plan, plan.reachT);
      const target = new Vector3(save[0], save[1], KEEPER_Z - 0.42);
      const upper = save[0] > 0 ? "L" : "R";
      return [upper, upper === "L" ? "R" : "L"].map((k) => at(keeper, "wrist" + k).distanceTo(target));
    };
    const [top, off] = arms([2.6, 2.0, 0.5, -3]);
    expect(off - top).toBeGreaterThan(0.25);
    const [trailing, low] = arms([2.6, 0.25, 0.45, -3]);
    expect(trailing - low).toBeGreaterThan(0.2);
    const [a, b] = arms([2.6, 2.0, 0.5]);
    expect(Math.abs(a - b)).toBeLessThan(0.15);
  });
});

describe("every save", () => {
  it("stays on top of the turf", () => {
    for (const save of SAVES) {
      const plan = planSave(save);
      for (const result of ["save", "goal"]) {
        for (let t = 0; t < 3; t += 0.02) {
          poseSave(plan, t, result);
          expect(at(keeper, "head").y).toBeGreaterThan(0.06);
          for (const j of ["elbowL", "elbowR", "wristL", "wristR", "kneeL", "kneeR", "ankleL", "ankleR"]) {
            expect(at(keeper, j).y).toBeGreaterThan(0.035);
          }
        }
      }
    }
  });

  it("flows from the stance to the celebration without a pop", () => {
    const joints = ["pelvis", "head", "elbowL", "elbowR", "wristL", "wristR", "kneeL", "kneeR", "ankleL", "ankleR"];
    for (const save of SAVES) {
      const plan = planSave(save);
      for (const result of ["save", "goal"]) {
        const path = track(keeper, (t) => poseSave(plan, t, result), -0.1, 3.2, joints);
        // m/s^2; a limb that jumps between two poses shows up as 5000 and more.
        for (const j of joints) expect(jerkiest(path[j])).toBeLessThan(2800);
      }
    }
  });

  it("is back on his feet after a save instead of freezing in the pose", () => {
    for (const save of SAVES) {
      const plan = planSave(save);
      poseSave(plan, plan.landT + 2, "save");
      expect(at(keeper, "pelvis").y).toBeGreaterThan(keeper.lengths.pelvisHeight * 0.85);
      expect(at(keeper, "head").y).toBeGreaterThan(keeper.lengths.shoulderHeight * 0.95);
    }
  });
});
