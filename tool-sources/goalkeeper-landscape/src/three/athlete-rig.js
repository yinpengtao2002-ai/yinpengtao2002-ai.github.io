import * as THREE from "three";
import { MOCAP_JOINTS } from "../game/mocap.js";
import { resolveSelfCollisions } from "./self-collision.js";

// A segmented, IK-driven footballer. Every body part is sculpted from lofted
// elliptical sections in its joint's local space, so the silhouette reads as a
// real athlete from broadcast distance and still holds up in close replays.
//
// Local frame of the character: +Z forward, +Y up, +X is the character's LEFT.
// Limb bones hang along local -Y in the bind pose.

// Proportions are measured from the skinned character's skeleton (Quaternius
// Universal Base Characters, 1.81 m), so procedural poses retarget onto the
// real mesh without stretching.
export const BASE_HEIGHT = 1.81;

const BIND = {
  pelvis: [0, 0.949, 0],
  spine: [0, 0.123, 0.036],
  chest: [0, 0.239, 0.014],
  neck: [0, 0.209, -0.048],
  head: [0, 0.08, 0.024],
  clav: [0.031, 0.184, 0.026],
  shoulder: [0.181, -0.04, -0.098],
  elbow: [0, -0.278, 0],
  wrist: [0, -0.252, 0],
  hip: [0.114, 0.022, 0.007],
  knee: [0, -0.429, 0],
  ankle: [0, -0.456, 0],
};

export const ATHLETE_JOINTS = [
  "pelvis", "spine", "chest", "neck", "head",
  "clavL", "shoulderL", "elbowL", "wristL",
  "clavR", "shoulderR", "elbowR", "wristR",
  "hipL", "kneeL", "ankleL",
  "hipR", "kneeR", "ankleR",
];

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();

// ---------------------------------------------------------------------------
// Geometry helpers

// rings: [y, rx, rz, cx, cz] ; sections are ellipses in the XZ plane.
function loftY(rings, sides = 18, options = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const rowCount = rings.length;
  for (let i = 0; i < rowCount; i++) {
    const [y, rx, rz, cx = 0, cz = 0] = rings[i];
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      positions.push(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz);
      const f = options.vFlip ? 1 - i / (rowCount - 1) : i / (rowCount - 1);
      const [v0, v1] = options.vRange || [0, 1];
      uvs.push(j / sides, v0 + (v1 - v0) * f);
    }
  }
  const stride = sides + 1;
  for (let i = 0; i < rowCount - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * stride + j;
      const b = a + stride;
      if (rings[i][0] > rings[i + 1][0]) indices.push(a, b, a + 1, a + 1, b, b + 1);
      else indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  // Seam normals: average the duplicated first/last columns.
  const n = g.attributes.normal;
  for (let i = 0; i < rowCount; i++) {
    const a = i * stride;
    const b = a + sides;
    const nx = n.getX(a) + n.getX(b), ny = n.getY(a) + n.getY(b), nz = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(a, nx / l, ny / l, nz / l);
    n.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return g;
}

// rings: [z, rx, ry, cx, cy] ; sections are ellipses in the XY plane (used for feet).
function loftZ(rings, sides = 16) {
  const g = loftY(rings.map(([z, rx, ry, cx, cy]) => [z, rx, ry, cx, cy || 0]), sides);
  // Map (x, y, z) -> (x, -z, y): the loft axis becomes +Z.
  g.rotateX(Math.PI / 2);
  return g;
}

function capsuleBetween(radius, length, segments = 12) {
  const g = new THREE.CapsuleGeometry(radius, Math.max(0.001, length), 6, segments);
  g.translate(0, -length / 2, 0);
  return g;
}

function smoothRings(points, steps = 2) {
  // Catmull-Rom style subdivision of ring tables for smoother silhouettes.
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t, t3 = t2 * t;
      out.push(p1.map((_, k) => {
        const a = p0[k] ?? 0, b = p1[k] ?? 0, c = p2[k] ?? 0, d = p3[k] ?? 0;
        return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      }));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function scaleRings(rings, s) {
  return rings.map((r) => r.map((value) => value * s));
}

// ---------------------------------------------------------------------------
// Textures

function canvasTexture(width, height, draw, srgb = true) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function shade(hex, amount) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amount)));
  return "#" + c.getHexString();
}

const fabricNormalCache = new Map();
function fabricNormalTexture(scale = 1) {
  const key = String(scale);
  if (fabricNormalCache.has(key)) return fabricNormalCache.get(key);
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Fine knitted jersey mesh: offset dimples plus a soft weave.
        const u = (x / w) * 64, v = (y / h) * 64;
        const dimple = Math.sin(u * Math.PI) * Math.sin((v + (Math.floor(u) % 2) * 0.5) * Math.PI);
        const weave = Math.sin((u + v) * 0.9) * 0.2;
        const nx = Math.cos(u * Math.PI) * 0.35 * dimple + weave * 0.2;
        const ny = Math.cos(v * Math.PI) * 0.35 * dimple;
        const i = (y * w + x) * 4;
        img.data[i] = 128 + nx * 110;
        img.data[i + 1] = 128 + ny * 110;
        img.data[i + 2] = 230;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, false);
  if (tex) {
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6 * scale, 6 * scale);
  }
  fabricNormalCache.set(key, tex);
  return tex;
}

function jerseyTexture(kit) {
  return canvasTexture(1024, 512, (ctx, w, h) => {
    // u: 0 = front centre, 0.5 = back centre ; v: 0 = hem, 1 = collar
    ctx.fillStyle = kit.jersey;
    ctx.fillRect(0, 0, w, h);
    // Engineered gradient: darker towards the hem and the sides.
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, "rgba(0,0,0,0.22)");
    grad.addColorStop(0.45, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(255,255,255,0.06)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Sublimated pattern.
    ctx.save();
    ctx.globalAlpha = 0.13;
    ctx.strokeStyle = kit.pattern || shade(kit.jersey, -0.18);
    ctx.lineWidth = 7;
    for (let x = -h; x < w + h; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h * 0.55, 0);
      ctx.stroke();
    }
    ctx.restore();
    // Side panels (under the arms) in accent colour.
    ctx.fillStyle = kit.jerseyAccent;
    for (const centre of [0.25, 0.75]) {
      ctx.beginPath();
      ctx.moveTo(centre * w - 34, h);
      ctx.lineTo(centre * w + 34, h);
      ctx.lineTo(centre * w + 22, 0);
      ctx.lineTo(centre * w - 22, 0);
      ctx.closePath();
      ctx.fill();
    }
    // Shoulder yoke stripe.
    ctx.fillStyle = kit.jerseyAccent;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(0, 26, w, 10);
    ctx.globalAlpha = 1;
    // Hem band.
    ctx.fillStyle = shade(kit.jersey, -0.12);
    ctx.fillRect(0, h - 16, w, 16);
    // Back number.
    ctx.fillStyle = kit.numberColor || "#ffffff";
    ctx.strokeStyle = kit.numberOutline || "rgba(0,0,0,0.55)";
    ctx.lineWidth = 8;
    ctx.font = "900 190px 'Arial Black', 'Helvetica Neue', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.save();
    ctx.translate(0.5 * w, h * 0.33);
    ctx.scale(0.62, 1);
    ctx.strokeText(kit.number || "1", 0, 0);
    ctx.fillText(kit.number || "1", 0, 0);
    ctx.restore();
    // Small front number and crest.
    ctx.save();
    ctx.translate(0.94 * w, h * 0.3);
    ctx.scale(0.55, 1);
    ctx.font = "900 70px 'Arial Black', Arial, sans-serif";
    ctx.lineWidth = 5;
    ctx.strokeText(kit.number || "1", 0, 0);
    ctx.fillText(kit.number || "1", 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(0.065 * w, h * 0.3);
    ctx.fillStyle = kit.crest || "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(19, -18);
    ctx.lineTo(16, 10);
    ctx.lineTo(0, 24);
    ctx.lineTo(-16, 10);
    ctx.lineTo(-19, -18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = kit.jerseyAccent;
    ctx.fillRect(-9, -10, 18, 6);
    ctx.restore();
  });
}

function sleeveTexture(kit) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = kit.jersey;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.13;
    ctx.strokeStyle = kit.pattern || shade(kit.jersey, -0.18);
    ctx.lineWidth = 5;
    for (let x = -h; x < w + h; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h * 0.5, 0);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Stripe down the outside of the sleeve (u ~ 0.25 for +X side).
    ctx.fillStyle = kit.jerseyAccent;
    ctx.fillRect(0.25 * w - 9, 0, 18, h);
    ctx.fillRect(0.75 * w - 9, 0, 18, h);
    // Cuff.
    ctx.fillStyle = shade(kit.jersey, -0.14);
    ctx.fillRect(0, h - 22, w, 22);
  });
}

function shortsTexture(kit) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = kit.shorts;
    ctx.fillRect(0, 0, w, h);
    // Side stripes (u = 0.25 / 0.75 are the hips) and a waistband.
    ctx.fillStyle = kit.shortsAccent || kit.jersey;
    for (const centre of [0.25, 0.75]) ctx.fillRect(centre * w - 7, 0, 14, h);
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = "#000";
    for (let y = 0; y < h; y += 5) ctx.fillRect(0, y, w, 1);
    ctx.globalAlpha = 1;
  });
}

function sockTexture(kit) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = kit.socks;
    ctx.fillRect(0, 0, w, h);
    // ribbed knit
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = "#000";
    for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 2, h);
    ctx.globalAlpha = 1;
    // turnover band at the top (v=0 is top for the shin loft)
    ctx.fillStyle = kit.sockAccent;
    ctx.fillRect(0, 10, w, 16);
    ctx.fillRect(0, 34, w, 6);
  });
}

function skinDetailTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = 128 + (Math.random() - 0.5) * 18;
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = 255;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, false);
}

let sharedSkinNormal = null;

// ---------------------------------------------------------------------------
// Materials

