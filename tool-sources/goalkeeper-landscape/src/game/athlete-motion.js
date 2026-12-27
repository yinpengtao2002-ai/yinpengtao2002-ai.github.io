import { Quaternion, Vector3 } from "three";
import { frameQuaternion, heelRise } from "../three/athlete-rig.js";
import { diveFlight, divePose } from "./dive-motion.js";
import { standSavePose, standSaveTiming } from "./stand-save-motion.js";
import { STRIKE_PLANT, bootSpeed, strikeFoot, strikePelvis, strikePose } from "./strike-motion.js";
import { kickerReaction } from "./reaction-motion.js";
import {
  blendMocap,
  createMocapPose,
  runPhase,
} from "./mocap.js";

// Procedural motion for the keeper and the penalty taker. Every function is a
// pure function of (plan, time) so the same motion drives live play, the
// physics colliders and the replays.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const smoother = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

function vlerp(a, b, t) {
  return V(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

function makeSpec(pelvisPos, up, forward) {
  return {
    pelvis: { pos: pelvisPos, quat: frameQuaternion(up, forward, new Quaternion()) },
    spine: { x: 0, y: 0, z: 0 },
    chest: { x: 0, y: 0, z: 0 },
    neck: { x: 0, y: 0, z: 0 },
    head: { x: 0, y: 0, z: 0 },
  };
}

function hand(pos, pole, palm, finger) {
  return { pos, pole: pole.clone().normalize(), palm: palm ? palm.clone().normalize() : null, finger: finger ? finger.clone().normalize() : null };
}
function foot(pos, pole, toe, up = V(0, 1, 0)) {
  return { pos, pole: pole.clone().normalize(), toe: toe.clone().normalize(), up: up.clone().normalize() };
}

// ===========================================================================
// Goalkeeper

export const KEEPER_LINE_OFFSET = 0.42; // keeper stands this far in front of the goal line

export function keeperReady(dims, x0, z0, t, extra = {}) {
  const ankle = dims.ankleHeight;
  if (Number.isFinite(extra.splitAt)) {
    // Split step: a small hop that lands, wide and low, as the ball is struck.
    const k = bump(t, extra.splitAt - 0.12, extra.splitAt + 0.24);
    const hop = bump(t, extra.splitAt - 0.26, extra.splitAt - 0.06);
    extra = { ...extra, splitDrop: (extra.splitDrop || 0) + 0.07 * k - 0.05 * hop, splitWiden: (extra.splitWiden || 0) + 0.08 * k };
  }
  const bounce = 0.016 * Math.sin(t * Math.PI * 2 * 1.9);
  const sway = 0.035 * Math.sin(t * 1.7) + (extra.shuffle || 0);
  const crouch = extra.crouch ?? 0;
  // Before the run-up a keeper makes himself big: tall, arms spread, a little bounce.
  const tauntFade = Number.isFinite(extra.tauntEnd) ? 1 - smooth((t - extra.tauntEnd) / 0.35) : 1;
  const taunt = extra.taunt ? smooth((Math.sin(t * 0.85) - 0.15) / 0.5) * tauntFade : 0;
  // A penalty keeper stands nearly at full height on his line (knees soft,
  // weight on the balls of the feet) and only sinks into his set position
  // with the split step, so he still reads as a 1.9 m man against the bar.
  const stance = 0.905 + 0.025 * taunt - crouch * 0.1;
  const pelvisY = dims.pelvisHeight * stance + bounce - (extra.splitDrop || 0);
  const px = x0 + sway;
  const pelvis = V(px, pelvisY, z0 + 0.04);
  const lean = 0.17 + crouch * 0.12 + (extra.splitDrop || 0) * 1.2 - 0.06 * taunt;
  const up = V(0, Math.cos(lean), -Math.sin(lean));
  const spec = makeSpec(pelvis, up, V(0, 0, -1));
  spec.chest.x = 0.08;
  spec.neck.x = -0.1;
  spec.head.x = -0.08;
  const wide = 0.215 + (extra.splitWiden || 0);
  for (const [k, side] of [["L", -1], ["R", 1]]) {
    // Keeper faces -Z: his left is world -X.
    const lift = extra.handsHigh ? 0.25 : 0;
    // Set position: hands open, out wide and in front of the hips, palms to the ball.
    const ready = V(px + side * (0.37 + 0.02 * Math.sin(t * 2.1 + side)), 0.78 * dims.scale + lift + bounce * 0.5, z0 - 0.31);
    const spread = V(px + side * (0.66 + 0.05 * Math.sin(t * 3.2)), 1.02 * dims.scale + 0.06 * Math.sin(t * 3.2 + side), z0 - 0.12);
    spec["hand" + k] = hand(
      vlerp(ready, spread, taunt),
      V(side * 1, -0.35, 0.6),
      vlerp(V(side * 0.25, 0.1, -1), V(0, 0.1, -1), taunt),
      vlerp(V(side * 0.15, 0.85, -0.45), V(side, 0.4, -0.2), taunt),
    );
    spec["foot" + k] = foot(
      V(x0 + side * wide + sway * 0.4, ankle, z0 + 0.02),
      V(side * 0.35, 0, -1),
      V(side * 0.22, 0, -1),
    );
  }
  return spec;
}

// Where the keeper's body goes to put both hands on a target point. `lift`
// carries the hips that much higher or lower than he would by himself.
export function reachPosture(dims, x0, z0, tx, ty, travelLimit = null, lift = 0) {
  const reachArm = dims.armReach + dims.hand * 0.6;
  const L = reachArm + dims.torso * 0.92;
  const dx = tx - x0;
  const side = dx === 0 ? 1 : Math.sign(dx);
  const lateral = Math.abs(dx);
  // Up to chest height he goes flat; for a high ball he stays steeper, because
  // legs can only throw the hips so far off the ground.
  const pelvisY = clamp(0.32 + 0.5 * (Math.min(ty, 1.2) - 0.12) + 0.36 * Math.max(0, ty - 1.2) + lift, 0.3, 1.19 * dims.scale);
  const dy = ty - pelvisY;
  const flat = Math.sqrt(Math.max(0, L * L - dy * dy));
  let px = tx - side * flat;
  // Maximum lateral travel of the pelvis in one explosive dive.
  const maxTravel = travelLimit ?? 1.62 * dims.scale;
  if (side * (px - x0) > maxTravel) px = x0 + side * maxTravel;
  if (side * (px - x0) < 0) px = x0;
  const bodyDir = V(tx - px, ty - pelvisY, 0);
  if (bodyDir.lengthSq() < 1e-6) bodyDir.set(0, 1, 0);
  bodyDir.normalize();
  return { pelvis: V(px, pelvisY, z0 - 0.05), up: bodyDir, side, lateral };
}

// Time legs need to carry the hips `distance` sideways into a reach.
const DIVE_SPEED = 4.4; // m/s across, at take-off
const diveTime = (distance) => distance / (0.78 * DIVE_SPEED);

/**
 * Which save belongs to a ball `lateral` metres to the side of him at height
 * `y`: the feet and a step for what is near, the air for what is far.
 * `hold` says whether it is one to keep; if not, he may use a boot, his fists
 * or a single hand, which reaches further than two.
 */
export function chooseSave(lateral, y, hold = true) {
  if (lateral < 0.72) {
    if (y > (hold && lateral > 0.35 ? 1.3 : 1.72)) return { kind: hold ? "jump" : "punch" };
    if (y < 0.5 && !hold && lateral > 0.22) return { kind: "leg" };
    return { kind: y < 0.38 ? "smother" : "block" };
  }
  if (lateral < 1.25) {
    if (y < 0.55) return { kind: hold ? "low-dive" : "leg" };
    // A ball to keep at face height is taken with a hop, in front of the face.
    if (y < (hold ? 1.2 : 1.6)) return { kind: "lunge" };
    if (hold && y < 1.65 && lateral < 1.05) return { kind: "jump" };
  }
  const kind = y < 0.45 ? "low-dive" : y > 1.55 ? "high-dive" : "dive";
  // The upper hand for a ball above him, the lower one along the grass.
  if (hold || lateral < (y > 1.55 ? 1.9 : 2.3)) return { kind };
  return { kind, reach: y > 1.05 ? "upper" : "lower" };
}

const REACH_TIME = { "low-dive": 0.34, "high-dive": 0.44, dive: 0.4, jump: 0.36, punch: 0.36, lunge: 0.32, leg: 0.26 };
const LAND_TIME = { "low-dive": 0.62, "high-dive": 0.92, dive: 0.78, jump: 0.82, punch: 0.82 };

// A dive plan: {x0, z0, side, tx, ty, t0 (start), kind, reach}. `options.margin`
// (ball-difficulty.js) below zero: a ball he can only keep out, not hold.
export function planKeeperDive(dims, x0, z0, target, startTime, options = {}) {
  const dx = target.x - x0;
  const lateral = Math.abs(dx);
  const side = dx === 0 ? (options.side || 1) : Math.sign(dx);
  const { kind, reach = null } = chooseSave(lateral / dims.scale, target.y, !(options.margin < 0));
  let reachT = REACH_TIME[kind] ?? 0.28;
  let landT = LAND_TIME[kind] ?? 0.5;
  // A keeper who has read the kick times the stretch to meet the ball.
  if (Number.isFinite(options.arrival)) {
    // A slow ball is waited for, not met in slow motion: he holds his set
    // position and then goes at full speed.
    const longest = kind.endsWith("dive") ? 0.6 : 0.5;
    const wait = Math.max(0, options.arrival - longest);
    startTime += wait;
    options = { ...options, arrival: options.arrival - wait };
    const timed = clamp(options.arrival + 0.015, options.minReach ?? reachT * 0.78, 0.82);
    landT += timed - reachT;
    reachT = timed;
  }
  if (kind.endsWith("dive") && !Number.isFinite(options.arrival)) {
    // Going on a guess he takes the time a full push needs.
    reachT = Math.max(reachT, diveTime(Math.abs(reachPosture(dims, x0, z0, target.x, target.y, options.maxTravel).pelvis.x - x0)));
  }
  const plan = {
    x0,
    z0,
    side,
    tx: target.x,
    ty: clamp(target.y, 0.08, 2.9),
    t0: startTime,
    kind,
    reach,
    reachT,
    landT,
    maxTravel: options.maxTravel ?? null,
    lift: options.lift || 0,
    stance: options.stance || null,
  };
  // A dive lands when gravity says so.
  if (kind.endsWith("dive")) {
    plan.landT = diveFlight(dims, plan, reachPosture(dims, x0, z0, plan.tx, plan.ty, plan.maxTravel, plan.lift), dims.pelvisHeight * 0.9).T4;
  } else plan.landT = standSaveTiming(dims, plan).T4;
  return plan;
}

export function keeperDive(dims, plan, t, outcome = null) {
  const { x0, z0, side: s } = plan;
  const a = t - plan.t0;
  // He leaves from exactly the stance he was in (split step included).
  const ready = keeperReady(dims, x0, z0, plan.t0, plan.stance || {});
  if (a <= 0) return keeperReady(dims, x0, z0, t, plan.stance || {});
  if (!plan.kind.endsWith("dive")) {
    return leaveStance(standSavePose(dims, plan, a, ready, outcome), ready, plan, a);
  }
  const ext = reachPosture(dims, x0, z0, plan.tx, plan.ty, plan.maxTravel, plan.lift);
  // When the target is out of range the hands stop at full stretch.
  const armSpan = dims.armReach + dims.hand * 0.6 + dims.torso * 0.92;
  const reachable = V(ext.pelvis.x, ext.pelvis.y, 0).addScaledVector(ext.up, armSpan);
  const centre = V(
    s > 0 ? Math.min(plan.tx, reachable.x) : Math.max(plan.tx, reachable.x),
    Math.min(plan.ty, Math.max(reachable.y, 0.12)),
    z0 - 0.42,
  );
  // Side by side across the line of the body, a ball's width apart.
  const perp = V(-ext.up.y, ext.up.x, 0);
  const grip = {};
  for (const [k, sideK] of [["L", -1], ["R", 1]]) {
    const spread = plan.reach ? 0 : 0.115 * sideK * (s > 0 ? -1 : 1);
    grip[k] = { pos: centre.clone().addScaledVector(perp, spread), palm: V(s * 0.15, 0.05, -1).addScaledVector(perp, -spread * 2).normalize() };
  }
  return leaveStance(divePose(dims, plan, a, ready, ext, grip, outcome), ready, plan, a);
}

// Out of the set position over the first moments of the load.
function leaveStance(save, ready, plan, a) {
  const k = smooth(a / Math.min(0.12, plan.reachT * 0.35));
  if (k >= 1) return save;
  save.overlay.weight = k;
  save.overlay.skipPelvisOrient = true;
  save.pelvis.quat = ready.pelvis.quat.clone().slerp(save.pelvis.quat, k);
  for (const j of ["spine", "chest", "neck", "head"]) save[j] = ready[j];
  save.handL = { ...ready.handL };
  save.handR = { ...ready.handR };
  for (const side of ["footL", "footR"]) save[side].pole = vlerp(ready[side].pole, save[side].pole, k).normalize();
  return save;
}

// ---------------------------------------------------------------------------
// Glove-driven keeper (replays of the user's own saves)

const REPLAY_REACH = 3.5; // hands just inside the post
const STANCE_RANGE = 3.1; // he may wait anywhere between the posts, wherever the gloves do
const DIVE_RANGE = 2.15; // hips, from the stance to the stretch

// Shuffling along the line. The player's gloves cross the goal in a tenth of a
// second and may be waved about; the keeper answers only where they settle, with
// whole side steps: the leading foot goes out, the other closes up behind it.
const STANCE_WIDE = 0.215; // as in his ready stance, half the distance between his feet
const INTENT_TIME = 0.25; // waving faster than about this is ignored
const FOOT_TIME = 0.17;
const CLOSE_AT = 0.15; // when the trailing foot follows
const SHUFFLE_TIME = CLOSE_AT + FOOT_TIME;
const SHUFFLE_LENGTH = 0.36;
const HURRY_LENGTH = 0.6; // with a long way to go, once he is moving
const HURRY_SPEED = 1.5; // m/s along the line that way
const PUSH_TIME = 0.1; // the trailing heel comes up before its foot leaves
const SHUFFLE_FROM = 0.24; // not worth a step
const SPLIT_LEAD = 0.28; // the split step starts this long before it lands
const TURN_PAUSE = 0.24; // he settles before going back the other way
const HEEL_PITCH = 0.75; // boot tilt with the heel fully up

// Where the gloves are heading once the waving is averaged out. Run forwards and
// backwards, so the body neither lags behind the hands nor jumps with them.
function settledTrace(frames, count, read) {
  const values = [];
  for (let i = 0; i < count; i++) values.push(read(frames[i]));
  const pass = (i, from) => {
    const k = 1 - Math.exp(-Math.abs(frames[i].t - frames[from].t) / INTENT_TIME);
    values[i] = values[from] + (values[i] - values[from]) * k;
  };
  for (let i = 1; i < count; i++) pass(i, i - 1);
  for (let i = count - 2; i >= 0; i--) pass(i, i + 1);
  return values;
}

// Where he waits: the middle of where the gloves were around each moment.
// Waving them about cancels out, a change of place comes through in full.
const WAIT_WINDOW = 1.3;
const waits = new WeakMap(); // the same tape is baked many times over by replay-dive.js
function waitingTrace(frames, count) {
  const known = waits.get(frames) || waits.set(frames, new Map()).get(frames);
  if (known.has(count)) return known.get(count);
  const values = [];
  known.set(count, values);
  const half = WAIT_WINDOW / 2;
  const first = frames[0].t;
  const last = Math.max(first, frames[count - 1].t);
  for (let i = 0; i < count; i++) {
    const middle = last - first < WAIT_WINDOW ? (first + last) / 2 : clamp(frames[i].t, first + half, last - half);
    let sum = 0;
    let weight = 0;
    for (let k = 0; k < count; k++) {
      const off = Math.abs(frames[k].t - middle) / half;
      if (off >= 1) continue;
      const w = 1 + Math.cos(off * Math.PI);
      sum += w * frames[k].glove.x;
      weight += w;
    }
    values.push(weight ? sum / weight : frames[i].glove.x);
  }
  return values;
}

// The side steps he takes before `settleBy`, when he must be set to dive.
function planShuffles(frames, wanted, settleBy) {
  const start = wanted[0] ?? 0;
  const shuffles = [];
  let x = start;
  let freeAt = frames[0].t;
  let lastSide = 0;
  let stride = SHUFFLE_LENGTH;
  for (let i = 0; i < wanted.length; i++) {
    const t = frames[i].t;
    if (t < freeAt) continue;
    if (t + SHUFFLE_TIME > settleBy) break;
    const gap = wanted[i] - x;
    const side = Math.sign(gap);
    const moving = side === lastSide && t - freeAt < 0.05;
    if (Math.abs(gap) < (moving ? SHUFFLE_FROM / 2 : SHUFFLE_FROM)) continue;
    if (lastSide && side !== lastSide && t - freeAt < TURN_PAUSE) continue;
    // Each step in a run of them is a little longer than the last.
    stride = moving && Math.abs(gap) > 0.8 ? Math.min(HURRY_LENGTH, stride + 0.12) : SHUFFLE_LENGTH;
    const length = side * Math.min(stride, Math.abs(gap));
    shuffles.push({ t0: t, from: x, length, side });
    x += length;
    lastSide = side;
    freeAt = t + SHUFFLE_TIME;
  }
  return { start, shuffles, end: x };
}

// Like `bump`, but easing in and out, for the weight of the body.
const swell = (t, a, b) => bump(t, a, b) ** 2;

function shuffleAt({ start, shuffles }, t) {
  const out = { stance: start, footL: start - STANCE_WIDE, footR: start + STANCE_WIDE, liftL: 0, liftR: 0, heelL: 0, heelR: 0, push: 0 };
  for (const s of shuffles) {
    const a = t - s.t0;
    // The hips start with the push and run on through the close.
    out.stance += s.length * smooth((a + 0.06) / (SHUFFLE_TIME + 0.1));
    out.push += s.side * swell(a, -0.08, SHUFFLE_TIME + 0.06) * Math.min(1, Math.abs(s.length) / SHUFFLE_LENGTH);
    const size = 0.4 + 0.6 * Math.abs(s.length) / SHUFFLE_LENGTH;
    for (const [k, side] of [["L", -1], ["R", 1]]) {
      const leading = side === s.side;
      const off = leading ? 0 : CLOSE_AT;
      const u = clamp((a - off) / FOOT_TIME, 0, 1);
      // Up first, then across, then down: a boot on the grass does not slide.
      out["foot" + k] += s.length * smooth((u - 0.1) / 0.8);
      // Quick and low: the boots skim the grass.
      out["lift" + k] += (leading ? 0.05 : 0.04) * Math.sin(u * Math.PI) * size;
      // He pushes off the ball of the trailing foot, and both land toes first.
      const from = leading ? off : off - PUSH_TIME;
      out["heel" + k] += (leading ? 0.45 : 1) * bump(a, from, off + FOOT_TIME + 0.03) * size;
    }
  }
  return out;
}

const LATE_WINDOW = 0.8; // how long after the ball a dive still belongs to it
const LATE_GAIN = 0.15; // metres nearer the ball's path that make it worth showing

// The player often gets his gloves to the right place just after the ball has
// gone by. Returns where and when they got nearest to its path, or null if
// they were as near as they came, or he had already gone the other way.
function lateReach(frames, arrival, final, ball) {
  if (!ball) return null;
  const aim = { x: clamp(ball.x, -REPLAY_REACH, REPLAY_REACH), y: ball.y };
  const off = (g) => Math.hypot(clamp(g.x, -REPLAY_REACH, REPLAY_REACH) - aim.x, g.y - aim.y);
  const gone = Math.abs(final.x) > 1.3;
  if (gone && (Math.sign(final.x) !== Math.sign(aim.x) || Math.abs(aim.x) < Math.abs(final.x) - 0.3)) return null;
  const after = frames.filter((f) => f.t > arrival && f.t <= arrival + LATE_WINDOW);
  const best = Math.min(...after.map((f) => off(f.glove)));
  if (!(best < off(final) - LATE_GAIN)) return null;
  const there = after.find((f) => off(f.glove) <= best + 0.1);
  return { t: Math.max(there.t, arrival + 0.1), glove: there.glove };
}

export function bakeGloveKeeper(dims, frames, options) {
  // frames: [{t, glove:{x,y,z}, ball?:{x,y,z}}]
  // options: {contactTime, outcomeTime, outcome, z0}
  // The player's glove trace is read in two parts. Everything before the
  // decisive move is pre-movement: the keeper shuffles along his line and
  // stays set. Only the final committed move becomes one real dive.
  const z0 = options.z0;
  const out = [];
  if (!frames.length) return { frames: out, dive: null, z0, options };
  const contact = options.contactTime ?? frames[0].t;
  // When did the ball reach the keeper? That is where the hands mattered.
  let arrival = null;
  let ball = null;
  for (const f of frames) {
    if (f.t >= contact && f.ball && f.ball.z >= z0 - 0.42 - 0.15) {
      arrival = f.t;
      ball = f.ball;
      break;
    }
  }
  if (arrival == null) arrival = options.outcomeTime ?? contact + 0.6;
  const at = (time) => {
    let i = 0;
    while (i < frames.length - 1 && frames[i + 1].t <= time) i++;
    return frames[i].glove;
  };
  let final = at(arrival);
  // A beaten keeper still finishes his dive: too late, but all the way there.
  const late = options.touch ? null : lateReach(frames, arrival, final, ball);
  if (late) {
    arrival = late.t;
    final = late.glove;
  }
  // If the gloves touched the ball, the hands must be exactly on that touch.
  if (options.touch) {
    arrival = options.touch.t;
    final = { x: options.touch.point.x, y: options.touch.point.y, z: options.touch.point.z };
  } else {
    // Gloves waved past the post: the keeper covers the goal, not the hoardings.
    final = { ...final, x: clamp(final.x, -REPLAY_REACH, REPLAY_REACH) };
  }
  // replay-dive.js asks for the same save a little differently, to keep his
  // body off the path the ball really took.
  const shift = options.shift || {};
  arrival += shift.dt || 0;
  final = { ...final, x: final.x + (shift.dx || 0), y: Math.max(0.1, final.y + (shift.dy || 0)) };
  // The decisive move starts just after the last moment the gloves were
  // well away from where they finished.
  let commit = null;
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i];
    if (f.t > arrival) continue;
    if (Math.hypot(f.glove.x - final.x, f.glove.y - final.y) > 0.5) {
      commit = frames[Math.min(frames.length - 1, i + 1)].t;
      break;
    }
  }
  if (commit == null) commit = Math.max(frames[0].t, arrival - 0.45);
  commit = clamp(commit, arrival - 0.75, arrival - 0.16);
  // A mouse crosses the goal in a tenth of a second, a body does not: the
  // replayed keeper goes early enough to get there on his own legs.
  // He waits where the gloves waited: standing to one side is a way to tempt
  // the taker. If the ball then goes to the other, he has to be back within a
  // dive of it when it is struck, and leaves only as early as that takes.
  const splitAt = contact - 0.04;
  const setBy = splitAt - SPLIT_LEAD;
  const fromLeft = reachPosture(dims, -9, z0, final.x, final.y, Infinity).pelvis.x - DIVE_RANGE;
  const fromRight = reachPosture(dims, 9, z0, final.x, final.y, Infinity).pelvis.x + DIVE_RANGE;
  const waiting = waitingTrace(frames, Math.max(1, frames.findIndex((f) => f.t >= commit)));
  const stances = waiting.map((x, i) => {
    const spare = HURRY_SPEED * Math.max(0, setBy - SHUFFLE_TIME - frames[i].t);
    const aside = (shift.step || 0) * smooth((frames[i].t - setBy + 0.8) / 0.3);
    return clamp(clamp(x, -STANCE_RANGE, STANCE_RANGE), fromLeft - spare, fromRight + spare) + aside;
  });
  // Where he stands decides how early he must go, and going earlier leaves less
  // time to get there: settle the two against each other.
  let footwork;
  let count;
  const latest = commit;
  for (let round = 0; round < 6; round++) {
    count = Math.max(1, frames.findIndex((f) => f.t >= commit));
    footwork = planShuffles(frames, stances.slice(0, count), Math.min(commit - 0.06, setBy));
    const standing = footwork.end;
    const hips = reachPosture(dims, standing, z0, final.x, final.y, Infinity).pelvis.x;
    const needed = Math.min(
      latest,
      arrival - clamp(0.26 + 0.12 * (Math.abs(final.x - standing) - 0.7), 0.26, 0.38),
      arrival - Math.min(0.7, diveTime(Math.abs(hips - standing))),
    );
    if (needed >= commit - 1e-6) break;
    commit = needed;
  }
  const gloveX = settledTrace(frames, count, (f) => f.glove.x);
  const gloveY = settledTrace(frames, count, (f) => f.glove.y);
  for (let i = 0; i < frames.length; i++) {
    const k = Math.min(i, count - 1);
    out.push({ t: frames[i].t, y: gloveY[k], gloveX: gloveX[k], ...shuffleAt(footwork, frames[i].t) });
  }
  const x0 = footwork.end;
  const plan = planKeeperDive(dims, x0, z0, { x: final.x, y: final.y }, commit, {
    arrival: arrival - commit,
    minReach: 0.18,
    // The replay must show the save the gloves actually made.
    maxTravel: Math.max(1.62 * dims.scale, Math.abs(final.x - x0) - 0.9),
    side: Math.sign(final.x - x0) || 1,
    stance: { splitAt },
    // What the gloves could not keep, he keeps out some other way.
    margin: options.touch?.held ? 1 : shift.twoHands ? 0 : -1,
    lift: shift.lift || 0,
  });
  return { frames: out, footwork, dive: plan, commit, arrival, late: Boolean(late) || shift.dt > 0, z0, splitAt, options };
}

