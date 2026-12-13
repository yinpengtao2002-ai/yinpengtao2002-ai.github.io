#!/usr/bin/env node
/**
 * TASK-08 v7: watch-list + frame-block bake from TASK-07 base.
 * - Growing watch list of any sample that ever scored hot (no silent regressions)
 * - Optimize a block of frames [fi-1..fi+1] together
 * - Never accept an offset that worsens watch-list max
 * - Prefer keeping correction if scores tie (no reset-to-0 thrash)
 * - Final acceptance uses full 0.02 scan
 */
import { writeFileSync, copyFileSync } from "fs";
import { fileURLToPath } from "url";
import * as THREE from "three";

const clipsPath = fileURLToPath(new URL("../src/game/soccer-mocap-clips.js", import.meta.url));
copyFileSync("/tmp/soccer-mocap-clips-task07-base.js", clipsPath);

const { createAthlete, KITS } = await import("../src/three/athlete-rig.js");
const {
  planKeeperDive, poseKeeperSave, poseKicker, buildKickerPlan, poseGloveKeeper,
} = await import("../src/game/athlete-motion.js");
const { KEEPER_Z, SPOT } = await import("../src/game/penalty-kick.js");
const {
  ensureGarmentShellLibrary, prepareGarmentShellSession, measureGarmentShellPenetrationSync,
} = await import("../src/three/garment-shell-measure.js");
const DATA = (await import("../src/game/soccer-mocap-clips.js")).default;
const { MOCAP_CLIPS } = await import("../src/game/mocap.js");

const JOINTS = DATA.joints;
const COUNT = JOINTS.length;
const iShL = JOINTS.indexOf("shoulderL");
const iShR = JOINTS.indexOf("shoulderR");
const iClavL = JOINTS.indexOf("clavL");
const iClavR = JOINTS.indexOf("clavR");
const iElL = JOINTS.indexOf("elbowL");
const iElR = JOINTS.indexOf("elbowR");
const KEYS = ["shLx", "shLz", "elLx", "elLz", "shRx", "shRz", "elRx", "elRz"];

const e = new THREE.Euler(0, 0, 0, "YXZ");
const q = new THREE.Quaternion();
const qBone = new THREE.Quaternion();
function readQuat(frame, ji, out) {
  const o = ji * 4;
  return out.set(frame.q[o], frame.q[o + 1], frame.q[o + 2], frame.q[o + 3]);
}
function writeQuat(frame, ji, quat) {
  const o = ji * 4;
  frame.q[o] = +quat.x.toFixed(6);
  frame.q[o + 1] = +quat.y.toFixed(6);
  frame.q[o + 2] = +quat.z.toFixed(6);
  frame.q[o + 3] = +quat.w.toFixed(6);
}
function mulBone(frame, ji, x, y, z) {
  if (!x && !y && !z) return;
  readQuat(frame, ji, qBone);
  e.set(x, y, z, "YXZ");
  q.setFromEuler(e);
  qBone.multiply(q).normalize();
  writeQuat(frame, ji, qBone);
}
function cloneFrames(frames) {
  return frames.map((f) => ({ p: f.p.slice(), q: f.q.slice() }));
}
function emptyOff() {
  return { shLx: 0, shLz: 0, shRx: 0, shRz: 0, elLx: 0, elLz: 0, elRx: 0, elRz: 0 };
}
function applyOffset(baseFrame, o) {
  const f = { p: baseFrame.p.slice(), q: baseFrame.q.slice() };
  mulBone(f, iShL, o.shLx || 0, 0, o.shLz || 0);
  mulBone(f, iShR, o.shRx || 0, 0, o.shRz || 0);
  mulBone(f, iClavL, 0, 0, (o.shLz || 0) * 0.2);
  mulBone(f, iClavR, 0, 0, (o.shRz || 0) * 0.2);
  mulBone(f, iElL, o.elLx || 0, 0, o.elLz || 0);
  mulBone(f, iElR, o.elRx || 0, 0, o.elRz || 0);
  return f;
}
function smoothSeries(arr, radius = 2) {
  const keys = Object.keys(emptyOff());
  const out = arr.map(() => emptyOff());
  const sigma = Math.max(0.7, radius * 0.5);
  for (let i = 0; i < arr.length; i++) {
    let wsum = 0;
    const acc = emptyOff();
    for (let d = -radius; d <= radius; d++) {
      const j = Math.max(0, Math.min(arr.length - 1, i + d));
      const w = Math.exp(-0.5 * (d * d) / (sigma * sigma));
      wsum += w;
      for (const k of keys) acc[k] += (arr[j][k] || 0) * w;
    }
    for (const k of keys) out[i][k] = acc[k] / wsum;
  }
  return out;
}
function installClipFrames(name, frames) {
  DATA.clips[name].frames = frames;
  const packed = MOCAP_CLIPS[name];
  for (let i = 0; i < frames.length; i++) {
    packed.quats.set(frames[i].q, i * COUNT * 4);
    packed.pelvisY[i] = frames[i].p[1];
  }
  let meanY = 0;
  for (let i = 0; i < frames.length; i++) meanY += packed.pelvisY[i];
  packed.meanY = meanY / frames.length;
}
function bakeOffsets(name, original, offsets) {
  const sm = smoothSeries(offsets, 2);
  installClipFrames(name, original.map((f, i) => applyOffset(f, sm[i])));
  return sm;
}
function armScore(m) {
  return Math.max(m.detail.armL || 0, m.detail.armR || 0);
}
function sampleKey(s) {
  return s.type + "|" + s.label + "|" + (s.a ?? s.t);
}
function offMag(o) {
  let m = 0;
  for (const k of KEYS) m = Math.max(m, Math.abs(o[k] || 0));
  return m;
}

