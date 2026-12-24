import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CAR_SEATS, CAR_WHEELS } from "./poses.js";
import { clamp, ease, lerp } from "./shared.js";

/**
 * 四门溜背轿跑造型的积木车，照着实车照片量出来的：1 米约等于 1.14，轴距 3.42，车长 5.69。
 * 车身是一整张算出来的曲面，沿前门的两条门缝切成三块，上面再扣一块车顶。车头朝 +x。
 * 改了形状要重新跑 scripts/plan-home-stage.mjs。
 */
const NOSE = 2.8, TAIL = -2.89, WIDE = 1.12;
const ARCH = CAR_WHEELS.radius + 0.045;
const PI = Math.PI;

/** 经过这些点的平滑曲线，不会在两点之间冲过头。 */
function curve(points) {
    const sorted = [...points].sort((a, b) => a[0] - b[0]), xs = sorted.map(([x]) => x), ys = sorted.map(([, y]) => y);
    const slope = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
    const m = xs.map((_, i) => {
        const a = slope[i - 1], b = slope[i];
        return a === undefined ? b : b === undefined ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
    return (x) => {
        let i = 0;
        while (i < xs.length - 2 && x > xs[i + 1]) i++;
        const h = xs[i + 1] - xs[i], t = clamp((x - xs[i]) / h, 0, 1), s = 1 - t;
        return ys[i] * s * s * (1 + 2 * t) + ys[i + 1] * t * t * (3 - 2 * t) + (m[i] * s - m[i + 1] * t) * h * t * s;
    };
}
const bell = (x, middle, width) => Math.exp(-(((x - middle) / width) ** 2));
const arch = (v, n) => (1 - clamp(v, 0, 1) ** n) ** (1 / n);
/** 在 inside 和 outside 之间找分界点：test 在 inside 那头成立。 */
function edgeOf(test, inside, outside) {
    for (let i = 0; i < 16; i++) { const middle = (inside + outside) / 2; if (test(middle)) inside = middle; else outside = middle; }
    return inside;
}

// ---------- 车身 ----------
/** 中线高度：机盖、（车顶下面的）腰线、尾箱盖和翘起来的尾唇。 */
const deck = curve([[2.8, 0.68], [2.75, 0.765], [2.55, 0.838], [2.3, 0.9], [2, 0.968], [1.7, 1.024], [1.35, 1.083], [1, 1.12], [-1, 1.115], [-1.9, 1.11], [-2.4, 1.13], [-2.7, 1.155], [-2.782, 1.158], [-2.8, 1.11], [-2.815, 1.02], [-2.84, 0.9], [-2.87, 0.76], [-2.89, 0.62]]);
/** 侧面最宽的地方有多高，再往上就开始往里收。 */
const waist = curve([[2.8, 0.58], [2.6, 0.7], [2.3, 0.8], [1.71, 0.9], [1, 0.87], [0.2, 0.86], [-0.9, 0.9], [-1.71, 0.97], [-2.4, 0.95], [-2.75, 0.85], [-2.89, 0.56]]);
const under = curve([[2.8, 0.42], [2.792, 0.27], [2.755, 0.2], [2.62, 0.17], [2, 0.16], [-2.1, 0.16], [-2.5, 0.19], [-2.74, 0.255], [-2.85, 0.35], [-2.89, 0.46]]);
const topShape = curve([[2.8, 2.6], [1.7, 2.9], [1, 4], [-1, 4], [-1.8, 3.3], [-2.89, 3.4]]);
const sideShape = curve([[0.16, 0.945], [0.3, 0.972], [0.48, 0.957], [0.68, 0.977], [0.88, 1]]);
const width = (x) => WIDE * (x > 1.7 ? arch((x - 1.7) / (NOSE - 1.7), 2.7) : x < -1.85 ? arch((x + 1.85) / (TAIL + 1.85), 3.1) : 1) * (1 - 0.03 * bell(x, 0.15, 0.8));

function belly(x) {
    let y = under(x);
    for (const axle of CAR_WHEELS.axles) {
        const d = Math.abs(x - axle);
        if (d < ARCH) y = Math.max(y, CAR_WHEELS.radius + Math.sqrt(ARCH * ARCH - d * d));
    }
    return y;
}
/** 车身上表面。z 是离中线多远；轮子上方鼓起来一道。 */
function bodyTop(x, z) {
    const w = width(x) || 1e-4, v = Math.abs(z) / w, low = waist(x);
    const crest = 0.085 * bell(x, 1.78, 0.58) + 0.04 * bell(x, -1.85, 0.5);
    return low + (deck(x) - low) * arch(v, topShape(x)) + crest * bell(v, 0.75, 0.16);
}
const bodySide = (x, y) => width(x) * sideShape(y - waist(x) + 0.88);

const TOP_STEPS = 20, SIDE_STEPS = 12;
/** 车身在 x 处的半圈截面，从底部中线走到顶部中线；inset 是往里收多少，用来倒边。 */
function bodyRing(x, inset) {
    const w = width(x), bottom = belly(x) + inset, waistY = Math.max(waist(x) - inset * 0.5, bottom + 0.004), ring = [];
    const thin = Math.max(0, w - inset) / (w || 1), edge = Math.min(0.03, w * 0.2);
    for (const v of [0, 0.5, 1]) ring.push([bottom, (bodySide(x, bottom) - edge) * v * thin]);
    for (let i = 0; i <= SIDE_STEPS; i++) {
        const y = lerp(Math.min(bottom + edge * 0.6, waistY - 0.002), waistY, i / SIDE_STEPS);
        ring.push([y, bodySide(x, y) * thin]);
    }
    for (let i = 1; i <= TOP_STEPS; i++) {
        const z = w * Math.cos((i / TOP_STEPS) * (PI / 2));
        ring.push([Math.max(bodyTop(x, z) - inset, waistY + 0.002), z * thin]);
    }
    return ring;
}

// ---------- 车顶 ----------
const ROOF_FRONT = 1.3, ROOF_REAR = -2.56;
const roofLine = curve([[1.3, 1.118], [1.14, 1.165], [0.62, 1.415], [0.3, 1.565], [0.08, 1.632], [-0.27, 1.66], [-0.61, 1.65], [-0.92, 1.623], [-1.23, 1.574], [-1.54, 1.5], [-1.85, 1.407], [-2.15, 1.297], [-2.4, 1.203], [-2.56, 1.147]]);
const cabin = curve([[1.3, 0.93], [0.9, 0.955], [0, 0.965], [-0.9, 0.945], [-1.5, 0.885], [-2, 0.79], [-2.56, 0.66]]);
const roofWidth = (x) => cabin(x) * (x > 0.85 ? arch((x - 0.85) / (ROOF_FRONT + 0.008 - 0.85), 4.2) : x < -2.05 ? arch((x + 2.05) / (ROOF_REAR - 0.012 + 2.05), 2.6) : 1);
/** 车顶的横截面，从车窗下沿到正中：[离中线, 高度]，都是比例。侧窗往里斜，过了车顶边的弧线就很平。 */
const SECTION = new THREE.CatmullRomCurve3([[1, 0], [0.96, 0.25], [0.91, 0.5], [0.853, 0.72], [0.785, 0.855], [0.66, 0.93], [0.45, 0.972], [0.22, 0.994], [0, 1], [-0.22, 0.994]].map(([z, y]) => new THREE.Vector3(z, y, 0)), false, "centripetal");
const sectionAt = Array.from({ length: 401 }, (_, i) => SECTION.getPoint((i / 400) * (8 / 9)));
/** 车顶边那道车身色弧线的上沿，再往里就是玻璃。 */
const RAIL = 0.515;
/** 车顶曲面，t 从 0（车窗下沿）到 1（正中）。 */
function roofPoint(x, t, side = 1) {
    const at = clamp(t, 0, 1) * 400, k = Math.min(399, Math.floor(at)), a = sectionAt[k], b = sectionAt[k + 1], f = at - k;
    const w = roofWidth(x), base = bodyTop(x, w), top = Math.max(roofLine(x), bodyTop(x, 0) + 0.004), z = w * Math.max(0, lerp(a.x, b.x, f));
    return new THREE.Vector3(x, Math.max(base + (top - base) * lerp(a.y, b.y, f), bodyTop(x, z) + 0.004), z * side);
}
const ROOF_STEPS = 28;
function roofRing(x) {
    const w = roofWidth(x), ring = [];
    for (let i = 0; i <= 12; i++) { const z = (w * i) / 12; ring.push([bodyTop(x, z), z]); }
    for (let i = 1; i <= ROOF_STEPS; i++) { const { y, z } = roofPoint(x, i / ROOF_STEPS); ring.push([y, z]); }
    return ring;
}

// ---------- 把截面连成实心块 ----------
function loft(rings, xs, [seatX, seatY], ringAt) {
    const position = [], index = [], half = rings[0].length, around = half * 2 - 2;
    const loop = (ring) => [...ring, ...ring.slice(1, -1).reverse().map(([y, z]) => [y, -z])];
    rings.forEach((ring, i) => loop(ring).forEach(([y, z]) => position.push(xs[i] - seatX, y - seatY, z)));
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < around; j++) {
        const a = i * around + j, b = i * around + ((j + 1) % around), c = a + around, d = b + around;
        index.push(a, c, b, b, c, d);
    }
    // 两头封口：左右两半一一对应着连，凹进去的截面也不会连错
    for (const [i, flip] of [[0, false], [rings.length - 1, true]]) {
        const start = position.length / 3;
        loop(rings[i]).forEach(([y, z]) => position.push(xs[i] - seatX, y - seatY, z));
        for (let j = 0; j < half - 1; j++) {
            const mirror = (k) => start + ((around - k) % around), a = start + j, b = start + j + 1, c = mirror(j), d = mirror(j + 1);
            for (const [p, q, r] of [[a, b, c], [b, d, c]]) if (p !== q && q !== r && p !== r) index.push(...(flip ? [p, r, q] : [p, q, r]));
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(position.flatMap((_, i) => (i % 3 ? [] : [position[i], position[i + 1] + position[i + 2]])), 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    // 车身上表面的法线直接从曲面算，高光才是一条顺滑的线。ringAt(x) 返回 x 处的截面，倒边的地方返回空
    const normal = geometry.attributes.normal, e = 0.004;
    if (ringAt) xs.forEach((x, i) => {
        const before = ringAt(x - e, i), after = ringAt(x + e, i), ring = rings[i];
        if (!before || !after) return;
        for (let j = 5 + SIDE_STEPS; j < half; j++) {
            const [y0, z0] = ring[j - 1], [y1, z1] = j < half - 1 ? ring[j + 1] : [ring[j - 1][0], -ring[j - 1][1]];
            const slopeY = (after[j][0] - before[j][0]) / (2 * e), slopeZ = (after[j][1] - before[j][1]) / (2 * e), dy = y1 - y0, dz = z1 - z0;
            const nx = slopeY * dz - slopeZ * dy, length = Math.hypot(nx, dz, dy) || 1;
            normal.setXYZ(i * around + j, nx / length, -dz / length, dy / length);
            if (j < half - 1) normal.setXYZ(i * around + around - j, nx / length, -dz / length, -dy / length);
        }
    });
    return geometry;
}

const spread = (from, to, count) => Array.from({ length: count + 1 }, (_, i) => lerp(from, to, i / count));
/** 弧线两头要密一些，不然看得出棱角。 */
const rounded = (from, to, count) => Array.from({ length: count + 1 }, (_, i) => lerp(from, to, (1 - Math.cos((i / count) * PI)) / 2));
const BEVEL = [[0, 0.014], [0.004, 0.005], [0.014, 0]];

function bodyBlock(from, to, seat) {
    const cutRear = from > TAIL, cutFront = to < NOSE, stations = [];
    for (const x of spread(from, to, Math.ceil((to - from) / 0.09))) stations.push(x);
    for (const axle of CAR_WHEELS.axles) if (axle > from && axle < to) stations.push(...rounded(axle - ARCH, axle + ARCH, 22), axle - ARCH - 0.002, axle + ARCH + 0.002);
    // 车头车尾弯得急，截面要密一些，贴在上面的东西才服帖
    if (!cutFront) stations.push(...spread(2.15, 2.75, 18), ...spread(0, 1, 18).map((t) => NOSE - 0.5 * (1 - t) ** 2.6));
    if (!cutRear) stations.push(...spread(-2.8, -2.2, 18), ...spread(0, 1, 18).map((t) => TAIL + 0.5 * (1 - t) ** 2.6));
    const kept = [...new Set(stations.map((x) => Number(x.toFixed(4))))].sort((a, b) => a - b)
        .filter((x, i, all) => !i || x - all[i - 1] > 0.0015)
        .filter((x) => (!cutRear || x > from + 0.02) && (!cutFront || x < to - 0.02) && x < NOSE - 0.0005 && x > TAIL + 0.0005);
    const rows = [
        ...(cutRear ? BEVEL.map(([d, inset]) => [from + d, inset]) : [[TAIL + 0.0005, 0]]),
        ...kept.map((x) => [x, 0]),
        ...(cutFront ? BEVEL.map(([d, inset]) => [to - d, inset]).reverse() : [[NOSE - 0.0005, 0]]),
    ];
    return loft(rows.map(([x, inset]) => bodyRing(x, inset)), rows.map(([x]) => x), seat, (x, i) => (rows[i][1] || x > NOSE - 0.02 || x < TAIL + 0.02 ? null : bodyRing(x, 0)));
}

function roofBlock(seat) {
    const xs = rounded(ROOF_REAR, ROOF_FRONT, 52);
    return loft(xs.map(roofRing), xs, seat);
}

/** 车身的四块积木：[名字, 形状]。 */
export function createCarGeometries() {
    const [rearCut, frontCut] = CAR_WHEELS.cuts;
    return {
        slab: bodyBlock(rearCut, frontCut, CAR_SEATS.slab),
        nose: bodyBlock(frontCut, NOSE, CAR_SEATS.nose),
        tail: bodyBlock(TAIL, rearCut, CAR_SEATS.tail),
        roof: roofBlock(CAR_SEATS.roof),
    };
}

// ---------- 贴在表面的细节：车窗、车灯、进气口 ----------
const smooth = (points, count = 48) => new THREE.CatmullRomCurve3(points.map(([a, b]) => new THREE.Vector3(a, b, 0)), true, "centripetal").getPoints(count).slice(0, -1).map(({ x, y }) => [x, y]);

const CORE = new THREE.Vector3(0, 0.75, 0);
/** 按顶点表和三角形表做一张贴面：浮在曲面外 lift 高，法线直接从曲面算，所以没有棱角。 */
function surface(params, triangles, at, lift, [seatX, seatY], core = CORE) {
    const position = [], normal = [], index = [], e = 0.004, du = new THREE.Vector3(), dv = new THREE.Vector3(), out = new THREE.Vector3();
    const points = params.map(([a, b]) => {
        const p = at(a, b);
        du.copy(at(a + e, b)).sub(at(a - e, b));
        dv.copy(at(a, b + e)).sub(at(a, b - e));
        const n = du.clone().cross(dv).normalize();
        if (n.dot(out.copy(p).sub(core)) < 0) n.negate();
        p.addScaledVector(n, lift);
        position.push(p.x - seatX, p.y - seatY, p.z);
        normal.push(n.x, n.y, n.z);
        return [p, n];
    });
    for (const [a, b, c] of triangles) {
        const outside = du.copy(points[b][0]).sub(points[a][0]).cross(dv.copy(points[c][0]).sub(points[a][0])).dot(points[a][1]) > 0;
        index.push(...(outside ? [a, b, c] : [a, c, b]));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setIndex(index);
    return geometry;
}
/** 把一个平面图形铺到曲面上，at(a, b) 给出曲面上的点。铺上去以后边长超过 detail 的三角形对半切，急弯处才不会陷进车身。 */
function decal(outline, at, lift, seat, detail = 0.08) {
    const flat = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)))), p = flat.attributes.position;
    const params = Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i)]), spots = params.map(([a, b]) => at(a, b)), halves = new Map(), done = [];
    const half = (i, j) => {
        const key = i < j ? `${i},${j}` : `${j},${i}`;
        if (!halves.has(key)) {
            const middle = [(params[i][0] + params[j][0]) / 2, (params[i][1] + params[j][1]) / 2];
            halves.set(key, params.push(middle) - 1);
            spots.push(at(...middle));
        }
        return halves.get(key);
    };
    const queue = Array.from({ length: flat.index.count / 3 }, (_, i) => [0, 1, 2].map((k) => flat.index.getX(i * 3 + k)));
    while (queue.length) {
        const triangle = queue.pop(), sizes = [0, 1, 2].map((k) => spots[triangle[k]].distanceTo(spots[triangle[(k + 1) % 3]])), longest = sizes.indexOf(Math.max(...sizes));
        if (sizes[longest] <= detail || params.length > 2500) { done.push(triangle); continue; }
        const [i, j, k] = [0, 1, 2].map((n) => triangle[(longest + n) % 3]), middle = half(i, j);
        queue.push([i, middle, k], [middle, j, k]);
    }
    return surface(params, done, at, lift, seat);
}

