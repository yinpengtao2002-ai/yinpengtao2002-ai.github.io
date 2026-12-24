import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { COLORS } from "./blocks.js";
import { DRIVE } from "./poses.js";
import { clamp, ease } from "./shared.js";

/**
 * 积木车那屏的公路两旁：护栏、路灯、积木小城和擦着车身过去的风。车停在画面里，这些东西往后退。
 * 所有东西排在一条长 DRIVE.belt 的传送带上，转完一圈正好接上，录成视频循环时没有接缝。
 * 路面和远处的山在 floor.js 里，直接画在墙地那张纸上，所以能有倒影和影子。
 */
const PI = Math.PI, FRONT = 16, BACK = FRONT - DRIVE.belt;
const paint = (geometry, color) => {
    const tint = new THREE.Color(color), count = geometry.attributes.position.count, colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.deleteAttribute("uv");
    return geometry.index ? geometry.toNonIndexed() : geometry;
};
const box = (w, h, d, color, x = 0, y = 0, z = 0) => paint(new RoundedBoxGeometry(w, h, d, 2, 0.06).translate(x, y + h / 2, z), color);
const rod = (r, h, color, x = 0, y = 0, z = 0) => paint(new THREE.CylinderGeometry(r, r, h, 12).translate(x, y + h / 2, z), color);
const extrude = (shape, depth, color, x, y) => paint(toCreasedNormals(new THREE.ExtrudeGeometry(shape, { depth: depth - 0.1, bevelSize: 0.05, bevelThickness: 0.05, bevelOffset: -0.05, bevelSegments: 2, curveSegments: 16 }).translate(x, y, 0.05 - depth / 2), 0.5), color);
function dome(r, color, x, y) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, r, 0, PI, false);
    return extrude(shape, 1, color, x, y);
}
function roof(w, h, color, x, y) {
    return extrude(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]), 1, color, x, y);
}
function arch(w, h, color, x) {
    const r = w * 0.28, inside = Array.from({ length: 15 }, (_, i) => [-Math.cos((i / 14) * PI) * r, h * 0.42 + Math.sin((i / 14) * PI) * r]);
    const outline = [[-w / 2, 0], [-r, 0], ...inside, [r, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
    return extrude(new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b))), 1, color, x, 0);
}

/** 几种路边的东西，每种是一整块拼好的积木。 */
const createKinds = () => {
    const { cream, pink, orange, red, plum, green, yellow, sky } = COLORS;
    return {
        house: mergeGeometries([box(1.3, 1.5, 1, cream), roof(1.6, 0.95, red, 0, 1.5)]),
        tower: mergeGeometries([box(1.1, 2.5, 1, red), box(0.8, 0.5, 0.8, cream, 0, 2.5), dome(0.4, orange, 0, 3)]),
        block: mergeGeometries([box(1.5, 1.9, 1, pink), box(1.1, 0.9, 0.9, plum, 0.1, 1.9)]),
        gate: mergeGeometries([arch(2.4, 1.7, cream, 0), dome(0.7, sky, 0, 1.7)]),
        slab: mergeGeometries([box(1, 3.2, 1, plum), box(1.2, 1.3, 1, orange, 1.12)]),
        pine: mergeGeometries([rod(0.09, 0.6, cream), paint(new THREE.ConeGeometry(0.62, 1.7, 24).translate(0, 1.4, 0), green)]),
        tree: mergeGeometries([rod(0.09, 1, cream), paint(new THREE.SphereGeometry(0.58, 20, 14).translate(0, 1.4, 0), green)]),
        lamp: mergeGeometries([rod(0.055, 3.3, cream), paint(new THREE.CylinderGeometry(0.045, 0.045, 0.9, 10).rotateX(PI / 2).translate(0, 3.27, 0.4), cream), paint(new THREE.SphereGeometry(0.17, 16, 12).translate(0, 3.2, 0.85), yellow)]),
        post: box(0.13, 0.46, 0.13, cream),
    };
};
/** [种类, 在传送带上的位置, z] */
const TOWN = [
    ["house", 1, -3.6], ["pine", 2.8, -3.3], ["tower", 5.2, -3.7], ["tree", 7, -3.2], ["gate", 9.6, -3.7], ["pine", 12.6, -3.5], ["slab", 14.8, -3.7], ["tree", 18, -3.4], ["house", 20.2, -3.6],
    ["pine", 23.4, -3.2], ["pine", 24.6, -3.7], ["block", 27, -3.7], ["tree", 29.4, -3.3], ["tower", 32, -3.7], ["house", 34, -3.6], ["pine", 36.6, -3.4], ["gate", 39.6, -3.7], ["tree", 42.4, -3.3],
    ["slab", 45, -3.7], ["pine", 48.4, -3.3], ["block", 50.8, -3.7], ["tree", 53.2, -3.5], ["tree", 54.6, -3.2], ["house", 57, -3.6], ["tower", 59.4, -3.7], ["pine", 61.6, -3.3], ["gate", 64.4, -3.7], ["pine", 67.4, -3.5], ["block", 69.8, -3.7],
    ["tree", 72.4, -3.4], ["house", 74.6, -3.6], ["pine", 77.2, -3.3], ["tree", 78.8, -3.7],
];
const LAMPS = Array.from({ length: DRIVE.belt / 10 }, (_, i) => ["lamp", i * 10 + 4, -2.7]);
const POSTS = Array.from({ length: DRIVE.belt / 4 }, (_, i) => ["post", i * 4, -2.32]);
/** 风：[在传送带上的位置, 高, z, 长]。都在车身和后视镜外面。 */
const WIND = [
    [2, 2.15, 0.5, 2.6], [9, 0.75, 1.5, 1.8], [17, 1.95, -0.7, 2.2], [24, 1.25, 1.55, 2.8], [31, 2.4, 0.1, 1.7], [38, 0.5, 1.6, 2.4], [45, 2.05, 0.9, 2], [52, 1.45, 1.5, 1.6], [59, 2.3, -0.4, 3], [66, 0.95, 1.55, 2.2], [72, 1.9, 1.1, 2.6], [77, 0.6, 1.55, 2],
];

