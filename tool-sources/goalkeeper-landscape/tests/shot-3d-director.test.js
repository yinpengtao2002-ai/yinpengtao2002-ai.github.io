import { describe, expect, it } from "vitest";
import {
  SHOT_3D,
  SHOT_EASTER_EGG,
  createShot3D,
  createShot3DDirector,
  getAdaptivePenaltySide,
  resolveEasterEggShotVariant,
  updateShot3DDirector,
} from "../src/game/shot-3d-director.js";
import { SPOT, makeRandom } from "../src/game/penalty-kick.js";

function simulate(ballPlan, until = 2) {
  // Same integration the physics ball sees: gravity + curl + light damping.
  const p = { ...ballPlan.origin };
  const v = { ...ballPlan.velocity };
  const dt = 1 / 240;
  for (let t = 0; t < until; t += dt) {
    v.x += (ballPlan.curveForce?.x || 0) * dt;
    v.y += (SHOT_3D.gravity + (ballPlan.curveForce?.y || 0)) * dt;
    const damp = Math.exp(-0.035 * dt);
    v.x *= damp;
    v.y *= damp;
    v.z *= damp;
    const prevZ = p.z;
    p.x += v.x * dt;
    p.y += v.y * dt;
    p.z += v.z * dt;
    if (prevZ < SHOT_3D.netPlaneZ && p.z >= SHOT_3D.netPlaneZ) return p;
  }
  return p;
}

function shots(count, options = {}) {
  return Array.from({ length: count }, (_, index) => createShot3D({
    random: makeRandom(1000 + index * 7919),
    elapsed: options.elapsed ?? 20,
    shotId: index,
    difficulty: options.difficulty || "medium",
    quick: options.quick,
  }));
}

describe("3D shot director", () => {
  it("takes every shot from the penalty spot after a real run-up", () => {
    const director = createShot3DDirector({ seed: 14, elapsed: 8 });
    const shot = director.currentShot;

    expect(director.phase).toBe("cue");
    expect(shot.origin).toEqual({ x: SPOT.x, y: SPOT.y, z: SPOT.z });
    expect(SHOT_3D.netPlaneZ - shot.origin.z).toBeCloseTo(11, 5);
    expect(shot.kicker).toBeTruthy();
    expect(shot.kicker.steps).toBeGreaterThanOrEqual(3);
    expect(shot.cueDuration).toBeCloseTo(shot.kicker.contactTime, 6);
    expect(shot.cueDuration).toBeGreaterThan(1.2);
    expect(shot.kickDuration).toBe(0);
  });

  it("launches the ball so it crosses the goal line where the taker aimed it", () => {
    for (const shot of shots(40)) {
      const crossing = simulate(shot.ballPlan);
      expect(Math.abs(crossing.x - shot.target.x)).toBeLessThan(0.12);
      expect(Math.abs(crossing.y - shot.target.y)).toBeLessThan(0.12);
    }
  });

  it("keeps frame and off-target easter eggs below one percent combined", () => {
    expect(SHOT_EASTER_EGG.frameChance).toBe(0.005);
    expect(SHOT_EASTER_EGG.wideChance).toBe(0.003);
    expect(SHOT_EASTER_EGG.totalChance).toBe(0.008);
    expect(resolveEasterEggShotVariant(0)).toBe("frame");
    expect(resolveEasterEggShotVariant(0.0049)).toBe("frame");
    expect(resolveEasterEggShotVariant(0.005)).toBe("wide");
    expect(resolveEasterEggShotVariant(0.0079)).toBe("wide");
    expect(resolveEasterEggShotVariant(0.008)).toBe("standard");
  });

  it("varies height, side, pace and technique from kick to kick", () => {
    const sample = shots(240);
    const low = sample.filter((s) => s.target.y < 0.5).length;
    const mid = sample.filter((s) => s.target.y >= 0.5 && s.target.y < 1.6).length;
    const high = sample.filter((s) => s.target.y >= 1.6).length;
    const left = sample.filter((s) => s.target.x < -0.8).length;
    const right = sample.filter((s) => s.target.x > 0.8).length;
    const types = new Set(sample.map((s) => s.shotType));
    const speeds = sample.map((s) => Math.hypot(s.ballPlan.velocity.x, s.ballPlan.velocity.y, s.ballPlan.velocity.z));

    expect(low).toBeGreaterThan(25);
    expect(mid).toBeGreaterThan(25);
    expect(high).toBeGreaterThan(15);
    expect(left).toBeGreaterThan(50);
    expect(right).toBeGreaterThan(50);
    expect(types.size).toBeGreaterThanOrEqual(5);
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(10);
  });

  it("gives the taker visible feints that do not always tell the truth", () => {
    const sample = shots(160);
    const feintTypes = new Set(sample.flatMap((s) => s.kicker.feints.map((f) => f.type)));
    const honest = sample.filter((s) => s.honestTells).length;

    expect(feintTypes).toEqual(expect.objectContaining({ size: expect.any(Number) }));
    for (const type of ["stutter", "paradinha", "shimmy", "look", "burst"]) expect(feintTypes.has(type)).toBe(true);
    expect(honest).toBeGreaterThan(40);
    expect(honest).toBeLessThan(140);
    // A disguised plant points the standing foot away from the real side.
    const disguised = sample.find((s) => !s.honestTells && Math.abs(s.target.x) > 1);
    expect(Math.sign(disguised.kicker.plantYaw)).toBe(-Math.sign(disguised.target.x));
  });

  it("transitions from cue to live launch at the moment of contact", () => {
    const director = createShot3DDirector({ seed: 3, elapsed: 0 });
    const contact = director.currentShot.cueDuration;
    const before = updateShot3DDirector(director, contact - 0.05, 0);
    const after = updateShot3DDirector(before, 0.1, 0);

    expect(before.phase).toBe("cue");
    expect(after.phase).toBe("live");
  });

  it("reads less honestly and strikes harder on the harder settings", () => {
    const easy = shots(160, { difficulty: "easy" });
    const hard = shots(160, { difficulty: "extreme" });
    const honesty = (list) => list.filter((s) => s.honestTells).length;
    const pace = (list) => list.reduce((sum, s) => sum + s.ballPlan.velocity.z, 0) / list.length;

    expect(honesty(hard)).toBeLessThan(honesty(easy));
    expect(pace(hard)).toBeGreaterThan(pace(easy));
  });

  it("keeps classic-mode run-ups shorter than shoot-out run-ups", () => {
    const quick = shots(60, { quick: true });
    const full = shots(60);
    const avg = (list) => list.reduce((sum, s) => sum + s.cueDuration, 0) / list.length;

    expect(avg(quick)).toBeLessThan(avg(full));
  });

  it("reads the keeper position and attacks the opposite side most of the time on extreme", () => {
    const leftKeeperSides = Array.from({ length: 100 }, (_, index) => getAdaptivePenaltySide(
      () => (index + 0.5) / 100,
      -1.4,
      "extreme",
    ));
    const rightKeeperSides = Array.from({ length: 100 }, (_, index) => getAdaptivePenaltySide(
      () => (index + 0.5) / 100,
      1.4,
      "extreme",
    ));

    expect(leftKeeperSides.filter((side) => side === 1).length).toBeGreaterThanOrEqual(82);
    expect(rightKeeperSides.filter((side) => side === -1).length).toBeGreaterThanOrEqual(82);
  });
});