export function createKitMaterials(kit) {
  const fabricNormal = fabricNormalTexture(1);
  if (!sharedSkinNormal) {
    sharedSkinNormal = skinDetailTexture();
    if (sharedSkinNormal) {
      sharedSkinNormal.wrapT = THREE.RepeatWrapping;
      sharedSkinNormal.repeat.set(3, 3);
    }
  }
  const fabric = (color, map, extra = {}) =>
    new THREE.MeshPhysicalMaterial({
      color: map ? "#ffffff" : color,
      map: map || null,
      roughness: 0.78,
      metalness: 0,
      sheen: 0.55,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color(shade(color, 0.22)),
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      ...extra,
    });
  const jerseyMap = jerseyTexture(kit);
  const sleeveMap = sleeveTexture(kit);
  const sockMap = sockTexture(kit);
  const skin = new THREE.MeshPhysicalMaterial({
    color: kit.skin,
    roughness: 0.52,
    metalness: 0,
    sheen: 0.35,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(shade(kit.skin, 0.12)).lerp(new THREE.Color("#ff9a7a"), 0.35),
    clearcoat: 0.06,
    clearcoatRoughness: 0.6,
    normalMap: sharedSkinNormal,
    normalScale: new THREE.Vector2(0.12, 0.12),
  });
  return {
    jersey: fabric(kit.jersey, jerseyMap),
    sleeve: fabric(kit.jersey, sleeveMap),
    shorts: fabric(kit.shorts, shortsTexture(kit), { sheen: 0.4, roughness: 0.62 }),
    socks: fabric(kit.socks, sockMap, { roughness: 0.85 }),
    skin,
    hair: new THREE.MeshStandardMaterial({ color: kit.hair, roughness: 0.82, metalness: 0 }),
    brow: new THREE.MeshStandardMaterial({ color: shade(kit.hair, -0.05), roughness: 0.9 }),
    eye: new THREE.MeshPhysicalMaterial({ color: "#1c1714", roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }),
    lip: new THREE.MeshStandardMaterial({ color: shade(kit.skin, -0.12), roughness: 0.55 }),
    boot: new THREE.MeshPhysicalMaterial({ color: kit.boots, roughness: 0.32, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.25 }),
    bootAccent: new THREE.MeshPhysicalMaterial({ color: kit.bootAccent || "#111317", roughness: 0.38, clearcoat: 0.5 }),
    sole: new THREE.MeshStandardMaterial({ color: kit.bootSole || "#f1f1ec", roughness: 0.48 }),
    stud: new THREE.MeshStandardMaterial({ color: "#d8dadc", roughness: 0.3, metalness: 0.6 }),
    gloveBack: new THREE.MeshPhysicalMaterial({ color: kit.gloves?.back || "#15171b", roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
    glovePalm: new THREE.MeshPhysicalMaterial({ color: kit.gloves?.palm || "#f2f1ea", roughness: 0.86, sheen: 0.3, sheenColor: new THREE.Color("#ffffff") }),
    gloveAccent: new THREE.MeshPhysicalMaterial({ color: kit.gloves?.accent || kit.jersey, roughness: 0.42, clearcoat: 0.4 }),
    tape: new THREE.MeshStandardMaterial({ color: kit.tape || "#eef0f2", roughness: 0.7 }),
  };
}

// ---------------------------------------------------------------------------
// Body part geometry (base height 1.85 m; scaled by `s`)

function buildParts(s) {
  const p = {};
  const sm = (rings) => smoothRings(rings, 3);
  // Torso pieces --------------------------------------------------------
  p.chest = loftY(scaleRings(sm([
    [-0.115, 0.148, 0.098, 0, 0.004],
    [-0.04, 0.157, 0.104, 0, 0.008],
    [0.04, 0.168, 0.112, 0, 0.014],
    [0.11, 0.18, 0.12, 0, 0.018],
    [0.165, 0.186, 0.118, 0, 0.012],
    [0.205, 0.178, 0.104, 0, 0.002],
    [0.238, 0.152, 0.088, 0, -0.008],
    [0.262, 0.098, 0.07, 0, -0.012],
    [0.278, 0.064, 0.058, 0, -0.012],
  ]), s), 28, { vRange: [0.34, 1] });
  p.abdomen = loftY(scaleRings(sm([
    [-0.06, 0.15, 0.1, 0, 0.002],
    [0.02, 0.146, 0.097, 0, 0.006],
    [0.1, 0.148, 0.098, 0, 0.008],
    [0.17, 0.152, 0.1, 0, 0.006],
  ]), s), 26, { vRange: [0.02, 0.4] });
  p.pelvis = loftY(scaleRings(sm([
    [0.12, 0.153, 0.102, 0, 0.004],
    [0.05, 0.162, 0.108, 0, 0.004],
    [-0.02, 0.172, 0.112, 0, 0.0],
    [-0.08, 0.168, 0.108, 0, -0.004],
    [-0.12, 0.13, 0.092, 0, 0.0],
    [-0.14, 0.06, 0.06, 0, 0.0],
  ]), s), 26);
  // Glutes, under the shorts.
  p.glutes = loftY(scaleRings(sm([
    [0.02, 0.15, 0.06, 0, -0.07],
    [-0.04, 0.158, 0.07, 0, -0.078],
    [-0.1, 0.14, 0.06, 0, -0.07],
    [-0.13, 0.09, 0.04, 0, -0.05],
  ]), s), 20);
  // Neck & head ---------------------------------------------------------
  p.neck = loftY(scaleRings([
    [-0.04, 0.062, 0.058, 0, -0.006],
    [0.02, 0.054, 0.055, 0, 0.0],
    [0.08, 0.052, 0.053, 0, 0.006],
    [0.12, 0.05, 0.05, 0, 0.01],
  ], s), 16);
  p.skull = loftY(scaleRings(sm([
    [-0.075, 0.012, 0.012, 0, 0.078],
    [-0.068, 0.034, 0.03, 0, 0.068],
    [-0.05, 0.058, 0.068, 0, 0.032],
    [-0.02, 0.068, 0.088, 0, 0.016],
    [0.02, 0.074, 0.098, 0, 0.008],
    [0.06, 0.079, 0.103, 0, 0.004],
    [0.105, 0.08, 0.104, 0, 0.0],
    [0.15, 0.074, 0.098, 0, -0.004],
    [0.19, 0.058, 0.08, 0, -0.006],
    [0.215, 0.034, 0.05, 0, -0.006],
    [0.226, 0.004, 0.006, 0, -0.006],
  ]), s), 26);
  p.hair = loftY(scaleRings(sm([
    [0.05, 0.083, 0.108, 0, -0.006],
    [0.1, 0.085, 0.109, 0, -0.004],
    [0.15, 0.079, 0.103, 0, -0.006],
    [0.192, 0.062, 0.085, 0, -0.008],
    [0.22, 0.037, 0.054, 0, -0.008],
    [0.233, 0.004, 0.006, 0, -0.008],
  ]), s), 24);
  p.hairBack = loftY(scaleRings([
    [-0.01, 0.07, 0.05, 0, -0.06],
    [0.03, 0.08, 0.07, 0, -0.05],
    [0.07, 0.084, 0.08, 0, -0.04],
  ], s), 20);
  p.nose = new THREE.ConeGeometry(0.014 * s, 0.05 * s, 8);
  p.nose.rotateX(-Math.PI / 2 - 0.35);
  p.ear = new THREE.SphereGeometry(0.026 * s, 10, 8);
  p.ear.scale(0.45, 1, 0.75);
  p.eye = new THREE.SphereGeometry(0.0098 * s, 12, 8);
  p.eye.scale(1, 0.8, 0.6);
  p.brow = new THREE.BoxGeometry(0.032 * s, 0.0055 * s, 0.006 * s);
  p.mouth = new THREE.BoxGeometry(0.036 * s, 0.006 * s, 0.01 * s);
  p.jaw = loftY(scaleRings([
    [-0.075, 0.03, 0.022, 0, 0.074],
    [-0.06, 0.05, 0.045, 0, 0.05],
    [-0.03, 0.064, 0.07, 0, 0.022],
  ], s), 18);
  // Arms -----------------------------------------------------------------
  p.upperArm = loftY(scaleRings(sm([
    [0.055, 0.03, 0.03, -0.01, 0],
    [0.035, 0.062, 0.064, -0.004, 0],
    [0.0, 0.068, 0.072, 0.0, 0.002],
    [-0.06, 0.06, 0.066, 0, 0.006],
    [-0.14, 0.05, 0.056, 0, 0.008],
    [-0.23, 0.044, 0.046, 0, 0.002],
    [-0.29, 0.04, 0.04, 0, 0],
    [-0.315, 0.026, 0.026, 0, 0],
    [-0.33, 0.004, 0.004, 0, 0],
  ]), s), 18);
  p.sleeveShort = loftY(scaleRings([
    [0.075, 0.04, 0.04, -0.01, 0],
    [0.04, 0.075, 0.078, -0.004, 0],
    [0.0, 0.079, 0.082, 0, 0.002],
    [-0.08, 0.071, 0.075, 0, 0.004],
    [-0.15, 0.066, 0.07, 0, 0.004],
    [-0.152, 0.054, 0.058, 0, 0.004],
  ], s), 18);
  p.sleeveLong = loftY(scaleRings(sm([
    [0.075, 0.04, 0.04, -0.01, 0],
    [0.04, 0.073, 0.076, -0.004, 0],
    [0.0, 0.077, 0.08, 0, 0.002],
    [-0.08, 0.068, 0.073, 0, 0.006],
    [-0.18, 0.058, 0.062, 0, 0.006],
    [-0.27, 0.052, 0.053, 0, 0.002],
    [-0.32, 0.048, 0.048, 0, 0],
    [-0.34, 0.02, 0.02, 0, 0],
  ]), s), 18);
  p.forearm = loftY(scaleRings(sm([
    [0.03, 0.03, 0.03, 0, 0],
    [0.012, 0.044, 0.044, 0, 0],
    [-0.04, 0.048, 0.044, 0, 0.004],
    [-0.11, 0.041, 0.036, 0, 0.002],
    [-0.2, 0.031, 0.025, 0, 0],
    [-0.255, 0.027, 0.021, 0, 0],
    [-0.28, 0.012, 0.01, 0, 0],
  ]), s), 16);
  p.forearmSleeve = loftY(scaleRings(sm([
    [0.035, 0.046, 0.046, 0, 0],
    [-0.04, 0.054, 0.05, 0, 0.004],
    [-0.12, 0.048, 0.043, 0, 0.002],
    [-0.21, 0.038, 0.032, 0, 0],
    [-0.245, 0.036, 0.03, 0, 0],
    [-0.25, 0.026, 0.022, 0, 0],
  ]), s), 16);
  // Bare hand: palm and slightly curled fingers; palm faces local +Z.
  p.palm = new THREE.BoxGeometry(0.078 * s, 0.092 * s, 0.03 * s, 2, 2, 1);
  roundBox(p.palm, 0.013 * s);
  p.palm.translate(0, -0.05 * s, 0.004 * s);
  p.fingers = new THREE.BoxGeometry(0.072 * s, 0.075 * s, 0.022 * s, 2, 3, 1);
  roundBox(p.fingers, 0.01 * s);
  p.fingers.translate(0, -0.13 * s, 0.012 * s);
  p.thumb = capsuleBetween(0.011 * s, 0.045 * s, 8);
  // Goalkeeper glove: oversized, segmented fingers with a wrist cuff.
  p.gloveCuff = loftY(scaleRings([
    [0.05, 0.036, 0.032],
    [0.02, 0.046, 0.04],
    [-0.02, 0.053, 0.044],
    [-0.045, 0.056, 0.046],
    [-0.05, 0.046, 0.038],
  ], s), 20);
  p.gloveStrap = new THREE.BoxGeometry(0.114 * s, 0.032 * s, 0.06 * s, 2, 1, 2);
  roundBox(p.gloveStrap, 0.012 * s);
  p.gloveStrap.translate(0, -0.024 * s, -0.004 * s);
  p.gloveBackhand = new THREE.BoxGeometry(0.112 * s, 0.13 * s, 0.034 * s, 3, 3, 2);
  roundBox(p.gloveBackhand, 0.016 * s);
  p.gloveBackhand.translate(0, -0.088 * s, -0.012 * s);
  p.gloveLatex = new THREE.BoxGeometry(0.114 * s, 0.128 * s, 0.03 * s, 3, 3, 2);
  roundBox(p.gloveLatex, 0.013 * s);
  p.gloveLatex.translate(0, -0.09 * s, 0.014 * s);
  p.gloveFinger = capsuleBetween(0.0158 * s, 0.07 * s, 10);
  p.gloveFingerBack = new THREE.BoxGeometry(0.024 * s, 0.078 * s, 0.012 * s, 1, 3, 1);
  roundBox(p.gloveFingerBack, 0.005 * s);
  p.gloveFingerBack.translate(0, -0.04 * s, -0.011 * s);
  p.gloveThumb = capsuleBetween(0.0172 * s, 0.056 * s, 10);
  p.gloveSpine = new THREE.BoxGeometry(0.024 * s, 0.1 * s, 0.008 * s);
  roundBox(p.gloveSpine, 0.003 * s);
  p.gloveSpine.translate(0, -0.095 * s, -0.03 * s);
  // Legs ----------------------------------------------------------------
  p.thigh = loftY(scaleRings(sm([
    [0.07, 0.07, 0.07, -0.01, 0.0],
    [0.03, 0.092, 0.096, -0.004, 0.006],
    [-0.04, 0.094, 0.1, 0, 0.012],
    [-0.14, 0.087, 0.092, 0.002, 0.012],
    [-0.26, 0.075, 0.077, 0.002, 0.008],
    [-0.37, 0.062, 0.062, 0, 0.006],
    [-0.43, 0.056, 0.058, 0, 0.012],
    [-0.462, 0.05, 0.052, 0, 0.014],
    [-0.48, 0.02, 0.02, 0, 0.01],
  ]), s), 20);
  p.shortsLeg = loftY(scaleRings(sm([
    [0.1, 0.09, 0.09, -0.012, 0],
    [0.04, 0.108, 0.112, -0.004, 0.004],
    [-0.06, 0.106, 0.112, 0, 0.008],
    [-0.17, 0.102, 0.106, 0, 0.008],
    [-0.2, 0.1, 0.104, 0, 0.008],
    [-0.202, 0.084, 0.088, 0, 0.008],
  ]), s), 20);
  p.knee = new THREE.SphereGeometry(0.053 * s, 14, 10);
  p.knee.translate(0, 0, 0.008 * s);
  p.shin = loftY(scaleRings(sm([
    [0.035, 0.05, 0.052, 0, 0.004],
    [-0.02, 0.054, 0.058, 0, 0.0],
    [-0.09, 0.058, 0.064, 0, -0.008],
    [-0.16, 0.054, 0.058, 0, -0.006],
    [-0.25, 0.045, 0.046, 0, -0.002],
    [-0.34, 0.036, 0.036, 0, 0.0],
    [-0.4, 0.034, 0.034, 0, 0.002],
    [-0.43, 0.026, 0.028, 0, 0.004],
  ]), s), 18);
  // Sock + shin pad, covering the lower leg.
  p.sock = loftY(scaleRings(sm([
    [-0.015, 0.058, 0.06, 0, 0.004],
    [-0.06, 0.061, 0.07, 0, 0.003],
    [-0.13, 0.062, 0.071, 0, -0.002],
    [-0.21, 0.054, 0.062, 0, 0.0],
    [-0.3, 0.044, 0.05, 0, 0.004],
    [-0.38, 0.039, 0.044, 0, 0.004],
    [-0.42, 0.038, 0.042, 0, 0.004],
  ]), s), 18, { vFlip: true });
  // Boot (ankle joint at the origin, sole at y = -0.083*s, toe toward +Z).
  p.boot = loftZ(scaleRings(sm([
    [-0.072, 0.012, 0.02, 0, 0.04],
    [-0.064, 0.036, 0.05, 0, 0.034],
    [-0.04, 0.045, 0.064, 0, 0.026],
    [0.0, 0.048, 0.068, 0, 0.028],
    [0.045, 0.05, 0.052, 0, 0.044],
    [0.095, 0.052, 0.04, 0.002, 0.054],
    [0.14, 0.048, 0.031, 0.004, 0.061],
    [0.18, 0.038, 0.024, 0.004, 0.066],
    [0.205, 0.022, 0.017, 0.003, 0.07],
    [0.214, 0.004, 0.006, 0.002, 0.072],
  ]), s), 20);
  p.bootCollar = loftY(scaleRings([
    [0.05, 0.04, 0.044, 0, 0.004],
    [0.0, 0.046, 0.054, 0, 0.0],
    [-0.03, 0.048, 0.06, 0, -0.004],
  ], s), 18);
  const soleShape = new THREE.Shape();
  const sw = 0.048 * s, sl0 = -0.07 * s, sl1 = 0.208 * s;
  soleShape.moveTo(-sw * 0.75, sl0);
  soleShape.quadraticCurveTo(0, sl0 - 0.02 * s, sw * 0.75, sl0);
  soleShape.lineTo(sw * 1.05, sl0 + 0.12 * s);
  soleShape.quadraticCurveTo(sw * 1.05, sl1 - 0.02 * s, 0, sl1);
  soleShape.quadraticCurveTo(-sw * 1.0, sl1 - 0.02 * s, -sw * 1.0, sl0 + 0.12 * s);
  soleShape.closePath();
  p.sole = new THREE.ExtrudeGeometry(soleShape, { depth: 0.012 * s, bevelEnabled: true, bevelSize: 0.003 * s, bevelThickness: 0.003 * s, bevelSegments: 2 });
  p.sole.rotateX(Math.PI / 2);
  p.sole.translate(0, -0.072 * s, 0);
  p.stud = new THREE.CylinderGeometry(0.0055 * s, 0.0075 * s, 0.014 * s, 8);
  p.swoosh = new THREE.BoxGeometry(0.004 * s, 0.012 * s, 0.09 * s);
  return p;
}

function roundBox(geometry, radius) {
  // Push box vertices toward an inner box so corners become rounded.
  const pos = geometry.attributes.position;
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  const half = new THREE.Vector3().subVectors(b.max, b.min).multiplyScalar(0.5);
  const centre = new THREE.Vector3().addVectors(b.max, b.min).multiplyScalar(0.5);
  const inner = half.clone().subScalar(radius).max(new THREE.Vector3(0.0001, 0.0001, 0.0001));
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(centre);
    const clamped = new THREE.Vector3(
      Math.max(-inner.x, Math.min(inner.x, v.x)),
      Math.max(-inner.y, Math.min(inner.y, v.y)),
      Math.max(-inner.z, Math.min(inner.z, v.z)),
    );
    const d = v.clone().sub(clamped);
    if (d.lengthSq() > 1e-12) d.setLength(radius);
    v.copy(clamped).add(d).add(centre);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// ---------------------------------------------------------------------------
// Athlete assembly

// design: 0 Storm (chevrons), 1 Ember (burning hem), 2 Volt (splinters), 3 Flare
// (slashes); painted in sculpted-athlete.js. under: base layer worn beneath.
export const KITS = {
  homeKeeper: {
    role: "keeper", jersey: "#d8f03a", jerseyAccent: "#10131a", pattern: "#12151d", shorts: "#10131a", socks: "#10131a",
    sockAccent: "#d8f03a", boots: "#f6f4ee", bootAccent: "#d8f03a", skin: "#d49d75", hair: "#17100c", design: 2, sponsor: "NOVAR",
    gloves: { back: "#10131a", palm: "#f3f2ea", accent: "#d8f03a" }, number: "1", sleeves: "long", numberColor: "#10131a", numberOutline: "rgba(255,255,255,0.4)",
  },
  awayKeeper: {
    role: "keeper", jersey: "#ff6a13", jerseyAccent: "#14151b", pattern: "#1b1118", shorts: "#14151b", socks: "#ff6a13",
    sockAccent: "#14151b", boots: "#ffffff", bootAccent: "#ff6a13", skin: "#8f5b3c", hair: "#0e0a08", design: 3, sponsor: "KRONA",
    gloves: { back: "#14151b", palm: "#f6f4ec", accent: "#ff6a13" }, number: "1", sleeves: "long", numberColor: "#ffffff",
  },
  homeShooter: {
    role: "shooter", jersey: "#1f55d8", jerseyAccent: "#f3c65a", pattern: "#0a1740", shorts: "#0a1536", socks: "#0a1740",
    sockAccent: "#f3c65a", boots: "#35f0c4", bootAccent: "#10131a", skin: "#d8a27a", hair: "#2a1a10", design: 0, sponsor: "NOVAR", under: "#0a1536",
    number: "10", sleeves: "short", numberColor: "#fbfaf4",
  },
  awayShooter: {
    role: "shooter", jersey: "#d3142c", jerseyAccent: "#f5efe4", pattern: "#140a10", shorts: "#120b10", socks: "#d3142c",
    sockAccent: "#140a10", boots: "#ffd53d", bootAccent: "#111317", skin: "#7c4c31", hair: "#0c0806", design: 1, sponsor: "KRONA", under: "#140a10",
    number: "9", sleeves: "short", numberColor: "#fbfaf4",
  },
};

export function createAthlete(options = {}) {
  const kit = options.kit || KITS.awayShooter;
  const height = options.height || 1.85;
  const s = height / BASE_HEIGHT;
  const build = options.build || 1;
  const skeletonOnly = Boolean(options.skeletonOnly);
  const materials = skeletonOnly ? {} : createKitMaterials(kit);
  const parts = skeletonOnly ? {} : buildParts(s);
  const root = new THREE.Group();
  root.name = options.name || "athlete";
  const joints = {};
  const lengths = {};

  function joint(name, parent, offset) {
    const node = new THREE.Group();
    node.name = root.name + "-" + name;
    node.position.set(offset[0] * s, offset[1] * s, offset[2] * s);
    (parent || root).add(node);
    joints[name] = node;
    return node;
  }
  function mesh(geometry, material, parent, name, setup) {
    if (skeletonOnly) return null;
    const m = new THREE.Mesh(geometry, material);
    m.name = root.name + "-" + name;
    m.castShadow = true;
    m.receiveShadow = true;
    if (setup) setup(m);
    parent.add(m);
    return m;
  }

  const pelvis = joint("pelvis", root, BIND.pelvis);
  const spine = joint("spine", pelvis, BIND.spine);
  const chest = joint("chest", spine, BIND.chest);
  const neck = joint("neck", chest, BIND.neck);
  const head = joint("head", neck, BIND.head);

  // Torso
  const widen = (m) => m.scale.set(build, 1, 0.96 + 0.04 * build);
  mesh(parts.pelvis, materials.shorts, pelvis, "shorts", widen);
  mesh(parts.glutes, materials.shorts, pelvis, "glutes", widen);
  mesh(parts.abdomen, materials.jersey, spine, "abdomen", widen);
  mesh(parts.chest, materials.jersey, chest, "chest", widen);
  mesh(parts.neck, materials.skin, neck, "neck");
  // Head
  mesh(parts.skull, materials.skin, head, "skull");
  mesh(parts.jaw, materials.skin, head, "jaw");
  mesh(parts.hair, materials.hair, head, "hair");
  mesh(parts.hairBack, materials.hair, head, "hair-back");
  mesh(parts.nose, materials.skin, head, "nose", (m) => m.position.set(0, 0.03 * s, 0.1 * s));
  for (const side of [-1, 1]) {
    mesh(parts.ear, materials.skin, head, "ear", (m) => m.position.set(side * 0.077 * s, 0.035 * s, -0.004 * s));
    mesh(parts.eye, materials.eye, head, "eye", (m) => m.position.set(side * 0.03 * s, 0.056 * s, 0.088 * s));
    mesh(parts.brow, materials.brow, head, "brow", (m) => {
      m.position.set(side * 0.031 * s, 0.073 * s, 0.093 * s);
      m.rotation.set(-0.25, side * 0.2, side * -0.08);
    });
  }
  mesh(parts.mouth, materials.lip, head, "mouth", (m) => m.position.set(0, -0.025 * s, 0.093 * s));

  // Arms
  for (const [suffix, side] of [["L", 1], ["R", -1]]) {
    const clav = joint("clav" + suffix, chest, [BIND.clav[0] * side, BIND.clav[1], BIND.clav[2]]);
    const shoulder = joint("shoulder" + suffix, clav, [BIND.shoulder[0] * side, BIND.shoulder[1], BIND.shoulder[2]]);
    const elbow = joint("elbow" + suffix, shoulder, BIND.elbow);
    const wrist = joint("wrist" + suffix, elbow, BIND.wrist);
    const mirror = (m) => { if (side < 0) m.scale.x = -1; };
    // Deltoid / trapezius bridge from chest to arm.
    mesh(new THREE.SphereGeometry(0.07 * s * (0.92 + 0.08 * build), 16, 12), materials.jersey, clav, "trap", (m) => {
      m.position.set(side * 0.09 * s, 0.012 * s, -0.004 * s);
      m.scale.set(1.25, 0.62, 0.9);
    });
    if (kit.sleeves === "long") {
      mesh(parts.sleeveLong, materials.sleeve, shoulder, "sleeve", mirror);
      mesh(parts.forearmSleeve, materials.sleeve, elbow, "forearm-sleeve", mirror);
    } else {
      mesh(parts.upperArm, materials.skin, shoulder, "upper-arm", mirror);
      mesh(parts.sleeveShort, materials.sleeve, shoulder, "sleeve", mirror);
      mesh(parts.forearm, materials.skin, elbow, "forearm", mirror);
    }
    if (kit.role === "keeper") {
      mesh(parts.gloveCuff, materials.gloveBack, wrist, "glove-cuff");
      mesh(parts.gloveStrap, materials.gloveAccent, wrist, "glove-strap");
      mesh(parts.gloveBackhand, materials.gloveBack, wrist, "glove-backhand");
      mesh(parts.gloveLatex, materials.glovePalm, wrist, "glove-latex");
      [-1.5, -0.5, 0.5, 1.5].forEach((f, index) => {
        const shorter = index === 0 || index === 3 ? 0.84 : 1;
        const finger = new THREE.Group();
        finger.position.set(f * 0.0262 * s, -0.142 * s, 0.002 * s);
        finger.rotation.set(0.16, 0, f * 0.035);
        finger.scale.set(1, shorter, 1);
        wrist.add(finger);
        mesh(parts.gloveFinger, materials.glovePalm, finger, "glove-finger");
        mesh(parts.gloveFingerBack, materials.gloveBack, finger, "glove-finger-back");
      });
      const thumb = new THREE.Group();
      thumb.position.set(side * 0.05 * s, -0.062 * s, 0.018 * s);
      thumb.rotation.set(0.5, side * -0.25, side * 0.62);
      wrist.add(thumb);
      mesh(parts.gloveThumb, materials.glovePalm, thumb, "glove-thumb");
      mesh(parts.gloveFingerBack, materials.gloveBack, thumb, "glove-thumb-back", (m) => m.scale.set(1.1, 0.8, 1));
      mesh(parts.gloveSpine, materials.gloveAccent, wrist, "glove-spine");
    } else {
      mesh(parts.palm, materials.skin, wrist, "palm");
      mesh(parts.fingers, materials.skin, wrist, "fingers", (m) => m.rotation.x = 0.35);
      mesh(parts.thumb, materials.skin, wrist, "thumb", (m) => {
        m.position.set(side * 0.04 * s, -0.035 * s, 0.018 * s);
        m.rotation.set(0.3, 0, side * 0.6);
      });
    }
  }

  // Legs
  for (const [suffix, side] of [["L", 1], ["R", -1]]) {
    const hip = joint("hip" + suffix, pelvis, [BIND.hip[0] * side, BIND.hip[1], BIND.hip[2]]);
    const knee = joint("knee" + suffix, hip, BIND.knee);
    const ankle = joint("ankle" + suffix, knee, BIND.ankle);
    const mirror = (m) => { if (side < 0) m.scale.x = -1; };
    mesh(parts.thigh, materials.skin, hip, "thigh", mirror);
    mesh(parts.shortsLeg, materials.shorts, hip, "shorts-leg", mirror);
    mesh(parts.knee, materials.skin, knee, "knee");
    mesh(parts.shin, materials.skin, knee, "shin", mirror);
    mesh(parts.sock, materials.socks, knee, "sock", mirror);
    mesh(parts.bootCollar, materials.bootAccent, ankle, "boot-collar");
    mesh(parts.boot, materials.boot, ankle, "boot", mirror);
    mesh(parts.sole, materials.sole, ankle, "sole", mirror);
    mesh(parts.swoosh, materials.bootAccent, ankle, "boot-stripe", (m) => {
      m.position.set(side * 0.05 * s, -0.045 * s, 0.07 * s);
      m.rotation.set(0.12, side * 0.08, 0);
    });
    [[0.17, 0.03], [0.17, -0.03], [0.11, 0.035], [0.11, -0.035], [0.055, 0.0], [-0.045, 0.028], [-0.045, -0.028]].forEach(([z, x]) => {
      mesh(parts.stud, materials.stud, ankle, "stud", (m) => {
        m.position.set(x * s, -0.09 * s, z * s);
        m.castShadow = false;
      });
    });
  }

  // Measured dimensions (world units) used by the motion authoring code.
  const len = (name) => joints[name].position.length();
  lengths.upperArm = len("elbowL");
  lengths.forearm = len("wristL");
  lengths.thigh = len("kneeL");
  lengths.shin = len("ankleL");
  lengths.hand = 0.2 * s;
  lengths.ankleHeight = 0.086 * s;
  lengths.hipHeight = (BIND.pelvis[1] + BIND.hip[1]) * s;
  lengths.pelvisHeight = BIND.pelvis[1] * s;
  lengths.shoulderHeight = (BIND.pelvis[1] + BIND.spine[1] + BIND.chest[1] + BIND.clav[1] + BIND.shoulder[1]) * s;
  lengths.shoulderHalfWidth = (BIND.clav[0] + BIND.shoulder[0]) * s;
  lengths.hipHalfWidth = BIND.hip[0] * s;
  lengths.torso = (BIND.spine[1] + BIND.chest[1] + BIND.clav[1] + BIND.shoulder[1]) * s;
  lengths.height = height;
  lengths.scale = s;
  // Boot+sole local AABB corners for skeletonOnly fallback (no meshes).
  // Visible kick/save frames measure real boot+sole mesh vertices instead —
  // world AABB is wrong when the boot rotates (box dips below the sole).
  if (parts.boot && parts.sole) {
    parts.boot.computeBoundingBox();
    parts.sole.computeBoundingBox();
    const bootBox = parts.boot.boundingBox.clone().union(parts.sole.boundingBox);
    lengths.bootLocalMin = bootBox.min.clone();
    lengths.bootLocalMax = bootBox.max.clone();
  } else {
    lengths.bootLocalMin = new THREE.Vector3(-0.051 * s, -0.0965 * s, -0.083 * s);
    lengths.bootLocalMax = new THREE.Vector3(0.054 * s, 0.043 * s, 0.214 * s);
  }

  root.traverse((node) => { if (node.isMesh) node.frustumCulled = false; });

  const jerseyCache = new Map();
  function setLook(look = {}) {
    if (skeletonOnly) return;
    if (look.skin) {
      materials.skin.color.set(look.skin);
      materials.lip.color.set(shade(look.skin, -0.12));
    }
    if (look.hair) {
      materials.hair.color.set(look.hair);
      materials.brow.color.set(shade(look.hair, -0.05));
    }
    if (look.boots) materials.boot.color.set(look.boots);
    if (look.hairStyle) {
      root.traverse((node) => {
        if (!node.isMesh) return;
        if (node.name.endsWith("-hair") || node.name.endsWith("-hair-back")) {
          node.visible = look.hairStyle !== "shaved";
          node.scale.set(1, look.hairStyle === "tall" ? 1.28 : 1, look.hairStyle === "tall" ? 1.04 : 1);
        }
      });
    }
    if (look.number && look.number !== athlete.number) {
      if (!jerseyCache.has(look.number)) jerseyCache.set(look.number, jerseyTexture({ ...kit, number: look.number }));
      const map = jerseyCache.get(look.number);
      if (map) {
        materials.jersey.map = map;
        materials.jersey.needsUpdate = true;
      }
      athlete.number = look.number;
    }
  }

  const athlete = {
    root,
    joints,
    lengths,
    kit,
    materials,
    skeletonOnly: Boolean(skeletonOnly),
    number: kit.number,
    setLook,
    pose: (spec) => {
      athlete.fists = spec.fists || 0;
      return applyPose(athlete, spec);
    },
    snapshot: () => snapshotAthlete(athlete),
    restore: (data) => restoreAthlete(athlete, data),
    dispose() {
      const geometries = new Set();
      const mats = new Set();
      root.traverse((node) => {
        if (node.geometry) geometries.add(node.geometry);
        if (node.material) mats.add(node.material);
      });
      geometries.forEach((g) => g.dispose());
      mats.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
    },
  };
  return athlete;
}

// ---------------------------------------------------------------------------
// Pose application

function setJointWorldQuaternion(node, worldQuat) {
  node.parent.getWorldQuaternion(tmpQ2);
  node.quaternion.copy(tmpQ2.invert().multiply(worldQuat));
  node.updateMatrixWorld(true);
}

// Orient a bone so local -Y points along `dir` and local +Z leans toward `zHint`.
function basisQuaternion(dir, zHint, out) {
  Y.copy(dir).normalize().negate();
  Z.copy(zHint).addScaledVector(Y, -zHint.dot(Y));
  if (Z.lengthSq() < 1e-8) {
    Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
    if (Z.lengthSq() < 1e-8) Z.set(1, 0, 0).addScaledVector(Y, -Y.x);
  }
  Z.normalize();
  X.crossVectors(Y, Z).normalize();
  tmpM.makeBasis(X, Y, Z);
  return out.setFromRotationMatrix(tmpM);
}

// Orient by explicit up (local +Y) and forward (local +Z).
export function frameQuaternion(up, forward, out = new THREE.Quaternion()) {
  Y.copy(up).normalize();
  Z.copy(forward).addScaledVector(Y, -forward.dot(Y));
  if (Z.lengthSq() < 1e-8) Z.set(0, 0, 1);
  Z.normalize();
  X.crossVectors(Y, Z).normalize();
  tmpM.makeBasis(X, Y, Z);
  return out.setFromRotationMatrix(tmpM);
}

const ikA = new THREE.Vector3();
const ikT = new THREE.Vector3();
const ikE = new THREE.Vector3();
const ikDir = new THREE.Vector3();
const ikPole = new THREE.Vector3();
const ikQ = new THREE.Quaternion();
const ikHint = new THREE.Vector3();
const SOFT_IK = 0.035;

function solveLimb(upper, lower, l1, l2, target, pole, kind, soft = true) {
  upper.getWorldPosition(ikA);
  ikT.copy(target);
  ikDir.subVectors(ikT, ikA);
  let dist = ikDir.length();
  const maxReach = (l1 + l2) * 0.9995;
  const minReach = Math.abs(l1 - l2) + 0.02;
  if (dist < 1e-5) {
    ikDir.set(0, -1, 0);
    dist = minReach;
  }
  ikDir.normalize();
  // Soft IK: the last few centimetres before full extension are eased in, so
  // a knee or elbow straightens smoothly instead of locking with a snap.
  const softStart = maxReach - SOFT_IK * (l1 + l2);
  if (soft && dist > softStart) {
    const ease = maxReach - softStart;
    dist = softStart + ease * (1 - Math.exp(-(dist - softStart) / ease));
  }
  dist = Math.max(minReach, Math.min(maxReach, dist));
  ikT.copy(ikA).addScaledVector(ikDir, dist);
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  ikPole.copy(pole).addScaledVector(ikDir, -pole.dot(ikDir));
  if (ikPole.lengthSq() < 1e-8) ikPole.set(0, 0, kind === "leg" ? 1 : -1).addScaledVector(ikDir, -ikDir.z);
  ikPole.normalize();
  ikE.copy(ikA).addScaledVector(ikDir, along).addScaledVector(ikPole, h);
  // Knees face the pole, elbows bend away from it.
  ikHint.copy(ikPole).multiplyScalar(kind === "leg" ? 1 : -1);
  basisQuaternion(tmpV.subVectors(ikE, ikA), ikHint, ikQ);
  setJointWorldQuaternion(upper, ikQ);
  basisQuaternion(tmpV.subVectors(ikT, ikE), ikHint, ikQ);
  setJointWorldQuaternion(lower, ikQ);
  return ikT;
}

const eulerTmp = new THREE.Euler();
function setLocalEuler(node, rot) {
  if (!rot) {
    node.quaternion.identity();
    return;
  }
  eulerTmp.set(rot.x || 0, rot.y || 0, rot.z || 0, rot.order || "YXZ");
  node.quaternion.setFromEuler(eulerTmp);
}

const handFinger = new THREE.Vector3();
const handPalm = new THREE.Vector3();
const footUp = new THREE.Vector3();
const footFwd = new THREE.Vector3();
const anklePos = new THREE.Vector3();
const shoulderPos = new THREE.Vector3();
const bootCorner = new THREE.Vector3();
const ankleSaveQ = new THREE.Quaternion();
const pinPole = new THREE.Vector3();
const bootVtx = new THREE.Vector3();

/** Lowest world Y of boot+sole mesh vertices (not world AABB). AABB dips below
 *  the real sole when the boot rotates. skeletonOnly falls back to local AABB
 *  corners — physics athletes have no meshes and must not be lifted here. */
export function bootSoleMinY(athlete, side) {
  const ankle = athlete.joints["ankle" + side];
  let minY = Infinity;
  let foundMesh = false;
  ankle.traverse((n) => {
    if (!n.isMesh) return;
    if (!(n.name.endsWith("-sole") || n.name.endsWith("-boot"))) return;
    const pos = n.geometry?.attributes?.position;
    if (!pos) return;
    foundMesh = true;
    for (let i = 0; i < pos.count; i++) {
      bootVtx.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld);
      if (bootVtx.y < minY) minY = bootVtx.y;
    }
  });
  if (foundMesh) return minY;
  const mn = athlete.lengths.bootLocalMin;
  const mx = athlete.lengths.bootLocalMax;
  for (const x of [mn.x, mx.x]) {
    for (const y of [mn.y, mx.y]) {
      for (const z of [mn.z, mx.z]) {
        bootCorner.set(x, y, z).applyMatrix4(ankle.matrixWorld);
        if (bootCorner.y < minY) minY = bootCorner.y;
      }
    }
  }
  return minY;
}

/** Lowest world Y of stud mesh vertices (separate from boot+sole). */
export function bootStudMinY(athlete, side) {
  const ankle = athlete.joints["ankle" + side];
  let minY = Infinity;
  let found = false;
  ankle.traverse((n) => {
    if (!n.isMesh) return;
    if (!n.name.endsWith("-stud")) return;
    const pos = n.geometry?.attributes?.position;
    if (!pos) return;
    found = true;
    for (let i = 0; i < pos.count; i++) {
      bootVtx.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld);
      if (bootVtx.y < minY) minY = bootVtx.y;
    }
  });
  return found ? minY : Infinity;
}

function clearBootSolesAbovePitch(athlete, spec, freeLegs) {
  const { joints, lengths, root } = athlete;
  // Visible mesh plant only. skeletonOnly physics / tests have no boot meshes;
  // do not move ankles from an AABB-corner fallback (would drift capsules).
  if (athlete.skeletonOnly) return;
  // Target a hair above y=0 so the sole is not coplanar with the pitch
  // (coplanar soles z-fight and look like they are buried in the green).
  // Plant by boot+sole mesh vertices — never by world AABB.
  const ground = 0.004;
  const eps = 0.001;
  // Only lower when the procedural IK target is itself a ground plant. A
  // non-free leg can still be aimed high (kick stride); pulling that down
  // onto the pitch breaks the footprint.
  const plantTargetY = lengths.ankleHeight + 0.08;
  for (let pass = 0; pass < 3; pass++) {
    let adjusted = false;
    for (const suffix of ["L", "R"]) {
      const ankle = joints["ankle" + suffix];
      const foot = spec["foot" + suffix];
      const soleY = bootSoleMinY(athlete, suffix);
      const studY = bootStudMinY(athlete, suffix);
      const airborne = Boolean(freeLegs && freeLegs[suffix]);
      const groundedTarget = Boolean(foot) && foot.pos.y <= plantTargetY;
      let dy = 0;
      // Always clear sole / stud penetration (toe-down free legs included).
      if (soleY < ground - eps) dy = ground - soleY;
      if (Number.isFinite(studY) && studY + dy < 0) dy = Math.max(dy, -studY);
      // Lower floating soles only for feet that should be on the pitch
      // (support / post-land). Never pull airborne free legs or high IK steps.
      if (dy === 0 && !airborne && groundedTarget && soleY > ground + eps) {
        dy = ground - soleY;
        if (Number.isFinite(studY) && studY + dy < 0) dy = Math.max(dy, -studY);
      }
      if (dy === 0) continue;
      adjusted = true;
      ankle.getWorldPosition(anklePos);
      ankle.getWorldQuaternion(ankleSaveQ);
      anklePos.y += dy;
      const pole = foot?.pole || tmpV2.set(suffix === "L" ? 0.2 : -0.2, 0.3, -1);
      solveLimb(joints["hip" + suffix], joints["knee" + suffix], lengths.thigh, lengths.shin, anklePos, pole, "leg");
      // Airborne: always keep mocap foot orient while clearing sole/stud digs.
      // Flattening a free flight foot to plant-up fights the save clip.
      const keepMocapOrient = airborne;
      if (keepMocapOrient) {
        setJointWorldQuaternion(ankle, ankleSaveQ);
      } else {
        footUp.copy(foot?.up || tmpV.set(0, 1, 0)).normalize();
        // Ground plants: force sole flat so heel doesn't hover after a toe-only
        // vertex snap. High IK steps keep their authored tilt.
        if (footUp.y < 0.55 || groundedTarget) footUp.set(0, 1, 0);
        footFwd.copy(foot?.toe || tmpV2.set(0, 0, 1));
        frameQuaternion(footUp, footFwd, ikQ);
        setJointWorldQuaternion(ankle, ikQ);
      }
    }
    root.updateMatrixWorld(true);
    if (!adjusted) break;
  }
}

// A runner whose planted foot lands further out than his leg can reach sinks
// his hips into the stride instead of locking the knee or sliding the foot.
const sinkHip = new THREE.Vector3();
function sinkIntoPlantedFeet(athlete, spec, freeLegs) {
  const { joints, lengths, root } = athlete;
  root.updateMatrixWorld(true);
  const reach = (lengths.thigh + lengths.shin) * (0.9995 - SOFT_IK);
  let drop = 0;
  for (const suffix of ["L", "R"]) {
    const foot = spec["foot" + suffix];
    if (!foot) continue;
    const free = freeLegs ? Number(freeLegs[suffix]) || 0 : 0;
    // How firmly this foot is on the ground (0 in the air, 1 planted).
    const u = Math.min(1, Math.max(0, (foot.pos.y - lengths.ankleHeight) / 0.06));
    const planted = (1 - u * u * (3 - 2 * u)) * (1 - free);
    if (planted <= 0) continue;
    joints["hip" + suffix].getWorldPosition(sinkHip);
    const h2 = (sinkHip.x - foot.pos.x) ** 2 + (sinkHip.z - foot.pos.z) ** 2;
    const vy = sinkHip.y - foot.pos.y;
    if (h2 + vy * vy <= reach * reach) continue;
    drop = Math.max(drop, planted * (vy - Math.sqrt(Math.max(0, reach * reach - h2))));
  }
  if (drop > 0) {
    const cap = 0.08 * lengths.scale;
    joints.pelvis.position.y -= cap * (1 - Math.exp(-drop / cap));
    root.updateMatrixWorld(true);
  }
}

// Body against turf. The trunk is lifted until its lowest point just touches
// the grass (and, once it lies there, kept in contact: `settle`), then any arm
// or leg still below the surface is laid on top of it.
const TRUNK_POINTS = [
  // joint, local point, radius (at 1.81 m, kit included)
  ["hipL", [0.03, 0, 0], 0.115], ["hipR", [-0.03, 0, 0], 0.115],
  ["pelvis", [0, 0, -0.02], 0.13], ["spine", [0, 0.1, 0.01], 0.125],
  ["chest", [0.06, 0.06, -0.01], 0.125], ["chest", [-0.06, 0.06, -0.01], 0.125],
  ["shoulderL", [0, 0, 0], 0.075], ["shoulderR", [0, 0, 0], 0.075],
  ["head", [0, 0.09, 0.02], 0.108],
];
const floorP = new THREE.Vector3();
const floorA = new THREE.Vector3();
const floorB = new THREE.Vector3();
const floorQ = new THREE.Quaternion();
const floorQ2 = new THREE.Quaternion();

function trunkClearance(athlete) {
  const s = athlete.lengths.scale;
  let low = Infinity;
  for (const [joint, at, r] of TRUNK_POINTS) {
    floorP.set(at[0] * s, at[1] * s, at[2] * s).applyMatrix4(athlete.joints[joint].matrixWorld);
    low = Math.min(low, floorP.y - r * s);
  }
  return low;
}

// Swing `point` (below `joint`) up by dy about the joint.
function raiseAbout(joint, point, dy) {
  joint.getWorldPosition(floorA);
  floorB.copy(point).sub(floorA);
  const len = floorB.length();
  if (len < 1e-4) return;
  floorB.divideScalar(len);
  floorP.copy(floorB);
  floorP.y = Math.min(0.999, floorP.y + dy / len);
  const flat = Math.hypot(floorP.x, floorP.z) || 1e-6;
  const keep = Math.sqrt(Math.max(0, 1 - floorP.y * floorP.y)) / flat;
  floorP.x *= keep;
  floorP.z *= keep;
  floorQ.setFromUnitVectors(floorB, floorP);
  joint.getWorldQuaternion(floorQ2);
  setJointWorldQuaternion(joint, floorQ.multiply(floorQ2));
}

const LIMB_FLOOR = [
  // [upper, lower, end], radii of the middle and end joints, then the tips of the hand or boot
  { chain: ["shoulder", "elbow", "wrist"], mid: 0.05, end: 0.045, tips: [[0, -0.1, 0.015, 0.035], [0, -0.17, 0.015, 0.022]] },
  { chain: ["hip", "knee", "ankle"], mid: 0.07, end: 0.05, tips: [[0, -0.05, 0.17, 0.034], [0, -0.06, -0.05, 0.024]] },
];
const floorPoint = new THREE.Vector3();

// The trunk first, before any limb is solved, so planted hands and feet reach
// their marks from where the body really lies.
function layTrunk(athlete, floor, overlay) {
  const { joints, root } = athlete;
  for (let j = 1; j < MOCAP_JOINTS.length; j++) {
    const name = MOCAP_JOINTS[j];
    if (TRUNK_JOINT.test(name)) joints[name].quaternion.slerp(overlay.pose.quats[j], overlay.weight);
  }
  root.updateMatrixWorld(true);
  const low = trunkClearance(athlete);
  joints.pelvis.position.y += low < 0 ? -low : -low * (floor.settle || 0);
}

function layLimbs(athlete) {
  const { joints, lengths, root } = athlete;
  const s = lengths.scale;
  root.updateMatrixWorld(true);
  for (const { chain, mid, end, tips } of LIMB_FLOOR) {
    for (const side of ["L", "R"]) {
      const [upper, lower, last] = chain.map((n) => joints[n + side]);
      lower.getWorldPosition(floorPoint);
      if (floorPoint.y < mid * s) raiseAbout(upper, floorPoint, mid * s - floorPoint.y);
      last.getWorldPosition(floorPoint);
      if (floorPoint.y < end * s) raiseAbout(lower, floorPoint, end * s - floorPoint.y);
      for (const [x, y, z, r] of tips) {
        floorPoint.set(x * s, y * s, z * s).applyMatrix4(last.matrixWorld);
        if (floorPoint.y < r * s) raiseAbout(last, floorPoint, r * s - floorPoint.y);
      }
    }
  }
  root.updateMatrixWorld(true);
}
const TRUNK_JOINT = /^(spine|chest|neck|head|clav)/;

// ---------------------------------------------------------------------------
// A ball in his hands (spec.hold, see game/hold-motion.js). `athlete.ball` is
// its centre in the world for as long as he has it.

const HOLD_AT = new THREE.Vector3(0, 0.035, 0.236); // against the shirt, in the chest's frame
// Wrist from the ball's centre and the way the hand lies, for the left arm:
// the near hand low across the front, the other over the top of it.
const HOLD_LOW = { out: new THREE.Vector3(0.6, -0.72, 0.36), finger: new THREE.Vector3(-0.85, -0.1, 0.5) };
const HOLD_HIGH = { out: new THREE.Vector3(0.78, 0.12, 0.62), finger: new THREE.Vector3(-0.7, 0.42, 0.55) };
const WRIST_GAP = 0.17;
const WRAP = 0.62; // how far the hand turns in round the ball (sine)
const chestPoint = new THREE.Vector3();
const chestQuat = new THREE.Quaternion();
const holdOut = new THREE.Vector3();
const holdIn = new THREE.Vector3();
const holdPole = new THREE.Vector3();
const holdFinger = new THREE.Vector3();
const holdPalm = new THREE.Vector3();
const holdQ = new THREE.Quaternion();
const holdAt = { L: new THREE.Vector3(), R: new THREE.Vector3() };
const holdLie = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };

