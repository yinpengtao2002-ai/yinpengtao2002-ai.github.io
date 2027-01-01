import { describe, expect, it } from "vitest";
import { buildFilm, describeKick, pickHighlights, rateKick } from "../src/game/highlights.js";

// A kick struck one second in that crosses the line (or meets the gloves) at `x`, `y`.
function kick(role, outcome, { x = 2, y = 1, from = { x: 0, y: 1.1 }, ...meta } = {}) {
  const contactTime = 1, outcomeTime = 1.5, frames = [];
  for (let t = 0; t <= 2.9; t += 1 / 60) {
    const k = Math.min(1, Math.max(0, (t - contactTime) / 0.5));
    frames.push({ t, ball: { x: x * k, y: 0.11 + (y - 0.11) * k, z: -6.35 + 11 * k }, glove: role === "keeper" ? from : null });
  }
  const keeperTouch = outcome === "save" ? { t: outcomeTime, point: { x, y, z: 4.2 }, held: meta.held } : null;
  return { role, outcome, contactTime, outcomeTime, frames, keeperTouch, gloveKeeper: {}, live: { plan: {} }, meta: { when: "第 1 轮", speed: 22, ...meta } };
}
const up = (rec) => rec.outcomeTime + 1;

describe("the film after a match", () => {
  it("keeps only what the player did well", () => {
    expect(pickHighlights([kick("shooter", "miss"), kick("shooter", "save"), kick("keeper", "goal"), kick("keeper", "miss")])).toEqual([]);
    expect(pickHighlights([])).toEqual([]);
  });

  it("likes the top corner, a curled ball and a long dive", () => {
    expect(rateKick(kick("shooter", "goal", { x: 3.2, y: 2.1 }))).toBeGreaterThan(rateKick(kick("shooter", "goal", { x: 0.3, y: 0.4 })));
    expect(rateKick(kick("shooter", "goal", { curl: -0.9 }))).toBeGreaterThan(rateKick(kick("shooter", "goal")));
    expect(rateKick(kick("keeper", "save", { x: 3, y: 1.8 }))).toBeGreaterThan(rateKick(kick("keeper", "save", { x: 3, y: 1.8, from: { x: 2.9, y: 1.7 } })));
  });

  it("shows three at most, both halves of the job, and the best one last", () => {
    const corner = kick("shooter", "goal", { x: 3.3, y: 2.2, curl: 0.8 });
    const save = kick("keeper", "save", { x: 0.2, y: 1 });
    const goals = [1.5, 2, 2.5].map((x) => kick("shooter", "goal", { x }));
    const film = pickHighlights([corner, save, ...goals]);
    expect(film).toHaveLength(3);
    expect(film).toContain(save);
    expect(film[2]).toBe(corner);
  });

  it("runs about fifteen seconds whatever there was to show", () => {
    const goal = () => kick("shooter", "goal"), save = () => kick("keeper", "save");
    for (const kicks of [[goal(), save(), goal()], [save(), save(), save()], [goal(), goal(), goal()]]) {
      const { total } = buildFilm(kicks, up);
      expect(total).toBeGreaterThan(10);
      expect(total).toBeLessThan(17);
    }
    expect(buildFilm([goal()], up).total).toBeLessThan(10);
  });

  it("plays its shots without a gap and closes on the man himself", () => {
    const { shots, total } = buildFilm([kick("shooter", "goal"), kick("keeper", "save")], up);
    shots.forEach((s, i) => expect(s.start).toBeCloseTo(i ? shots[i - 1].start + shots[i - 1].duration : 0, 6));
    expect(shots.at(-1).camera).toBe("portrait");
    expect(shots.at(-1).hero).toBe("keeper");
    expect(shots.at(-1).start + shots.at(-1).duration).toBeCloseTo(total, 6);
    expect(shots.filter((s) => s.camera === "portrait")).toHaveLength(1);
  });

  it("names the side as the player saw it", () => {
    // +X is on the shooter's left and on the keeper's right.
    expect(describeKick(kick("shooter", "goal", { x: 3, y: 2, curl: 0.6 })).detail).toBe("弧线球 · 左上角 · 时速 79 公里");
    expect(describeKick(kick("keeper", "save", { x: 3, y: 0.3 })).detail).toBe("右下角 · 时速 79 公里");
    expect(describeKick(kick("keeper", "save", { held: true })).title).toBe("抱住");
  });
});
