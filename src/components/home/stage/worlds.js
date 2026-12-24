import * as THREE from "three";
import { COLORS } from "./blocks.js";
import { createRailway } from "./railway.js";
import { LOOP_SECONDS, SCENE, worldRise } from "./poses.js";
import { clamp, ease } from "./shared.js";
import { ball, barrel, belt, box, chip, crowd, extrude, join, paint, rod } from "./toys.js";

/**
 * 每屏积木周围的布景：海湾、传送带、看台、纸飞机，小火车在 railway.js，公路在 drive.js。
 * 都按时间算位置，走完 LOOP_SECONDS 正好回到开头，录成视频循环时没有接缝。
 * 布景占的地方写在 poses.js 的 SOLID 里，编排路线时积木会绕开。远处的山、太阳、城市画在墙上，见 floor.js。
 */
const PI = Math.PI;
const { cream, red, orange, yellow, plum, green, sky, blue } = COLORS;
const flat = (points, depth, color, x = 0, y = 0) => extrude(new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b))), depth, color, x, y);

/** 云：几个扁一点的球挤在一起。 */
const cloud = () => join(ball(0.62, "#fffaf0", 0, 0, 0, 0.72), ball(0.46, "#fffaf0", 0.66, -0.1, 0.05, 0.72), ball(0.44, "#fffaf0", -0.68, -0.12, 0, 0.7), ball(0.36, "#fffaf0", 0.24, 0.2, 0.1, 0.8));
const CLOUDS = {
    [SCENE.hero]: [[-8.4, 5.3, 1], [-0.6, 6, 0.75], [8.9, 5.6, 1.15]],
    [SCENE.bridge]: [[-9.4, 5.2, 1.1], [-4.6, 6, 0.7], [1.9, 5.9, 0.95], [7.6, 5.4, 0.8]],
};

function createClouds(material) {
    const mesh = crowd(cloud(), material, 4);
    return {
        parts: [mesh], scenes: [SCENE.hero, SCENE.bridge],
        update({ scene, rise, time, mobile }) {
            const list = CLOUDS[scene], beat = (time / LOOP_SECONDS[scene]) * 2 * PI;
            for (let i = 0; i < 4; i++) {
                const [x, y, size] = list[i] || [0, 0, 0];
                mesh.place(i, (mobile ? x * 0.42 : x) + Math.sin(beat + i * 2) * 0.4, y + (mobile ? 1.6 : 0) + Math.sin(beat + i) * 0.06, -4.8, size * ease(rise * 1.5 - 0.5));
            }
        },
    };
}

/** 单车归因：海湾。两种帆船轮流开过去，远处一座灯塔。 */
function createBay(material) {
    const hull = (color) => flat([[-0.95, 0.42], [-0.68, 0], [0.72, 0], [1.08, 0.42]], 0.62, color, 0, -0.1);
    const boats = [
        join(hull(red), rod(0.04, 1.9, cream, 0.02, 0.3), flat([[0.1, 0.5], [0.92, 0.5], [0.1, 2.05]], 0.14, cream), flat([[-0.06, 0.62], [-0.72, 0.62], [-0.06, 1.75]], 0.14, orange)),
        join(hull(blue), rod(0.04, 1.7, cream, 0.02, 0.3), flat([[0.1, 0.5], [0.85, 0.5], [0.1, 1.9]], 0.14, yellow), flat([[-0.06, 0.62], [-0.66, 0.62], [-0.06, 1.6]], 0.14, cream)),
    ].map((geometry) => crowd(geometry, material, 2));
    const band = (r1, r2, h, color, y) => paint(new THREE.CylinderGeometry(r2, r1, h, 24).translate(0, y + h / 2, 0), color);
    const tower = new THREE.Mesh(join(
        ball(0.78, green, 0, 0, 0, 0.44), band(0.46, 0.41, 0.6, cream, 0.28), band(0.41, 0.37, 0.55, red, 0.88), band(0.37, 0.33, 0.55, cream, 1.43), band(0.33, 0.29, 0.5, red, 1.98),
        band(0.42, 0.42, 0.09, cream, 2.48), band(0.22, 0.22, 0.4, yellow, 2.57), paint(new THREE.ConeGeometry(0.36, 0.36, 24).translate(0, 3.15, 0), red),
    ), material);
    tower.castShadow = tower.receiveShadow = true;
    return {
        parts: [...boats, tower], scenes: [SCENE.bridge],
        update({ rise, time, mobile }) {
            const beat = (time / LOOP_SECONDS[SCENE.bridge]) * 2 * PI;
            boats.forEach((mesh, kind) => {
                for (let i = 0; i < 2; i++) {
                    // 一圈录像里正好走到前面那艘同色船的位置
                    const [x, size] = belt((time / LOOP_SECONDS[SCENE.bridge]) * 21 + i * 21 + kind * 10.5 + 8, -21, 42);
                    mesh.place(i, x, 0.02 + Math.sin(beat * 3 + kind * 2 + i) * 0.045, -3.15, 0.78 * size * ease(rise * 1.4 - 0.2 * kind));
                }
            });
            // 手机屏窄，灯塔会跟积木下面的数字叠在一起，不放
            tower.visible = !mobile;
            tower.position.set(-8.3, 0, -4.3);
            tower.scale.setScalar(Math.max(1e-3, ease(rise)));
        },
    };
}