function sampleBaked(frames, t) {
  let i = 0;
  while (i < frames.length - 1 && frames[i + 1].t <= t) i++;
  const a = frames[i];
  const b = frames[Math.min(frames.length - 1, i + 1)];
  const u = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
  const mixed = {};
  for (const key of Object.keys(a)) mixed[key] = typeof a[key] === "number" ? lerp(a[key], b[key], u) : a[key];
  return mixed;
}

function preMovePose(dims, baked, t) {
  // The steps are worked out for this very moment, so slow motion stays smooth.
  const f = { ...sampleBaked(baked.frames, t), ...shuffleAt(baked.footwork, t) };
  const z0 = baked.z0;
  const crouch = clamp((0.95 - f.y) / 0.7, 0, 1) * 0.6;
  const effort = Math.abs(f.push);
  // Low and level while he moves: the legs work, the head does not bob.
  const spec = keeperReady(dims, f.stance, z0, t, { crouch: Math.min(0.8, crouch + 0.3 * effort), splitAt: baked.splitAt });
  spec.pelvis.pos.y -= 0.035 * effort;
  // Lean toward where the player is hovering, without reaching for it, and
  // into the push; the neck gives it back so that his eyes stay on the ball.
  const lean = clamp((f.gloveX - f.stance) * 0.05, -0.08, 0.08) + 0.07 * f.push;
  spec.chest.z = -lean;
  spec.neck.z = lean * 0.6;
  spec.pelvis.pos.x += lean * 0.25;
  const rise = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 1.9);
  // Between shuffles he treads lightly from foot to foot, until he sets himself.
  const tread = Math.sin(t * Math.PI * 2 * 1.35) * (1 - smooth(effort * 1.3)) * (1 - smooth((t - baked.splitAt + 0.5) / 0.25));
  spec.pelvis.pos.x += 0.022 * tread;
  const hop = bump(t, baked.splitAt - 0.24, baked.splitAt);
  const widen = 0.08 * bump(t, baked.splitAt - 0.12, baked.splitAt + 0.24);
  for (const [k, side] of [["L", -1], ["R", 1]]) {
    const step = spec["foot" + k];
    // Waiting, he is up on his toes: the heels come off the grass in time with
    // the bounce of his knees.
    const heel = clamp(0.16 + 0.1 * rise + 0.45 * Math.max(0, -side * tread) + 0.75 * f["heel" + k] + 0.5 * hop, 0, 1);
    step.pos.x = f["foot" + k] + side * widen;
    step.pos.y += f["lift" + k] + 0.035 * hop + heelRise(dims, HEEL_PITCH * heel);
    step.up = V(0, Math.cos(HEEL_PITCH * heel), -Math.sin(HEEL_PITCH * heel));
    step.toe = V(side * 0.22, -Math.tan(HEEL_PITCH * heel), -1).normalize();
    step.loose = true;
    // The knee drives over the foot that is going out.
    if (side === Math.sign(f.push)) step.pole = V(side * (0.35 + 0.35 * effort), 0, -1).normalize();
    const arm = spec["hand" + k].pos;
    arm.y += clamp((f.y - 1.1) * 0.25, -0.15, 0.2) - 0.03 * effort;
    // The hands trail the hips a touch, as loose arms do.
    arm.x -= 0.035 * f.push;
  }
  return spec;
}