/** 从远处往近处一个接一个长出来。rise 从 0 到 1。 */
const grown = (x, rise) => ease(rise * 1.5 - (0.5 * clamp(x + 24, 0, 40)) / 40);
const onBelt = (at, run) => BACK + ((((at - run - BACK) % DRIVE.belt) + DRIVE.belt) % DRIVE.belt);

export function createDrive() {
    const group = new THREE.Group(), matrix = new THREE.Matrix4();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const kinds = createKinds();
    const rows = Object.entries(kinds).map(([kind, geometry]) => {
        const items = [...TOWN, ...LAMPS, ...POSTS].filter(([name]) => name === kind), mesh = new THREE.InstancedMesh(geometry, material, items.length);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        group.add(mesh);
        return { mesh, items };
    });
    const rail = new THREE.Mesh(box(DRIVE.belt, 0.15, 0.09, COLORS.cream, FRONT - DRIVE.belt / 2, 0, 0), material);
    rail.position.z = -2.24;
    rail.castShadow = rail.receiveShadow = true;
    group.add(rail);
    const windMaterial = new THREE.MeshBasicMaterial({ color: "#fff8ea", transparent: true, depthWrite: false });
    const wind = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.5, 1, 3, 8).rotateZ(PI / 2).scale(0.5, 1, 1), windMaterial, WIND.length);
    wind.frustumCulled = false;
    group.add(wind);

    return {
        group,
        /** run 是一共开了多远；rise 是两旁的东西长出来多少；rush 是风有多大。 */
        update(run, rise, rush) {
            group.visible = rise > 0.001;
            if (!group.visible) return;
            for (const { mesh, items } of rows) {
                items.forEach(([, at, z], i) => {
                    // 传送带两头的先缩进地里，再从另一头长出来
                    const x = onBelt(at, run), size = Math.max(1e-3, grown(x, rise) * ease((x - BACK) / 5) * ease((FRONT - x) / 2));
                    mesh.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, 0, z));
                });
                mesh.instanceMatrix.needsUpdate = true;
            }
            rail.scale.y = Math.max(1e-3, rise);
            rail.position.y = 0.3 * rise;
            wind.visible = rush > 0.01;
            windMaterial.opacity = 0.9 * clamp(rush, 0, 1);
            WIND.forEach(([at, y, z, length], i) => {
                const x = onBelt(at, run * 2), show = ease((x + 9) / 4) * ease((8 - x) / 3);
                wind.setMatrixAt(i, matrix.makeScale(Math.max(1e-3, length * show * (0.6 + rush * 0.6)), 0.045 * show, 0.045 * show).setPosition(x, y, z));
            });
            wind.instanceMatrix.needsUpdate = true;
        },
    };
}

/** 轮子转快时的虚影：一圈圈同心的灰。 */
export function createWheelBlur(radius, offset) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const c = canvas.getContext("2d"), shade = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, color] of [[0, "#30343a"], [0.14, "#575d64"], [0.2, "#33373c"], [0.45, "#2a2d31"], [0.8, "#3b4046"], [0.92, "#6b727a"], [1, "#3a3e44"]]) shade.addColorStop(at, color);
    c.fillStyle = shade;
    c.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const faces = [1, -1].map((side) => new THREE.CircleGeometry(radius, 40).rotateX((-side * PI) / 2).translate(0, side * offset, 0));
    return new THREE.Mesh(mergeGeometries(faces), new THREE.MeshStandardMaterial({ map: texture, transparent: true, opacity: 0, roughness: 0.35, metalness: 0.3, depthWrite: false }));
}