const holdArm = new THREE.Vector3();
const holdUp = new THREE.Vector3();

// Turns the way an elbow points until the elbow is off the turf.
function elbowOffTurf(shoulder, hand, l1, l2, pole, clear) {
  const reach = Math.min(holdArm.subVectors(hand, shoulder).length(), (l1 + l2) * 0.9995);
  holdArm.normalize();
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  holdUp.set(0, 1, 0).addScaledVector(holdArm, -holdArm.y);
  const steep = holdUp.length();
  if (out < 1e-3 || steep < 1e-3) return;
  holdUp.divideScalar(steep);
  const least = Math.min(1, (clear - shoulder.y - holdArm.y * along) / (out * steep));
  pole.addScaledVector(holdArm, -pole.dot(holdArm)).normalize();
  const up = pole.dot(holdUp);
  if (up >= least) return;
  pole.addScaledVector(holdUp, -up);
  if (pole.lengthSq() > 1e-8) pole.normalize().multiplyScalar(Math.sqrt(1 - least * least));
  pole.addScaledVector(holdUp, least);
}

function gripBall(athlete, suffix, pole) {
  const { joints, lengths } = athlete;
  elbowOffTurf(joints["shoulder" + suffix].getWorldPosition(shoulderPos), holdAt[suffix], lengths.upperArm, lengths.forearm, pole, 0.055 * lengths.scale);
  solveLimb(joints["shoulder" + suffix], joints["elbow" + suffix], lengths.upperArm, lengths.forearm, holdAt[suffix], pole, "arm", false);
  setJointWorldQuaternion(joints["wrist" + suffix], holdLie[suffix]);
}