/** 沿着一串点画一条细缝。 */
function seam(points, half, at, lift, seat) {
    const path = new THREE.CatmullRomCurve3(points.map(([a, b]) => new THREE.Vector3(a, b, 0)), false, "centripetal"), count = 36, params = [], cells = [];
    for (let i = 0; i <= count; i++) {
        const { x, y } = path.getPoint(i / count), along = path.getTangent(i / count);
        params.push([x - along.y * half, y + along.x * half], [x + along.y * half, y - along.x * half]);
        if (i) cells.push([i * 2 - 2, i * 2 - 1, i * 2], [i * 2 - 1, i * 2 + 1, i * 2]);
    }
    return surface(params, cells, at, lift, seat);
}

const within = (x, y, z) => y > under(x) && y < bodyTop(x, z) && Math.abs(z) < (y < waist(x) ? bodySide(x, y) : width(x));
/** 正对着车头、车尾、侧面、从上往下看过去时的车身表面。 */
const front = (z, y) => new THREE.Vector3(edgeOf((x) => within(x, y, z), 1.6, NOSE), y, z);
const rear = (z, y) => new THREE.Vector3(edgeOf((x) => within(x, y, z), -1.6, TAIL), y, z);
const flank = (side) => (x, y) => new THREE.Vector3(x, y, side * (y < waist(x) ? bodySide(x, y) : edgeOf((z) => bodyTop(x, z) > y, 0.4 * width(x), width(x))));
const above = (x, z) => new THREE.Vector3(x, bodyTop(x, z), z);
const mirrored = (outline) => outline.map(([a, b]) => [-a, b]);
const pill = (x0, y0, x1, y1, r = 0.012) => smooth([[x0 + r, y0], [x1 - r, y0], [x1, y0 + r], [x1, y1 - r], [x1 - r, y1], [x0 + r, y1], [x0, y1 - r], [x0, y0 + r]], 40);

