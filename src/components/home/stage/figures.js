import * as THREE from "three";

/**
 * 积木上刻的数字。和 Lucas 五个字母一样是等宽笔画的几何字形，直接画出来，任何电脑上都长一样。
 * 每个字形：[宽, 画法]，高是 1，笔画粗 STROKE。
 */
const STROKE = 0.17, PI = Math.PI;
const GLYPHS = {
    0: [0.66, (c) => { c.arc(0.33, 0.33, 0.245, PI, 0); c.arc(0.33, 0.67, 0.245, 0, PI); c.closePath(); }],
    1: [0.36, (c) => { c.moveTo(0.02, 0.27); c.lineTo(0.27, 0.1); c.lineTo(0.27, 1); }],
    2: [0.62, (c) => { c.arc(0.31, 0.32, 0.235, PI * 1.02, PI * 2.2); c.lineTo(0.14, 0.915); c.lineTo(0.62, 0.915); }],
    3: [0.6, (c) => { c.arc(0.29, 0.29, 0.205, PI * 1.1, PI * 2.5); c.moveTo(0.29, 0.495); c.arc(0.29, 0.705, 0.21, PI * 1.5, PI * 2.9); }],
    4: [0.7, (c) => { c.moveTo(0.48, 1); c.lineTo(0.48, 0.12); c.lineTo(0.11, 0.7); c.lineTo(0.7, 0.7); }],
    5: [0.62, (c) => { c.moveTo(0.56, 0.085); c.lineTo(0.18, 0.085); c.lineTo(0.13, 0.47); c.arc(0.31, 0.665, 0.25, PI * 1.28, PI * 2.82); }],
    6: [0.66, (c) => { c.moveTo(0.45, 0.02); c.quadraticCurveTo(0.09, 0.34, 0.085, 0.67); c.arc(0.33, 0.67, 0.245, PI, PI * 3); }],
    7: [0.6, (c) => { c.moveTo(0, 0.085); c.lineTo(0.49, 0.085); c.lineTo(0.18, 1); }],
    9: [0.66, (c) => { c.moveTo(0.21, 0.98); c.quadraticCurveTo(0.57, 0.66, 0.575, 0.33); c.arc(0.33, 0.33, 0.245, 0, PI * 2); }],
    "+": [0.66, (c) => { c.moveTo(0.02, 0.55); c.lineTo(0.64, 0.55); c.moveTo(0.33, 0.24); c.lineTo(0.33, 0.86); }],
    "−": [0.64, (c) => { c.moveTo(0.02, 0.55); c.lineTo(0.62, 0.55); }],
    ".": [0.2, (c) => { c.moveTo(0.1, 0.8); c.lineTo(0.1, 1); }],
};
const GAP = 0.1, PIXELS = 256;
const widthOf = (text) => [...text].reduce((sum, one) => sum + GLYPHS[one][0] + GAP, -GAP);

/** 一张贴在积木正面的数字。size 是数字多高，top 是数字中心离积木顶面多远（不写就居中）。 */
export function createFigure(text, color, [width, height, depth], size, top = height / 2) {
    const canvas = document.createElement("canvas"), c = canvas.getContext("2d"), scale = size * PIXELS;
    canvas.width = Math.round(width * PIXELS);
    canvas.height = Math.round(height * PIXELS);
    c.translate((canvas.width - widthOf(text) * scale) / 2, top * PIXELS - scale / 2);
    c.scale(scale, scale);
    Object.assign(c, { strokeStyle: color, lineWidth: STROKE, lineJoin: "round" });
    for (const one of text) {
        c.beginPath();
        GLYPHS[one][1](c);
        c.stroke();
        c.translate(GLYPHS[one][0] + GAP, 0);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, depthWrite: false }));
    mesh.position.z = depth / 2 + 0.004;
    mesh.receiveShadow = true;
    return mesh;
}