export function poseGloveKeeper(dims, baked, t) {
  if (!baked.frames.length) return keeperReady(dims, 0, baked.z0, t);
  const { outcomeTime, outcome } = baked.options;
  const { touch } = baked.options;
  const caught = outcome === "save" && touch?.held ? { time: touch.t, ball: touch.point } : null;
  const result = outcome ? { result: outcome, time: outcomeTime, caught } : null;
  if (!baked.dive || t < baked.dive.t0 - 0.08) return preMovePose(dims, baked, t);
  const dive = poseKeeperSave(dims, baked.dive, t, result);
  // Hand over from the set position into the dive over a few frames.
  const k = smooth((t - (baked.dive.t0 - 0.08)) / 0.12);
  if (k >= 1) return dive;
  const blended = blendSpecs(preMovePose(dims, baked, t), dive, k);
  blended.hold = dive.hold;
  if (dive.overlay) blended.overlay = { ...dive.overlay, weight: dive.overlay.weight * k, skipPelvisOrient: true };
  blended.floor = dive.floor;
  return blended;
}

function blendSpecs(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = {
    pelvis: { pos: vlerp(a.pelvis.pos, b.pelvis.pos, t), quat: a.pelvis.quat.clone().slerp(b.pelvis.quat, t) },
  };
  for (const k of ["spine", "chest", "neck", "head"]) {
    out[k] = { x: lerp(a[k].x || 0, b[k].x || 0, t), y: lerp(a[k].y || 0, b[k].y || 0, t), z: lerp(a[k].z || 0, b[k].z || 0, t) };
  }
  for (const k of ["handL", "handR", "footL", "footR"]) {
    const A = a[k], B = b[k];
    out[k] = {
      pos: vlerp(A.pos, B.pos, t),
      pole: vlerp(A.pole, B.pole, t).normalize(),
      palm: A.palm && B.palm ? vlerp(A.palm, B.palm, t).normalize() : B.palm || A.palm,
      finger: A.finger && B.finger ? vlerp(A.finger, B.finger, t).normalize() : B.finger || A.finger,
      toe: A.toe && B.toe ? vlerp(A.toe, B.toe, t).normalize() : B.toe || A.toe,
      up: A.up && B.up ? vlerp(A.up, B.up, t).normalize() : B.up || A.up,
      loose: A.loose || B.loose,
      pin: lerp(A.pin || 0, B.pin || 0, t),
    };
  }
  return out;
}

