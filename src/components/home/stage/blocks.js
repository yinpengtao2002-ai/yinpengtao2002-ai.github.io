import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createCarGeometries } from "./car.js";

const HALF = Math.PI / 2;
const PI = Math.PI;

export const COLORS = {
    blue: "#2447c6", red: "#e2412b", yellow: "#f4b41f", pink: "#f0a59c", plum: "#8c2748", green: "#1f8256",
    cream: "#f6efe0", black: "#1d1c1a", orange: "#ee7a2c", sky: "#8fb8e8", bay: "#1593ad",
};

const box = (w, h, d) => new RoundedBoxGeometry(w, h, d, 5, Math.min(0.075, h * 0.2));

function cylinder(r, h, bevel = 0.05) {
    const points = [new THREE.Vector2(0, -h / 2)];
    for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * HALF;
        points.push(new THREE.Vector2(r - bevel + Math.sin(a) * bevel, -h / 2 + bevel - Math.cos(a) * bevel));
    }
    for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * HALF;
        points.push(new THREE.Vector2(r - bevel + Math.cos(a) * bevel, h / 2 - bevel + Math.sin(a) * bevel));
    }
    points.push(new THREE.Vector2(0, h / 2));
    return new THREE.LatheGeometry(points, 56);
}

function extrude(draw, depth, bevel = 0.06) {
    const shape = new THREE.Shape();
    draw(shape);
    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 40,
    });
    geometry.translate(0, 0, -(depth - 2 * bevel) / 2);
    return geometry;
}

const polygon = (points) => (s) => {
    points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
};

// Lucas 五个字母：等宽笔画的几何字形，直接画出来，不依赖任何字体。
const STROKE = 0.68;
const XH = 2.5;
const R = XH / 2;
const BASE = -XH / 2;
const letters = {
    L: polygon([[-1, -1.75], [1, -1.75], [1, -1.75 + STROKE], [-1 + STROKE, -1.75 + STROKE], [-1 + STROKE, 1.75], [-1, 1.75]]),
    u(s) {
        const w = 1.12;
        s.moveTo(-w, R); s.lineTo(-w, BASE + w); s.absarc(0, BASE + w, w, PI, 2 * PI, false); s.lineTo(w, R);
        s.lineTo(w - STROKE, R); s.lineTo(w - STROKE, BASE + w); s.absarc(0, BASE + w, w - STROKE, 0, -PI, true); s.lineTo(-w + STROKE, R);
        s.closePath();
    },
    c(s) {
        const open = 0.8;
        s.absarc(0.12, 0, R, open, 2 * PI - open, false);
        s.absarc(0.12, 0, R - STROKE, 2 * PI - open, open, true);
        s.closePath();
    },
    a(s) {
        s.moveTo(1.2, BASE); s.lineTo(1.2, R); s.lineTo(0.05, R); s.absarc(0.05, 0, R, HALF, HALF * 3, false);
        s.closePath();
        const hole = new THREE.Path();
        hole.absarc(0, 0, R - STROKE, 0, 2 * PI, true);
        s.holes.push(hole);
    },
    s(s) {
        const t = 0.66, o = (XH + t) / 4, i = o - t, w = 1, top = R - o, bottom = BASE + o;
        s.moveTo(w - 0.06, R); s.lineTo(-w + o, R); s.absarc(-w + o, top, o, HALF, HALF * 3, false);
        s.lineTo(w - o, -t / 2); s.absarc(w - o, bottom, i, HALF, -HALF, true);
        s.lineTo(-w + 0.06, BASE + t); s.lineTo(-w + 0.06, BASE); s.lineTo(w - o, BASE); s.absarc(w - o, bottom, o, -HALF, HALF, false);
        s.lineTo(-w + o, t / 2); s.absarc(-w + o, top, i, HALF * 3, HALF, true); s.lineTo(w - 0.06, R - t);
        s.closePath();
    },
};

