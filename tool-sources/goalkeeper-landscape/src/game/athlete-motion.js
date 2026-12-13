import { Quaternion, Vector3 } from "three";
import { frameQuaternion } from "../three/athlete-rig.js";
import {
  blendMocap,
  createMocapPose,
  mirrorMocapPose,
  runPhase,
  sampleMocapTime,
  SOCCER_CLIP_MAP,
  MOCAP_CLIPS,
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

// Interpolation through keyframes [[time, value(Vector3|number)], ...] with
// continuous velocity (Catmull-Rom tangents), so a motion flows through its
// key poses instead of stopping at each one. Holds (equal neighbouring keys)
// and the first/last key keep a zero tangent.
const keyDist = (a, b) => (typeof a === "number" ? Math.abs(a - b) : a.distanceTo(b));
function keyTangent(keys, i) {
  if (i <= 0 || i >= keys.length - 1) return null;
  const [tp, p] = keys[i - 1];
  const [, c] = keys[i];
  const [tn, n] = keys[i + 1];
  if (keyDist(p, c) < 1e-4 || keyDist(c, n) < 1e-4) return null;
  const dt = Math.max(1e-6, tn - tp);
  return typeof c === "number" ? (n - p) / dt : n.clone().sub(p).multiplyScalar(1 / dt);
}
function hermite(a, b, ma, mb, h, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  if (typeof a === "number") return h00 * a + h10 * h * (ma ?? 0) + h01 * b + h11 * h * (mb ?? 0);
  const out = a.clone().multiplyScalar(h00).addScaledVector(b, h01);
  if (ma) out.addScaledVector(ma, h10 * h);
  if (mb) out.addScaledVector(mb, h11 * h);
  return out;
}
function track(keys, t) {
  if (t <= keys[0][0]) return clone(keys[0][1]);
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, a] = keys[i];
    const [t1, b] = keys[i + 1];
    if (t <= t1) {
      const h = Math.max(1e-6, t1 - t0);
      const u = clamp((t - t0) / h, 0, 1);
      return hermite(a, b, keyTangent(keys, i), keyTangent(keys, i + 1), h, u);
    }
  }
  return clone(keys[keys.length - 1][1]);
}
function clone(v) {
  return typeof v === "number" ? v : v.clone();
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
  const wide = 0.27 + (extra.splitWiden || 0);
  for (const [k, side] of [["L", -1], ["R", 1]]) {
    // Keeper faces -Z: his left is world -X.
    const lift = extra.handsHigh ? 0.25 : 0;
    // Set position: hands open, out wide and in front of the hips, palms to the ball.
    const ready = V(px + side * (0.43 + 0.02 * Math.sin(t * 2.1 + side)), 1.04 * dims.scale + lift + bounce * 0.5, z0 - 0.34);
    const spread = V(px + side * (0.82 + 0.05 * Math.sin(t * 3.2)), 1.42 * dims.scale + 0.06 * Math.sin(t * 3.2 + side), z0 - 0.12);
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

// Where the keeper's body goes to put both hands on a target point.
export function reachPosture(dims, x0, z0, tx, ty, travelLimit = null) {
  const reachArm = dims.upperArm + dims.forearm + dims.hand * 0.6;
  const L = reachArm + dims.torso * 0.92;
  const dx = tx - x0;
  const side = dx === 0 ? 1 : Math.sign(dx);
  const lateral = Math.abs(dx);
  const pelvisY = clamp(0.32 + 0.5 * (ty - 0.12), 0.3, dims.pelvisHeight * 1.38);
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

// A dive plan: {x0, z0, side, tx, ty, t0 (start), kind}
export function planKeeperDive(dims, x0, z0, target, startTime, options = {}) {
  const dx = target.x - x0;
  const lateral = Math.abs(dx);
  const side = dx === 0 ? (options.side || 1) : Math.sign(dx);
  let kind = "dive";
  if (lateral < 0.72 * dims.scale) kind = target.y > 1.72 ? "jump" : target.y < 0.55 ? "smother" : "block";
  else if (target.y < 0.45) kind = "low-dive";
  else if (target.y > 1.55) kind = "high-dive";
  let reachT = kind === "low-dive" ? 0.34 : kind === "high-dive" ? 0.44 : kind === "dive" ? 0.4 : kind === "jump" ? 0.36 : 0.28;
  let landT = kind === "low-dive" ? 0.62 : kind === "high-dive" ? 0.92 : kind === "dive" ? 0.78 : kind === "jump" ? 0.82 : 0.5;
  // A keeper who has read the kick times the stretch to meet the ball.
  if (Number.isFinite(options.arrival)) {
    const timed = clamp(options.arrival + 0.015, options.minReach ?? reachT * 0.78, 0.82);
    landT += timed - reachT;
    reachT = timed;
  }
  return {
    x0,
    z0,
    side,
    tx: target.x,
    ty: clamp(target.y, 0.08, 2.9),
    t0: startTime,
    kind,
    reachT,
    landT,
    maxTravel: options.maxTravel ?? null,
  };
}

export function keeperDive(dims, plan, t, outcome = null) {
  const { x0, z0, side: s } = plan;
  const a = t - plan.t0;
  const ready = keeperReady(dims, x0, z0, plan.t0, { splitDrop: 0.03 });
  if (a <= 0) return keeperReady(dims, x0, z0, t);
  if (plan.kind === "block" || plan.kind === "jump" || plan.kind === "smother") {
    return keeperCentral(dims, plan, a, ready, outcome);
  }
  const ankle = dims.ankleHeight;
  const ext = reachPosture(dims, x0, z0, plan.tx, plan.ty, plan.maxTravel);
  // Load and take-off scale with the dive's duration (0.10 s / 0.21 s for a 0.4 s dive).
  const T1 = plan.reachT * 0.25; // load
  const T2 = plan.reachT * 0.52; // take-off
  const T3 = plan.reachT; // full extension
  const T4 = plan.landT; // landing
  const T5 = T4 + 0.22; // settle

  const p0 = ready.pelvis.pos.clone();
  const pLoad = V(x0 + s * 0.1, p0.y - 0.09, z0 + 0.02);
  const pTake = V(x0 + s * 0.32, p0.y - 0.02 + (plan.kind === "high-dive" ? 0.12 : 0), z0 - 0.02);
  const pExt = ext.pelvis.clone();
  const landX = pExt.x + s * (plan.kind === "low-dive" ? 0.15 : 0.32);
  const pLand = V(landX, 0.16 * dims.scale, z0 - 0.08);
  const pSettle = V(landX + s * 0.05, 0.15 * dims.scale, z0 - 0.1);
  const pelvis = track([[0, p0], [T1, pLoad], [T2, pTake], [T3, pExt], [T4, pLand], [T5, pSettle]], a);

  const upReady = V(0, Math.cos(0.24), -Math.sin(0.24));
  const upLoad = V(s * 0.25, 0.95, -0.2).normalize();
  const upExt = ext.up.clone();
  const upLand = V(s * 0.96, 0.18, -0.12).normalize();
  const up = track([[0, upReady], [T1, upLoad], [T2, vlerp(upLoad, upExt, 0.6)], [T3, upExt], [T4, upLand], [T5, upLand]], a).normalize();
  const fwd = V(0, -0.05, -1);
  const spec = makeSpec(pelvis, up, fwd);
  spec.chest.x = lerp(0.14, -0.05, smooth(a / T3));
  spec.chest.z = -s * 0.12 * smooth(a / T3);
  spec.spine.z = -s * 0.08 * smooth(a / T3);
  spec.neck.x = -0.12;
  spec.head.y = 0;
  spec.head.z = -s * 0.15 * smooth(a / T3);

  // Hands: from the set position to the target, then down onto the turf.
  const handTarget = V(plan.tx, plan.ty, z0 - 0.42);
  const reach = reachPosture(dims, x0, z0, plan.tx, plan.ty, plan.maxTravel);
  // When the target is out of range the hands stop at full stretch.
  const armSpan = dims.upperArm + dims.forearm + dims.hand * 0.6 + dims.torso * 0.92;
  const reachable = V(reach.pelvis.x, reach.pelvis.y, 0).add(reach.up.clone().multiplyScalar(armSpan));
  const handCentre = V(
    s > 0 ? Math.min(handTarget.x, reachable.x) : Math.max(handTarget.x, reachable.x),
    Math.min(handTarget.y, Math.max(reachable.y, 0.12)),
    handTarget.z,
  );
  const landHands = V(handCentre.x + s * 0.12, 0.2 * dims.scale, z0 - 0.3);
  const perp = V(-up.y, up.x, 0).normalize(); // across the body line
  // Hands lead the dive: at push-off they are already reaching along the line
  // of flight, at full stretch the arms are straight from the shoulders.
  const armLong = dims.upperArm + dims.forearm + dims.hand * 0.55;
  const shoulderLine = dims.torso * 0.92;
  const upTake = vlerp(upLoad, upExt, 0.6).normalize();
  const leadHands = pTake.clone().add(upTake.clone().multiplyScalar(shoulderLine + armLong * 0.82)).setZ(z0 - 0.3);
  for (const [k, sideK] of [["L", -1], ["R", 1]]) {
    const startHand = ready["hand" + k].pos.clone();
    // Top hand (away from turf) reaches a touch further for high balls.
    const top = sideK * s * -1 > 0 ? 1 : -1;
    const spread = perp.clone().multiplyScalar(0.11 * sideK * (s > 0 ? -1 : 1));
    // The body is placed so the ball sits at the end of straight arms.
    const extHand = handCentre.clone().add(spread).add(V(0, plan.ty > 1.4 && top > 0 ? 0.04 : 0, 0));
    const landHand = landHands.clone().add(V(-sideK * 0.0 + spread.x * 0.6, spread.y * 0.4, 0.06 * sideK));
    const pos = track([
      [0, startHand],
      [T1, startHand.clone().add(V(s * 0.12, -0.08, 0))],
      [T2, leadHands.clone().add(spread)],
      [T3 * 0.94, extHand],
      [T3 + 0.08, extHand],
      [T4, landHand],
      [T5, landHand],
    ], a);
    // Past the stretch the hands travel with the flying body (arms stay long)
    // until they reach for the turf.
    const carry = smooth((a - T3 * 0.94) / 0.05) * (1 - smooth((a - (T4 - 0.12)) / 0.12));
    pos.addScaledVector(pelvis.clone().sub(pExt), carry);
    const palm = a < T3 + 0.1 ? V(s * 0.15, 0.05, -1) : V(0, -0.6, -0.5);
    spec["hand" + k] = hand(pos, V(-s * 0.2, -0.8, 0.6), palm, up.clone().add(V(0, 0, -0.25)));
  }

  // Legs: power step, push-off, trail through the air, land behind.
  const leadK = s > 0 ? "R" : "L";
  const trailK = s > 0 ? "L" : "R";
  const legDir = up.clone().negate();
  const kneePole = V(0, 0.3, -1);
  const leadReady = ready["foot" + leadK].pos.clone();
  const trailReady = ready["foot" + trailK].pos.clone();
  const leadStep = V(x0 + s * 0.52, ankle, z0 - 0.05);
  const pushPlant = trailReady.clone();
  // In flight the body is one long line: trail leg straight, lead leg just
  // bent and a little ahead (scissor), so the dive reads fully stretched.
  const legLong = dims.thigh + dims.shin;
  const airLead = pExt.clone().add(legDir.clone().multiplyScalar(legLong * 0.86)).add(V(0, 0.03, -0.12));
  const airTrail = pExt.clone().add(legDir.clone().multiplyScalar(legLong * 0.98)).add(V(0, -0.02, 0.08));
  const landLead = V(pLand.x - s * 0.62, 0.14, z0 - 0.32);
  const landTrail = V(pLand.x - s * 0.95, 0.11, z0 + 0.05);
  const leadPos = track([[0, leadReady], [T1, leadStep], [T2, leadStep], [T3, airLead], [T4, landLead], [T5, landLead]], a);
  const trailPos = track([[0, trailReady], [T2, pushPlant], [T2 + 0.08, pushPlant.clone().add(V(s * 0.08, 0.06, 0))], [T3, airTrail], [T4, landTrail], [T5, landTrail]], a);
  const airborne = smooth((a - T2) / 0.12) * (1 - smooth((a - T4) / 0.1));
  const toeAir = legDir.clone().add(V(0, 0, -0.4)).negate();
  spec["foot" + leadK] = foot(leadPos, kneePole.clone().add(V(s * 0.2, 0, 0)), vlerp(V(s * 0.3, 0, -1), V(s * 0.5, 0.2, -0.8), airborne), vlerp(V(0, 1, 0), up, airborne * 0.7));
  spec["foot" + trailK] = foot(trailPos, kneePole.clone().add(V(-s * 0.2, 0, 0)), vlerp(V(-s * 0.2, 0, -1), toeAir, airborne), vlerp(V(0, 1, 0), up, airborne * 0.6));
  applyKeeperReaction(dims, spec, plan, a, outcome, pSettle, s);
  return spec;
}

function keeperCentral(dims, plan, a, ready, outcome) {
  const { x0, z0 } = plan;
  const ankle = dims.ankleHeight;
  const p0 = ready.pelvis.pos.clone();
  const tx = plan.tx;
  const ty = plan.ty;
  let pelvisPeak;
  let up = V(0, 1, -0.12).normalize();
  if (plan.kind === "jump") {
    pelvisPeak = V(lerp(x0, tx, 0.6), clamp(ty - dims.torso - 0.55, p0.y, dims.pelvisHeight + 0.5), z0 - 0.02);
  } else if (plan.kind === "smother") {
    pelvisPeak = V(lerp(x0, tx, 0.7), dims.pelvisHeight * 0.42, z0 - 0.15);
    up = V((tx - x0) * 0.3, 0.75, -0.65).normalize();
  } else {
    pelvisPeak = V(lerp(x0, tx, 0.5), clamp(dims.pelvisHeight * 0.8 - (1.2 - ty) * 0.2, 0.55, dims.pelvisHeight), z0 - 0.02);
    up = V((tx - x0) * 0.4, 1, -0.18).normalize();
  }
  const T = plan.reachT;
  const land = plan.landT;
  const pelvis = plan.kind === "jump"
    ? track([[0, p0], [0.1, p0.clone().add(V(0, -0.1, 0))], [T, pelvisPeak], [land, p0.clone().add(V(0, -0.06, 0))], [land + 0.2, p0]], a)
    : track([[0, p0], [T, pelvisPeak], [land + 0.3, pelvisPeak]], a);
  const upNow = track([[0, V(0, Math.cos(0.24), -Math.sin(0.24))], [T, up]], a).normalize();
  const spec = makeSpec(pelvis, upNow, V(0, 0, -1));
  spec.chest.x = plan.kind === "smother" ? 0.35 : 0.05;
  spec.neck.x = -0.12;
  const target = V(tx, ty, z0 - 0.42);
  for (const [k, sideK] of [["L", -1], ["R", 1]]) {
    const start = ready["hand" + k].pos.clone();
    const end = target.clone().add(V(sideK * 0.1, plan.kind === "smother" ? 0.02 : 0, 0));
    const pos = track([[0, start], [T * 0.85, end], [land + 0.4, end.clone().add(V(-sideK * 0.04, plan.kind === "jump" ? -0.3 : 0, 0.18))]], a);
    spec["hand" + k] = hand(pos, V(sideK, -0.6, 0.7), V(sideK * 0.2, 0.1, -1), V(sideK * 0.1, 1, -0.2));
    const footBase = ready["foot" + k].pos.clone();
    const footPos = plan.kind === "jump"
      ? track([[0, footBase], [0.12, footBase], [T, footBase.clone().add(V((tx - x0) * 0.4, 0.32, 0.05))], [land, footBase.clone().add(V((tx - x0) * 0.4, 0, 0))]], a)
      : plan.kind === "smother"
        ? track([[0, footBase], [T, V(footBase.x * 0.9 + (tx - x0) * 0.4, ankle, z0 + 0.25)]], a)
        : track([[0, footBase], [T, footBase.clone().add(V((tx - x0) * 0.35, 0, 0))]], a);
    spec["foot" + k] = foot(footPos, V(sideK * 0.4, 0, -1), V(sideK * 0.2, 0, -1));
  }
  applyKeeperReaction(dims, spec, plan, a, outcome, null, Math.sign(tx - x0) || 1);
  return spec;
}

// After the action: get up and celebrate a save, or sink after a goal.
function applyKeeperReaction(dims, spec, plan, a, outcome, settledPelvis, s) {
  if (!outcome || outcome.time == null) return;
  const since = plan.t0 + a - outcome.time;
  const start = Math.max(plan.landT + 0.35, (outcome.time - plan.t0) + 0.45);
  const r = a - start;
  if (r <= 0) return;
  const lying = plan.kind.endsWith("dive") || plan.kind === "dive";
  const x = spec.pelvis.pos.x;
  const z = plan.z0;
  const ankle = dims.ankleHeight;
  if (outcome.result === "save") {
    // Roll up -> stand -> fist pump.
    const k = smoother(r / 0.9);
    const standPelvis = V(x - s * 0.15, dims.pelvisHeight * 0.96, z + 0.1);
    const kneelPelvis = V(x - s * 0.1, dims.pelvisHeight * 0.55, z);
    const pelvis = lying
      ? (k < 0.5 ? vlerp(spec.pelvis.pos, kneelPelvis, smooth(k * 2)) : vlerp(kneelPelvis, standPelvis, smooth(k * 2 - 1)))
      : vlerp(spec.pelvis.pos, standPelvis, k);
    const up = vlerp(V(0, 1, 0).applyQuaternion(spec.pelvis.quat), V(0, 1, 0.05), k).normalize();
    // Celebrating keeper turns to face the crowd behind the goal.
    const turn = smooth((r - 0.9) / 0.6) * 0.0;
    spec.pelvis.pos = pelvis;
    spec.pelvis.quat = frameQuaternion(up, V(Math.sin(turn) * s, 0, -Math.cos(turn)), new Quaternion());
    spec.chest.x = lerp(spec.chest.x, -0.12, k);
    spec.chest.z = 0;
    spec.spine.z = 0;
    spec.head.z = 0;
    spec.neck.x = lerp(spec.neck.x, -0.25, k);
    const pump = Math.max(0, Math.sin((r - 0.9) * 9)) * smooth((r - 0.9) / 0.2);
    for (const [kk, sideK] of [["L", -1], ["R", 1]]) {
      const raise = sideK === s ? 1 : 0.0;
      const celebrate = raise
        ? V(x + sideK * 0.42, 2.05 * dims.scale + pump * 0.12, z - 0.1)
        : V(x + sideK * 0.3, 1.25 * dims.scale, z - 0.28);
      const pos = vlerp(spec["hand" + kk].pos, celebrate, smooth((r - 0.6) / 0.5));
      spec["hand" + kk] = hand(pos, V(sideK, -0.4, 0.5), V(0, 0.2, -1), raise ? V(0, 1, 0) : V(sideK * -0.6, 0.4, -0.6));
      const f = V(x - s * 0.15 + sideK * 0.22, ankle, z + 0.12 + (sideK === s ? -0.08 : 0.08));
      spec["foot" + kk] = foot(vlerp(spec["foot" + kk].pos, f, k), V(sideK * 0.2, 0, -1), V(sideK * 0.15, 0, -1));
    }
  } else if (outcome.result === "goal") {
    // Stay down, then sit up with the head dropped.
    const k = smoother((r - 0.2) / 1.1);
    if (k <= 0) return;
    if (lying) {
      const sitPelvis = V(x - s * 0.05, 0.13 * dims.scale, z);
      spec.pelvis.pos = vlerp(spec.pelvis.pos, sitPelvis, k);
      const up = vlerp(V(0, 1, 0).applyQuaternion(spec.pelvis.quat), V(0, 0.92, 0.35).normalize(), k).normalize();
      spec.pelvis.quat = frameQuaternion(up, V(0, -0.2, -1), new Quaternion());
      spec.chest.x = lerp(spec.chest.x, 0.42, k);
      spec.chest.z = lerp(spec.chest.z, 0, k);
      spec.spine.z = lerp(spec.spine.z, 0, k);
      spec.neck.x = lerp(spec.neck.x, 0.45, k);
      spec.head.z = 0;
      for (const [kk, sideK] of [["L", -1], ["R", 1]]) {
        const knee = V(x + sideK * 0.2, 0.42 * dims.scale, z - 0.42);
        spec["hand" + kk] = hand(vlerp(spec["hand" + kk].pos, knee, k), V(sideK, 0, 0.6), V(-sideK, 0, 0), V(0, -0.4, -1));
        const f = V(x + sideK * 0.24, ankle, z - 0.62);
        spec["foot" + kk] = foot(vlerp(spec["foot" + kk].pos, f, k), V(sideK * 0.4, 0.6, -0.6), V(sideK * 0.1, 0.2, -1));
      }
    } else {
      // Standing keeper: hands on hips, head down, looking back at the net.
      const up = V(0, 1, 0.08).normalize();
      spec.pelvis.pos = vlerp(spec.pelvis.pos, V(x, dims.pelvisHeight * 0.97, z + 0.08), k);
      spec.pelvis.quat = frameQuaternion(up, V(Math.sin(0.5 * k) * s, 0, -Math.cos(0.5 * k)), new Quaternion());
      spec.chest.x = lerp(spec.chest.x, 0.1, k);
      spec.neck.x = lerp(spec.neck.x, 0.35, k);
      for (const [kk, sideK] of [["L", -1], ["R", 1]]) {
        const hip = V(x + sideK * 0.22, dims.pelvisHeight * 1.04, z + 0.05);
        spec["hand" + kk] = hand(vlerp(spec["hand" + kk].pos, hip, k), V(sideK, 0.2, 0.6), V(-sideK, 0, 0), V(0, -1, 0.2));
        const f = V(x + sideK * 0.16, ankle, z + 0.08);
        spec["foot" + kk] = foot(vlerp(spec["foot" + kk].pos, f, k), V(sideK * 0.2, 0, -1), V(sideK * 0.15, 0, -1));
      }
    }
  }
  void since;
}

// ---------------------------------------------------------------------------
// Glove-driven keeper (replays of the user's own saves)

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
  for (const f of frames) {
    if (f.t >= contact && f.ball && f.ball.z >= z0 - 0.42 - 0.15) {
      arrival = f.t;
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
  // If the gloves touched the ball, the hands must be exactly on that touch.
  if (options.touch) {
    arrival = options.touch.t;
    final = { x: options.touch.point.x, y: options.touch.point.y, z: options.touch.point.z };
  }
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

  // Pre-movement: a rate-limited, low-passed shuffle along the line with
  // stepping feet, hands staying in the set position.
  let stance = frames[0].glove.x;
  let smoothY = frames[0].glove.y;
  const wide = 0.33;
  const feet = { L: { x: stance - wide, lift: 0, from: stance - wide, to: stance - wide, t0: -1 }, R: { x: stance + wide, lift: 0, from: stance + wide, to: stance + wide, t0: -1 } };
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const dt = i ? Math.max(0, f.t - frames[i - 1].t) : 0;
    if (f.t < commit) {
      const goal = clamp(f.glove.x * 0.85, -1.35, 1.35);
      const step = 2.0 * dt;
      stance += clamp(goal - stance, -step, step);
      smoothY += (f.glove.y - smoothY) * (1 - Math.exp(-4 * dt));
    }
    for (const [k, side] of [["L", -1], ["R", 1]]) {
      const ft = feet[k];
      const target = stance + side * wide;
      if (ft.t0 < 0 && Math.abs(target - ft.x) > 0.16) {
        ft.from = ft.x;
        ft.to = target;
        ft.t0 = f.t;
      }
      if (ft.t0 >= 0) {
        const u = clamp((f.t - ft.t0) / 0.17, 0, 1);
        ft.x = lerp(ft.from, ft.to, smooth(u));
        ft.lift = 0.07 * Math.sin(u * Math.PI);
        if (u >= 1) ft.t0 = -1;
      } else ft.lift = 0;
    }
    out.push({ t: f.t, stance, y: smoothY, footL: feet.L.x, footR: feet.R.x, liftL: feet.L.lift, liftR: feet.R.lift, gloveX: f.glove.x });
  }
  const x0 = out.reduce((best, f) => (f.t <= commit ? f.stance : best), out[0].stance);
  const plan = planKeeperDive(dims, x0, z0, { x: final.x, y: final.y }, commit, {
    arrival: arrival - commit,
    minReach: 0.18,
    // The replay must show the save the gloves actually made.
    maxTravel: Math.max(1.62 * dims.scale, Math.abs(final.x - x0) - 0.9),
    side: Math.sign(final.x - x0) || 1,
  });
  return { frames: out, dive: plan, commit, arrival, z0, options };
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
  const f = sampleBaked(baked.frames, t);
  const z0 = baked.z0;
  const crouch = clamp((0.95 - f.y) / 0.7, 0, 1) * 0.6;
  const spec = keeperReady(dims, f.stance, z0, t, { crouch });
  // Lean toward where the player is hovering, without reaching for it.
  const lean = clamp((f.gloveX - f.stance) * 0.12, -0.12, 0.12);
  spec.chest.z = -lean;
  spec.pelvis.pos.x += lean * 0.25;
  for (const [k, side] of [["L", -1], ["R", 1]]) {
    const foot = spec["foot" + k];
    foot.pos.x = side < 0 ? f.footL : f.footR;
    foot.pos.y += side < 0 ? f.liftL : f.liftR;
    spec["hand" + k].pos.y += clamp((f.y - 1.1) * 0.25, -0.15, 0.2);
  }
  return spec;
}

export function poseGloveKeeper(dims, baked, t) {
  if (!baked.frames.length) return keeperReady(dims, 0, baked.z0, t);
  const { outcomeTime, outcome } = baked.options;
  const result = outcome ? { result: outcome, time: outcomeTime } : null;
  if (!baked.dive || t < baked.dive.t0 - 0.08) return preMovePose(dims, baked, t);
  const dive = poseKeeperSave(dims, baked.dive, t, result);
  // Hand over from the set position into the dive over a few frames.
  const k = smooth((t - (baked.dive.t0 - 0.08)) / 0.12);
  if (k >= 1) return dive;
  const blended = blendSpecs(preMovePose(dims, baked, t), dive, k);
  if (dive.overlay) blended.overlay = { ...dive.overlay, weight: dive.overlay.weight * k };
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
  const dt = 1 / 120;
  let guard = 0;
  while (s < D && guard++ < 2400) {
    const x = s / D;
    let v = plan.runSpeed * smooth(0.25 + x * 3.2);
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
  const endPelvis = plantFoot.clone().add(V(-leftX * 0.06, 0, -0.18)).add(dirRun.clone().multiplyScalar(-0.08));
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
  plan.contactTime = plan.plantTime + (input.shotType === "chip" ? 0.22 : 0.17);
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
  } else if (progress > 0.55) headPitch = lerp(-0.05, 0.38, smooth((progress - 0.55) / 0.3));

  const kickT = t - plan.plantTime;
  // --- pelvis --------------------------------------------------------------
  const pelvisLag = runT > 0 ? Math.max(0, s - 0.32 * plan.stride) : 0;
  const pathPos = plan.start.clone().add(plan.dirRun.clone().multiplyScalar(Math.min(pelvisLag + 0.32 * plan.stride * smooth(runT / 0.3), D)));
  const gaitLead = runT > 0 ? 0.3 * plan.stride * smooth(runT / 0.3) : 0;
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
  let kickBlend = 0;
  if (kickT > -0.18) {
    kickBlend = smooth((kickT + 0.18) / 0.2);
    const endPelvis = plan.endPelvis.clone();
    // Through the strike the hips drive over the plant foot.
    const through = smooth((kickT - 0.05) / 0.45);
    endPelvis.add(plan.shotDir.clone().multiplyScalar(0.38 * through));
    endPelvis.y = dims.pelvisHeight * (0.9 - 0.04 * bump(kickT, -0.05, 0.3)) + 0.04 * through;
    pelvis.lerp(endPelvis, kickBlend);
    yaw = lerp(yaw, hipYaw, kickBlend * smooth((kickT + 0.05) / 0.25));
    lean = lerp(lean, plan.lean ?? 0.0, kickBlend);
    roll = footSide * 0.32 * bump(kickT, -0.15, 0.55);
  }
  // --- after the strike: steps forward and reaction --------------------------
  let reactionPhase = 0;
  if (kickT > 0.55) {
    const after = kickT - 0.55;
    const walk = Math.min(after, 1.2);
    const forward = plan.shotDir.clone().setY(0).normalize();
    pelvis.add(forward.clone().multiplyScalar(0.9 * smooth(walk / 1.2)));
    pelvis.y = lerp(pelvis.y, dims.pelvisHeight * 0.98, smooth(after / 0.4));
    lean = lerp(lean, 0.02, smooth(after / 0.4));
    roll = lerp(roll, 0, smooth(after / 0.3));
    reactionPhase = after;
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
  if (kickT > -0.32) {
    const plant = plan.plantFoot.clone().setY(footY);
    // The long last stride: the plant foot reaches out and lands beside the
    // ball just as the hips arrive over it.
    const plantBlend = smoother((kickT + 0.3) / 0.3);
    feetPos[supK] = vlerp(feetPos[supK], plant, plantBlend);
    feetPos[supK].y += 0.07 * bump(kickT, -0.3, 0.0);
    const ballC = plan.ball.clone().setY(0.11);
    const dir = plan.shotDir.clone().setY(0).normalize();
    const side = V(dir.z, 0, -dir.x).multiplyScalar(footSide); // toward the support side
    const contactAnkle = ballC.clone()
      .add(dir.clone().multiplyScalar(-0.14))
      .add(side.clone().multiplyScalar(plan.shotType === "side-foot" ? -0.07 : -0.03))
      .add(V(0, 0.05, 0));
    const power = plan.power ?? 0.7;
    const backswing = ballC.clone()
      .add(plan.dirRun.clone().multiplyScalar(-(0.5 + 0.18 * power)))
      .add(V(0, 0.42 + 0.26 * power, 0))
      .add(side.clone().multiplyScalar(-0.12));
    const follow = ballC.clone().add(dir.clone().multiplyScalar(0.75)).add(V(0, 0.35 + 0.45 * (plan.power ?? 0.7) + (plan.shotType === "chip" ? 0.25 : 0), 0));
    const settle = ballC.clone().add(dir.clone().multiplyScalar(0.48)).add(side.clone().multiplyScalar(-0.05)).setY(footY);
    const tc = plan.contactTime - plan.plantTime;
    const swing = track([
      [-0.32, feetPos[kickK].clone()],
      [0.0, backswing],
      [tc, contactAnkle],
      [tc + 0.2, follow],
      [tc + 0.5, settle],
    ], kickT);
    feetPos[kickK] = swing;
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
  // Steps after the follow-through: four alternating steps that carry the
  // feet along with the hips (plant foot first) and finish square under them.
  if (reactionPhase > 0) {
    const forward = plan.shotDir.clone().setY(0).normalize();
    const leftOfForward = V(forward.z, 0, -forward.x);
    const pelvisEnd = plan.endPelvis.clone()
      .add(V(plan.shotDir.x, 0, plan.shotDir.z).multiplyScalar(0.38))
      .add(forward.clone().multiplyScalar(0.9));
    const STEP = 0.32;
    const n = Math.floor(reactionPhase / STEP);
    const u = (reactionPhase % STEP) / STEP;
    for (const k of ["L", "R"]) {
      const first = k === supK ? 0 : 1;
      let progress = 0;
      let lift = 0;
      for (const m of [first, first + 2]) {
        if (m < n) progress += 0.5;
        else if (m === n) {
          progress += 0.5 * smoother(u);
          lift = 0.07 * Math.sin(u * Math.PI);
        }
      }
      const final = pelvisEnd.clone().add(leftOfForward.clone().multiplyScalar(sideOf(k) * 0.13)).setY(footY);
      feetPos[k] = vlerp(feetPos[k], final, progress).add(V(0, lift, 0));
    }
  }

  const plantToeYaw = plan.plantYaw ?? shotYaw;
  for (const k of ["L", "R"]) {
    let toe = toeRun.clone();
    let upv = V(0, 1, 0);
    let pole = kneeFwd.clone().add(V(sideOf(k) * 0.15 * Math.cos(yaw), 0, 0));
    if (k === supK && kickT > -0.25) {
      toe = vlerp(toeRun, V(Math.sin(plantToeYaw), 0, Math.cos(plantToeYaw)), smooth((kickT + 0.25) / 0.2)).normalize();
      pole = toe.clone().add(V(0, 0.3, 0));
    }
    if (k === kickK && kickT > -0.32) {
      toe = kickToe;
      upv = kickUp;
      pole = kickPole;
    }
    // Running feet roll heel-to-toe.
    if (runT > 0 && kickT < -0.3 && feetPos[k].y > footY + 0.01) {
      toe = toe.clone().add(V(0, -0.35, 0)).normalize();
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
    layers.push({ clip: "Jog_Fwd_Loop", phase: runPhase("Jog_Fwd_Loop", landing, u), weight: runIn * (1 - walk) });
    layers.push({ clip: "Walk_Loop", phase: runPhase("Walk_Loop", landing, u), weight: runIn * walk });
  }
  const toStrike = 1 - smooth((kickT + 0.42) / 0.3);
  const runMocapWeight = (runT > 0 ? 0.92 : 0.85) * toStrike;
  const kickClipName = kickClipForShot(plan.shotType, plan.power ?? 0.7);
  const kickClip = MOCAP_CLIPS[kickClipName];
  const strikeIn = smooth((kickT + 0.38) / 0.28);
  const strikeOut = 1 - smooth((kickT - (plan.contactTime - plan.plantTime) - 0.55) / 0.4);
  const strikeWeight = strikeIn * strikeOut;
  if (strikeWeight > 0.05 && kickClip) {
    const clipTime = kickClip.keyTime + (t - plan.contactTime);
    sampleMocapTime(kickClipName, clipTime, kickerMocap);
    const pose = footSide < 0 ? mirrorMocapPose(kickerMocap, kickerMocapMirror) : kickerMocap;
    // Kick leg is free for mocap through the swing / follow-through; support
    // foot (and the kick foot once it settles back on the ground) stay on IK.
    const kickAirborne = kickT < (plan.contactTime - plan.plantTime) + 0.48;
    spec.overlay = {
      pose,
      weight: Math.min(0.95, 0.9 * strikeWeight),
      yaw,
      lean: bodyLean,
      clip: kickClipName,
      source: "kick",
      // Strike clip owns the arms during contact so the torso mocap cannot
      // drag an IK arm through the shirt shell (TASK-08 motion setup).
      freeArms: strikeWeight > 0.55,
      freeLegs: { L: kickK === "L" && kickAirborne, R: kickK === "R" && kickAirborne },
      post: {
        chest: { z: -shoulderRoll * 0.35, x: (plan.shotType === "chip" ? -0.06 : 0.04) * strikeWeight },
        head: { x: Math.max(0, headPitch) * 0.4, y: headYaw * (1 - strikeWeight) },
      },
    };
  } else if (runMocapWeight > 1e-3) {
    const pose = blendMocap(layers, kickerMocap);
    if (pose) {
      spec.overlay = {
        pose,
        weight: runMocapWeight,
        yaw,
        lean: bodyLean,
        source: "run",
        post: {
          chest: { z: -shoulderRoll * 0.75, x: -0.08 * checking + 0.1 * frozen },
          head: { x: Math.max(0, headPitch) * 0.6, y: headYaw },
        },
      };
    }
  }

  applyKickerReaction(dims, spec, plan, t, outcome, fwdDir, right);
  return spec;
}
const kickerMocap = createMocapPose();
const kickerMocapMirror = createMocapPose();
const keeperSaveMocap = createMocapPose();
const keeperSaveMirror = createMocapPose();

/**
 * Map shotType → Anderson Rohr kick clip.
 * Runtime shotTypes are only side-foot / drive / chip (see penalty-kick.js strike).
 * There is no shotType "penalty"; 11_Penalty_Kick_02 is used for hard drives so
 * both penalty-pack clips stay reachable without changing gameplay.
 */
function kickClipForShot(shotType, power = 0.7) {
  if (shotType === "side-foot") return SOCCER_CLIP_MAP["side-foot"] || "08_Side_Foot_Kick";
  if (shotType === "chip") return SOCCER_CLIP_MAP.chip || "10_Penalty_Kick_01";
  // drive (and any unknown strike): power kicks use 09; harder drives use 11.
  if (power >= 0.82) return SOCCER_CLIP_MAP.penalty || "11_Penalty_Kick_02";
  return SOCCER_CLIP_MAP.drive || "09_Power_Kick";
}

function saveClipForKind(kind) {
  return SOCCER_CLIP_MAP[kind] || SOCCER_CLIP_MAP.dive || "15_Goalkeeper_Save_01";
}

/**
 * Visible keeper dive (screen + user-keeper replay via poseGloveKeeper).
 * Anderson Rohr Goalkeeper_Save_* dominates pelvis orientation, torso, arms
 * and airborne legs. Procedural keeperDive still supplies pelvis.pos and
 * planted-foot IK targets so dive placement stays on the same plan.
 * After landT both feet plant via IK (no freeLegs). applyPose plants by
 * boot+sole mesh vertices (lift penetration, lower floating planted feet;
 * airborne free legs are not pulled down). ankleHeight / world AABB alone
 * are not enough.
 * Collision capsules must keep using keeperDive — this function is visuals only.
 * Contact conflict: mocap arms / pelvis orient do NOT pin to procedural hand
 * targets, so visible glove/arm/boot contact points diverge from AvatarKeeperBody
 * capsules (which stay on keeperDive). Do not change judgment to paper over that.
 */

// TASK-08: mocap kick/save poses must clear the garment shell without runtime
// shoulder / hip / elbow / head swings (including authored joint offsets).
// freeLegs ownership matches accepted TASK-07 (airborne feet follow Goalkeeper_Save).
// resolveSelfCollisions is skipped on freeArms frames so post-swing is not what
// clears clipping. No SAVE_GARMENT_FIT.

export function poseKeeperSave(dims, plan, t, outcome = null) {
  const procedural = keeperDive(dims, plan, t, outcome);
  const a = t - plan.t0;
  if (a <= 0) return procedural;
  const clipName = saveClipForKind(plan.kind);
  const clip = MOCAP_CLIPS[clipName];
  if (!clip) return procedural;
  const w = smooth(a / 0.14) * (1 - smooth((a - plan.landT - 0.05) / 0.4));
  if (w < 1e-3) return procedural;
  const clipTime = clip.keyTime + (a - plan.reachT);
  if (clipTime < -0.05 || clipTime > clip.duration + 0.05) return procedural;
  sampleMocapTime(clipName, clipTime, keeperSaveMocap);
  const pose = plan.side < 0 ? mirrorMocapPose(keeperSaveMocap, keeperSaveMirror) : keeperSaveMocap;
  // After landT both feet plant via procedural IK (stick to ground).
  // During flight only clearly airborne procedural feet follow mocap; a tight
  // plantY threshold left the lead foot "free" at landT (y≈0.14) and the
  // mocap leg then punched through the pitch relative to the low procedural
  // pelvis. Margin avoids that; landed always clears freeLegs.
  const plantY = dims.ankleHeight + 0.08;
  const landed = a >= plan.landT - 1e-4;
  // TASK-07: any clearly airborne procedural foot follows the save clip.
  // Do not pin jump/high-dive (or the trail leg) to IK just to clear shorts.
  const freeL = !landed && procedural.footL.pos.y > plantY;
  const freeR = !landed && procedural.footR.pos.y > plantY;
  procedural.overlay = {
    pose,
    weight: Math.min(1, w),
    yaw: Math.PI,
    clip: clipName,
    source: "save",
    // Arms + pelvis orientation come from the save clip (not procedural IK).
    freeArms: true,
    // Airborne legs follow the save clip; planted / post-land feet stay on IK.
    freeLegs: { L: freeL, R: freeR },
  };
  return procedural;
}

function kickerFootprintIndexForStart(plan, k) {
  const supK = plan.footSide > 0 ? "L" : "R";
  const supportOwnsZero = plan.steps % 2 === 0;
  const ownsZero = (k === supK) === supportOwnsZero;
  return ownsZero ? 0 : -1;
}

function applyKickerReaction(dims, spec, plan, t, outcome, fwdDir, right) {
  if (!outcome || outcome.time == null) return;
  const r = t - outcome.time - 0.25;
  if (r <= 0) return;
  const k = smooth(r / 0.45);
  const pelvis = spec.pelvis.pos;
  const shoulderY = pelvis.y + (dims.shoulderHeight - dims.pelvisHeight);
  if (outcome.result === "goal") {
    // Arms out wide, then a double fist pump.
    const pump = Math.max(0, Math.sin(r * 8)) * smooth((r - 0.5) / 0.2);
    for (const [kk, sv] of [["L", right.clone().multiplyScalar(-1)], ["R", right]]) {
      const target = pelvis.clone().add(sv.clone().multiplyScalar(0.55)).add(V(0, shoulderY - pelvis.y + 0.38 + pump * 0.15, 0)).add(fwdDir.clone().multiplyScalar(0.12));
      spec["hand" + kk] = hand(vlerp(spec["hand" + kk].pos, target, k), V(0, -1, -0.3).add(sv.clone().multiplyScalar(0.5)), fwdDir, V(0, 1, 0).add(sv.clone().multiplyScalar(0.4)));
    }
    spec.chest.x = lerp(spec.chest.x, -0.22, k);
    spec.neck.x = lerp(spec.neck.x, -0.3, k);
    spec.head.x = lerp(spec.head.x, -0.2, k);
  } else {
    // Hands on head, crouch slightly.
    for (const [kk, sv] of [["L", right.clone().multiplyScalar(-1)], ["R", right]]) {
      const target = pelvis.clone().add(sv.clone().multiplyScalar(0.12)).add(V(0, shoulderY - pelvis.y + 0.34, 0)).add(fwdDir.clone().multiplyScalar(-0.02));
      spec["hand" + kk] = hand(vlerp(spec["hand" + kk].pos, target, k), sv.clone().add(V(0, 0.4, 0.3)), V(0, -1, 0), sv.clone().multiplyScalar(-1).add(V(0, 0.3, 0)));
    }
    spec.chest.x = lerp(spec.chest.x, 0.3, k);
    spec.neck.x = lerp(spec.neck.x, 0.35, k);
    spec.head.x = lerp(spec.head.x, 0.2, k);
  }
}
