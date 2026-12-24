/**
 * 给首页的积木编排换屏路线，写进 src/components/home/stage/routes.json。
 *   node scripts/plan-home-stage.mjs          重新编排
 *   node scripts/plan-home-stage.mjs 25 0,1,5 只重排这几条（每条最多算 25 秒），其他的沿用
 *   node scripts/plan-home-stage.mjs --check  只检查现有路线
 * 一块一块排：每块挑一条不碰到已排好积木的路线，越自然的越先试；排不开就换个顺序重来。
 */
import { fork } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { flyBlock, HOP_FADE, trayX } from "../src/components/home/stage/motion.js";
import { SCENE } from "../src/components/home/stage/poses.js";
import { buried, findClipping, getSolids, hopping, legs, NAMES, intoWorld, overlap, place, TOUCHING } from "./home-stage-collision.mjs";

const FILE = new URL("../src/components/home/stage/routes.json", import.meta.url);
const STEPS = 240, LIMIT = TOUCHING * 0.65, BALL = NAMES.indexOf("ball");

function random(seed) {
    return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

/** 所有候选路线，自然的排前面：时间长、抬得低、少绕路。 */
function candidates(leg, n, distance, next, charts) {
    const list = [];
    const wanted = charts ? 4 + distance * 0.8 : Math.min(20, 5 + distance * 1.6);
    for (const time of charts ? [70, 60, 50, 42] : [62, 54, 46, 38, 30]) for (let start = 0; start + time <= 100; start += 4) {
        if (n === BALL && !charts) {
            if ((leg.scene === SCENE.hero || leg.scene === SCENE.bridge) && start < HOP_FADE * 100) continue;
            if (leg.scene + 1 === SCENE.bridge && start + time > 100 - HOP_FADE * 100) continue;
        }
        for (const lift of [3, 8, 14, 22, 32, 44, 58]) for (const forward of [0, 9, -9, 18, -18, 30, 44, 60]) for (const turn of charts ? [0] : [4, 0]) {
            const cost = (62 - time) * 0.05 + Math.abs(lift - wanted) * 0.07 + Math.abs(forward) * 0.05 + (turn ? 0 : 0.5) + Math.abs(start + time / 2 - 50) * 0.012 + next() * 1.6;
            list.push([cost, [start, time, lift, forward, turn]]);
        }
    }
    return list.sort((a, b) => a[0] - b[0]).map(([, route]) => route);
}

function plan(leg, mobile, budget, first = 0) {
    const { solids, tray } = getSolids(), edge = mobile ? 7 : 15, charts = leg.key.startsWith("c"), withTray = leg.scene === SCENE.contact;
    const still = (n) => leg.a[n].p.distanceTo(leg.b[n].p) < 1e-3 && leg.a[n].q.angleTo(leg.b[n].q) < 1e-3 && Math.abs(leg.a[n].s - leg.b[n].s) < 1e-3;
    const movers = NAMES.map((_, n) => n).filter((n) => !still(n)), onStage = (at) => Math.abs(at.p.x) < edge;
    const times = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS), boxes = times.map((f) => { const spot = place(); spot.position.x = trayX(f); return spot; });
    const size = (n) => solids[n].radius * (onStage(leg.a[n]) && onStage(leg.b[n]) ? 3 : 1);
    let best = null;
    const until = Date.now() + budget;
    for (let round = first; !best || (best.failed && Date.now() < until); round++) {
        const next = random(round * 7919 + 17 + leg.key.length * 31 + leg.scene), promoted = best?.stuck || [];
        const order = movers.map((n) => [size(n) + next() * (round ? 2.5 : 0) + (promoted.includes(n) ? 5 + next() * 4 : 0), n]).sort((a, b) => b[0] - a[0]).map(([, n]) => n);
        const routes = NAMES.map(() => null), done = NAMES.map((_, n) => n).filter(still), stuck = [];
        const tracks = NAMES.map((_, n) => times.map((f) => { const spot = place(); flyBlock(spot, n, leg.a[n], leg.b[n], f, null); return spot; }));
        const ballMany = (track) => times.map((f, i) => hopping(leg, f, mobile, track[i]));
        let many = ballMany(tracks[BALL]);
        const spot = place();
        /** 走这条路线，在第 i 步碰到别的东西多深 */
        const depthAt = (n, at, i) => {
            if (Math.abs(at.position.x) >= edge) return 0;
            const own = n === BALL && many[i] ? hopping(leg, times[i], mobile, at) : [at];
            let worst = 0;
            for (const self of own) {
                worst = Math.max(worst, buried(solids[n], self), intoWorld(leg, times[i], solids[n], self, mobile));
                if (withTray && worst <= LIMIT) worst = Math.max(worst, overlap(solids[n], self, tray, boxes[i], LIMIT));
                for (let m = 0; m < NAMES.length && worst <= LIMIT; m++) {
                    // 还没排的积木：开头多半还在原地，结尾多半已经到位
                    if (m === n || (!done.includes(m) && times[i] > 0.12 && times[i] < 0.88)) continue;
                    if (Math.abs(tracks[m][i].position.x) >= edge) continue;
                    for (const other of m === BALL && many[i] ? many[i] : [tracks[m][i]]) worst = Math.max(worst, overlap(solids[n], self, solids[m], other, LIMIT));
                }
                if (worst > LIMIT) break;
            }
            return worst;
        };
        for (const n of order) {
            const distance = leg.a[n].p.distanceTo(leg.b[n].p);
            let chosen = null, fallback = null, tried = 0, hot = STEPS >> 1;
            for (const route of candidates(leg, n, distance, next, charts)) {
                if (++tried > 2600) break;
                let clean = 0;
                // 上一条路线在哪一步撞的，就先查哪一步
                for (let k = 0; k <= STEPS; k++) {
                    const i = (hot + k) % (STEPS + 1);
                    flyBlock(spot, n, leg.a[n], leg.b[n], times[i], route);
                    if (depthAt(n, spot, i) > LIMIT) { hot = i; break; }
                    clean++;
                }
                if (clean > STEPS) { chosen = route; break; }
                if (!fallback || clean > fallback[0]) fallback = [clean, route];
            }
            if (!chosen) stuck.push(n);
            routes[n] = chosen || fallback[1];
            tracks[n].forEach((at, i) => flyBlock(at, n, leg.a[n], leg.b[n], times[i], routes[n]));
            if (n === BALL) many = ballMany(tracks[n]);
            done.push(n);
        }
        // 全排开了再用更密的步子复查一遍
        const failed = stuck.length || findClipping(leg, routes, mobile, 400).length;
        if (!best || failed < best.failed) best = { routes, failed, stuck, round };
    }
    return best;
}

