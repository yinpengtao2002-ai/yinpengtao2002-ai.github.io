import { describe, expect, it } from "vitest";
import {
  AIM,
  GOAL_HALF_WIDTH,
  GOAL_LINE_Z,
  aimArrow,
  aimToIntent,
  chargePower,
  chooseAiDive,
  createAiPenalty,
  makeRandom,
  playerStrike,
  timingGrade,
} from "../src/game/penalty-kick.js";

const fixed = (values) => {
  let i = 0;
  return () => values[i++ % values.length];
};

function spread(aim, power, timing, n = 400) {
  const random = makeRandom(42);
  const xs = Array.from({ length: n }, () => playerStrike(aim, power, timing, random).target.x);
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
}

describe("player strike", () => {
  it("turns stick direction and loft into a direction, not a picked goal point", () => {
    const centre = aimToIntent({ yaw: 0, loft: 0 });
    const right = aimToIntent({ yaw: 1, loft: 0 });
    const high = aimToIntent({ yaw: 0, loft: 1 });
    expect(centre.x).toBeCloseTo(0, 6);
    expect(right.x).toBeGreaterThan(GOAL_HALF_WIDTH); // full deflection is wide of the post
    expect(right.yaw).toBeCloseTo(AIM.maxYaw, 6);
    expect(high.y).toBeGreaterThan(2);
  });

  it("lets a ball set off far wide of the post and curl back in beside it", () => {
    const wide = aimToIntent({ yaw: 1, loft: 0.3 });
    expect(wide.x).toBeGreaterThan(GOAL_HALF_WIDTH + 4.5);
    const back = aimToIntent({ yaw: 1, loft: 0.3, curl: -1 });
    expect(back.yaw).toBe(wide.yaw);
    expect(back.x).toBeGreaterThan(2.8);
    expect(back.x).toBeLessThan(GOAL_HALF_WIDTH - 0.2);
    // The goal itself still has more than half of the stick to aim with.
    expect(aimToIntent({ yaw: 0.6, loft: 0.3 }).x).toBeLessThan(GOAL_HALF_WIDTH);
    for (let y = -1; y < 1; y += 0.05) expect(aimToIntent({ yaw: y + 0.05, loft: 0 }).x).toBeGreaterThan(aimToIntent({ yaw: y, loft: 0 }).x);
  });

  it("adds error on every strike, more with overhit power and less with good timing", () => {
    const aim = { yaw: 0.55, loft: 0.3 };
    const sweet = spread(aim, 0.7, null);
    const overhit = spread(aim, 1, null);
    const perfect = spread(aim, 0.7, 0.01);
    const mistimed = spread(aim, 0.7, 0.3);
    expect(sweet).toBeGreaterThan(0.05);
    expect(overhit).toBeGreaterThan(sweet * 1.8);
    expect(perfect).toBeLessThan(sweet);
    expect(mistimed).toBeGreaterThan(sweet);
  });

  it("lifts an overhit ball toward the bar and slows a weak one", () => {
    const random = fixed([0.5, 0.25]);
    const calm = playerStrike({ yaw: 0, loft: 0.6 }, 0.7, 0, random);
    const blasted = playerStrike({ yaw: 0, loft: 0.6 }, 1, 0, fixed([0.5, 0.25]));
    const weak = playerStrike({ yaw: 0, loft: 0.6 }, 0.2, 0, fixed([0.5, 0.25]));
    expect(blasted.target.y).toBeGreaterThan(calm.target.y + 0.4);
    expect(weak.speed).toBeLessThan(calm.speed - 5);
    expect(weak.strike.flightTime).toBeGreaterThan(calm.strike.flightTime);
  });

  it("grades the timing tap around the moment of contact", () => {
    expect(timingGrade(0.02).grade).toBe("perfect");
    expect(timingGrade(-0.09).grade).toBe("good");
    expect(timingGrade(0.3).grade).toBe("poor");
    expect(timingGrade(null).grade).toBe("none");
  });
});