function holdBall(athlete, hold) {
  const { joints, lengths } = athlete;
  const s = lengths.scale;
  const { k } = hold;
  athlete.root.updateMatrixWorld(true);
  joints.chest.getWorldQuaternion(chestQuat);
  chestPoint.copy(HOLD_AT).multiplyScalar(s).applyMatrix4(joints.chest.matrixWorld);
  // In past the face, not through it.
  const ball = (athlete.ball ||= new THREE.Vector3()).lerpVectors(hold.from, chestPoint, k);
  ball.addScaledVector(holdOut.set(0, 0, 1).applyQuaternion(chestQuat), hold.round * s * Math.sin(k * Math.PI));
  ball.y = Math.max(ball.y, 0.115);
  for (const [suffix, side] of [["L", 1], ["R", -1]]) {
    const wrist = joints["wrist" + suffix];
    const lie = side > 0 ? HOLD_LOW : HOLD_HIGH;
    const grip = hold.grip[suffix];
    // At the catch: palm behind the ball, fingers on past it.
    holdFinger.copy(grip.finger);
    holdPalm.copy(grip.palm);
    holdOut.set(side, 0, 0).applyQuaternion(chestQuat);
    holdOut.addScaledVector(holdPalm, -holdOut.dot(holdPalm)).normalize().multiplyScalar(0.095 * s)
      .addScaledVector(holdPalm, -0.085 * s).addScaledVector(holdFinger, -0.06 * s);
    // In the arms: across the front of it.
    holdIn.copy(lie.out);
    holdIn.x *= side;
    holdIn.normalize().applyQuaternion(chestQuat);
    const reach = lerpNumber(holdOut.length(), WRIST_GAP * s, k);
    basisQuaternion(holdFinger, holdPalm, ikQ);
    holdFinger.copy(lie.finger);
    holdFinger.x *= side;
    holdFinger.applyQuaternion(chestQuat);
    holdFinger.addScaledVector(holdIn, -holdFinger.dot(holdIn)).normalize();
    holdFinger.multiplyScalar(Math.sqrt(1 - WRAP * WRAP)).addScaledVector(holdIn, -WRAP);
    basisQuaternion(holdFinger, holdPalm.copy(holdIn).negate(), holdQ);
    ikQ.slerp(holdQ, k);
    holdOut.normalize().lerp(holdIn, k).normalize().multiplyScalar(reach).add(ball);
    // The first moments bring the hand from where the save had it.
    wrist.getWorldQuaternion(holdLie[suffix]).slerp(ikQ, hold.settle);
    wrist.getWorldPosition(holdAt[suffix]).lerp(holdOut, hold.settle);
    holdAt[suffix].y = Math.max(holdAt[suffix].y, 0.05 * s);
    // Elbows come down in front of him, not past his ears; lying on one, it
    // stays forward along the turf.
    const low = 1 - Math.min(1, joints["shoulder" + suffix].getWorldPosition(tmpV).y / (0.5 * s));
    holdPole.set(side * (0.62 + hold.round * 4 * (1 - k)), -0.78 * k, 0.05 + 1.1 * (1 - k) + 0.7 * low).applyQuaternion(chestQuat);
    // The elbow leaves from where the save had it, too.
    joints["shoulder" + suffix].getWorldQuaternion(holdQ);
    holdPole.normalize().lerp(tmpV.set(0, 0, -1).applyQuaternion(holdQ), 1 - hold.settle);
    gripBall(athlete, suffix, holdPole);
  }
  athlete.root.updateMatrixWorld(true);
}
const lerpNumber = (a, b, t) => a + (b - a) * t;

