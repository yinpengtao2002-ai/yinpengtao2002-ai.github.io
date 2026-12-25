import * as THREE from "three";
import { COLORS } from "./blocks.js";
import { SCENE, worldRise } from "./poses.js";
import { ease } from "./shared.js";
import { barrel, chip, crowd, join, rod } from "./toys.js";

/**
 * 守门那屏的球网，和进球时撒的彩纸。公路在 drive.js，天空、水面和球场画在墙地上（floor.js）。
 * 别的屏不放布景：一屏只有一个主角，其余交给光。球网占的地方写在 poses.js 的 solidWorld 里，积木会绕开。
 */
const PIECES = 110;

export function createWorlds() {
    const group = new THREE.Group(), { cream, red, yellow, plum, orange, sky, blue } = COLORS;
    const strands = [];
    // 只有背后和两侧，不挂顶网：从正面看，顶上那几根只剩一排小点。两侧正对着门柱，线头藏在柱子后面
    for (let i = 0; i <= 14; i++) strands.push(rod(0.012, 2.95, cream, -2.5 + (i * 5) / 14, 0.02, -2.85));
    for (let i = 0; i <= 8; i++) strands.push(barrel(0.012, 5, cream, 0, 0.12 + (i * 2.85) / 8, -2.85));
    for (const side of [-1, 1]) for (let i = 0; i <= 8; i++) strands.push(barrel(0.012, 1.12, cream, side * 2.5, 0.12 + (i * 2.85) / 8, -2.29, "z"));
    const net = new THREE.Mesh(join(...strands), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
    const paper = crowd(chip(0.16, 0.16, 0.02, "#fff"), new THREE.MeshStandardMaterial({ roughness: 0.55 }), PIECES, false);
    const tints = [red, cream, yellow, plum, orange, sky, blue].map((color) => new THREE.Color(color));
    for (let i = 0; i < PIECES; i++) paper.setColorAt(i, tints[i % tints.length]);
    const pick = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    group.add(net, paper);
    return {
        group,
        /** cheer 是离上次进球过了几秒。 */
        update({ current, cheer }) {
            const rise = worldRise(SCENE.goal, current);
            group.visible = rise > 0.001;
            if (!group.visible) return;
            net.scale.y = Math.max(1e-3, ease(rise * 2 - 1));
            paper.visible = cheer < 3.2;
            if (paper.visible) for (let i = 0; i < PIECES; i++) {
                const u = cheer - pick(i, 1) * 0.5, side = i % 2 ? 1 : -1, fall = 5.4 * u - 2.6 * u * u;
                const x = side * 3.4 - side * pick(i, 2) * 3.6 * Math.min(1.6, Math.max(0, u)) + Math.sin(u * 5 + i) * 0.16, y = 0.3 + fall * (0.65 + pick(i, 3) * 0.5);
                paper.place(i, x, y, 0.4 + pick(i, 4) * 1.8, u > 0 && y > 0.02 ? [1, Math.max(0.12, Math.abs(Math.sin(u * 9 + i))), 1] : 0, u * 4 + i);
            }
        },
    };
}