export { blendSpecs };

// ===========================================================================
// Penalty taker

// Integrate the run-up speed profile into a time -> distance table.
function buildRunTable(plan) {
  const D = plan.runDistance;
  const table = [[0, 0]];
  let t = 0;
  let s = 0;
  let hold = plan.feints.find((f) => f.type === "paradinha");
  let holdLeft = hold ? hold.duration : 0;
  const build = plan.shotType === "chip" ? 0.2 : 0.28 + 0.3 * clamp(plan.power ?? 0.7, 0, 1);
  const dt = 1 / 120;
  let guard = 0;
  while (s < D && guard++ < 2400) {
    const x = s / D;
    // A run-up builds: easy first steps, quickest into the ball.
    let v = plan.runSpeed * smooth(0.25 + x * 3.2) * (0.86 + build * x);
    for (const f of plan.feints) {
      if (f.type === "stutter" && x > f.at && x < f.at + f.span) v *= 1 - 0.68 * Math.sin(((x - f.at) / f.span) * Math.PI);
      if (f.type === "burst" && x > f.at) v *= 1 + 0.45 * smooth((x - f.at) / 0.08);
      if (f.type === "slow-approach") v *= 0.62;
    }
    if (hold && x >= hold.at && holdLeft > 0) {
      v = 0.035;
      holdLeft -= dt;
    }
    s = Math.min(D, s + Math.max(0.03, v) * dt);
    t += dt;
    table.push([t, s]);
  }
  return table;
}

