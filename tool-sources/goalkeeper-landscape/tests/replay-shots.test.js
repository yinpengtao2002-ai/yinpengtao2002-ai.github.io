import { describe, expect, it } from "vitest";
import { buildReplayShots } from "../src/three/match-actors.js";

// A kick whose taker stood for `wait` seconds, ran 1.5 s and scored 0.6 s later.
function recording(wait) {
  const contactTime = wait + 1.5;
  const outcomeTime = contactTime + 0.6;
  const frames = [];
  for (let t = 0; t <= outcomeTime + 1.25; t += 1 / 60) frames.push({ t, ball: { x: 1, y: 1, z: 3 } });
  return { role: "shooter", frames, contactTime, outcomeTime, outcome: "goal", keeperTouch: null, live: { plan: { setTime: wait }, keeper: null } };
}

describe("replay shots", () => {
  it("never replays the time the player spent taking aim", () => {
    for (const full of [true, false]) {
      const quick = buildReplayShots(recording(2), full);
      const slow = buildReplayShots(recording(15), full);
      expect(slow.total).toBeCloseTo(quick.total, 1);
    }
  });

  it("opens the full replay just before the first step and keeps every angle", () => {
    const { shots } = buildReplayShots(recording(10), true);
    expect(shots[0].from).toBeGreaterThan(9.5);
    expect(shots[0].from).toBeLessThan(10);
    expect(shots.map((s) => s.camera)).toEqual(["broadcast", "strike", "goal-front", "reverse", "portrait"]);
  });
});