/** 整套积木。顺序决定每块起飞的先后，名字在 poses.js 里引用。 */
export function createBlockGeometries() {
    const wheel = () => cylinder(0.55, 0.36);
    const rod = (h) => cylinder(0.09, h, 0.03);
    const car = createCarGeometries();
    const letter = (name, bevel) => extrude(letters[name], 0.95, bevel);
    return [
        ["A", box(1, 2.6, 1), COLORS.blue], ["B", box(1, 3.4, 1), COLORS.red], ["E", box(1, 1.9, 1), COLORS.plum], ["F", box(1, 2.7, 1), COLORS.green],
        ["d1", box(1, 0.9, 1), COLORS.yellow], ["d2", box(1, 0.5, 1), COLORS.plum], ["d3", box(1, 1.1, 1), COLORS.green], ["d4", box(1, 0.7, 1), COLORS.orange],
        ["slab", car.slab, COLORS.bay],
        ["w1", wheel(), COLORS.black], ["w2", wheel(), COLORS.black], ["w3", wheel(), COLORS.black], ["w4", wheel(), COLORS.black],
        ["rl", rod(3), COLORS.cream], ["rr", rod(3), COLORS.cream], ["bar", rod(5), COLORS.cream],
        ["half", extrude((s) => { s.moveTo(-1.1, 0); s.lineTo(1.1, 0); s.absarc(0, 0, 1.1, 0, PI, false); }, 1), COLORS.sky],
        ["tri", extrude(polygon([[-0.85, 0], [0.85, 0], [0, 1.5]]), 1), COLORS.pink],
        ["ball", new THREE.SphereGeometry(0.42, 48, 32), COLORS.yellow],
        ["L", letter("L"), COLORS.red], ["u", letter("u"), COLORS.red], ["c", letter("c"), COLORS.red], ["a", letter("a"), COLORS.red], ["s", letter("s", 0.05), COLORS.red],
        ["card", box(4.6, 3, 0.35), COLORS.cream],
        ["flap", extrude(polygon([[-2.3, 0], [0, -1.8], [2.3, 0]]), 0.16, 0.05), COLORS.pink],
        ["seal", cylinder(0.36, 0.2, 0.04), COLORS.red],
        ["nose", car.nose, COLORS.bay], ["tail", car.tail, COLORS.bay], ["roof", car.roof, COLORS.bay],
    ];
}

function roundedRect(s, x, y, w, h, r) {
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -HALF, 0);
    s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, HALF);
    s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, HALF, PI);
    s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, PI * 1.5);
    return s;
}

/** 最后一屏收积木的木盒。 */
export function createTray(material) {
    const shape = roundedRect(new THREE.Shape(), -6.95, -4.1, 13.9, 8.2, 0.5);
    shape.holes.push(roundedRect(new THREE.Path(), -6.7, -3.85, 13.4, 7.7, 0.3));
    const frame = new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 0.62, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4, curveSegments: 16 }),
        material("#dcb27c"),
    );
    frame.rotation.x = -HALF;
    const tray = new THREE.Group();
    tray.add(frame, new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.04, 7.9), material("#c99a62")));
    tray.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    return tray;
}

/** 墙和地面是一整张弯过来的纸，没有接缝。 */
export function createBackdropGeometry() {
    const wallZ = -6, bend = 1.6;
    const profile = [[70, 0]];
    for (let i = 0; i <= 18; i++) {
        const a = (i / 18) * HALF;
        profile.push([wallZ + bend - Math.sin(a) * bend, bend - Math.cos(a) * bend]);
    }
    profile.push([wallZ, 60]);
    const position = [], uv = [], normal = [], index = [];
    let length = 0;
    profile.forEach(([z, y], i) => {
        if (i) length += Math.hypot(z - profile[i - 1][0], y - profile[i - 1][1]);
        const a = Math.min(1, Math.max(0, (i - 1) / 18)) * HALF;
        for (const x of [-90, 90]) {
            position.push(x, y, z);
            uv.push(x / 9, length / 9);
            normal.push(0, Math.cos(a), Math.sin(a));
        }
        if (i) {
            const k = i * 2;
            index.push(k - 2, k - 1, k, k - 1, k + 1, k);
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setIndex(index);
    return geometry;
}