function runDistanceAt(table, t) {
  if (t <= 0) return 0;
  const last = table[table.length - 1];
  if (t >= last[0]) return last[1];
  // table is uniform in time
  const dt = table[1][0];
  const i = Math.floor(t / dt);
  const a = table[i];
  const b = table[Math.min(table.length - 1, i + 1)];
  return lerp(a[1], b[1], (t - a[0]) / Math.max(1e-6, b[0] - a[0]));
}

// plan inputs: ball {x,y,z}, foot (1 right / -1 left), shotDir (unit, world),
// power 0..1, shotType, feints[], setTime, runSpeed, approach {angle, distance}
export function buildKickerPlan(input) {
  const ball = V(input.ball.x, 0, input.ball.z);
  const footSide = input.foot || 1; // 1 = right-footed
  // Character faces +Z: his right is world -X. A right-footer approaches from his left (+X).
  const approachAngle = input.approachAngle ?? 0.5;
  const runDistance = input.runDistance ?? 4.2;
  const leftX = footSide; // +X for right footers
  const dirRun = V(-leftX * Math.sin(approachAngle), 0, Math.cos(approachAngle)).normalize();
  const supportOffset = V(leftX * 0.24, 0, -0.06);
  const plantFoot = ball.clone().add(supportOffset);
  // The last stride is the longest: the plant foot lands half a metre ahead of the hips.
  const endPelvis = plantFoot.clone().add(dirRun.clone().multiplyScalar(-0.44));
  const start = endPelvis.clone().add(dirRun.clone().multiplyScalar(-runDistance));
  const sd = input.shotDir || { x: 0, y: 0, z: 1 };
  const plan = {
    ...input,
    shotDir: V(sd.x, sd.y, sd.z).normalize(),
    ball,
    footSide,
    leftX,
    dirRun,
    plantFoot,
    endPelvis,
    start,
    runDistance,
    runSpeed: input.runSpeed ?? 3.2,
    feints: input.feints || [],
    setTime: input.setTime ?? 0.7,
  };
  plan.table = buildRunTable(plan);
  plan.runTime = plan.table[plan.table.length - 1][0];
  const stride = 0.92;
  plan.steps = Math.max(3, Math.round(runDistance / stride));
  plan.stride = runDistance / plan.steps;
  plan.plantTime = plan.setTime + plan.runTime;
  plan.contactTime = plan.plantTime - STRIKE_PLANT;
  plan.arrivalSpeed = Math.max(1.6, (plan.runDistance - runDistanceAt(plan.table, plan.runTime - 0.1)) / 0.1);
  plan.endTime = plan.contactTime + 2.4;
  return plan;
}

