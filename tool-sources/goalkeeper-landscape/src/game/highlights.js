// The short film after a match: which two or three kicks were worth keeping,
// what the captions say about them, and from where each one is shown.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const part = (v, a, b) => clamp((v - a) / (b - a), 0, 1);

const CLIPS = 3;
const WORTHY = 45; // only the player's own goals and saves get there

function ballAt(rec, t) {
  const { frames } = rec;
  let i = frames.findIndex((f) => f.t >= t);
  if (i < 0) i = frames.length - 1;
  return frames[i].ball;
}

// Where it was decided: on the gloves, or in the goal mouth.
function momentOf(rec) {
  return rec.outcome === "save" && rec.keeperTouch ? rec.keeperTouch.t : rec.outcomeTime ?? rec.contactTime + 0.6;
}

/** How much the player would like to see it again, roughly out of a hundred. */
export function rateKick(rec) {
  const own = (rec.role === "shooter" && rec.outcome === "goal") || (rec.role === "keeper" && rec.outcome === "save");
  if (!own) return 0;
  const meta = rec.meta || {};
  const ball = ballAt(rec, momentOf(rec));
  const pace = part(meta.speed ?? 20, 17, 28);
  const high = part(ball.y, 0.9, 2.2);
  const wide = part(Math.abs(ball.x), 1, 3.3);
  const last = rec.decisive ? 12 : 0;
  if (rec.role === "shooter") {
    // Over the keeper's fingertips, or bent round him, is better than past a man gone the other way.
    return 50 + 16 * wide + 9 * high + 9 * pace + 16 * Math.abs(meta.curl || 0) + (rec.keeperTouch ? 5 : 0) + last;
  }
  const before = rec.frames.findLast((f) => f.t <= rec.contactTime && f.glove)?.glove || { x: 0, y: 1.1 };
  const touch = rec.keeperTouch?.point || ball;
  const reach = part(Math.hypot(touch.x - before.x, (touch.y - before.y) * 0.8), 0.3, 2.6);
  return 52 + 22 * reach + 10 * high + 8 * wide + 9 * pace + 8 * Math.min(1, Math.abs(meta.bow || 0) * 1.4) - (rec.keeperTouch?.held && reach < 0.3 ? 6 : 0) + last;
}

/** The kicks of the film in the order they are shown, the best of them last. */
export function pickHighlights(kicks) {
  const rated = kicks.map((rec, i) => ({ rec, i, score: rateKick(rec) })).filter((k) => k.score >= WORTHY).sort((a, b) => b.score - a.score || b.i - a.i);
  const film = rated.slice(0, CLIPS);
  // Both halves of the job belong in it, if there was anything of both.
  if (film.length === CLIPS && film.every((k) => k.rec.role === film[0].rec.role)) {
    const other = rated.find((k) => k.rec.role !== film[0].rec.role);
    if (other) film[CLIPS - 1] = other;
  }
  film.sort((a, b) => a.score - b.score);
  return film.map((k) => k.rec);
}

/** What the caption says, sides as the player saw them. */
export function describeKick(rec) {
  const meta = rec.meta || {};
  const scored = rec.role === "shooter";
  const ball = scored ? ballAt(rec, momentOf(rec)) : rec.keeperTouch?.point || ballAt(rec, momentOf(rec));
  const right = scored ? ball.x < 0 : ball.x > 0;
  const level = ball.y > 1.5 ? "上角" : ball.y < 0.6 ? "下角" : "侧";
  const where = Math.abs(ball.x) < 1.1 ? "中路" : (right ? "右" : "左") + level;
  const bent = Math.abs(scored ? meta.curl || 0 : (meta.bow || 0) * 1.5) > 0.35;
  return {
    when: meta.when || "",
    title: scored ? "进球" : rec.keeperTouch?.held ? "抱住" : "扑出",
    tone: scored ? "goal" : "save",
    detail: [bent ? "弧线球" : "", where, meta.speed ? `时速 ${Math.round(meta.speed * 3.6)} 公里` : ""].filter(Boolean).join(" · "),
  };
}

/** The film as one list of shots, about fifteen seconds with three kicks in it. */
export function buildFilm(kicks, heroUp) {
  const shots = [];
  kicks.forEach((rec, clip) => {
    const first = rec.frames[0].t, last = rec.frames[rec.frames.length - 1].t;
    const contact = rec.contactTime, moment = momentOf(rec);
    const side = Math.sign(ballAt(rec, moment).x || 1);
    const add = (camera, from, to, speed, more) => {
      const a = Math.max(first, from), b = camera === "portrait" ? to : Math.min(last, to);
      if (b - a > 0.05) shots.push({ rec, clip, camera, from: a, to: b, speed, side, name: "", ...more });
    };
    if (rec.role === "shooter") {
      // The camera rides behind the ball, so it joins in once it is clear of the taker.
      const away = Math.min(0.3, 5 / (rec.meta?.speed ?? 20));
      add("strike", contact - 0.45, contact + away, 0.6);
      add("chase", contact + away, moment + 0.35, 0.6);
      add("goal-front", moment - 0.3, moment + 0.55, 0.45, { side: -side });
    } else {
      add("broadcast", contact - 0.55, contact + 0.24, 0.85);
      // Early enough to see him set off, late enough to see him land.
      add("goal-front", Math.max(contact + 0.05, moment - 0.45), moment + 0.6, 0.38, { side: -side });
    }
    // Fewer kicks, another look at each.
    if (kicks.length < CLIPS) add("reverse", contact - 0.1, moment + 0.45, 0.5);
    const closing = clip === kicks.length - 1;
    const hero = rec.role === "shooter" ? "kicker" : "keeper";
    if (closing && rec.live?.plan && (hero === "kicker" || rec.gloveKeeper)) {
      const up = hero === "keeper" ? heroUp(rec) : Math.max(moment + 0.3, contact + 0.75);
      add("portrait", up, up + 1.8, 0.9, { hero });
    }
  });
  let total = 0;
  for (const s of shots) {
    s.duration = (s.to - s.from) / s.speed;
    s.start = total;
    total += s.duration;
  }
  return { shots, total };
}