await ensureGarmentShellLibrary();
const keeper = createAthlete({ kit: KITS.awayKeeper, height: 1.92, build: 1.04, skeletonOnly: false });
await prepareGarmentShellSession(keeper);
const shooter = createAthlete({ kit: KITS.awayShooter, height: 1.81, skeletonOnly: false });
await prepareGarmentShellSession(shooter);

const SAVE_CASES = [
  { label: "dive", target: { x: 2.3, y: 1.1 }, a0: 0.20, a1: 1.20 },
  { label: "left-dive", target: { x: -2.3, y: 1.1 }, a0: 0.20, a1: 1.20 },
  { label: "low-dive", target: { x: 2.2, y: 0.35 }, a0: 0.18, a1: 1.00 },
  { label: "jump", target: { x: 0.15, y: 2.15 }, a0: 0.20, a1: 1.30 },
  { label: "high-dive", target: { x: 1.6, y: 2.0 }, a0: 0.24, a1: 1.30 },
];

function frameForSave(plan, a) {
  const clipName = DATA.mapping[plan.kind] || DATA.mapping.dive;
  const clip = DATA.clips[clipName];
  const clipTime = clip.keyTime + (a - plan.reachT);
  const fps = clip.frames.length / Math.max(1e-6, clip.duration);
  const fi = Math.max(0, Math.min(clip.frames.length - 1, Math.round(clipTime * fps)));
  return { clipName, fi };
}
function measureSave(target, a) {
  const plan = planKeeperDive(keeper.lengths, 0, KEEPER_Z, target, 0.2);
  const spec = poseKeeperSave(keeper.lengths, plan, plan.t0 + a, "save");
  keeper.pose({ ...spec, selfCollision: false });
  const m = measureGarmentShellPenetrationSync(keeper);
  return { score: armScore(m), m, plan, spec, a, ...frameForSave(plan, a) };
}
function measureGlove(target, a) {
  const plan = planKeeperDive(keeper.lengths, 0, KEEPER_Z, target, 0.2);
  const baked = {
    frames: [{ t: plan.t0 }], dive: plan, z0: KEEPER_Z,
    options: { outcomeTime: plan.t0 + plan.landT, outcome: "save", z0: KEEPER_Z },
  };
  const spec = poseGloveKeeper(keeper.lengths, baked, plan.t0 + a);
  keeper.pose({ ...spec, selfCollision: false });
  const m = measureGarmentShellPenetrationSync(keeper);
  return { score: armScore(m), m, plan, spec, a, ...frameForSave(plan, a) };
}
function kickClipFor(plan) {
  if (plan.shotType === "side-foot") return DATA.mapping["side-foot"] || "08_Side_Foot_Kick";
  if (plan.shotType === "chip") return DATA.mapping.chip || "10_Penalty_Kick_01";
  if ((plan.power ?? 0.7) >= 0.82) return DATA.mapping.penalty || "11_Penalty_Kick_02";
  return DATA.mapping.drive || "09_Power_Kick";
}
const KICK_PLANS = [
  buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.3, y: 0.05, z: 1 }, power: 0.9, shotType: "drive", setTime: 0.7, feints: [] }),
  buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0.2, y: 0.05, z: 1 }, power: 0.8, shotType: "drive", setTime: 0.7, feints: [] }),
  buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: -0.25, y: 0.02, z: 1 }, power: 0.8, shotType: "side-foot", setTime: 0.7, feints: [] }),
  buildKickerPlan({ ball: SPOT, foot: 1, shotDir: { x: 0, y: 0.2, z: 1 }, power: 0.7, shotType: "chip", setTime: 0.7, feints: [] }),
];
function measureKick(plan, t) {
  const spec = poseKicker(shooter.lengths, plan, t, "goal");
  shooter.pose({ ...spec, selfCollision: false });
  const m = measureGarmentShellPenetrationSync(shooter);
  const clipName = spec.overlay?.clip || kickClipFor(plan);
  const clip = DATA.clips[clipName];
  const fps = clip.frames.length / clip.duration;
  const fi = Math.max(0, Math.min(clip.frames.length - 1, Math.round((clip.keyTime + (t - plan.contactTime)) * fps)));
  return { score: armScore(m), m, t, clipName, fi, plan };
}
function evalSample(s) {
  if (s.type === "kick") return measureKick(s.plan, s.t);
  if (s.type === "glove") return measureGlove(s.target, s.a);
  return measureSave(s.target, s.a);
}