function kickerFootprint(plan, k) {
  // Footprint k along the run (k = steps is the plant/support foot).
  const d = k * plan.stride;
  const along = plan.start.clone().add(plan.dirRun.clone().multiplyScalar(d));
  const isSupport = (plan.steps - k) % 2 === 0;
  const lateral = V(plan.dirRun.z, 0, -plan.dirRun.x); // character's left when running along dirRun
  const sideSign = isSupport ? (plan.footSide > 0 ? 1 : -1) : (plan.footSide > 0 ? -1 : 1);
  if (k === plan.steps) return { pos: plan.plantFoot.clone(), support: true };
  if (k <= 0) return { pos: plan.start.clone().add(lateral.clone().multiplyScalar(0.12 * sideSign)).add(plan.dirRun.clone().multiplyScalar(k === 0 && !isSupport ? -0.05 : 0.05)), support: isSupport };
  return { pos: along.add(lateral.multiplyScalar(0.1 * sideSign)), support: isSupport };
}

export function poseKicker(dims, plan, t, outcome = null) {
  const ankle = dims.ankleHeight;
  const footSide = plan.footSide;
  const kickK = footSide > 0 ? "R" : "L";
  const supK = footSide > 0 ? "L" : "R";
  const sideOf = (k) => (k === "L" ? 1 : -1); // +X is character's left when facing +Z
  const runT = t - plan.setTime;
  const s = runDistanceAt(plan.table, runT);
  const D = plan.runDistance;
  const progress = s / D;
  const speed = runT > 0 ? (runDistanceAt(plan.table, runT + 0.04) - runDistanceAt(plan.table, runT - 0.04)) / 0.08 : 0;
  const runAmount = clamp(speed / 3.2, 0, 1.4);
  const lateral = V(plan.dirRun.z, 0, -plan.dirRun.x);

  // --- feint offsets on the upper body ------------------------------------
  // Feints are sold with the whole body so a keeper can read them from the
  // line: the hips sway and dip, the body leans into the fake, the shoulder
  // drops; a stutter pops the runner up, a paradinha sinks and freezes him.
  let shimmyX = 0;
  let shoulderRoll = 0;
  let headYaw = 0;
  let headPitch = -0.05;
  let bodyLean = 0; // + leans towards the character's left
  let feintDip = 0;
  for (const f of plan.feints) {
    if (f.type === "shimmy") {
      const b = bump(progress, f.at, f.at + 0.26);
      shimmyX += f.dir * 0.32 * b;
      shoulderRoll += f.dir * 0.5 * b;
      bodyLean += f.dir * 0.26 * b;
      feintDip += 0.06 * b;
      headYaw += f.dir * 0.25 * b;
    }
    if (f.type === "look") headYaw += f.dir * 0.75 * bump(progress, f.at, f.at + 0.4);
    if (f.type === "shoulder-drop") {
      const b = bump(runT, plan.runTime - 0.38, plan.runTime + 0.1);
      shoulderRoll += f.dir * 0.55 * b;
      bodyLean += f.dir * 0.17 * b;
      feintDip += 0.04 * b;
    }
  }
  if (runT < 0) {
    // Set: stand behind the ball, look at the keeper, breathe, shift weight.
    headPitch = -0.02 + 0.03 * Math.sin(t * 2);
    shimmyX += 0.025 * Math.sin(t * 1.3);
    shoulderRoll += 0.04 * Math.sin(t * 1.3 + 0.6);
  } else if (progress > 0.55) headPitch = lerp(lerp(-0.05, 0.38, smooth((progress - 0.55) / 0.3)), -0.02, smooth((t - plan.contactTime - 0.1) / 0.4));

  const kickT = t - plan.plantTime;
  // --- pelvis --------------------------------------------------------------
  const pelvisLag = runT > 0 ? Math.max(0, s - 0.32 * plan.stride) : 0;
  const pathPos = plan.start.clone().add(plan.dirRun.clone().multiplyScalar(Math.min(pelvisLag + 0.32 * plan.stride * smooth(runT / 0.3), D)));
  // Feet land a little ahead of the hips; over the last stride that lead is
  // given up, so the plant foot comes down exactly on time and at full reach.
  const gaitLead = runT > 0 ? 0.3 * plan.stride * smooth(runT / 0.3) * (1 - smooth((kickT + 0.55) / 0.5)) : 0;
  const stepPhase = ((s + gaitLead) / plan.stride) * Math.PI;
  const bob = runT > 0 && kickT < 0 ? 0.035 * runAmount * Math.abs(Math.cos(stepPhase)) - 0.03 * runAmount : 0;
  const pelvis = V(0, 0, 0);
  pelvis.copy(pathPos).add(lateral.clone().multiplyScalar(shimmyX + 0.025 * Math.sin(stepPhase) * runAmount));
  // Stutter and paradinha read from the run speed: a sudden check pops the
  // runner up onto his toes; a near stop sinks him with a slow sway.
  const checking = runT > 0 && kickT < -0.25 ? clamp((plan.runSpeed * 0.75 - speed) / (plan.runSpeed * 0.5), 0, 1) : 0;
  const frozen = runT > 0 && kickT < -0.2 ? smooth((0.7 - speed) / 0.5) : 0;
  const hop = checking * (1 - frozen) * 0.045;
  const sink = frozen * 0.07;
  if (frozen > 0) {
    pelvis.add(lateral.clone().multiplyScalar(0.06 * frozen * Math.sin(t * 5.5)));
    bodyLean += 0.08 * frozen * Math.sin(t * 5.5 + 0.6);
  }
  pelvis.y = dims.pelvisHeight * (runT > 0 ? 0.965 : 0.985) + bob + hop - sink - feintDip;

  let yaw = Math.atan2(plan.dirRun.x, plan.dirRun.z);
  if (runT <= 0) yaw = Math.atan2(plan.dirRun.x, plan.dirRun.z) * 0.6;
  let lean = runT > 0 ? 0.08 + 0.12 * runAmount : 0.02;
  let roll = 0;
  // --- kick phase -----------------------------------------------------------
  const shotYaw = Math.atan2(plan.shotDir.x, plan.shotDir.z);
  const hipYaw = plan.hipYaw ?? shotYaw;
  const tau = t - plan.contactTime;
  // The running body flows into the strike over the last stride.
  const strikeIn = smooth((tau + 0.44) / 0.24);
  const kickBlend = strikeIn;
  if (strikeIn > 0) {
    pelvis.lerp(strikePelvis(dims, plan, tau), strikeIn);
    yaw = lerp(yaw, hipYaw, smooth((tau + 0.3) / 0.35));
    yaw = lerp(yaw, shotYaw, smooth((tau - 0.1) / 0.4));
    lean = lerp(lean, 0.04, strikeIn);
  }
  const fwdDir = V(Math.sin(yaw), 0, Math.cos(yaw));
  const up = V(0, 1, 0).add(fwdDir.clone().multiplyScalar(Math.sin(lean))).add(V(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(-Math.sin(roll))).normalize();
  const spec = makeSpec(pelvis, up, fwdDir);
  spec.chest.z = -shoulderRoll * (1 - kickBlend) + roll * 0.4;
  spec.chest.y = -0.25 * Math.sin(stepPhase) * runAmount * (1 - kickBlend);
  spec.chest.x = 0.05 * runAmount * (1 - kickBlend) + (plan.shotType === "chip" ? -0.1 : 0.08) * kickBlend;
  spec.neck.x = headPitch * 0.4;
  spec.head.x = headPitch * 0.6;
  spec.head.y = headYaw * (1 - kickBlend);

  // --- feet ---------------------------------------------------------------
  const footY = ankle;
  const kneeFwd = fwdDir.clone().add(V(0, 0.2, 0));
  const feetPos = { L: null, R: null };
  if (runT <= 0) {
    for (const k of ["L", "R"]) {
      const fp = kickerFootprint(plan, kickerFootprintIndexForStart(plan, k));
      feetPos[k] = V(fp.pos.x, footY, fp.pos.z);
    }
  } else {
    // Running gait: a foot lands on its footprint a little ahead of the hips,
    // stays planted while the body passes over it, toes off once it is behind
    // the hips and swings (heel curling up behind) to its next footprint two
    // steps on. Between toe-off and the next landing both feet are airborne.
    // Feet land a quarter stride ahead of the hips, not under them.
    const g = s + gaitLead;
    const kIndex = Math.floor(g / plan.stride);
    const stance = plan.stride * clamp(0.62 - 0.1 * runAmount, 0.5, 0.6);
    for (const k of ["L", "R"]) {
      const isSupFoot = k === supK;
      // Which footprints belong to this foot: support foot owns indices with (steps-k)%2==0
      const owns = (idx) => ((plan.steps - idx) % 2 === 0) === isSupFoot;
      const landed = owns(kIndex) ? kIndex : kIndex - 1;
      const from = Math.max(landed, owns(0) ? 0 : -1);
      const a = kickerFootprint(plan, from).pos;
      const since = g - landed * plan.stride;
      if (landed >= plan.steps || since < stance || from + 2 > plan.steps + 1) {
        feetPos[k] = V(a.x, footY, a.z);
      } else {
        const b = kickerFootprint(plan, Math.min(landed + 2, plan.steps)).pos;
        const u = clamp((since - stance) / Math.max(1e-3, 2 * plan.stride - stance), 0, 1);
        const run = Math.min(1, runAmount);
        // Heel curls up first (knee folds), then the shin swings through.
        const lift = (0.05 + 0.09 * run) * Math.sin(u * Math.PI) + 0.17 * run * bump(u, 0, 0.55);
        const p = vlerp(a, b, smoother(u));
        feetPos[k] = V(p.x, footY + lift, p.z);
      }
    }
  }
  // Support foot plant and the kicking leg's swing.
  const toeRun = fwdDir.clone();
  let kickToe = toeRun.clone();
  let kickUp = V(0, 1, 0);
  let kickPole = kneeFwd.clone();
  let plantAir = 0;
  if (kickT > -0.32) {
    const plant = plan.plantFoot.clone().setY(footY);
    // The long last stride: the plant foot reaches out and lands beside the
    // ball just as the hips arrive over it.
    const plantBlend = smooth((kickT + 0.12) / 0.12);
    feetPos[supK] = vlerp(feetPos[supK], plant, plantBlend);
    const step = strikeFoot(dims, plan, tau, false, plant);
    if (kickT > 0) feetPos[supK] = step.pos;
    plantAir = kickT > 0 ? step.air : 0;
    const ballC = plan.ball.clone().setY(0.11);
    const dir = plan.shotDir.clone().setY(0).normalize();
    const side = V(dir.z, 0, -dir.x).multiplyScalar(footSide); // toward the support side
    const contactAnkle = ballC.clone()
      .add(dir.clone().multiplyScalar(-0.14))
      .add(side.clone().multiplyScalar(plan.shotType === "side-foot" ? -0.07 : -0.03))
      .add(V(0, 0.05, 0));
    // Until it lands again this leg swings from the hip (strike-motion.js);
    // the target only matters where the boot meets the ball.
    const tc = plan.contactTime - plan.plantTime;
    const down = strikeFoot(dims, plan, tau, true, contactAnkle).pos;
    feetPos[kickK] = kickT < -0.1 ? vlerp(feetPos[kickK], contactAnkle, smooth((kickT + 0.32) / 0.22)) : down;
    // Around contact the target itself travels at boot speed: the foot is led
    // through the ball, never parked on it.
    if (Math.abs(tau) < 0.06) feetPos[kickK] = contactAnkle.clone().addScaledVector(dir, tau * bootSpeed(plan)).add(V(0, 70 * tau * tau, 0));
    // Foot shape: drive = toe pointed down, side-foot = turned out, chip = scoop.
    if (kickT > -0.06 && kickT < tc + 0.35) {
      const w = bump(kickT, -0.1, tc + 0.35);
      if (plan.shotType === "side-foot") {
        kickToe = vlerp(toeRun, side.clone().multiplyScalar(-1).add(dir.clone().multiplyScalar(0.3)), w).normalize();
        kickUp = vlerp(V(0, 1, 0), V(0, 0.9, 0).add(side.clone().multiplyScalar(0.4)), w).normalize();
      } else if (plan.shotType === "chip") {
        kickToe = vlerp(toeRun, dir.clone().add(V(0, 0.4, 0)), w).normalize();
        kickUp = vlerp(V(0, 1, 0), dir.clone().multiplyScalar(-0.6).add(V(0, 0.8, 0)), w).normalize();
      } else {
        kickToe = vlerp(toeRun, dir.clone().add(V(0, -0.85, 0)), w).normalize();
        kickUp = vlerp(V(0, 1, 0), dir.clone().multiplyScalar(-1).add(V(0, 0.15, 0)), w).normalize();
      }
      kickPole = vlerp(kneeFwd, dir.clone().add(V(0, 0.5, 0)), w).normalize();
    }
  }
  const plantToeYaw = plan.plantYaw ?? shotYaw;
  for (const k of ["L", "R"]) {
    let toe = toeRun.clone();
    let upv = V(0, 1, 0);
    let pole = kneeFwd.clone().add(V(sideOf(k) * 0.15 * Math.cos(yaw), 0, 0));
    if (k === supK && kickT > -0.25) {
      const w = smooth((kickT + 0.25) / 0.2);
      toe = vlerp(toeRun, V(Math.sin(plantToeYaw), 0, Math.cos(plantToeYaw)), w).normalize();
      pole = vlerp(pole, toe.clone().add(V(0, 0.3, 0)), w);
      // Pulled off the turf behind the swing: the toes leave last.
      toe = toe.add(V(0, -0.7 * plantAir, 0)).normalize();
    }
    if (k === kickK && kickT > -0.32) {
      toe = kickToe;
      upv = kickUp;
      pole = kickPole;
    }
    // Running feet roll heel-to-toe.
    const roll = runT > 0 ? 1 - smooth((kickT + 0.4) / 0.14) : 0;
    if (roll > 0 && feetPos[k].y > footY + 0.01) {
      toe = toe.clone().add(V(0, -0.35 * roll * smooth((feetPos[k].y - footY) / 0.04), 0)).normalize();
    }
    spec["foot" + k] = foot(feetPos[k], pole, toe, upv);
  }

  // --- arms -----------------------------------------------------------------
  const shoulderH = dims.shoulderHeight * 0.97 + (pelvis.y - dims.pelvisHeight);
  const right = V(-fwdDir.z, 0, fwdDir.x); // character's right in world (facing +Z -> -X)
  const leftV = right.clone().multiplyScalar(-1);
  for (const k of ["L", "R"]) {
    const sideV = k === "L" ? leftV : right;
    const swingPhase = k === kickK ? stepPhase : stepPhase + Math.PI;
    const swing = Math.sin(swingPhase) * 0.32 * Math.min(1, runAmount) * (1 - kickBlend);
    let pos = pelvis.clone()
      .add(sideV.clone().multiplyScalar(0.27))
      .add(V(0, shoulderH - pelvis.y - 0.5 + 0.06 * Math.abs(swing), 0))
      .add(fwdDir.clone().multiplyScalar(0.06 + swing));
    if (runT <= 0) {
      pos = pelvis.clone().add(sideV.clone().multiplyScalar(0.24)).add(V(0, shoulderH - pelvis.y - 0.6, 0)).add(fwdDir.clone().multiplyScalar(0.02));
    }
    if (kickBlend > 0) {
      const balance = k === supK
        ? pelvis.clone().add(sideV.clone().multiplyScalar(0.72)).add(V(0, shoulderH - pelvis.y + 0.04, 0)).add(fwdDir.clone().multiplyScalar(0.1))
        : pelvis.clone().add(sideV.clone().multiplyScalar(0.3)).add(V(0, shoulderH - pelvis.y - 0.42, 0)).add(fwdDir.clone().multiplyScalar(-0.25 + 0.5 * smooth((kickT - 0.05) / 0.3)));
      pos = vlerp(pos, balance, kickBlend * (1 - smooth((kickT - 0.6) / 0.4)));
    }
    spec["hand" + k] = hand(pos, sideV.clone().add(V(0, -0.2, -0.6)), sideV.clone().multiplyScalar(-1), null);
  }

  // --- motion capture ---------------------------------------------------------
  // Standing / run-up: Quaternius Idle/Walk/Jog, phase-locked to footprints.
  // Strike: Anderson Rohr kick clip (side-foot / power / penalty) timed so its
  // key frame lands on contactTime. Legs stay on procedural IK footprints.
  const layers = [];
  const runIn = runT > 0 ? smooth(runT / 0.35) : 0;
  if (runIn < 1) layers.push({ clip: "Idle_Loop", phase: (t + plan.setTime * 0.37) / 2.5, weight: 1 - runIn });
  if (runT > 0) {
    const g = s + gaitLead;
    const kIndex = Math.floor(g / plan.stride);
    const u = clamp(g / plan.stride - kIndex, 0, 1);
    const landing = (plan.steps - kIndex) % 2 === 0 ? supK : kickK;
    const walk = clamp((2.3 - speed) / 0.9, 0, 1);
    const sprint = 0.75 * smooth((speed - 2.9) / 1.6);
    layers.push({ clip: "Jog_Fwd_Loop", phase: runPhase("Jog_Fwd_Loop", landing, u), weight: runIn * (1 - walk) * (1 - sprint) });
    layers.push({ clip: "Sprint_Loop", phase: runPhase("Sprint_Loop", landing, u), weight: runIn * (1 - walk) * sprint });
    layers.push({ clip: "Walk_Loop", phase: runPhase("Walk_Loop", landing, u), weight: runIn * walk });
  }
  // The strike itself is authored joint by joint (strike-motion.js). Captured
  // run and strike cross-fade into one layer, so the body never switches from
  // one to the other in a frame.
  // Out of the last step he stands like a person (idle capture), until a goal
  // or a save gives his arms something to do.
  const settle = smooth((tau - 1.0) / 0.45);
  const reacting = outcome?.time != null ? smooth((t - outcome.time - 0.25) / 0.45) * smooth((tau - 0.45) / 0.3) : 0;
  const runBase = runT > 0 ? 0.92 : 0.85;
  const layerWeight = lerp(runBase, 1, strikeIn);
  let pose = strikeIn < 1 ? blendMocap(layers, kickerMocap) : null;
  if (strikeIn > 0) {
    // Eyes on the ball until it is gone, then after it towards the goal.
    const eyes = V(pelvis.x, pelvis.y + dims.eyes, pelvis.z);
    const atBall = plan.ball.clone().setY(0.11).sub(eyes).normalize();
    const atGoal = V(plan.shotDir.x, 0.02, plan.shotDir.z).normalize();
    const struck = strikePose(dims, plan, tau, vlerp(atBall, atGoal, smooth((tau + 0.02) / 0.16)));
    struck.quats[0].premultiply(strikeTurn.setFromAxisAngle(UP, -yaw));
    if (!pose) pose = struck;
    else {
      for (let j = 0; j < pose.quats.length; j++) pose.quats[j].slerp(struck.quats[j], strikeIn);
      pose.bob = lerp(pose.bob, 0, strikeIn);
    }
    if (settle > 0) {
      const idle = blendMocap([{ clip: "Idle_Loop", phase: t / 2.5, weight: 1 }], kickerIdle);
      for (let j = 0; j < pose.quats.length; j++) pose.quats[j].slerp(idle.quats[j], settle);
    }
    if (reacting > 0) spec.fists = kickerReaction(pose, outcome.result, plan.cheer, t - outcome.time - 0.25, reacting, spec, dims);
  }
  if (pose && layerWeight > 1e-3) {
    // The kicking leg belongs to the swing from toe-off until it lands again,
    // and is drawn onto the ball at contact.
    const legFree = smooth((tau + 0.44) / 0.16) * (1 - smooth((tau - 0.42) / 0.15));
    if (legFree > 1e-3) {
      const on = 1 - smooth(Math.abs(tau) / 0.05);
      spec["foot" + kickK].pin = on;
      spec["foot" + kickK].aim = on * 0.85;
    }
    spec.overlay = {
      pose,
      weight: layerWeight,
      yaw,
      lean: bodyLean * (1 - strikeIn),
      clip: null,
      source: strikeIn > 0.5 ? "kick" : "run",
      freeLegs: { L: kickK === "L" ? legFree : 0, R: kickK === "R" ? legFree : 0 },
      post: {
        chest: { z: -shoulderRoll * 0.75 * (1 - strikeIn), x: (-0.08 * checking + 0.1 * frozen) * (1 - strikeIn) },
        head: { x: Math.max(0, headPitch) * 0.6 * (1 - strikeIn), y: headYaw * (1 - strikeIn) },
      },
    };
  }

  spec.plantDrop = true;
  return spec;
}
const kickerMocap = createMocapPose();
const kickerIdle = createMocapPose();
const strikeTurn = new Quaternion();
const UP = new Vector3(0, 1, 0);

export function poseKeeperSave(dims, plan, t, outcome = null) {
  return keeperDive(dims, plan, t, outcome);
}

function kickerFootprintIndexForStart(plan, k) {
  const supK = plan.footSide > 0 ? "L" : "R";
  const supportOwnsZero = plan.steps % 2 === 0;
  const ownsZero = (k === supK) === supportOwnsZero;
  return ownsZero ? 0 : -1;
}
