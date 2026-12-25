/** 首页积木的碰撞检查：把每块积木切成小格子，算两块互相插进去多深。plan-home-stage.mjs 和测试共用。 */
import * as THREE from "three";
import { createBlockGeometries, createTray } from "../src/components/home/stage/blocks.js";
import { blendHop, flyBlock, HOP_FADE, parkSpread, resolvePose, trayX } from "../src/components/home/stage/motion.js";
import { BRIDGE_HOPS, CHART_KINDS, chartPose, heroHops, SCENE, scenePoses, solidWorld, worldRise } from "../src/components/home/stage/poses.js";

/** 插进去不到这么深（方积木宽 1）算贴着，看不出来。 */
export const TOUCHING = 0.06;

function createSolid(name, geometry, step) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry, p = flat.attributes.position.array;
    flat.computeBoundingBox();
    flat.computeBoundingSphere();
    const { min, max } = flat.boundingBox, size = max.clone().sub(min);
    const origin = [min.x - step * 1.513, min.y - step * 1.521, min.z - step * 1.507];
    const count = size.toArray().map((v) => Math.ceil(v / step) + 4), [nx, ny, nz] = count;
    // 沿 z 方向数穿过几层表面，奇数层就是在里面
    const hits = Array.from({ length: nx * ny }, () => []);
    for (let t = 0; t < p.length; t += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(t, t + 9), d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (Math.abs(d) < 1e-12) continue;
        const from = (v, o) => Math.max(0, Math.ceil((v - o) / step)), to = (v, o, n) => Math.min(n - 1, Math.floor((v - o) / step));
        for (let i = from(Math.min(ax, bx, cx), origin[0]); i <= to(Math.max(ax, bx, cx), origin[0], nx); i++) {
            for (let j = from(Math.min(ay, by, cy), origin[1]); j <= to(Math.max(ay, by, cy), origin[1], ny); j++) {
                const x = origin[0] + i * step, y = origin[1] + j * step;
                const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
                if (u >= 0 && v >= 0 && u + v <= 1) hits[i * ny + j].push(u * az + v * bz + (1 - u - v) * cz);
            }
        }
    }
    const surface = new Map(), cell = 0.2, key = (x, y, z) => `${x},${y},${z}`;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
    for (let t = 0; t < p.length; t += 9) {
        a.fromArray(p, t); b.fromArray(p, t + 3); c.fromArray(p, t + 6);
        const m = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.07);
        for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) {
            q.copy(a).addScaledVector(b, i / m).addScaledVector(a, -i / m).addScaledVector(c, j / m).addScaledVector(a, -j / m);
            const k = key(...q.toArray().map((v) => Math.floor(v / cell)));
            if (!surface.has(k)) surface.set(k, []);
            surface.get(k).push(q.x, q.y, q.z);
        }
    }
    const depth = new Float32Array(nx * ny * nz), points = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const layers = hits[i * ny + j].sort((m, n) => m - n).filter((z, k, all) => !k || z - all[k - 1] > 1e-5);
        for (let k = 0; k < nz; k++) {
            const x = origin[0] + i * step, y = origin[1] + j * step, z = origin[2] + k * step;
            if (layers.filter((layer) => layer < z).length % 2 === 0) continue;
            let best = cell * cell;
            const at = [x, y, z].map((v) => Math.floor(v / cell));
            for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) for (let dz = -1; dz < 2; dz++) {
                const near = surface.get(key(at[0] + dx, at[1] + dy, at[2] + dz)) || [];
                for (let n = 0; n < near.length; n += 3) best = Math.min(best, (near[n] - x) ** 2 + (near[n + 1] - y) ** 2 + (near[n + 2] - z) ** 2);
            }
            depth[(i * ny + j) * nz + k] = Math.sqrt(best);
            points.push([x, y, z, Math.sqrt(best)]);
        }
    }
    points.sort((m, n) => n[3] - m[3]);
    return { name, step, origin, count, depth, points, thin: Math.min(size.x, size.y, size.z), box: flat.boundingBox, centre: flat.boundingSphere.center, radius: flat.boundingSphere.radius };
}