describe("AI keeper and AI taker", () => {
  it("commits around contact and sometimes guesses the wrong way", () => {
    const random = makeRandom(9);
    let right = 0;
    for (let i = 0; i < 300; i++) {
      const strike = playerStrike({ yaw: random() < 0.5 ? -0.7 : 0.7, loft: 0.3 }, 0.7, null, random);
      const dive = chooseAiDive(strike, "hard", random);
      expect(dive.delay).toBeGreaterThan(-0.1);
      expect(dive.delay).toBeLessThan(0.12);
      if (dive.guessRight) right++;
    }
    expect(right).toBeGreaterThan(110);
    expect(right).toBeLessThan(230);
  });

  it("makes the top tier read more kicks and take faster, straighter penalties", () => {
    const run = (tier) => {
      const random = makeRandom(31);
      let read = 0;
      for (let i = 0; i < 400; i++) {
        const strike = playerStrike({ yaw: random() < 0.5 ? -0.6 : 0.6, loft: 0.3 }, 0.72, 0, random);
        if (chooseAiDive(strike, tier, random).guessRight) read++;
      }
      const taken = Array.from({ length: 400 }, () => createAiPenalty(random, { difficulty: tier, pressure: 0.5 }));
      return { read, flight: taken.reduce((sum, p) => sum + p.strike.flightTime, 0), off: taken.filter((p) => p.outcomeHint !== "on-target").length };
    };
    const extreme = run("extreme");
    const insane = run("insane");
    expect(insane.read).toBeGreaterThan(extreme.read + 30);
    expect(insane.read).toBeLessThan(360);
    expect(insane.flight).toBeLessThan(extreme.flight * 0.95);
    expect(insane.off).toBeLessThan(extreme.off);
  });

  it("against a ball down the middle either holds his ground or goes full length", () => {
    const random = makeRandom(21);
    let gone = 0;
    for (let i = 0; i < 300; i++) {
      const strike = playerStrike({ yaw: 0, loft: 0.4 }, 0.7, 0, random);
      const { target, stays, guessRight } = chooseAiDive(strike, "hard", random);
      expect(stays).toBe(guessRight);
      if (stays) expect(Math.abs(target.x)).toBeLessThan(0.75);
      else {
        gone++;
        expect(Math.abs(target.x)).toBeGreaterThan(2.7);
      }
    }
    expect(gone).toBeGreaterThan(130);
    expect(gone).toBeLessThan(240);
  });

  it("gives every AI penalty a run-up, a real strike and a mix of feints", () => {
    const random = makeRandom(5);
    const penalties = Array.from({ length: 120 }, () => createAiPenalty(random, { difficulty: "medium" }));
    expect(new Set(penalties.map((p) => p.type)).size).toBeGreaterThanOrEqual(5);
    expect(penalties.filter((p) => p.kicker.feints.length > 0).length).toBeGreaterThan(80);
    for (const p of penalties) {
      expect(p.strike.origin.z).toBeCloseTo(-6.35, 6);
      expect(p.kicker.runDistance).toBeGreaterThan(2.3);
    }
  });

  it("swings the power up to too much, back down to nothing and up again", () => {
    expect(chargePower(0)).toBe(0);
    const samples = Array.from({ length: 421 }, (_, i) => chargePower(i / 100));
    expect(Math.max(...samples)).toBeGreaterThan(0.98);
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0);
    const turns = samples.slice(1, -1).filter((p, i) => (p - samples[i]) * (samples[i + 2] - p) < 0).length;
    expect(turns).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < samples.length; i++) expect(Math.abs(samples[i] - samples[i - 1])).toBeLessThan(0.02);
  });

  it("sends a curled ball off along the aim and away to where the arrow points", () => {
    const at = (curl, power = 0.7) => playerStrike({ yaw: 0.2, loft: 0.4, curl }, power, 0, fixed([0.5, 0.25]));
    const straight = at(0);
    for (const power of [0.3, 0.7, 0.8]) {
      for (const curl of [-1, -0.5, 0.5, 1]) {
        const { strike, target, intent } = at(curl, power);
        const drag = 0.035;
        const pathX = (t) => strike.velocity.x * (-Math.expm1(-drag * t) / drag) + 0.5 * strike.curveForce.x * t * t;
        expect(pathX(strike.flightTime)).toBeCloseTo(target.x, 1);
        // Pushed the way he bent it.
        expect(Math.abs(target.x - straight.target.x - 4 * AIM.bow * curl)).toBeLessThan(0.3);
        // The ball leaves the way the arrow does...
        const { start, bend, end } = aimArrow({ yaw: 0.2, loft: 0.4, curl });
        const launch = strike.velocity.x / strike.velocity.z;
        expect(launch).toBeCloseTo((bend.x - start.x) / (bend.z - start.z), 1);
        // ...and the head, followed on to the goal, points at the target.
        const on = (GOAL_LINE_Z - end.z) / (end.z - bend.z);
        expect(end.x + (end.x - bend.x) * on).toBeCloseTo(intent.x, 6);
        expect(end.y + (end.y - bend.y) * on).toBeCloseTo(intent.y, 6);
      }
    }
    expect(at(1).speed).toBeLessThan(straight.speed);
    expect(at(1).sigma).toBeGreaterThan(straight.sigma);
    const read = (curl) => {
      const random = makeRandom(9);
      let n = 0;
      for (let i = 0; i < 600; i++) if (chooseAiDive(playerStrike({ yaw: random() < 0.5 ? -0.6 : 0.6, loft: 0.3, curl }, 0.75, 0, random), "hard", random).guessRight) n++;
      return n;
    };
    expect(read(1)).toBeLessThan(read(0) - 20);
    expect(read(1)).toBeGreaterThan(150);
  });

  it("lets opponents bend about half their kicks on the top tier only", () => {
    const random = makeRandom(77);
    const take = (difficulty) => Array.from({ length: 600 }, () => createAiPenalty(random, { difficulty, pressure: 0.8 }));
    for (const tier of ["easy", "medium", "hard", "extreme"]) expect(take(tier).every((p) => p.bow === 0)).toBe(true);
    const kicks = take("insane");
    const bent = kicks.filter((p) => p.bow);
    expect(bent.length).toBeGreaterThan(250);
    expect(bent.length).toBeLessThan(400);
    expect(bent.some((p) => p.type === "chip")).toBe(false);
    // Mostly round the inside of the boot, but he cannot count on it.
    const inside = bent.filter((p) => Math.sign(p.bow) === p.kicker.foot).length / bent.length;
    expect(inside).toBeGreaterThan(0.7);
    expect(inside).toBeLessThan(0.9);
    for (const { strike, target, bow, kicker } of bent) {
      const x = (t) => strike.velocity.x * (-Math.expm1(-0.035 * t) / 0.035) + 0.5 * strike.curveForce.x * t * t;
      const T = strike.flightTime;
      expect(x(T)).toBeCloseTo(target.x, 1);
      expect(Math.abs(target.x / 2 - x(T / 2) - bow)).toBeLessThan(0.06);
      expect(Math.sign(strike.velocity.x - (target.x / T))).toBe(-Math.sign(bow));
      expect(kicker.shotDir.x * 11 / kicker.shotDir.z).toBeCloseTo(target.x - 3 * bow, 5);
    }
  });
});