/** 图表工具：板子后面一条传送带，把做好的小图表一张张往外送。 */
function createConveyor(material) {
    const card = (...marks) => join(box(1.9, 1.4, 0.1, cream, 0, 0.98, 0), ...marks);
    const bar = (x, h, color) => chip(0.24, h, 0.12, color, x, 1.12, 0.1), slice = (from, to, color) => {
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.absarc(0, 0, 0.5, from, to, false);
        return paint(new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false, curveSegments: 20 }).translate(0, 1.68, 0.06), color);
    };
    const line = [[-0.68, 1.28], [-0.24, 1.66], [0.2, 1.5], [0.66, 2.08]];
    const cards = [
        card(bar(-0.6, 0.4, blue), bar(-0.2, 0.7, plum), bar(0.2, 0.55, green), bar(0.6, 0.98, red)),
        card(slice(0.4, 2.6, red), slice(2.6, 4.7, yellow), slice(4.7, 6.683, blue)),
        card(...line.map(([x, y]) => ball(0.1, red, x, y, 0.11)), ...line.slice(1).map(([x, y], i) => {
            const [a, b] = line[i], long = Math.hypot(x - a, y - b);
            return paint(new THREE.CylinderGeometry(0.035, 0.035, long, 8).rotateZ(PI / 2).rotateZ(Math.atan2(y - b, x - a)).translate((x + a) / 2, (y + b) / 2, 0.09), plum);
        })),
        card(...[[1.4, green, 1.98], [1.05, orange, 1.62], [0.7, sky, 1.26]].map(([w, color, y]) => chip(w, 0.22, 0.12, color, -0.7 + w / 2, y, 0.1))),
    ].map((geometry) => crowd(geometry, material, 3));
    const frame = new THREE.Mesh(join(box(44, 0.2, 0.86, "#33405c", 0, 0.72), box(44, 0.1, 0.94, cream, 0, 0.64), ...Array.from({ length: 12 }, (_, i) => box(0.2, 0.66, 0.6, cream, -20 + i * 3.7, 0))), material);
    frame.castShadow = frame.receiveShadow = true;
    const cleats = crowd(chip(0.09, 0.05, 0.86, "#5a6b91"), material, 55);
    const step = 3.2, loop = step * 4;
    return {
        parts: [...cards, frame, cleats], scenes: [SCENE.charts],
        update({ rise, time }) {
            const run = (time / LOOP_SECONDS[SCENE.charts]) * loop;
            cards.forEach((mesh, kind) => {
                for (let i = 0; i < 3; i++) {
                    const [x, size] = belt(-run + i * loop + kind * step, -loop * 1.5, loop * 3);
                    mesh.place(i, x, 0.92 * (1 - size * ease(rise * 1.5 - 0.5)) - 0.04, -3.68, size * ease(rise * 1.5 - 0.5));
                }
            });
            for (let i = 0; i < 55; i++) cleats.place(i, belt(-run + i * 0.8, -22, 44)[0], 0.91, -3.68, ease(rise * 2 - 1));
            frame.position.z = -3.68;
            frame.scale.y = Math.max(1e-3, ease(rise * 1.5));
        },
    };
}

