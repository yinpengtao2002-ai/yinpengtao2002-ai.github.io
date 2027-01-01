import * as THREE from "three";
import { createAthlete, KITS, restoreAthlete, snapshotAthlete } from "./athlete-rig.js";
import { createFigure, loadFigure } from "./toy-figure.js";
import { prepareFace } from "./toy-paint.js";
import { CAST } from "./athlete-cast.js";
import { keeperReady, poseGloveKeeper, poseKeeperSave, poseKicker } from "../game/athlete-motion.js";
import { bakeReplayKeeper } from "../game/replay-dive.js";
import { AI_KEEPER_HEIGHT } from "../physics/avatar-keeper-body.js";
import { buildFilm, describeKick, pickHighlights } from "../game/highlights.js";
import { AIM, GOAL_LINE_Z, KEEPER_Z, SPOT, aimArrow } from "../game/penalty-kick.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

// The player's gloves meet the ball on the glove plane (z = 3.15), well in
// front of the goal. In the replay the keeper stands on his line like a real
// penalty keeper, and the ball's depth is remapped so the glove plane lands on
// his hands: the posts, the bar and the net keep their true size next to him.
const GLOVE_PLANE_Z = 3.15;
const USER_KEEPER_Z = KEEPER_Z;
const HAND_PLANE_Z = USER_KEEPER_Z - 0.42;
export function replayDepth(z) {
  if (z <= SPOT.z || z >= GOAL_LINE_Z) return z;
  if (z <= GLOVE_PLANE_Z) return SPOT.z + ((z - SPOT.z) * (HAND_PLANE_Z - SPOT.z)) / (GLOVE_PLANE_Z - SPOT.z);
  return HAND_PLANE_Z + ((z - GLOVE_PLANE_Z) * (GOAL_LINE_Z - HAND_PLANE_Z)) / (GOAL_LINE_Z - GLOVE_PLANE_Z);
}

// When the keeper is off the ground again, on the clock of the recording.
function keeperDiveEnd(rec) {
  const dive = rec.role === "keeper" ? rec.gloveKeeper?.dive : rec.live.keeper.plan;
  if (!dive) return null;
  return dive.t0 + dive.landT + (rec.role === "keeper" ? 0 : rec.live.keeper.offset);
}

// When he is worth a close-up again.
function keeperUp(rec) {
  return Math.max(rec.outcomeTime + 1.0, (keeperDiveEnd(rec) ?? rec.outcomeTime) + 0.75);
}

export function buildReplayShots(rec, full = false) {
  const first = rec.frames[0].t;
  const last = rec.frames[rec.frames.length - 1].t;
  const contact = rec.contactTime;
  const outcome = rec.outcomeTime ?? contact + 0.7;
  const ballEnd = rec.frames.findLast?.((f) => f.t <= outcome)?.ball || rec.frames[rec.frames.length - 1].ball;
  const side = Math.sign(ballEnd.x || 1);
  const shots = [];
  // A goal is followed until the ball has dropped out of the net, and a dive
  // that came too late until his gloves are where they were going.
  const late = rec.gloveKeeper?.late ? rec.gloveKeeper.arrival + 0.4 : 0;
  const settled = rec.outcome === "goal" ? 0.7 : 0.5;
  // The tape also holds however long the taker stood there while the player
  // took aim, so the full run-up starts from his first step, not the first frame.
  const runUp = rec.live?.plan?.setTime ?? contact - 2.6;
  // The broadcast angle plays the whole kick: the full run-up, the strike and
  // the ball all the way to the net or the keeper before the first cut.
  shots.push({
    name: "主机位",
    from: Math.max(first, full ? runUp - 0.3 : contact - 2.6),
    to: Math.min(last, Math.max(contact + 0.7, outcome + settled, late)),
    speed: 1,
    camera: "broadcast",
  });
  if (full) {
    shots.push({
      name: "射门特写",
      from: Math.max(first, contact - 0.55),
      to: Math.min(last, contact + 0.5),
      speed: 0.3,
      camera: "strike",
    });
  }
  shots.push({
    name: "门前慢镜",
    from: Math.max(first, contact - 0.12),
    to: Math.min(last, Math.max(outcome + (full ? 0.9 : rec.keeperTouch?.held ? 0.85 : 0.55), late)),
    speed: full ? 0.36 : 0.45,
    camera: "goal-front",
    side: -side,
  });
  if (full) {
    shots.push({
      name: "球门后机位",
      from: Math.max(first, contact - 0.9),
      to: Math.min(last, outcome + 0.6),
      speed: 0.6,
      camera: "reverse",
      side,
    });
  }
  // Last word to the man it mattered to: the keeper who saved it, or the
  // taker who scored or missed. Played on past the end of the recording.
  const hero = rec.outcome === "save" ? "keeper" : "kicker";
  if (rec.live?.plan && (hero === "kicker" || rec.role === "keeper" || rec.live.keeper?.plan)) {
    const up = hero === "keeper" ? keeperUp(rec) : Math.max(outcome + 0.3, contact + 0.75);
    shots.push({ name: "特写", from: up, to: up + 2.1, speed: 0.9, camera: "portrait", hero, side });
  }
  let total = 0;
  for (const s of shots) {
    s.duration = Math.max(0.2, (s.to - s.from) / s.speed);
    s.start = total;
    total += s.duration;
  }
  return { shots, total };
}