export function applyPose(athlete, spec) {
  const { joints, lengths, root } = athlete;
  root.position.set(0, 0, 0);
  root.quaternion.identity();
  root.updateMatrixWorld(true);
  // Pelvis is posed in world space (position always from the procedural spec so
  // physics-aligned keepers keep their dive placement).
  joints.pelvis.position.copy(spec.pelvis.pos);
  joints.pelvis.quaternion.copy(spec.pelvis.quat);
  // Captured motion layer: hips first (so the leg IK below follows them)...
  const overlay = spec.overlay && spec.overlay.weight > 1e-3 ? spec.overlay : null;
  // freeLegs[side]=true → that leg is driven by mocap (kick swing / airborne save),
  // not by foot IK. Support / planted feet stay on IK.
  const freeLegs = overlay?.freeLegs || null;
  const freeArms = Boolean(overlay?.freeArms);
  const preserveIkArms = Boolean(overlay?.preserveIkArms) && !freeArms;
  if (overlay && !overlay.skipPelvisOrient) {
    overlayQ.setFromAxisAngle(UP_AXIS, overlay.yaw || 0).multiply(overlay.pose.quats[0]);
    joints.pelvis.quaternion.slerp(overlayQ, overlay.weight).normalize();
    // Whole-body lean (feints): roll about the running direction, + = left.
    if (overlay.lean) {
      leanAxis.set(Math.sin(overlay.yaw || 0), 0, Math.cos(overlay.yaw || 0));
      joints.pelvis.quaternion.premultiply(overlayQ.setFromAxisAngle(leanAxis, -overlay.lean));
    }
  }
  if (spec.plantDrop) sinkIntoPlantedFeet(athlete, spec, overlay?.freeLegs);
  setLocalEuler(joints.spine, spec.spine);
  setLocalEuler(joints.chest, spec.chest);
  setLocalEuler(joints.neck, spec.neck);
  setLocalEuler(joints.head, spec.head);
  for (const suffix of ["L", "R"]) {
    joints["clav" + suffix].quaternion.identity();
    joints["shoulder" + suffix].quaternion.identity();
    joints["elbow" + suffix].quaternion.identity();
    joints["wrist" + suffix].quaternion.identity();
  }
  if (spec.floor && overlay) {
    layTrunk(athlete, spec.floor, overlay);
    setLocalEuler(joints.spine, spec.spine);
    setLocalEuler(joints.chest, spec.chest);
    setLocalEuler(joints.neck, spec.neck);
    setLocalEuler(joints.head, spec.head);
    joints.clavL.quaternion.identity();
    joints.clavR.quaternion.identity();
  }
  root.updateMatrixWorld(true);

  for (const [suffix, side] of [["L", 1], ["R", -1]]) {
    if (freeArms) continue; // mocap owns both arms (Goalkeeper_Save_*)
    const hand = spec["hand" + suffix];
    if (!hand) continue;
    // Shrug the clavicle when reaching overhead or across.
    joints["shoulder" + suffix].getWorldPosition(shoulderPos);
    const lift = Math.max(-0.2, Math.min(1, (hand.pos.y - shoulderPos.y) / 0.55));
    joints["clav" + suffix].rotation.set(0, side * -0.08 * Math.max(0, lift), side * 0.3 * Math.max(0, lift) - side * 0.05 * Math.min(0, lift));
    joints["clav" + suffix].updateMatrixWorld(true);
    const wristTarget = solveLimb(
      joints["shoulder" + suffix],
      joints["elbow" + suffix],
      lengths.upperArm,
      lengths.forearm,
      hand.pos,
      hand.pole,
      "arm",
    );
    handFinger.copy(hand.finger || tmpV2.subVectors(wristTarget, joints["elbow" + suffix].getWorldPosition(tmpV)).normalize());
    handPalm.copy(hand.palm || ikHint);
    basisQuaternion(handFinger, handPalm, ikQ);
    setJointWorldQuaternion(joints["wrist" + suffix], ikQ);
  }

  for (const suffix of ["L", "R"]) {
    // Every leg starts on its IK footprint; a leg handed to the captured
    // motion (freeLegs) is blended from there, so the hand-over never snaps
    // through the bind pose.
    const foot = spec["foot" + suffix];
    if (!foot) continue;
    footUp.copy(foot.up || tmpV.set(0, 1, 0)).normalize();
    footFwd.copy(foot.toe || tmpV2.set(0, 0, 1));
    anklePos.copy(foot.pos);
    solveLimb(joints["hip" + suffix], joints["knee" + suffix], lengths.thigh, lengths.shin, anklePos, foot.pole, "leg");
    frameQuaternion(footUp, footFwd, ikQ);
    setJointWorldQuaternion(joints["ankle" + suffix], ikQ);
  }

  // Spine / head / arms from capture; free legs (kick swing, airborne save) too.
  // Planted / support legs stay on the IK footprints above.
  if (overlay) {
    for (let j = 1; j < MOCAP_JOINTS.length; j++) {
      const name = MOCAP_JOINTS[j];
      let w = overlay.weight;
      if (LEG_JOINT.test(name)) {
        const side = name.endsWith("L") ? "L" : "R";
        const free = freeLegs ? freeLegs[side] : 0;
        if (!free) continue;
        if (typeof free === "number") w *= free;
      } else if (preserveIkArms && ARM_JOINT.test(name)) {
        continue;
      }
      joints[name].quaternion.slerp(overlay.pose.quats[j], w).normalize();
    }
    if (overlay.post) {
      for (const name of Object.keys(overlay.post)) {
        const r = overlay.post[name];
        eulerTmp.set(r.x || 0, r.y || 0, r.z || 0, "YXZ");
        joints[name].quaternion.multiply(overlayQ.setFromEuler(eulerTmp));
      }
    }
    root.updateMatrixWorld(true);
    // A captured leg keeps its own swing, but is pulled onto its procedural
    // target where it has to meet something (the boot on the ball).
    for (const suffix of ["L", "R"]) {
      const foot = spec["foot" + suffix];
      const pin = foot?.pin || 0;
      if (!(pin > 1e-3) || !(freeLegs && freeLegs[suffix])) continue;
      const hip = joints["hip" + suffix];
      const knee = joints["knee" + suffix];
      const ankle = joints["ankle" + suffix];
      ankle.getWorldQuaternion(ankleSaveQ);
      ankle.getWorldPosition(anklePos);
      anklePos.lerp(foot.pos, pin);
      // The knee keeps facing the way the swing turned it (a nearly straight
      // leg has no bend left to read that from).
      pinPole.set(0, 0, 1).applyQuaternion(hip.getWorldQuaternion(tmpQ));
      solveLimb(hip, knee, lengths.thigh, lengths.shin, anklePos, pinPole, "leg", false);
      setJointWorldQuaternion(ankle, ankleSaveQ);
      if (foot.aim) {
        frameQuaternion(tmpV.copy(foot.up || UP_AXIS), tmpV2.copy(foot.toe), ikQ);
        setJointWorldQuaternion(ankle, ankleSaveQ.slerp(ikQ, foot.aim));
      }
    }
    // The same for the hands of an authored body: gloves onto the ball, a palm
    // onto the turf, with the elbow left on the side the pose put it.
    for (const suffix of ["L", "R"]) {
      const hand = spec["hand" + suffix];
      const pin = hand?.pin || 0;
      if (!(pin > 1e-3) || spec.hold?.settle >= 1) continue;
      const shoulder = joints["shoulder" + suffix];
      const elbow = joints["elbow" + suffix];
      const wrist = joints["wrist" + suffix];
      wrist.getWorldQuaternion(ankleSaveQ);
      wrist.getWorldPosition(anklePos);
      anklePos.lerp(hand.pos, pin);
      pinPole.set(0, 0, -1).applyQuaternion(shoulder.getWorldQuaternion(tmpQ));
      solveLimb(shoulder, elbow, lengths.upperArm, lengths.forearm, anklePos, pinPole, "arm", false);
      if (hand.finger && hand.palm) {
        basisQuaternion(handFinger.copy(hand.finger), handPalm.copy(hand.palm), ikQ);
        ankleSaveQ.slerp(ikQ, pin);
      }
      setJointWorldQuaternion(wrist, ankleSaveQ);
    }
    root.updateMatrixWorld(true);
    // Torso / pelvis mocap moved the shoulders; re-pin contact hands to IK targets.
    if (preserveIkArms) {
      for (const [suffix, side] of [["L", 1], ["R", -1]]) {
        const hand = spec["hand" + suffix];
        if (!hand) continue;
        joints["shoulder" + suffix].getWorldPosition(shoulderPos);
        const lift = Math.max(-0.2, Math.min(1, (hand.pos.y - shoulderPos.y) / 0.55));
        joints["clav" + suffix].rotation.set(0, side * -0.08 * Math.max(0, lift), side * 0.3 * Math.max(0, lift) - side * 0.05 * Math.min(0, lift));
        joints["clav" + suffix].updateMatrixWorld(true);
        const wristTarget = solveLimb(
          joints["shoulder" + suffix],
          joints["elbow" + suffix],
          lengths.upperArm,
          lengths.forearm,
          hand.pos,
          hand.pole,
          "arm",
        );
        handFinger.copy(hand.finger || tmpV2.subVectors(wristTarget, joints["elbow" + suffix].getWorldPosition(tmpV)).normalize());
        handPalm.copy(hand.palm || ikHint);
        basisQuaternion(handFinger, handPalm, ikQ);
        setJointWorldQuaternion(joints["wrist" + suffix], ikQ);
      }
      root.updateMatrixWorld(true);
    }
  }

  // Keep boot+sole mesh vertices (not world AABB, not just the ankle) on the
  // pitch. AABB under-reads when the boot rotates and left planted feet
  // floating after landT. Lift penetration; lower floating planted / support
  // feet to ground; never pull airborne free legs down; never bury studs.
  // Only visible kick / save mocap frames (overlay.source "kick" or "save",
  // including the user-keeper replay blend, which copies source "save").
  // Procedural keeperDive / keeperReady — what AvatarKeeperBody poses on its
  // skeletonOnly physics athlete — must stay exactly as the baseline.
  root.updateMatrixWorld(true);
  if (overlay && (overlay.source === "kick" || overlay.source === "save")) {
    clearBootSolesAbovePitch(athlete, spec, freeLegs);
  }

  // Finally keep the limbs out of the garment outer surface (shirt / shorts /
  // boots / gloves). Hands with an IK target and no captured motion over them
  // are pinned. Mocap kick / save frames (TASK-07) already clear that surface
  // by themselves — skip the post-swing so clearance is not credited to
  // shoulder / hip / elbow / head corrections (TASK-08).
  if (spec.hold) holdBall(athlete, spec.hold);
  else athlete.ball = null;
  if (spec.selfCollision !== false) {
    // Captured motion was recorded on a slimmer body than the kitted
    // footballer, so it is checked like everything else. Hands only stay
    // pinned where they still follow their IK targets.
    const free = overlay && (freeArms || !preserveIkArms) ? overlay.weight > 0.5 : false;
    resolveSelfCollisions(athlete, {
      pinnedHands: {
        L: Boolean(spec.hold) || Boolean(spec.handL) && (!free || spec.handL.pin > 0.01),
        R: Boolean(spec.hold) || Boolean(spec.handR) && (!free || spec.handR.pin > 0.01),
      },
    });
  }
  if (spec.floor) layLimbs(athlete);
  // The turf may have moved an arm: the ball stays in both of them.
  if (spec.hold) {
    root.updateMatrixWorld(true);
    for (const suffix of ["L", "R"]) {
      const shoulder = joints["shoulder" + suffix].getWorldPosition(shoulderPos);
      gripBall(athlete, suffix, joints["elbow" + suffix].getWorldPosition(holdPole).sub(shoulder));
    }
    root.updateMatrixWorld(true);
  }

  // Self-collision can nudge ankles after the first plant. Re-apply sole
  // correction so grounded feet stay on the pitch and digs stay cleared.
  if (overlay && (overlay.source === "kick" || overlay.source === "save")) {
    root.updateMatrixWorld(true);
    clearBootSolesAbovePitch(athlete, spec, freeLegs);
  }
}
const overlayQ = new THREE.Quaternion();
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const leanAxis = new THREE.Vector3();
const LEG_JOINT = /^(hip|knee|ankle)/;
const ARM_JOINT = /^(clav|shoulder|elbow|wrist)/;

