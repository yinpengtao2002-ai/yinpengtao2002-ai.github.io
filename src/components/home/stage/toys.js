import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ease } from "./shared.js";

/**
 * 每屏布景共用的小零件：小房子、小火车、小船都是用这些拼的。
 * 颜色写在顶点上，一整件东西只用一种材质、画一次。
 */
const PI = Math.PI;
export const paint = (geometry, color) => {
    const tint = new THREE.Color(color), count = geometry.attributes.position.count, colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.deleteAttribute("uv");
    return geometry.index ? geometry.toNonIndexed() : geometry;
};
export const box = (w, h, d, color, x = 0, y = 0, z = 0) => paint(new RoundedBoxGeometry(w, h, d, 2, 0.06).translate(x, y + h / 2, z), color);
/** 很小或者数量很多的方块，不做圆角，省得弱电脑画不动。 */
export const chip = (w, h, d, color, x = 0, y = 0, z = 0) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color);
export const rod = (r, h, color, x = 0, y = 0, z = 0) => paint(new THREE.CylinderGeometry(r, r, h, 12).translate(x, y + h / 2, z), color);
export const extrude = (shape, depth, color, x, y) => paint(toCreasedNormals(new THREE.ExtrudeGeometry(shape, { depth: depth - 0.1, bevelSize: 0.05, bevelThickness: 0.05, bevelOffset: -0.05, bevelSegments: 2, curveSegments: 16 }).translate(x, y, 0.05 - depth / 2), 0.5), color);
export function dome(r, color, x, y) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, r, 0, PI, false);
    return extrude(shape, 1, color, x, y);
}
export function roof(w, h, color, x, y) {
    return extrude(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]), 1, color, x, y);
}
export function arch(w, h, color, x) {
    const r = w * 0.28, inside = Array.from({ length: 15 }, (_, i) => [-Math.cos((i / 14) * PI) * r, h * 0.42 + Math.sin((i / 14) * PI) * r]);
    const outline = [[-w / 2, 0], [-r, 0], ...inside, [r, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
    return extrude(new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b))), 1, color, x, 0);
}

export const join = (...parts) => mergeGeometries(parts);
/** 躺着的圆柱，axis 是它朝哪个方向。 */
export const barrel = (r, length, color, x, y, z, axis = "x") => {
    const geometry = new THREE.CylinderGeometry(r, r, length, 20);
    if (axis === "x") geometry.rotateZ(PI / 2);
    if (axis === "z") geometry.rotateX(PI / 2);
    return paint(geometry.translate(x, y, z), color);
};
export const ball = (r, color, x, y, z, flat = 1) => paint(new THREE.SphereGeometry(r, 18, 12).scale(1, flat, 1).translate(x, y, z), color);

const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), scale = new THREE.Vector3();
/** 一种东西摆很多个。place(i, x, y, z, 大小, 绕竖轴转多少)，大小可以是一个数或三个数。 */
export function crowd(geometry, material, count, shadow = true) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.castShadow = mesh.receiveShadow = shadow;
    mesh.frustumCulled = false;
    mesh.place = (i, x, y, z, size = 1, angle = 0) => {
        if (typeof size === "number") scale.setScalar(Math.max(1e-4, size));
        else scale.set(...size);
        mesh.setMatrixAt(i, matrix.compose(at.set(x, y, z), turn.setFromAxisAngle(up, angle), scale));
        mesh.instanceMatrix.needsUpdate = true;
    };
    return mesh;
}
/** 传送带：东西从 from 走到 from + length，两头缩没了再从另一头长出来。返回 [位置, 大小]。 */
export function belt(position, from, length, fade = 2) {
    const along = (((position - from) % length) + length) % length;
    return [from + along, ease(along / fade) * ease((length - along) / fade)];
}