// 侧窗的下沿和上沿（侧面看过去的高度），后面收成一滴水的尾巴
const WINDOW = [-1.72, 0.93];
const windowLow = curve([[0.93, 1.112], [0.4, 1.12], [-0.4, 1.128], [-1.23, 1.15], [-1.55, 1.19], [-1.72, 1.268]]);
const windowHigh = curve([[0.93, 1.13], [0.62, 1.258], [0.2, 1.445], [0, 1.495], [-0.25, 1.527], [-0.5, 1.533], [-0.95, 1.505], [-1.32, 1.442], [-1.6, 1.352], [-1.69, 1.303], [-1.72, 1.272]]);

/** 各块积木上的细节：{ 积木名: { 材质名: 形状 } }。坐标都是照片上量的。 */
export function createCarDetails() {
    const { slab, nose, tail, roof } = CAR_SEATS, [rearAxle, frontAxle] = CAR_WHEELS.axles, sides = [1, -1];
    const join = (list) => mergeGeometries(list.map((geometry) => { 
        geometry.deleteAttribute("uv");
        if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i));
        return geometry;
     }));
    const pair = (outline, at, lift, seat, detail) => [outline, mirrored(outline)].map((shape) => decal(shape, at, lift, seat, detail));
    const onSides = (make) => sides.flatMap((side) => make(flank(side), side));
    // 轮拱里面是黑的，不会从车底看穿
    const core = (axle, [seatX, seatY]) => {
        const half = new THREE.Shape().absarc(0, 0, ARCH - 0.003, -0.25, PI + 0.25, false);
        return new THREE.ExtrudeGeometry(half, { depth: 1.2, bevelEnabled: false, curveSegments: 28 }).translate(axle - seatX, CAR_WHEELS.radius - seatY, -0.6);
    };

    // 车头：大灯、竖着的导风口、下格栅和两侧的车身色饰条
    const lamp = smooth([[1.07, 0.795], [1.06, 0.852], [0.975, 0.877], [0.85, 0.842], [0.72, 0.772], [0.615, 0.71], [0.6, 0.688], [0.66, 0.67], [0.8, 0.655], [0.95, 0.66], [1.035, 0.712]], 64);
    const strip = smooth([[1.0, 0.768], [0.86, 0.742], [0.72, 0.713], [0.635, 0.692], [0.72, 0.7], [0.86, 0.727], [1.0, 0.75]], 48);
    const bulb = (z, y) => smooth([[z - 0.014, y - 0.012], [z + 0.012, y - 0.014], [z + 0.015, y + 0.01], [z - 0.011, y + 0.013]], 16);
    const blade = smooth([[0.9, 0.832], [0.82, 0.798], [0.7, 0.735], [0.78, 0.762], [0.86, 0.79]], 28);
    const gill = smooth([[2.475, 0.55], [2.42, 0.605], [2.33, 0.6], [2.335, 0.55], [2.375, 0.43], [2.425, 0.345], [2.465, 0.39]]);
    const grille = [[-0.47, 0.478], [0.47, 0.478], [0.61, 0.44], [0.8, 0.31], [0.9, 0.262], [0.88, 0.215], [0.7, 0.19], [-0.7, 0.19], [-0.88, 0.215], [-0.9, 0.262], [-0.8, 0.31], [-0.61, 0.44]];
    const hook = [[0.745, 0.262], [0.7, 0.325], [0.49, 0.44], [0.385, 0.438], [0.375, 0.385], [0.46, 0.402], [0.655, 0.312], [0.64, 0.29], [0.36, 0.318], [0.36, 0.262]];
    // 车尾：一整条贯穿尾灯，两头往上翘成叶子形
    const housing = smooth([[0, 0.94], [0.34, 0.944], [0.47, 0.98], [0.6, 1.022], [0.8, 1.018], [0.95, 0.985], [1.035, 0.935], [0.96, 0.895], [0.8, 0.88], [0.4, 0.88], [0, 0.88], [-0.4, 0.88], [-0.8, 0.88], [-0.96, 0.895], [-1.035, 0.935], [-0.95, 0.985], [-0.8, 1.018], [-0.6, 1.022], [-0.47, 0.98], [-0.34, 0.944]], 140);
    const line = pill(-0.94, 0.893, 0.94, 0.913, 0.008);
    const loop = smooth([[0.55, 0.985], [0.64, 1.006], [0.8, 1.002], [0.93, 0.972], [1.0, 0.937], [0.93, 0.905], [0.9, 0.916], [0.95, 0.938], [0.9, 0.963], [0.79, 0.986], [0.65, 0.989]], 60);
    const diffuser = smooth([[0, 0.655], [0.58, 0.655], [0.76, 0.615], [0.88, 0.54], [0.95, 0.45], [0.95, 0.32], [0.7, 0.275], [0, 0.275], [-0.7, 0.275], [-0.95, 0.32], [-0.95, 0.45], [-0.88, 0.54], [-0.76, 0.615], [-0.58, 0.655]], 90);
    const fang = smooth([[0.93, 0.4], [0.87, 0.49], [0.76, 0.565], [0.62, 0.59], [0.49, 0.57], [0.45, 0.48], [0.46, 0.36], [0.5, 0.36], [0.51, 0.47], [0.57, 0.52], [0.7, 0.515], [0.82, 0.45], [0.89, 0.37]], 60);

    const columns = rounded(ROOF_REAR, ROOF_FRONT, 52);
    /** 贴在车顶上的玻璃：格子和车顶那块对齐，不会露出底下的颜色。 */
    const sheet = (xs, from, to, across, at, lift) => {
        const params = xs.flatMap((x) => Array.from({ length: across + 1 }, (_, i) => [x, lerp(from(x), to(x), i / across)])), cells = [];
        for (let r = 0; r < xs.length - 1; r++) for (let i = 0; i < across; i++) {
            const a = r * (across + 1) + i, b = a + across + 1;
            cells.push([a, a + 1, b], [a + 1, b + 1, b]);
        }
        return surface(params, cells, at, lift, roof);
    };
    const heightToT = (x, y) => edgeOf((t) => roofPoint(x, t).y < y, 0, RAIL - 0.02);
    const windowSteps = [WINDOW[0], ...spread(WINDOW[0], WINDOW[0] + 0.12, 5).slice(1), ...columns.filter((x) => x > WINDOW[0] + 0.14 && x < WINDOW[1] - 0.02), WINDOW[1]];
    const glassEnd = [ROOF_REAR + 0.17, ROOF_FRONT - 0.006];
    const overRoof = (x, t) => (t <= 1 ? roofPoint(x, t) : roofPoint(x, 2 - t, -1));

    return {
        nose: {
            dark: join([...pair(lamp, front, 0.006, nose, 0.06), decal(grille, front, 0.014, nose, 0.06), core(frontAxle, nose),
                ...onSides((at) => [
                    decal(gill, at, 0.008, nose, 0.06),
                    decal([[2.7, 0.3], [2.4, 0.25], [2.165, 0.21], [2.165, 0.18], [2.45, 0.185], [2.72, 0.22]], at, 0.008, nose, 0.06),
                    decal([[1.36, 0.8], [1.04, 0.8], [1.022, 0.79], [1.022, 0.722], [1.12, 0.728], [1.2, 0.75], [1.3, 0.772]], at, 0.006, nose),
                    decal([[1.26, 0.166], [1.01, 0.166], [1.01, 0.29], [1.1, 0.292], [1.2, 0.31], [1.262, 0.33]], at, 0.007, nose),
                    seam([[1.04, 1.085], [1.35, 1.035], [1.75, 0.985], [2.1, 0.9], [2.3, 0.86]], 0.0035, at, 0.004, nose),
                ]),
                seam([[2.38, 0.86], [2.55, 0.6], [2.62, 0.3], [2.635, 0], [2.62, -0.3], [2.55, -0.6], [2.38, -0.86]], 0.0035, above, 0.004, nose)]),
            chrome: join([...pair(blade, front, 0.011, nose, 0.06), ...[[0.985, 0.82], [0.91, 0.806], [0.965, 0.703], [0.885, 0.695]].flatMap(([z, y]) => pair(bulb(z, y), front, 0.013, nose, 0.06)), decal(smooth([[-0.05, 0.788], [0.05, 0.788], [0.058, 0.803], [0.05, 0.818], [-0.05, 0.818], [-0.058, 0.803]], 30), front, 0.012, nose, 0.06)]),
            light: join(pair(strip, front, 0.013, nose, 0.06)),
            paint: join(pair(hook, front, 0.024, nose, 0.06)),
        },
        slab: {
            dark: join(onSides((at, side) => [
                decal(pill(-0.262, 0.166, 0.992, 0.292, 0.006), at, 0.007, slab),
                decal(pill(-0.16, 0.888, 0.09, 0.926), at, 0.005, slab, 0.06),
                new THREE.SphereGeometry(1, 16, 10).scale(0.055, 0.032, 0.13).rotateX(-side * 0.45).translate(0.66 - slab[0], 1.115 - slab[1], side * 1.06),
                new THREE.SphereGeometry(1, 20, 10).scale(0.138, 0.024, 0.132).translate(0.63 - slab[0], 1.158 - slab[1], side * 1.16),
            ])),
            // 后视镜外壳
            paint: join(sides.map((side) => new THREE.SphereGeometry(1, 24, 16).scale(0.14, 0.076, 0.135).translate(0.63 - slab[0], 1.196 - slab[1], side * 1.16))),
        },
        tail: {
            dark: join([decal(housing, rear, 0.007, tail, 0.06), decal(diffuser, rear, 0.014, tail, 0.06), core(rearAxle, tail),
                ...onSides((at) => [
                    decal([[-0.278, 0.166], [-0.278, 0.292], [-1.05, 0.292], [-1.2, 0.305], [-1.262, 0.325], [-1.262, 0.166]], at, 0.007, tail),
                    decal(pill(-1.3, 0.907, -1.05, 0.945), at, 0.005, tail, 0.06),
                    decal([[-2.5, 0.5], [-2.6, 0.72], [-2.625, 0.69], [-2.58, 0.55]], at, 0.007, tail),
                    decal([[-2.17, 0.185], [-2.17, 0.29], [-2.3, 0.31], [-2.42, 0.345], [-2.52, 0.4], [-2.6, 0.465], [-2.68, 0.545], [-2.72, 0.5], [-2.72, 0.3], [-2.6, 0.225], [-2.4, 0.19]], at, 0.01, tail),
                    seam([[-1.42, 1.09], [-1.46, 0.98], [-1.38, 0.76], [-1.24, 0.52], [-1.02, 0.3]], 0.0045, at, 0.004, tail),
                ])]),
            red: join([decal(line, rear, 0.013, tail, 0.06), ...pair(loop, rear, 0.013, tail, 0.06)]),
            paint: join(pair(fang, rear, 0.024, tail, 0.06)),
        },
        roof: {
            glass: join([
                ...sides.map((side) => sheet(windowSteps, (x) => heightToT(x, windowLow(x)), (x) => heightToT(x, windowHigh(x)), 14, (x, t) => roofPoint(x, t, side), 0.009)),
                sheet([glassEnd[0], ...columns.filter((x) => x > glassEnd[0] + 0.01 && x < glassEnd[1] - 0.01), glassEnd[1]], () => RAIL, () => 2 - RAIL, 28, overRoof, 0.007),
                // 车顶前面的激光雷达
                new THREE.SphereGeometry(1, 28, 14).scale(0.17, 0.05, 0.16).translate(0.06 - roof[0], 1.645 - roof[1], 0),
            ]),
            dark: join(sides.flatMap((side) => [
                // 前后门之间的黑柱子，以及后三角窗的隔条
                sheet([-0.44, -0.33, -0.22], (x) => heightToT(x, windowLow(x)), (x) => heightToT(x, windowHigh(x)), 14, (x, t) => roofPoint(x, t, side), 0.013),
                sheet([-1.335, -1.315], (x) => heightToT(x, windowLow(x)), (x) => heightToT(x, windowHigh(x)), 10, (x, t) => roofPoint(x, t, side), 0.013),
            ])),
        },
    };
}