// ---------------------------------------------------------------------------
// Snapshots for replay: pelvis world transform + local joint quaternions.

export function snapshotAthlete(athlete) {
  const out = new Float32Array(4 + ATHLETE_JOINTS.length * 4);
  const p = athlete.joints.pelvis.position;
  out[0] = p.x; out[1] = p.y; out[2] = p.z;
  ATHLETE_JOINTS.forEach((name, i) => {
    const q = athlete.joints[name].quaternion;
    out[3 + i * 4] = q.x;
    out[4 + i * 4] = q.y;
    out[5 + i * 4] = q.z;
    out[6 + i * 4] = q.w;
  });
  out[out.length - 1] = athlete.fists || 0;
  return out;
}

export function restoreAthlete(athlete, data, blendTo = null, t = 0) {
  if (!data) return;
  athlete.ball = null;
  const p = athlete.joints.pelvis.position;
  const last = data.length - 1;
  athlete.fists = data[last] + ((blendTo ? blendTo[last] : data[last]) - data[last]) * t;
  if (blendTo && t > 0) {
    p.set(
      data[0] + (blendTo[0] - data[0]) * t,
      data[1] + (blendTo[1] - data[1]) * t,
      data[2] + (blendTo[2] - data[2]) * t,
    );
  } else p.set(data[0], data[1], data[2]);
  ATHLETE_JOINTS.forEach((name, i) => {
    const q = athlete.joints[name].quaternion;
    q.set(data[3 + i * 4], data[4 + i * 4], data[5 + i * 4], data[6 + i * 4]);
    if (blendTo && t > 0) {
      tmpQ.set(blendTo[3 + i * 4], blendTo[4 + i * 4], blendTo[5 + i * 4], blendTo[6 + i * 4]);
      q.slerp(tmpQ, t);
    }
  });
  athlete.root.updateMatrixWorld(true);
}