function report(tag) {
  console.log("\n===", tag, "===");
  const out = {};
  for (const c of SAVE_CASES) {
    let w = 0, where = null, gw = 0, gwhere = null;
    for (let a = c.a0; a <= c.a1 + 1e-9; a += 0.02) {
      const r = measureSave(c.target, a);
      if (r.score > w) {
        w = r.score;
        where = { a: +a.toFixed(2), armL: +r.m.detail.armL.toFixed(4), armR: +r.m.detail.armR.toFixed(4), fi: r.fi, weight: r.spec.overlay?.weight };
      }
      const g = measureGlove(c.target, a);
      if (g.score > gw) {
        gw = g.score;
        gwhere = { a: +a.toFixed(2), armL: +g.m.detail.armL.toFixed(4), fi: g.fi, weight: g.spec.overlay?.weight };
      }
    }
    out[c.label] = { save: w, glove: gw, where, gwhere };
    console.log(c.label, "save", w.toFixed(4), JSON.stringify(where), "| glove", gw.toFixed(4), JSON.stringify(gwhere));
  }
  for (const plan of KICK_PLANS) {
    let w = 0, where = null;
    for (let t = plan.contactTime - 0.15; t <= plan.contactTime + 0.12 + 1e-9; t += 0.02) {
      const r = measureKick(plan, t);
      if (r.score > w) {
        w = r.score;
        where = { t: +t.toFixed(3), armL: +r.m.detail.armL.toFixed(4), armR: +r.m.detail.armR.toFixed(4), clip: r.clipName, fi: r.fi };
      }
    }
    console.log("kick", plan.shotType, plan.power, w.toFixed(4), JSON.stringify(where));
  }
  return out;
}

report("BEFORE");

const THRESH = 0.006;
const WATCH_ADD = 0.004;
const SAVE_CLIPS = ["15_Goalkeeper_Save_01", "16_Goalkeeper_Save_02", "17_Goalkeeper_Save_03"];
const KICK_CLIPS = ["08_Side_Foot_Kick", "09_Power_Kick", "10_Penalty_Kick_01", "11_Penalty_Kick_02"];