/** 轮毂：五组交叉的细辐条，装在轮子两面。半径按没缩放过的轮子算。 */
export function createRimGeometry(radius, thick) {
    const shapes = [], ring = new THREE.Shape();
    ring.absarc(0, 0, radius * 0.82, 0, PI * 2);
    ring.holes.push(new THREE.Path().absarc(0, 0, radius * 0.775, 0, PI * 2, true));
    shapes.push(ring, new THREE.Shape().absarc(0, 0, radius * 0.15, 0, PI * 2));
    const bar = (from, to, wide) => {
        const [ax, ay] = from, [bx, by] = to, length = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / length) * wide, ny = ((bx - ax) / length) * wide;
        shapes.push(new THREE.Shape([[ax + nx, ay + ny], [bx + nx * 0.8, by + ny * 0.8], [bx - nx * 0.8, by - ny * 0.8], [ax - nx, ay - ny]].map((p) => new THREE.Vector2(...p))));
    };
    const at = (r, a) => [Math.cos(a) * r * radius, Math.sin(a) * r * radius];
    for (let i = 0; i < 5; i++) for (const lean of [-1, 1]) {
        const a = (i / 5) * PI * 2 + PI / 2;
        bar(at(0.08, a + lean * 0.9), at(0.79, a + lean * 0.4), radius * 0.05);
        bar(at(0.46, a + lean * 0.34), at(0.79, a + lean * 0.06), radius * 0.036);
    }
    const face = new THREE.ExtrudeGeometry(shapes, { depth: 0.014, bevelEnabled: false, curveSegments: 28 });
    face.rotateX(-PI / 2).translate(0, thick / 2 + 0.004, 0);
    return mergeGeometries([face, face.clone().rotateX(PI)]);
}

/** 刹车卡钳：轮毂后面的一小段黄色，不跟着轮子转。front 朝哪边由轮子决定。 */
export function createCaliperGeometry(radius, thick) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, radius * 0.68, -0.5, 0.5, false);
    shape.absarc(0, 0, radius * 0.4, 0.5, -0.5, true);
    const face = new THREE.ShapeGeometry(shape, 12).rotateX(-PI / 2).translate(0, thick / 2 + 0.003, 0);
    return mergeGeometries([face, face.clone().rotateX(PI)]);
}
