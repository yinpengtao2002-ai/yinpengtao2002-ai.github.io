import { Line3, Vector3 } from "three";
import { athleteSegments } from "../three/athlete-rig.js";
import { bakeGloveKeeper, poseGloveKeeper } from "./athlete-motion.js";
import { KEEPER_Z } from "./penalty-kick.js";

// While he plays, only the gloves are there: a ball can pass where his body
// would have been. The replay adds that body, so it has to be put where the
// ball was not. The ball's path and the hands are facts; how he throws himself
// at it is open. Of all the ways to make that save, the one closest to what
// the gloves did is shown that leaves the ball its way: under him, over him,
// or past his fingertips.

const BALL = 0.11;
const CLEAR = 0.015; // daylight between him and the ball
const NEAR = 1; // metres before and behind him that the ball is watched
const STEP = 1 / 120;
const PATIENCE = 150; // ms; a slow computer settles for the best found by then

const line = new Line3();
const nearest = new Vector3();
const centre = new Vector3();
const segments = [];

function ballAt(frames, t, from) {
  let i = from;
  while (i < frames.length - 2 && frames[i + 1].t <= t) i++;
  const a = frames[i];
  const b = frames[i + 1];
  const u = Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-6, b.t - a.t)));
  centre.set(a.ball.x + (b.ball.x - a.ball.x) * u, a.ball.y + (b.ball.y - a.ball.y) * u, a.ball.z + (b.ball.z - a.ball.z) * u);
  return i;
}

// How deep the ball is in him at `t`; below zero, how far it is clear of him.
function overlapAt(athlete, baked, touch, t) {
  athlete.pose(poseGloveKeeper(athlete.lengths, baked, t));
  athleteSegments(athlete, segments);
  let worst = -1;
  for (const [key, a, b, radius] of segments) {
    // The gloves that met the ball may touch it.
    if (touch && key.startsWith("glove") && Math.abs(t - touch.t) < 0.1) continue;
    line.set(a, b).closestPointToPoint(centre, true, nearest);
    worst = Math.max(worst, radius + BALL - nearest.distanceTo(centre));
  }
  return worst;
}

/**
 * How deep (m) the ball goes into him in this replay, and when. Stops looking
 * once it is deeper than `enough`; `suspect` is the moment to look at first.
 */
export function ballOverlap(athlete, baked, frames, options, enough = Infinity, suspect = null) {
  const { contactTime, touch } = options;
  const end = touch?.held ? touch.t : frames[frames.length - 1].t;
  const worst = { depth: -1, at: contactTime };
  const look = (t) => {
    const depth = overlapAt(athlete, baked, touch, t);
    if (depth > worst.depth) Object.assign(worst, { depth, at: t });
    return worst.depth > enough;
  };
  if (suspect != null) {
    ballAt(frames, suspect, 0);
    if (look(suspect)) return worst;
  }
  let i = 0;
  let seen = false;
  for (let t = contactTime; t < end; t += STEP) {
    i = ballAt(frames, t, i);
    if (Math.abs(centre.z - KEEPER_Z) > NEAR) {
      if (seen) break;
      continue;
    }
    seen = true;
    if (look(t)) break;
  }
  return worst;
}

// Other ways to make the same save, the least different first. Gloves that
// missed may come by a little higher, lower or later; gloves that met the ball
// stay on it, and only the body behind them moves.
function alternatives(touched, over) {
  const list = [];
  if (touched) {
    for (const lift of [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36, 0.5]) {
      for (const twoHands of [false, true]) {
        for (const [dx, dy] of [[0, 0], [0, 0.1], [0, -0.1], [0.1, 0], [-0.1, 0], [0.09, 0.09], [-0.09, 0.09], [0.09, -0.09], [-0.09, -0.09]]) {
          list.push({ lift, twoHands, dx, dy, cost: Math.abs(lift) + (twoHands ? 0.05 : 0) + 2 * Math.hypot(dx, dy) });
        }
      }
    }
  } else {
    for (const dy of [0, 0.15, 0.3, 0.45, 0.6, 0.8]) {
      for (const way of dy ? [over, -over] : [over]) {
        for (const dt of [0, 0.05, 0.1, 0.16, 0.24]) {
          for (const lift of [0, 0.2 * way]) {
            list.push({ dy: dy * way, dt, lift, cost: dy * (way === over ? 1 : 1.3) + dt * 4 + Math.abs(lift) * 0.6 });
          }
        }
      }
    }
  }
  return list.sort((a, b) => a.cost - b.cost);
}

// A ball straight at where he stands leaves no other way but a step aside
// before the kick.
function stepsAside(touched) {
  const list = [];
  for (const step of [0.3, -0.3, 0.45, -0.45, 0.6, -0.6, 0.8, -0.8]) {
    for (const lift of [0, 0.2, -0.2]) {
      for (const more of touched ? [{}, { dy: 0.1 }, { dy: -0.1 }, { twoHands: true }] : [{}, { dy: 0.3 }, { dy: -0.3 }, { dt: 0.1 }]) {
        list.push({ step, lift, ...more, cost: Math.abs(step) + Math.abs(lift) + (Object.keys(more).length ? 0.1 : 0) });
      }
    }
  }
  return list.sort((a, b) => a.cost - b.cost);
}

/**
 * The player's keeper for the replay. `athlete` is only used to measure.
 * Everything else as for bakeGloveKeeper.
 */
export function bakeReplayKeeper(athlete, frames, options) {
  const dims = athlete.lengths;
  let best = bakeGloveKeeper(dims, frames, options);
  if (!best.dive || options.touch?.held) return best;
  let least = ballOverlap(athlete, best, frames, options);
  if (least.depth <= -CLEAR) return best;
  const by = frames.find((f) => f.t >= options.contactTime && f.ball.z >= KEEPER_Z - 0.42);
  const over = by && by.glove.y < by.ball.y ? -1 : 1;
  const touched = Boolean(options.touch);
  const patience = options.patience ?? PATIENCE;
  const started = performance.now();
  for (const ways of [alternatives(touched, over), stepsAside(touched)]) {
    for (const shift of ways) {
      if (!shift.cost) continue;
      if (performance.now() - started > patience) break;
      const baked = bakeGloveKeeper(dims, frames, { ...options, shift });
      const overlap = ballOverlap(athlete, baked, frames, options, least.depth, least.at);
      if (overlap.depth >= least.depth) continue;
      least = overlap;
      best = baked;
      if (least.depth <= -CLEAR) break;
    }
    if (least.depth <= 0) break;
  }
  best.overlap = least.depth;
  return best;
}