const matrix = new THREE.Matrix4(), inverse = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3();
const centre = (out, solid, at) => out.copy(solid.centre).multiplyScalar(at.scale.x).applyQuaternion(at.quaternion).add(at.position);

/** 两块互相插进去多深；超过 enough 就不再往下算。 */
export function overlap(A, a, B, b, enough = Infinity) {
    if (centre(v, A, a).distanceTo(centre(w, B, b)) >= A.radius * a.scale.x + B.radius * b.scale.x) return 0;
    if (A.thin > B.thin) [A, a, B, b] = [B, b, A, a];
    matrix.compose(a.position, a.quaternion, a.scale);
    const e = inverse.compose(b.position, b.quaternion, b.scale).invert().multiply(matrix).elements, [nx, ny, nz] = B.count, { origin, step } = B;
    let best = 0;
    for (const [x, y, z, d] of A.points) {
        if (d * a.scale.x <= best || best > enough) break; // 从最深的点往外查
        const i = Math.round((e[0] * x + e[4] * y + e[8] * z + e[12] - origin[0]) / step);
        const j = Math.round((e[1] * x + e[5] * y + e[9] * z + e[13] - origin[1]) / step);
        const k = Math.round((e[2] * x + e[6] * y + e[10] * z + e[14] - origin[2]) / step);
        if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) continue;
        best = Math.max(best, Math.min(d * a.scale.x, B.depth[(i * ny + j) * nz + k] * b.scale.x));
    }
    return best;
}

/** 插进地面或墙里多深。 */
export function buried(solid, at) {
    const { min, max } = solid.box;
    let worst = 0;
    for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).multiplyScalar(at.scale.x).applyQuaternion(at.quaternion).add(at.position);
        const back = Math.min(1.6, Math.max(0, -4.4 - v.z)), floor = 1.6 - Math.sqrt(1.6 ** 2 - back ** 2);
        worst = Math.max(worst, floor - v.y, -6 - v.z);
    }
    return worst;
}

/** 插进布景（poses.js 的 solidWorld）里多深。布景里的东西一直在动，所以整块地方都算占着，从地上慢慢长高。 */
export function intoWorld(leg, f, solid, at, mobile) {
    let worst = 0;
    for (const scene of leg.key.startsWith("c") ? [SCENE.charts] : [leg.scene, leg.scene + 1]) {
        const rise = leg.key.startsWith("c") ? 1 : Math.min(1, 1.6 * worldRise(scene, leg.scene + f));
        if (!rise) continue;
        corners.makeEmpty();
        const { min, max } = solid.box;
        for (let i = 0; i < 8; i++) corners.expandByPoint(v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).multiplyScalar(at.scale.x).applyQuaternion(at.quaternion).add(at.position));
        for (const [x0, x1, y0, y1, z0, z1] of solidWorld(scene, mobile)) {
            if (y0 && rise < 1.6 / 3) continue;
            const top = y0 ? y1 : y1 * rise;
            worst = Math.max(worst, Math.min(corners.max.x - x0, x1 - corners.min.x, corners.max.y - y0, top - corners.min.y, corners.max.z - z0, z1 - corners.min.z));
        }
    }
    return worst;
}
const corners = new THREE.Box3();

const geometries = createBlockGeometries();
export const NAMES = geometries.map(([name]) => name);
export const BLOCKS = geometries.map(([name, geometry]) => { geometry.computeBoundingBox(); return [name, -geometry.boundingBox.min.y]; });
let solids, tray;
/** 细的积木用更密的格子，不然会漏。 */
export function getSolids() {
    if (!solids) {
        const fine = { rl: 0.045, rr: 0.045, bar: 0.045, flap: 0.04, seal: 0.05 };
        solids = geometries.map(([name, geometry]) => createSolid(name, geometry, fine[name] || 0.09));
        const [frame] = createTray(() => new THREE.MeshBasicMaterial()).children;
        frame.geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
        tray = createSolid("tray", frame.geometry, 0.07);
    }
    return { solids, tray };
}