// World-space segment list (for colliders and debug): [name, start, end, radius]
export function athleteSegments(athlete, out = []) {
  const j = athlete.joints;
  const s = athlete.lengths.scale;
  const w = (name, v = new THREE.Vector3()) => j[name].getWorldPosition(v);
  const local = (name, x, y, z, v = new THREE.Vector3()) => v.set(x * s, y * s, z * s).applyMatrix4(j[name].matrixWorld);
  out.length = 0;
  out.push(["head", local("head", 0, -0.02, 0.01), local("head", 0, 0.15, 0), 0.105 * s]);
  out.push(["body", local("pelvis", 0, -0.04, 0), local("chest", 0, 0.2, 0), 0.165 * s]);
  for (const k of ["L", "R"]) {
    out.push(["shoulder" + k, w("shoulder" + k), w("elbow" + k), 0.058 * s]);
    out.push(["forearm" + k, w("elbow" + k), w("wrist" + k), 0.046 * s]);
    out.push(["glove" + k, w("wrist" + k), local("wrist" + k, 0, -0.16, 0.01), 0.072 * s]);
    out.push(["hip" + k, w("hip" + k), w("knee" + k), 0.085 * s]);
    out.push(["shin" + k, w("knee" + k), w("ankle" + k), 0.058 * s]);
    out.push(["boot" + k, local("ankle" + k, 0, -0.045, -0.04), local("ankle" + k, 0, -0.06, 0.17), 0.045 * s]);
  }
  return out;
}