/** 守门：四排看台、球网、两座灯架，进球时撒彩纸。 */
const ROWS = 4, SEATS = 44;
function createStadium(material) {
    const plain = new THREE.MeshStandardMaterial({ roughness: 0.55 }), count = ROWS * SEATS;
    const bodies = crowd(chip(0.4, 0.62, 0.14, "#fff"), plain, count, false), heads = crowd(barrel(0.19, 0.14, "#fff", 0, 0.8, 0, "z"), plain, count, false);
    const shirts = [red, cream, yellow, plum, orange, sky, blue, red].map((color) => new THREE.Color(color)), faces = ["#f2d3b1", "#d9a77c", "#f6e2c8", "#8d5a3b"].map((color) => new THREE.Color(color));
    for (let i = 0; i < count; i++) {
        bodies.setColorAt(i, shirts[(i * 7 + Math.floor(i / 5) * 3) % shirts.length]);
        heads.setColorAt(i, faces[(i * 5 + Math.floor(i / 7)) % faces.length]);
    }
    const steps = new THREE.Mesh(join(...Array.from({ length: ROWS }, (_, row) => chip(44, 0.5, 0.08, row % 2 ? "#17623f" : "#1c7049", 0, 0.62 + row * 0.98, -4.72 - row * 0.3))), material);
    steps.receiveShadow = true;
    const strands = [];
    for (let i = 0; i <= 14; i++) strands.push(rod(0.012, 2.95, cream, -2.4 + (i * 4.8) / 14, 0.02, -2.85));
    for (let i = 0; i <= 8; i++) strands.push(barrel(0.012, 4.8, cream, 0, 0.12 + (i * 2.85) / 8, -2.85));
    for (const side of [-1, 1]) for (let i = 0; i <= 8; i++) strands.push(barrel(0.012, 1.15, cream, side * 2.4, 0.12 + (i * 2.85) / 8, -2.28, "z"));
    for (let i = 0; i <= 14; i++) strands.push(barrel(0.012, 1.15, cream, -2.4 + (i * 4.8) / 14, 2.97, -2.28, "z"));
    const net = new THREE.Mesh(join(...strands), material);
    const glow = new THREE.MeshStandardMaterial({ color: "#fff6dc", emissive: "#fff1c8", emissiveIntensity: 1.6 });
    const masts = [-1, 1].map(() => {
        const mast = new THREE.Mesh(join(rod(0.09, 5, cream), box(1.7, 1.05, 0.16, "#33403a", 0, 4.9)), material);
        mast.add(new THREE.Mesh(join(...[-0.55, 0, 0.55].flatMap((x) => [5.17, 5.67].map((y) => barrel(0.19, 0.1, cream, x, y, 0.12, "z")))), glow));
        mast.castShadow = true;
        return mast;
    });
    const paper = crowd(chip(0.16, 0.16, 0.02, "#fff"), plain, 110, false);
    for (let i = 0; i < 110; i++) paper.setColorAt(i, shirts[i % shirts.length]);
    const pick = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    return {
        parts: [bodies, heads, steps, net, ...masts, paper], scenes: [SCENE.goal],
        update({ rise, time, cheer, mobile }) {
            const beat = (time / LOOP_SECONDS[SCENE.goal]) * 2 * PI, joy = clamp(1.4 - cheer * 0.55, 0, 1);
            for (let row = 0; row < ROWS; row++) for (let seat = 0; seat < SEATS; seat++) {
                const i = row * SEATS + seat, x = (seat - SEATS / 2 + 0.5 + (row % 2) * 0.5) * 0.62;
                // 平时人浪从左往右走，进球了一起跳
                const wave = Math.max(0, Math.sin(beat * 2 - x * 0.42)) ** 3 * 0.26, jump = Math.abs(Math.sin(cheer * 9 + i * 1.7)) * 0.34 * joy;
                const y = 0.62 + row * 0.98 + Math.max(wave, jump) - (1 - ease(rise * 1.6 - row * 0.2)) * 1.1, z = -4.87 - row * 0.3, size = ease(rise * 2.4 - row * 0.3);
                bodies.place(i, x, y, z, size);
                heads.place(i, x, y, z, size);
            }
            steps.scale.y = Math.max(1e-3, ease(rise * 1.3));
            net.scale.set(1, Math.max(1e-3, ease(rise * 2 - 1)), 1);
            masts.forEach((mast, i) => {
                mast.visible = !mobile;
                mast.position.set(i ? 7.7 : -7.7, 0, -4.1);
                mast.rotation.y = i ? -0.35 : 0.35;
                mast.scale.setScalar(Math.max(1e-3, ease(rise * 1.5 - 0.5)));
            });
            paper.visible = cheer < 3.2;
            if (paper.visible) for (let i = 0; i < 110; i++) {
                const u = cheer - pick(i, 1) * 0.5, side = i % 2 ? 1 : -1, fall = 5.4 * u - 2.6 * u * u;
                const x = side * 3.4 - side * pick(i, 2) * 3.6 * Math.min(1.6, Math.max(0, u)) + Math.sin(u * 5 + i) * 0.16, y = 0.3 + fall * (0.65 + pick(i, 3) * 0.5);
                paper.place(i, x, y, 0.4 + pick(i, 4) * 1.8, u > 0 && y > 0.02 ? [1, Math.max(0.12, Math.abs(Math.sin(u * 9 + i))), 1] : 0, u * 4 + i);
            }
        },
    };
}