export function createMatchActors(scene, { lean = false } = {}) {
  const awayShooter = createAthlete({ kit: KITS.awayShooter, height: 1.81, name: "away-shooter" });
  const homeShooter = createAthlete({ kit: KITS.homeShooter, height: 1.79, name: "home-shooter" });
  const aiKeeper = createAthlete({ kit: KITS.awayKeeper, height: AI_KEEPER_HEIGHT, name: "ai-keeper" });
  const userKeeper = createAthlete({ kit: KITS.homeKeeper, height: 1.93, name: "user-keeper" });
  // Never seen: replays are worked out on him before they are shown.
  const bodyDouble = createAthlete({ kit: KITS.homeKeeper, height: 1.93, skeletonOnly: true, name: "body-double" });
  for (const a of [awayShooter, homeShooter, aiKeeper, userKeeper]) {
    a.root.visible = false;
    scene.add(a.root);
  }
  aiKeeper.pose(keeperReady(aiKeeper.lengths, 0, KEEPER_Z, 0));
  userKeeper.pose(keeperReady(userKeeper.lengths, 0, USER_KEEPER_Z, 0));

  // ---- the figures ---------------------------------------------------------------
  // Skeletons move from the start; the figures are put on them once loaded.
  const athleteList = [awayShooter, homeShooter, aiKeeper, userKeeper];
  const skins = new Map();
  const currentLooks = new Map([
    [awayShooter, CAST.away[0]], [homeShooter, CAST.home[0]], [aiKeeper, CAST.awayKeeper], [userKeeper, CAST.homeKeeper],
  ]);
  let disposed = false;
  let hairShadow = !lean;
  function setHairShadow(on) {
    hairShadow = on;
    for (const visual of skins.values()) visual.setHairShadow(on);
  }
  function applyLook(athlete, look) {
    athlete.setLook(look);
    currentLooks.set(athlete, look);
    skins.get(athlete)?.setLook(look);
  }
  // Contact shadows: soft occlusion under each foot and under the body, so
  // the players sit on the grass under the floodlights.
  const contactTexture = (() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.45, "rgba(0,0,0,0.55)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const contactGeometry = new THREE.PlaneGeometry(1, 1);
  contactGeometry.rotateX(-Math.PI / 2);
  const contactShadows = new Map();
  for (const athlete of athleteList) {
    const blobs = ["ankleL", "ankleR", "pelvis"].map((joint) => {
      const m = new THREE.Mesh(contactGeometry, new THREE.MeshBasicMaterial({
        map: contactTexture,
        color: "#000000",
        transparent: true,
        depthWrite: false,
        opacity: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }));
      m.renderOrder = 2;
      m.visible = false;
      scene.add(m);
      return { joint, mesh: m };
    });
    contactShadows.set(athlete, blobs);
  }
  const tmpJoint = new THREE.Vector3();
  function updateContactShadows() {
    for (const [athlete, blobs] of contactShadows) {
      for (const { joint, mesh } of blobs) {
        mesh.visible = athlete.root.visible;
        if (!mesh.visible) continue;
        athlete.joints[joint].getWorldPosition(tmpJoint);
        const s = athlete.lengths.scale;
        const isBody = joint === "pelvis";
        const h = Math.max(0, tmpJoint.y - (isBody ? 0.2 * s : athlete.lengths.ankleHeight));
        const size = isBody ? 0.86 + h * 0.5 : 0.42 + h * 0.8;
        mesh.position.set(tmpJoint.x, 0.004, tmpJoint.z + (isBody ? 0 : 0.03));
        mesh.scale.set(size * (isBody ? 1 : 0.8), 1, size);
        mesh.material.opacity = (isBody ? 0.32 : 0.55) * Math.max(0, 1 - h / (isBody ? 1.4 : 0.5));
      }
    }
  }

  function syncSkins() {
    for (const [athlete, visual] of skins) if (athlete.root.visible) visual.sync();
    updateContactShadows();
  }
  const skinsReady = loadFigure()
    .then((library) => {
      if (disposed) return false;
      for (const athlete of athleteList) {
        const visual = createFigure(library, athlete, { look: currentLooks.get(athlete), lean, hairShadow });
        skins.set(athlete, visual);
        visual.sync();
      }
      // Paint the rest of the squad's faces between frames, never during a kick.
      const waiting = [...CAST.home, ...CAST.away];
      const idle = window.requestIdleCallback || ((f) => setTimeout(f, 60));
      const next = () => {
        if (disposed || !waiting.length) return;
        prepareFace(waiting.shift());
        idle(next);
      };
      idle(next);
      return true;
    })
    .catch(() => false);

  // ---- aim arrow (sets off as the ball does; its head points where it ends) --
  const arrowGroup = new THREE.Group();
  arrowGroup.name = "shot-direction-arrow";
  arrowGroup.visible = false;
  const arrowMaterial = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.88, depthWrite: false, toneMapped: false, vertexColors: true, side: THREE.DoubleSide });
  const arrowGlow = new THREE.MeshBasicMaterial({ color: "#7cf7ff", transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, vertexColors: true, side: THREE.DoubleSide });
  const arrowHeadMaterial = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const fanMaterial = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  let arrowBody = new THREE.Mesh(new THREE.BufferGeometry(), arrowMaterial);
  let arrowHalo = new THREE.Mesh(new THREE.BufferGeometry(), arrowGlow);
  const arrowHead = new THREE.Mesh(new THREE.BufferGeometry(), arrowHeadMaterial);
  let fan = new THREE.Mesh(new THREE.BufferGeometry(), fanMaterial);
  arrowBody.renderOrder = 30;
  arrowHead.renderOrder = 31;
  arrowHalo.renderOrder = 29;
  fan.renderOrder = 28;
  arrowGroup.add(fan, arrowHalo, arrowBody, arrowHead);
  scene.add(arrowGroup);
  let arrowKey = "";

  function updateArrow(aim) {
    if (!aim) {
      arrowGroup.visible = false;
      return;
    }
    arrowGroup.visible = true;
    const key = [aim.yaw.toFixed(3), aim.loft.toFixed(3), (aim.power || 0).toFixed(2), (aim.curl || 0).toFixed(2), aim.phase].join(":");
    if (key === arrowKey) return;
    arrowKey = key;
    const length = 3.6;
    const { start, bend, end } = aimArrow(aim, length);
    const at = (p) => new THREE.Vector3(p.x, p.y, p.z);
    const curve = new THREE.QuadraticBezierCurve3(at(start), at(bend), at(end));
    const power = clamp(aim.power || 0, 0, 1);
    const width = 0.13 + power * 0.08;
    const across = (dir) => new THREE.Vector3(dir.z, 0, -dir.x).normalize();
    function ribbon(w, steps = 32) {
      const pos = [];
      const col = [];
      const idx = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const p = curve.getPoint(t);
        const side = across(curve.getTangent(t));
        const taper = w * (0.55 + 0.45 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.5)) * (t > 0.92 ? (1 - t) / 0.08 * 0.5 + 0.5 : 1);
        pos.push(p.x + side.x * taper, p.y, p.z + side.z * taper, p.x - side.x * taper, p.y, p.z - side.z * taper);
        const a = Math.min(1, t * 3.2);
        col.push(1, 1, 1, a, 1, 1, 1, a);
        if (i < steps) {
          const k = i * 2;
          idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
      g.setIndex(idx);
      return g;
    }
    arrowBody.geometry.dispose();
    arrowBody.geometry = ribbon(width / 2);
    arrowHalo.geometry.dispose();
    arrowHalo.geometry = ribbon(width * 1.3);
    const tangent = curve.getTangent(1);
    // A long flat head (the low camera squashes it) square to the way it points, so there is no reading it wrong.
    const wing = across(tangent).multiplyScalar(width * 1.5 + 0.06);
    const base = at(end).addScaledVector(tangent, -0.04);
    const tip = at(end).addScaledVector(tangent, 1.15);
    arrowHead.geometry.dispose();
    arrowHead.geometry = new THREE.BufferGeometry().setFromPoints([base.clone().add(wing), tip, base.clone().sub(wing)]);
    // Colour tells the strike: calm white, sweet-spot cyan, overhit red.
    const over = power > AIM.sweetPower[1];
    const sweet = power >= AIM.sweetPower[0] && !over;
    const color = aim.phase === "aim" && power === 0 ? "#ffffff" : over ? "#ff5a4a" : sweet ? "#6ff7d4" : "#ffd36b";
    arrowMaterial.color.set(color);
    arrowHeadMaterial.color.set(color);
    arrowGlow.color.set(color);
    arrowGlow.opacity = (0.18 + power * 0.25) * (aim.phase === "runup" ? 0.5 : 1);
    arrowMaterial.opacity = aim.phase === "runup" ? 0.5 : 0.88;
    arrowHeadMaterial.opacity = aim.phase === "runup" ? 0.55 : 0.92;
    // Accuracy fan: grows with power past the sweet spot and toward the posts.
    const spread = 0.09 + Math.max(0, power - 0.8) * 0.7 + Math.max(0, Math.abs(aim.yaw) - 0.6) * 0.18;
    const fanGeom = new THREE.BufferGeometry();
    // It opens from the bend, either side of where the head points.
    const heading = Math.atan2(end.x - bend.x, end.z - bend.z);
    const pts = [bend.x, 0.03, bend.z];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const a = heading - spread + (2 * spread * i) / steps;
      pts.push(bend.x + Math.sin(a) * length, 0.03, bend.z + Math.cos(a) * length);
    }
    const idx = [];
    for (let i = 1; i <= steps; i++) idx.push(0, i, i + 1);
    fanGeom.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    fanGeom.setIndex(idx);
    fan.geometry.dispose();
    fan.geometry = fanGeom;
    fanMaterial.opacity = 0.06 + Math.max(0, power - 0.8) * 0.35;
    fanMaterial.color.set(over ? "#ff6a5a" : "#ffffff");
  }

  // ---- turf puff at the strike -----------------------------------------------
  const puffGeometry = new THREE.PlaneGeometry(1, 1);
  const puffs = Array.from({ length: 10 }, (_, i) => {
    const m = new THREE.Mesh(puffGeometry, new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? "#6f8f4a" : "#b9a98a",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    m.visible = false;
    m.userData = { life: 0, v: new THREE.Vector3() };
    scene.add(m);
    return m;
  });
  let puffKey = "";
  function updatePuffs(match, dt) {
    const kick = match?.kick;
    if (kick?.plan && kick.time >= kick.plan.contactTime && kick.time < kick.plan.contactTime + 0.1 && puffKey !== kick.key) {
      puffKey = kick.key;
      const dir = kick.plan.shotDir;
      puffs.forEach((p, i) => {
        p.visible = true;
        p.userData.life = 1;
        p.position.set(SPOT.x + (Math.random() - 0.5) * 0.12, 0.03, SPOT.z - 0.05 + (Math.random() - 0.5) * 0.1);
        p.userData.v.set(dir.x * 0.6 + (Math.random() - 0.5) * 0.9, 0.5 + Math.random() * 0.9, dir.z * 0.4 + (Math.random() - 0.5) * 0.5);
        p.scale.setScalar(0.03 + Math.random() * 0.04);
        p.rotation.set(Math.random() * 3, Math.random() * 3, 0);
        void i;
      });
    }
    for (const p of puffs) {
      if (!p.visible) continue;
      p.userData.life -= dt * 1.6;
      if (p.userData.life <= 0) {
        p.visible = false;
        continue;
      }
      p.userData.v.y -= 3.2 * dt;
      p.position.addScaledVector(p.userData.v, dt);
      if (p.position.y < 0.01) {
        p.position.y = 0.01;
        p.userData.v.multiplyScalar(0.3);
      }
      p.material.opacity = 0.85 * p.userData.life;
      p.rotation.x += dt * 6;
    }
  }

  // ---- replay recording ------------------------------------------------------
  let recording = null;
  let lastReplay = null;
  let playback = null;
  // Every kick of the match, kept from just before the strike for the film at the end.
  const KEPT_BEFORE = 1;
  const KEPT_KICKS = 40;
  let kept = [];
  const tmpQuat = new THREE.Quaternion();

  // What the men were doing, so a replay can carry on where the tape ends.
  let live = null;

  function beginRecording(meta) {
    recording = { ...meta, frames: [], contactTime: meta.contactTime, outcomeTime: null, outcome: null, closeAt: null };
  }

  function recordFrame(kickTime, ball, info) {
    if (!recording) return;
    if (Number.isFinite(info.contactTime)) recording.contactTime = info.contactTime;
    if (live) recording.live = live;
    if (info.meta) recording.meta = info.meta;
    recording.look ||= currentLooks.get(recording.role === "keeper" ? awayShooter : homeShooter);
    const last = recording.frames[recording.frames.length - 1];
    if (last && kickTime <= last.t + 1e-4) return;
    const frame = {
      t: kickTime,
      ball: ball?.position
        ? { x: ball.position.x, y: ball.position.y, z: ball.position.z, q: ball.rotation ? [ball.rotation.x, ball.rotation.y, ball.rotation.z, ball.rotation.w] : [0, 0, 0, 1] }
        : { x: SPOT.x, y: SPOT.y, z: SPOT.z, q: [0, 0, 0, 1] },
      kicker: snapshotAthlete(recording.role === "keeper" ? awayShooter : homeShooter),
      keeper: recording.role === "shooter" ? snapshotAthlete(aiKeeper) : null,
      glove: info.glove ? { ...info.glove } : null,
      net: info.netContact || null,
    };
    // A ball touch happens between two rendered frames. Insert the touch itself
    // so the replay ball always passes through the real contact point.
    const contact = info.contact;
    if (contact?.point && contact.eventId != null && contact.eventId !== recording.lastContactId && last && ball?.position) {
      recording.lastContactId = contact.eventId;
      const prev = new THREE.Vector3(last.ball.x, last.ball.y, last.ball.z);
      const now = new THREE.Vector3(ball.position.x, ball.position.y, ball.position.z);
      const point = new THREE.Vector3(contact.point.x, contact.point.y, contact.point.z);
      const radius = ball.radius || 0.11;
      const centre = point.clone().addScaledVector(prev.clone().sub(point).normalize(), contact.type === "net" ? 0 : radius);
      const d1 = prev.distanceTo(centre);
      const d2 = centre.distanceTo(now);
      const tc = last.t + (kickTime - last.t) * (d1 / Math.max(1e-6, d1 + d2));
      if (tc > last.t + 1e-4 && tc < kickTime - 1e-4) {
        recording.frames.push({ ...frame, t: tc, ball: { x: centre.x, y: centre.y, z: centre.z, q: frame.ball.q } });
      }
      if ((contact.type === "glove" || contact.type === "catch" || contact.type === "keeper-body" || contact.type === "keeper-catch") && !recording.keeperTouch) {
        recording.keeperTouch = { t: tc, point: { x: centre.x, y: centre.y, z: centre.z }, held: contact.type === "catch" || contact.type === "keeper-catch" };
      }
    }
    recording.frames.push(frame);
    if (recording.frames.length > 1400) recording.frames.shift();
    if (info.outcome && recording.outcomeTime == null) {
      recording.outcomeTime = kickTime;
      recording.outcome = info.outcome;
      recording.closeAt = kickTime + 1.25;
    }
    if (recording.closeAt != null && kickTime >= recording.closeAt) finishRecording();
  }

  function finishRecording() {
    if (!recording || recording.frames.length < 10) {
      recording = null;
      return;
    }
    if (recording.outcomeTime == null) {
      recording.outcomeTime = recording.frames[recording.frames.length - 1].t;
    }
    if (recording.role === "keeper") {
      for (const f of recording.frames) {
        f.ball = { ...f.ball, z: replayDepth(f.ball.z) };
        if (f.glove) f.glove = { ...f.glove, z: replayDepth(f.glove.z) };
      }
      if (recording.keeperTouch) {
        const p = recording.keeperTouch.point;
        recording.keeperTouch = { ...recording.keeperTouch, point: { ...p, z: replayDepth(p.z) } };
      }
      recording.gloveKeeper = bakeReplayKeeper(
        bodyDouble,
        recording.frames.map((f) => ({ t: f.t, glove: f.glove || { x: 0, y: 1.1, z: HAND_PLANE_Z }, ball: f.ball })),
        { contactTime: recording.contactTime, outcomeTime: recording.outcomeTime, outcome: recording.outcome === "goal" ? "goal" : recording.outcome === "save" ? "save" : null, z0: USER_KEEPER_Z, touch: recording.keeperTouch || null },
      );
    }
    lastReplay = recording;
    kept.push({ ...recording, frames: recording.frames.filter((f) => f.t >= recording.contactTime - KEPT_BEFORE) });
    if (kept.length > KEPT_KICKS) kept.shift();
    recording = null;
  }

  function isRecording() {
    return Boolean(recording);
  }

  // ---- replay playback ---------------------------------------------------------
  function play(rec, shots, total, film = null) {
    playback = { shots, total, film, elapsed: 0, shotIndex: -1, sounded: new Set(), looks: playback?.looks || [awayShooter, homeShooter].map((a) => [a, currentLooks.get(a)]) };
    arrowGroup.visible = false;
    bringOn(rec);
  }

  // The two men of a kick, the taker dressed as he was then.
  function bringOn(rec) {
    playback.rec = rec;
    const taker = rec.role === "keeper" ? awayShooter : homeShooter;
    for (const a of [awayShooter, homeShooter, aiKeeper, userKeeper]) a.root.visible = false;
    taker.root.visible = true;
    (rec.role === "keeper" ? userKeeper : aiKeeper).root.visible = true;
    if (rec.look && currentLooks.get(taker) !== rec.look) applyLook(taker, rec.look);
  }

  function endPlayback() {
    for (const [athlete, look] of playback?.looks || []) if (currentLooks.get(athlete) !== look) applyLook(athlete, look);
    playback = null;
  }

  // ---- the film of the match ---------------------------------------------------
  // `won`: the last kick settled the match for the player.
  function getFilm(won) {
    if (recording && recording.outcomeTime != null) finishRecording();
    const last = kept[kept.length - 1];
    if (last) last.decisive = Boolean(won);
    const kicks = pickHighlights(kept);
    return { kicks, hasLast: kicks.includes(last) };
  }
  function startFilm(won) {
    const { kicks } = getFilm(won);
    if (!kicks.length) return null;
    const { shots, total } = buildFilm(kicks, keeperUp);
    const clips = kicks.map(describeKick);
    play(kicks[0], shots, total, clips);
    return { total, film: clips };
  }

  function startReplay(full = false) {
    if (recording && recording.outcomeTime != null) finishRecording();
    if (!lastReplay) return null;
    const { shots, total } = buildReplayShots(lastReplay, full);
    play(lastReplay, shots, total);
    return { total, shots: shots.map((s) => s.name), role: lastReplay.role, outcome: lastReplay.outcome, held: Boolean(lastReplay.keeperTouch?.held) };
  }

  function stopReplay() {
    endPlayback();
  }

  function sampleFrames(frames, t) {
    let lo = 0;
    let hi = frames.length - 1;
    if (t <= frames[0].t) return [frames[0], frames[0], 0];
    if (t >= frames[hi].t) return [frames[hi], frames[hi], 0];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = frames[lo];
    const b = frames[hi];
    return [a, b, (t - a.t) / Math.max(1e-6, b.t - a.t)];
  }

  const camTarget = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  // Returns {done, shotName, ball:{position, quaternion}, net} and positions the camera.
  function seekReplay(elapsed, hold = true) {
    if (!playback) return false;
    playback.elapsed = Math.max(0, Math.min(playback.total - 0.01, elapsed));
    playback.hold = hold;
    return true;
  }

  function updateReplay(dt, camera) {
    if (!playback) return null;
    if (!playback.hold) playback.elapsed += dt;
    if (playback.elapsed >= playback.total) {
      endPlayback();
      return { done: true };
    }
    const { shots } = playback;
    let index = shots.findIndex((s) => playback.elapsed < s.start + s.duration);
    if (index < 0) index = shots.length - 1;
    const shot = shots[index];
    const cut = index !== playback.shotIndex;
    const newClip = playback.film && shot.clip !== shots[playback.shotIndex]?.clip;
    playback.shotIndex = index;
    if (shot.rec && shot.rec !== playback.rec) bringOn(shot.rec);
    const { rec } = playback;
    const local = playback.elapsed - shot.start;
    const t = shot.from + local * shot.speed;
    // Sound cues re-fire for every angle, as broadcast replays do; the film is
    // too quick for that and sounds each of them once.
    let events = [];
    const prevT = cut ? shot.from - 1e-3 : playback.prevT ?? t;
    if (prevT < rec.contactTime && t >= rec.contactTime) events.push("kick");
    if (rec.outcomeTime != null && prevT < rec.outcomeTime && t >= rec.outcomeTime) events.push(rec.outcome || "goal");
    playback.prevT = t;
    if (playback.film) events = events.filter((cue) => !playback.sounded.has(shot.clip + cue) && playback.sounded.add(shot.clip + cue));
    const [a, b, u] = sampleFrames(rec.frames, t);
    const kicker = rec.role === "keeper" ? awayShooter : homeShooter;
    // Past the last recorded frame both men play on from their plans.
    const beyond = t > rec.frames[rec.frames.length - 1].t && rec.live?.plan;
    if (beyond) kicker.pose(poseKicker(kicker.lengths, rec.live.plan, t, rec.live.outcome));
    else restoreAthlete(kicker, a.kicker, b.kicker, u);
    if (rec.role === "shooter") {
      const k = rec.live?.keeper;
      if (beyond && k?.plan) aiKeeper.pose(poseKeeperSave(aiKeeper.lengths, k.plan, t - k.offset, k.outcome));
      else restoreAthlete(aiKeeper, a.keeper, b.keeper, u);
    } else {
      userKeeper.pose(poseGloveKeeper(userKeeper.lengths, rec.gloveKeeper, t));
    }
    syncSkins();
    // A ball in his arms goes where they go.
    const inArms = (rec.role === "keeper" ? userKeeper : aiKeeper).ball;
    const ball = inArms ? { x: inArms.x, y: inArms.y, z: inArms.z } : {
      x: lerp(a.ball.x, b.ball.x, u),
      y: lerp(a.ball.y, b.ball.y, u),
      z: lerp(a.ball.z, b.ball.z, u),
    };
    tmpQuat.set(...a.ball.q).slerp(new THREE.Quaternion(...b.ball.q), u);
    // Cameras ---------------------------------------------------------------
    let lens = null;
    const keeperRoot = rec.role === "keeper" ? userKeeper : aiKeeper;
    const keeperPos = keeperRoot.joints.pelvis.position;
    if (shot.camera === "broadcast") {
      // Elevated camera behind the run-up, tracking the taker then the ball.
      const startSide = Math.sign(rec.frames[0].kicker[0] || 1);
      const pan = smooth((t - (rec.contactTime - 0.25)) / 0.8);
      const kp = kicker.joints.pelvis.position;
      camPos.set(-startSide * lerp(2.6, 1.9, pan), lerp(3.1, 2.8, pan), lerp(SPOT.z - 9.4, SPOT.z - 8.2, pan));
      camTarget.set(lerp(lerp(kp.x, SPOT.x, 0.45), ball.x * 0.5, pan), lerp(0.9, 1.15, pan), lerp(lerp(kp.z, SPOT.z, 0.4) + 3.2, 1.8, pan));
      // Then follow the ball in and tighten on the goal for the outcome.
      const chase = smooth((t - rec.contactTime - 0.08) / 0.55);
      camTarget.x = lerp(camTarget.x, ball.x * 0.72, chase);
      camTarget.y = lerp(camTarget.y, clamp(0.55 + ball.y * 0.55, 0.9, 1.7), chase);
      camTarget.z = lerp(camTarget.z, Math.min(ball.z, KEEPER_Z), chase);
      // Once he has touched it, the picture stays with the keeper.
      if (rec.keeperTouch) {
        const held = smooth((t - rec.keeperTouch.t - 0.05) / 0.4);
        camTarget.x = lerp(camTarget.x, keeperPos.x * 0.85, held);
        camTarget.z = lerp(camTarget.z, KEEPER_Z, held);
      }
      camera.fov = lerp(lerp(40, 31, pan), 22, chase);
      lens = { focus: 13, range: 14, radius: 5 };
    } else if (shot.camera === "strike") {
      // Low, in front of the ball and off to the side: plant foot, swing, contact.
      const startSide = Math.sign(rec.frames[0].kicker[0] || 1);
      // Wide enough for the whole swing, and it travels with his follow-through.
      const hips = kicker.joints.pelvis.position;
      const past = smooth((t - rec.contactTime + 0.1) / 0.45);
      camPos.set(-startSide * 3.1, 0.55, SPOT.z + 3.1);
      camTarget.set(lerp(SPOT.x, hips.x, 0.35 + 0.4 * past), 0.8, lerp(SPOT.z - 0.3, hips.z, 0.6 * past));
      camera.fov = 36;
      lens = { focus: 5.2, range: 9, radius: 11 };
    } else if (shot.camera === "goal-front") {
      const side = shot.side || 1;
      // In front of the goal and off to one side, low: a dive is seen along its
      // whole length. (From the goal line itself it is seen head-on, as a heap.)
      camPos.set(side * 4.6, 0.95, KEEPER_Z - 7.4);
      const held = smooth((t - (rec.keeperTouch?.t ?? rec.outcomeTime ?? t)) / 0.25);
      // Beaten, he shares the picture with the ball in the net, however far apart.
      const beaten = rec.outcome === "goal" ? held : 0;
      const after = lerp(keeperPos.x, (keeperPos.x + ball.x) / 2, beaten);
      camTarget.set(lerp(lerp(keeperPos.x, ball.x, 0.35) * 0.85, after, held), lerp(1.0, 0.8 + 0.2 * beaten, held), KEEPER_Z - 0.3);
      camera.fov = 24 + beaten * clamp((Math.abs(keeperPos.x - ball.x) - 2.4) * 3, 0, 10);
      lens = { focus: 10.5, range: 9, radius: 8 };
    } else if (shot.camera === "chase") {
      // Riding along just behind the ball and outside its bend, up to the goalmouth.
      const [p, q] = [sampleFrames(rec.frames, t - 0.12), sampleFrames(rec.frames, t)].map(([m, n, v]) => ({ x: lerp(m.ball.x, n.ball.x, v), z: lerp(m.ball.z, n.ball.z, v) }));
      const along = Math.hypot(q.x - p.x, q.z - p.z);
      const aim = along > 0.3 && ball.z < GOAL_LINE_Z - 0.4 ? { x: (q.x - p.x) / along, z: (q.z - p.z) / along } : null;
      if (cut || !shot.way) shot.way = aim || { x: 0, z: 1 };
      else if (aim) {
        const turn = 1 - Math.exp(-7 * Math.max(dt, 1 / 120));
        shot.way.x += (aim.x - shot.way.x) * turn;
        shot.way.z += (aim.z - shot.way.z) * turn;
      }
      const z = Math.min(ball.z - shot.way.z * 2.5, KEEPER_Z - 3.1);
      camPos.set(ball.x - shot.way.x * 2.5 - shot.side * 0.55, 0.62 + 0.45 * ball.y, z);
      camTarget.set(ball.x + shot.way.x * 1.5, 0.35 + ball.y * 0.75, Math.max(ball.z, z + 2) + 1.5);
      camera.fov = 46;
      lens = { focus: 9, range: 14, radius: 6 };
    } else if (shot.camera === "portrait") {
      // Close, low and on a long lens, drifting in; the ground melts behind him.
      const isKeeper = shot.hero === "keeper";
      const man = isKeeper ? keeperRoot : kicker;
      const p = man.joints.pelvis.position;
      const dir = isKeeper ? -1 : 1;
      if (cut || !shot.anchor) shot.anchor = { x: p.x, z: p.z };
      const follow = 1 - Math.exp(-5 * Math.max(dt, 1 / 120));
      shot.anchor.x += (p.x - shot.anchor.x) * follow;
      shot.anchor.z += (p.z - shot.anchor.z) * follow;
      const drift = local / shot.duration;
      const off = lerp(1.25, 0.75, drift) * -(Math.sign(p.x) || shot.side || 1);
      const away = lerp(4.1, 3.6, drift);
      camPos.set(shot.anchor.x + off, 1.12, shot.anchor.z + dir * away);
      // Room above his head for the scoreboard.
      camTarget.set(shot.anchor.x, 1.3 + (p.y < 0.6 ? 1.6 : 0.7) * (p.y - 0.6), shot.anchor.z);
      camera.fov = 27;
      lens = { focus: away + 0.9, range: 5, radius: 15 };
    } else {
      const side = shot.side || 1;
      camPos.set(-side * 1.6, 2.35, 10.6);
      camTarget.set(lerp(0, ball.x, 0.35), 1.05, 0.5);
      camera.fov = 38;
    }
    camera.userData.lens = lens;
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    camera.updateProjectionMatrix();
    return {
      done: false,
      role: rec.role,
      cut,
      shotName: shot.name,
      shotIndex: index,
      shotCount: shots.length,
      progress: playback.elapsed / playback.total,
      time: t,
      ball: { position: ball, quaternion: tmpQuat },
      net: b.net,
      slowMotion: shot.speed < 0.95,
      film: Boolean(playback.film),
      clip: shot.clip ?? 0,
      newClip: Boolean(newClip),
      clipLeft: playback.film ? shots.reduce((end, s) => (s.clip === shot.clip ? s.start + s.duration : end), 0) - playback.elapsed : Infinity,
      events,
    };
  }

  let lookKey = "";
  let takerCount = { away: 0, home: 0 };
  function applyTakerLook(match) {
    const key = match.kick.key;
    if (key === lookKey) return;
    lookKey = key;
    const team = match.role === "keeper" ? "away" : "home";
    const list = CAST[team];
    const look = list[takerCount[team] % list.length];
    takerCount[team] += 1;
    applyLook(team === "away" ? awayShooter : homeShooter, look);
    match.kick.taker = look;
  }

  // ---- live update ---------------------------------------------------------------
  let lastUpdate = 0;
  function update(match) {
    if (playback) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const dt = lastUpdate ? Math.min(0.05, (now - lastUpdate) / 1000) : 0;
    lastUpdate = now;
    updatePuffs(match, dt);
    awayShooter.root.visible = false;
    homeShooter.root.visible = false;
    aiKeeper.root.visible = false;
    userKeeper.root.visible = false;
    if (!match || !match.kick) {
      updateArrow(null);
      return;
    }
    const kick = match.kick;
    applyTakerLook(match);
    const shooter = match.role === "keeper" ? awayShooter : homeShooter;
    shooter.root.visible = true;
    // (The plan is rebuilt when the player lets go of the button.)
    if (kick.plan) kick.plan.cheer = currentLooks.get(shooter)?.cheer;
    shooter.pose(poseKicker(shooter.lengths, kick.plan, kick.time, kick.outcome));
    live = { plan: kick.plan, outcome: kick.outcome ? { ...kick.outcome } : null, keeper: null };
    if (match.role === "shooter") {
      aiKeeper.root.visible = true;
      const pose = match.aiKeeper;
      if (pose?.plan) aiKeeper.pose(poseKeeperSave(aiKeeper.lengths, pose.plan, pose.clock, pose.outcome));
      live.keeper = pose?.plan ? { plan: pose.plan, outcome: pose.outcome ? { ...pose.outcome } : null, offset: kick.time - pose.clock } : null;
      if (!pose?.plan) aiKeeper.pose(keeperReady(aiKeeper.lengths, 0, KEEPER_Z, pose?.clock ?? kick.time, { splitAt: pose?.splitAt, taunt: true, tauntEnd: pose?.tauntEnd }));
    }
    updateArrow(match.aim || null);
    syncSkins();
  }

  return {
    update,
    setHairShadow,
    beginRecording,
    recordFrame,
    finishRecording,
    isRecording,
    startReplay,
    stopReplay,
    updateReplay,
    seekReplay,
    startFilm,
    getFilm,
    forgetKicks() {
      kept = [];
    },
    getReplayInfo: () => (playback ? {
      total: playback.total,
      touch: playback.rec.keeperTouch?.t ?? null,
      contact: playback.rec.contactTime,
      shots: playback.shots.map((s) => ({ name: s.name, camera: s.camera, clip: s.clip, start: s.start, duration: s.duration, from: s.from, speed: s.speed })),
    } : null),
    hasReplay: () => Boolean(lastReplay || (recording && recording.outcomeTime != null)),
    isReplaying: () => Boolean(playback),
    athletes: { awayShooter, homeShooter, aiKeeper, userKeeper },
    skinsReady,
    hasSkins: () => skins.size > 0,
    getTakerNumber: (role) => (role === "keeper" ? awayShooter : homeShooter).number,
    // Development aid: dress a taker in one of the squad looks.
    previewTakerLook(team, index) {
      const look = CAST[team]?.[index];
      if (look) applyLook(team === "away" ? awayShooter : homeShooter, look);
      return look || null;
    },
    dispose() {
      disposed = true;
      for (const visual of skins.values()) visual.dispose();
      skins.clear();
      for (const a of [awayShooter, homeShooter, aiKeeper, userKeeper]) {
        scene.remove(a.root);
        a.dispose();
      }
      for (const blobs of contactShadows.values()) {
        for (const { mesh } of blobs) {
          scene.remove(mesh);
          mesh.material.dispose();
        }
      }
      contactGeometry.dispose();
      contactTexture?.dispose();
      scene.remove(arrowGroup);
      puffs.forEach((p) => {
        scene.remove(p);
        p.material.dispose();
      });
      puffGeometry.dispose();
      arrowBody.geometry.dispose();
      arrowHalo.geometry.dispose();
      fan.geometry.dispose();
    },
  };
}