export const place = () => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(1, 1, 1) });

/** 所有要编排的路线：换屏，以及图表那屏四种图互相切换。key 和 routes.json 一致。aspect 是屏幕的宽高比，不写就是一般的屏幕。 */
export function legs(mobile, aspect) {
    const spread = parkSpread(mobile, aspect), pose = (definition) => resolvePose(definition, BLOCKS, spread);
    const scenes = scenePoses(mobile).map(pose), charts = CHART_KINDS.map((_, kind) => pose(chartPose(kind, mobile)));
    const list = [];
    for (let i = 0; i < scenes.length - 1; i++) {
        const variants = i === SCENE.charts || i + 1 === SCENE.charts ? charts.map((_, kind) => kind) : [null];
        for (const kind of variants) {
            list.push({ key: kind === null ? `${i}` : `${i}.${kind}`, scene: i, a: i === SCENE.charts ? charts[kind] : scenes[i], b: i + 1 === SCENE.charts ? charts[kind] : scenes[i + 1] });
        }
    }
    charts.forEach((a, kind) => list.push({ key: `c${kind}`, scene: SCENE.charts, a, b: charts[(kind + 1) % charts.length] }));
    return list;
}

/** 小球在跳的那屏附近，它可能在的所有位置。返回 null 表示它这时老实走路线。 */
export function hopping(leg, f, mobile, resting) {
    if (leg.key.startsWith("c")) return null;
    const at = leg.scene + f;
    for (const [scene, hops] of [[SCENE.hero, heroHops(mobile)], [SCENE.bridge, BRIDGE_HOPS]]) {
        const away = Math.abs(at - scene);
        if (away >= HOP_FADE) continue;
        // 每秒查 15 个位置；碰到时球会压扁，这里按没压扁的球算
        return Array.from({ length: Math.ceil(hops.seconds * 15) }, (_, i) => {
            const spot = place(), hop = hops.at(i / 15);
            spot.position.copy(resting.position);
            blendHop(spot.position, { x: hop.x, y: hop.y + hop.sink }, away);
            return spot;
        });
    }
    return null;
}

/** 沿一条路线从头走到尾，报告所有穿模：[哪两块, 多深, 进度]。 */
export function findClipping(leg, routes, mobile, steps = 60, edge = mobile ? 7 : 15) {
    const { solids: all, tray: box } = getSolids(), spots = all.map(place), boxSpot = place(), worst = new Map();
    const report = (pair, depth, f) => { if (depth > TOUCHING && depth > (worst.get(pair)?.[1] || 0)) worst.set(pair, [pair, depth, f]); };
    for (let step = 0; step <= steps; step++) {
        const f = step / steps, onStage = [];
        spots.forEach((spot, n) => { flyBlock(spot, n, leg.a[n], leg.b[n], f, routes[n]); if (Math.abs(spot.position.x) < edge) onStage.push(n); });
        const ball = NAMES.indexOf("ball"), many = hopping(leg, f, mobile, spots[ball]);
        for (const n of onStage) {
            const own = n === ball && many ? many : [spots[n]];
            for (const spot of own) {
                report(`${NAMES[n]}-地面`, buried(all[n], spot), f);
                report(`${NAMES[n]}-布景`, intoWorld(leg, f, all[n], spot, mobile), f);
                for (const m of onStage) if (m !== n && (m < n || own === many) && !(m === ball && many)) report(`${NAMES[Math.min(m, n)]}-${NAMES[Math.max(m, n)]}`, overlap(all[n], spot, all[m], spots[m]), f);
                if (leg.scene === SCENE.contact && !leg.key.startsWith("c")) { boxSpot.position.x = trayX(f); report(`${NAMES[n]}-木盒`, overlap(all[n], spot, box, boxSpot), f); }
            }
        }
    }
    return [...worst.values()].sort((m, n) => n[1] - m[1]);
}