/** 联系我：纸飞机一架接一架从信后面飞过，后面拖一串虚线。 */
const PLANES = 3, DASHES = 9;
function createPost() {
    const bright = new THREE.MeshStandardMaterial({ color: "#fff6e2", roughness: 0.7, emissive: "#fff0d2", emissiveIntensity: 0.32, side: THREE.DoubleSide, flatShading: true });
    const wing = new THREE.BufferGeometry();
    const nose = [0.85, 0, 0], tail = [-0.62, 0, 0], keel = [-0.55, -0.34, 0], left = [-0.68, 0.16, 0.62], right = [-0.68, 0.16, -0.62];
    wing.setAttribute("position", new THREE.Float32BufferAttribute([nose, tail, left, nose, right, tail, nose, keel, tail].flat(), 3));
    wing.computeVertexNormals();
    const planes = Array.from({ length: PLANES }, () => { const mesh = new THREE.Mesh(wing, bright); mesh.castShadow = true; return mesh; });
    const trail = crowd(new THREE.CapsuleGeometry(0.032, 0.17, 3, 8).rotateZ(PI / 2), bright, PLANES * DASHES, false);
    const path = (u, k) => [-15 + 30 * u, 4.05 + k * 0.42 + Math.sin(u * PI * 3 + k * 2) * 0.4, -3.3 - k * 0.45];
    return {
        parts: [...planes, trail], scenes: [SCENE.contact],
        update({ rise, time }) {
            planes.forEach((plane, k) => {
                const u = (time / LOOP_SECONDS[SCENE.contact] + k / PLANES + 0.17) % 1, [x, y, z] = path(u, k), [x2, y2] = path(u + 0.01, k), show = ease(u * 12) * ease((1 - u) * 12) * ease(rise * 1.5 - 0.5);
                plane.position.set(x, y, z);
                plane.rotation.set(0.5 + Math.sin(u * PI * 6) * 0.16, 0, Math.atan2(y2 - y, x2 - x));
                plane.scale.setScalar(Math.max(1e-3, show * 0.95));
                for (let i = 0; i < DASHES; i++) {
                    const [dashX, dashY, dashZ] = path(u - 0.042 - i * 0.0135, k);
                    trail.place(k * DASHES + i, dashX, dashY, dashZ, show * (1 - i / DASHES));
                }
            });
        },
    };
}

export function createWorlds() {
    const group = new THREE.Group(), material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const railway = createRailway(material), worlds = [createClouds(material), createBay(material), createConveyor(material), createStadium(material), createPost()];
    group.add(railway.group);
    for (const { parts } of worlds) group.add(...parts);
    const shown = worlds.map(() => null);
    return {
        group,
        railway,
        /** cheer 是离上次进球过了几秒。 */
        update({ current, time, dt, mobile, cheer }) {
            const rises = LOOP_SECONDS.map((_, scene) => worldRise(scene, current));
            railway.update({ rises, time, dt, mobile });
            worlds.forEach((world, n) => {
                const scene = world.scenes.find((one) => rises[one] > 0.001), on = scene !== undefined;
                if (on !== shown[n]) {
                    shown[n] = on;
                    for (const part of world.parts) part.visible = on;
                }
                if (on) world.update({ scene, rise: rises[scene], time, mobile, cheer });
            });
        },
    };
}