function collectSaveSamples() {
  const samples = [];
  for (const c of SAVE_CASES) {
    for (let a = c.a0; a <= c.a1 + 1e-9; a += 0.02) {
      samples.push({ type: "save", label: c.label, target: c.target, a });
      samples.push({ type: "glove", label: c.label + "/glove", target: c.target, a });
    }
  }
  return samples;
}
function collectKickSamples() {
  const samples = [];
  for (const plan of KICK_PLANS) {
    for (let t = plan.contactTime - 0.15; t <= plan.contactTime + 0.12 + 1e-9; t += 0.02) {
      samples.push({ type: "kick", plan, t, label: plan.shotType });
    }
  }
  return samples;
}

function grid(key, coarse) {
  if (coarse) {
    if (key.startsWith("el")) return [0, 0.16, -0.16, 0.30, -0.30];
    return [0, 0.14, -0.14, 0.28, -0.28, 0.40, -0.40];
  }
  if (key.startsWith("el")) return [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.34, -0.34];
  return [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32, 0.40, -0.40];
}

function bakeClips(clipNames, allSamples, passes) {
  const original = {};
  const offsets = {};
  const locked = {}; // clip#fi -> true once we refuse to shrink
  for (const name of clipNames) {
    original[name] = cloneFrames(DATA.clips[name].frames);
    offsets[name] = original[name].map(() => emptyOff());
    bakeOffsets(name, original[name], offsets[name]);
  }

  // Growing watch list
  const watch = new Map(); // key -> sample
  function addWatchFromScored(scored) {
    for (const r of scored) {
      if (r.score >= WATCH_ADD) watch.set(sampleKey(r.s), r.s);
    }
  }
  function scoreWatch() {
    let mx = 0, where = null;
    const bySample = [];
    for (const s of watch.values()) {
      const r = evalSample(s);
      bySample.push(r);
      if (r.score > mx) { mx = r.score; where = r; }
    }
    return { mx, where, bySample };
  }

  // Seed watch with full scan
  {
    const scored = allSamples.map((s) => ({ s, ...evalSample(s) }));
    addWatchFromScored(scored);
    console.log("watch seeded", watch.size);
  }

  for (let pass = 0; pass < passes; pass++) {
    const t0 = Date.now();
    // Full scan each pass to catch regressions into watch list
    const full = allSamples.map((s) => ({ s, ...evalSample(s) }));
    addWatchFromScored(full);
    let fullWorst = 0, fullWhere = null;
    for (const r of full) {
      if (r.score > fullWorst) { fullWorst = r.score; fullWhere = r; }
    }

    const byFi = new Map();
    for (const r of full) {
      if (r.score < THRESH || !clipNames.includes(r.clipName)) continue;
      const key = r.clipName + "#" + r.fi;
      if (!byFi.has(key)) byFi.set(key, []);
      byFi.get(key).push(r);
    }
    console.log("\npass", pass, "fullWorst", fullWorst.toFixed(4), "hotFrames", byFi.size, "watch", watch.size, "ms", Date.now() - t0);
    if (!byFi.size) break;

    const frames = [...byFi.entries()].sort(
      (a, b) => Math.max(...b[1].map((x) => x.score)) - Math.max(...a[1].map((x) => x.score))
    );

    for (const [fkey, group] of frames) {
      const clipName = group[0].clipName;
      const fi = group[0].fi;
      const preWatch = scoreWatch();

      // Block offsets: center fi gets trial; ±1 get 0.7*trial blended with existing
      const applyBlock = (centerOff) => {
        const trialOff = offsets[clipName].map((o) => ({ ...o }));
        for (const dFi of [-1, 0, 1]) {
          const j = fi + dFi;
          if (j < 0 || j >= trialOff.length) continue;
          const w = dFi === 0 ? 1 : 0.7;
          for (const k of KEYS) {
            trialOff[j][k] = offsets[clipName][j][k] * (1 - w) + (centerOff[k] || 0) * w;
          }
        }
        bakeOffsets(clipName, original[clipName], trialOff);
        return trialOff;
      };

      const maxWatch = (centerOff) => {
        applyBlock(centerOff);
        return scoreWatch().mx;
      };

      let best = { ...offsets[clipName][fi] };
      let bestD = maxWatch(best);

      for (const coarse of [true, false]) {
        for (let cd = 0; cd < 2; cd++) {
          let improved = false;
          for (const keyK of KEYS) {
            for (const v of grid(keyK, coarse)) {
              const trial = { ...best, [keyK]: v };
              const d = maxWatch(trial);
              // Accept if strictly better; if tie within 1e-4, keep larger |offset| (no shrink thrash)
              if (d < bestD - 1e-4) {
                best = trial; bestD = d; improved = true;
              } else if (Math.abs(d - bestD) <= 1e-4 && offMag(trial) > offMag(best) + 1e-6) {
                // prefer more correction when equal — but only if not worse
                best = trial; bestD = d;
              }
              if (bestD < 0.002) break;
            }
            if (bestD < 0.002) break;
          }
          if (!improved || bestD < 0.002) break;
        }
        if (bestD < 0.002) break;
      }

      // Only commit if watch-list max did not worsen vs pre
      if (bestD <= preWatch.mx + 1e-5) {
        const trialOff = applyBlock(best);
        for (let i = 0; i < trialOff.length; i++) offsets[clipName][i] = trialOff[i];
        bakeOffsets(clipName, original[clipName], offsets[clipName]);
        locked[fkey] = true;
        console.log(" ", fkey, "preWatch", preWatch.mx.toFixed(4), "->", bestD.toFixed(4),
          "shL", best.shLx.toFixed(2), best.shLz.toFixed(2), "elL", best.elLx.toFixed(2), best.elLz.toFixed(2),
          "committed");
      } else {
        // revert bake to current offsets
        bakeOffsets(clipName, original[clipName], offsets[clipName]);
        console.log(" ", fkey, "REJECT worsen", bestD.toFixed(4), "> pre", preWatch.mx.toFixed(4));
      }
    }

    for (const name of clipNames) {
      const sm = bakeOffsets(name, original[name], offsets[name]);
      let maxA = 0, maxJump = 0;
      for (let i = 0; i < sm.length; i++) {
        for (const k of KEYS) maxA = Math.max(maxA, Math.abs(sm[i][k] || 0));
        if (i > 0) for (const k of KEYS) maxJump = Math.max(maxJump, Math.abs((sm[i][k] || 0) - (sm[i - 1][k] || 0)));
      }
      if (maxA > 1e-6) console.log(name, "max|off|", maxA.toFixed(3), "adjDelta", maxJump.toFixed(3));
    }
    report("after pass " + pass);

    // Stop if stuck: fullWorst improved < 0.5mm for 2 consecutive passes
    if (pass >= 1 && fullWorst < 0.012) {
      // close enough to cloth band; continue a bit
    }
  }

  for (const name of clipNames) {
    const sm = bakeOffsets(name, original[name], offsets[name]);
    let maxJump = 0;
    for (let i = 1; i < sm.length; i++) {
      for (const k of KEYS) maxJump = Math.max(maxJump, Math.abs((sm[i][k] || 0) - (sm[i - 1][k] || 0)));
    }
    console.log(name, "final adjDelta", maxJump.toFixed(4), "rad =", (maxJump * 180 / Math.PI).toFixed(2), "deg");
  }
}

const saveSamples = collectSaveSamples();
const kickSamples = collectKickSamples();
console.log("samples", saveSamples.length, kickSamples.length);
bakeClips(SAVE_CLIPS, saveSamples, 8);
bakeClips(KICK_CLIPS, kickSamples, 5);

console.log("\n=== FINAL ===");
report("FINAL");

writeFileSync(clipsPath, `// Generated from Anderson Rohr Free mocap pack 05: Soccer (Rokoko Default).
// Personal and commercial use allowed. Base bake: scripts/bake-soccer-mocap.mjs.
// TASK-08: garment-shell arm clearance on real poses at step 0.02
// (scripts/bake-garment-clearance.mjs). Offsets from TASK-07 base; frame-block
// search with growing watch-list; Gaussian-smoothed adjacent frames.
// Clip to kind mapping is in MOCAP_SOCCER_CLIP_DATA.mapping.
` + "const MOCAP_SOCCER_CLIP_DATA = " + JSON.stringify(DATA) + ";\nexport default MOCAP_SOCCER_CLIP_DATA;\n");
console.log("Wrote", clipsPath);