if (process.argv[2] === "worker") {
    process.on("message", ({ mobile, key, budget, first }) => {
        const leg = legs(mobile).find((one) => one.key === key), found = plan(leg, mobile, budget, first);
        process.send({ mobile, key, routes: found.routes, failed: found.failed, round: found.round, clipping: findClipping(leg, found.routes, mobile, 400) });
    });
} else if (process.argv[2] === "--check") {
    const all = JSON.parse(readFileSync(FILE, "utf8"));
    let bad = 0;
    for (const mobile of [false, true]) for (const leg of legs(mobile)) {
        const clipping = findClipping(leg, all[mobile ? "phone" : "desktop"][leg.key], mobile, 400);
        bad += clipping.length;
        if (clipping.length) console.log(mobile ? "手机" : "电脑", leg.key, clipping.map(([pair, depth, f]) => `${pair} ${depth.toFixed(2)}@${f.toFixed(2)}`).join("  "));
    }
    console.log(bad ? `还有 ${bad} 处穿模` : "没有穿模");
    process.exitCode = bad ? 1 : 0;
} else {
    // 没点名的沿用原来的路线；后来新加的积木排在最后，它们在这些路线里都没出场
    const only = process.argv[3]?.split(","), before = only && JSON.parse(readFileSync(FILE, "utf8"));
    const jobs = [false, true].flatMap((mobile) => legs(mobile).map((leg) => ({ mobile, key: leg.key, budget: 1000 * Number(process.argv[2] || 25) }))).filter(({ key }) => !only || only.includes(key));
    // 要排的没几条时，每条让几个进程从不同的顺序同时试，取最好的
    for (let i = 0, count = jobs.length; jobs.length < 8 && count * 2 <= 8; i++) jobs.push({ ...jobs[i], first: 1000 * (1 + Math.floor(i / count)) });
    const result = { desktop: {}, phone: {} }, fewest = {};
    for (const layout of before ? Object.keys(result) : []) for (const [key, routes] of Object.entries(before[layout])) if (key !== "above") result[layout][key] = NAMES.map((_, n) => routes[n] ?? null);
    let bad = 0;
    await Promise.all(Array.from({ length: 8 }, () => new Promise((finish) => {
        const worker = fork(new URL(import.meta.url), ["worker"]), feed = () => { const job = jobs.shift(); if (job) worker.send(job); else { worker.kill(); finish(); } };
        worker.on("message", ({ mobile, key, routes, failed, round, clipping }) => {
            const id = `${mobile} ${key}`, last = fewest[id] ?? Infinity;
            if (clipping.length < last) {
                result[mobile ? "phone" : "desktop"][key] = routes;
                bad += clipping.length - (last === Infinity ? 0 : last);
                fewest[id] = clipping.length;
            }
            console.log(mobile ? "手机" : "电脑", key, `第 ${round + 1} 轮`, failed ? `${failed} 块没排开` : "排开了", clipping.slice(0, 6).map(([pair, depth, f]) => `${pair} ${depth.toFixed(2)}@${f.toFixed(2)}`).join("  "));
            feed();
        });
        feed();
    })));
    // 每屏谁压着谁：[下面那块, 上面那块]，指到下面那块时一起抬
    const { solids } = getSolids(), above = (mobile) => {
        const all = legs(mobile);
        return Array.from({ length: 7 }, (_, scene) => {
            const leg = all.find((one) => one.scene === Math.min(scene, 5)), pose = scene === 6 ? leg.b : leg.a, spots = NAMES.map(place), pairs = [];
            spots.forEach((spot, n) => { spot.position.copy(pose[n].p); spot.quaternion.copy(pose[n].q); spot.scale.setScalar(pose[n].s); });
            spots.forEach((spot, n) => {
                spot.position.y += 0.15;
                spots.forEach((other, m) => { if (m !== n && Math.abs(other.position.x) < 12 && overlap(solids[n], spot, solids[m], other) > LIMIT) pairs.push([n, m]); });
                spot.position.y -= 0.15;
            });
            // 从下往上排，叠了几层也能一路传上去
            return pairs.sort((a, b) => spots[a[0]].position.y - spots[b[0]].position.y);
        });
    };
    result.desktop.above = above(false);
    result.phone.above = above(true);
    const lines = Object.entries(result).map(([layout, plans]) => `"${layout}":{\n${Object.keys(plans).sort().map((key) => `"${key}":${JSON.stringify(plans[key])}`).join(",\n")}\n}`);
    writeFileSync(FILE, `{${lines.join(",\n")}}\n`);
    console.log(bad ? `还有 ${bad} 处穿模` : "没有穿模");
}
