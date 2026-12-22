import * as THREE from "three";
import { HAIRLINE_GLSL } from "./hair-groom.js";

// Runtime side of scripts/build-athletes.mjs: loads a character's kit mesh
// (shirt, shorts, socks, boots, gloves, hair in one skinned surface with a
// material region and baked occlusion per vertex) and paints it, together
// with the skin of the base character underneath. All graphics are laid out
// in the T-pose bind space, so they travel with the body.

export const REGION = {
  skin: 0, shirt: 1, trim: 2, shorts: 3, sock: 4, boot: 5, sole: 6, hair: 7, stud: 8, collar: 9,
  glovePalm: 10, gloveBack: 11, gloveStrap: 12, sockCuff: 13, bootKnit: 14, gloveFoam: 15,
};

export async function loadSculptedMesh(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`athlete mesh ${url}: ${res.status}`);
  return parseSculptedMesh(await res.arrayBuffer());
}

// A vertex on a knife-sharp fold can average out to no normal at all, which
// lights as NaN. Give it the facing of a triangle it belongs to.
function restoreLostNormals(pos, normal, index) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const lost = (v) => Math.hypot(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]) < 0.5;
  for (let i = 0; i < index.length; i += 3) {
    const tri = [index[i], index[i + 1], index[i + 2]];
    if (!tri.some(lost)) continue;
    [a, b, c].forEach((p, k) => p.fromArray(pos, tri[k] * 3));
    const face = b.sub(a).cross(c.sub(a)).normalize();
    if (face.lengthSq() > 0.5) for (const v of tri) if (lost(v)) face.toArray(normal, v * 3);
  }
}

// -> { kit: BufferGeometry, bodyIndex, bodyAo, bones }
export function parseSculptedMesh(buffer) {
  const bytes = new Uint8Array(buffer);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== "ATH2") throw new Error("not an athlete mesh");
  const hlen = new DataView(buffer).getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hlen)));
  const n = h.vertices;
  let o = 0;
  const skip = (b) => { o += Math.ceil(b / 4) * 4; };
  skip(8 + hlen);
  const take = (C, count) => { const a = new C(buffer, o, count); skip(count * C.BYTES_PER_ELEMENT); return a; };
  const q = take(Uint16Array, n * 3);
  const nrm = take(Int8Array, n * 4);
  const skinIndex = take(Uint8Array, n * 4);
  const skinWeight = take(Uint8Array, n * 4);
  const regions = take(Uint8Array, n);
  const index = take(Uint16Array, h.indices);
  const bodyIndex = take(Uint16Array, h.bodyIndices);
  const bodyAo = take(Uint8Array, h.bodyVertices);

  const pos = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const region = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 3; k++) {
      pos[v * 3 + k] = h.min[k] + (q[v * 3 + k] / 65535) * (h.max[k] - h.min[k]);
      normal[v * 3 + k] = nrm[v * 4 + k] / 127;
    }
    region[v * 2] = regions[v];
    region[v * 2 + 1] = nrm[v * 4 + 3] / 127;
  }
  restoreLostNormals(pos, normal, index);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("aRegion", new THREE.BufferAttribute(region, 2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(skinIndex), 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(new Uint8Array(skinWeight), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
  g.computeBoundingSphere();
  return { kit: g, bodyIndex: new Uint16Array(bodyIndex), bodyAo: new Uint8Array(bodyAo), bones: h.bones };
}

// Re-map the file's bone order onto a skeleton's bones by name.
export function remapBones(geometry, names, skeleton) {
  const lookup = new Map(skeleton.bones.map((b, i) => [b.name, i]));
  const a = geometry.attributes.skinIndex.array;
  for (let i = 0; i < a.length; i++) a[i] = lookup.get(names[a[i]]) ?? 0;
}

// The kit alone: hair is grown per person (hair-groom.js).
export function withoutHair(geometry) {
  const region = geometry.attributes.aRegion, index = geometry.index.array;
  const keep = [];
  for (let i = 0; i < index.length; i += 3) if (region.getX(index[i]) !== REGION.hair) keep.push(index[i], index[i + 1], index[i + 2]);
  geometry.setIndex(new THREE.BufferAttribute(Uint16Array.from(keep), 1));
  return geometry;
}

// The skin left uncovered by a kit, sharing the body's attributes.
export function visibleSkin(body, mesh) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(body.attributes)) g.setAttribute(name, a);
  g.setAttribute("aAo", new THREE.BufferAttribute(mesh.bodyAo, 1, true));
  g.setIndex(new THREE.BufferAttribute(mesh.bodyIndex, 1));
  g.boundingSphere = body.boundingSphere;
  return g;
}

// ---------------------------------------------------------------------------
// Printed graphics: back number, chest mark and crest share one texture.

export function graphicsTexture({ number = "10", color = "#ffffff", accent = "#ffffff", base = "#222222", sponsor = "NOVAR" }) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const x = c.getContext("2d");
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  // Back number (left half), tall condensed figures with an inline cut.
  x.save();
  x.translate(256, 860);
  x.scale(String(number).length > 1 ? 0.66 : 0.9, 1.42);
  x.font = "900 470px 'Arial Black', 'Helvetica Neue', Impact, sans-serif";
  x.fillStyle = color;
  x.fillText(number, 0, -70);
  x.restore();
  x.globalCompositeOperation = "destination-out";
  x.fillStyle = "rgba(0,0,0,0.12)";
  for (let y = 250; y < 860; y += 14) x.fillRect(0, y, 512, 2);
  x.globalCompositeOperation = "source-over";
  // Chest mark: an invented sponsor, wide italic letters with a slash.
  x.save();
  x.translate(768, 190);
  x.transform(1, 0, -0.22, 1, 0, 0);
  x.font = "900 118px 'Arial Black', 'Helvetica Neue', Arial, sans-serif";
  x.fillStyle = color;
  x.fillText(sponsor, 0, 40, 470);
  x.fillRect(-232, 62, 150, 11);
  x.fillRect(-70, 62, 302, 11);
  x.restore();
  // Crest: shield, star and chevrons.
  x.save();
  x.translate(768, 640);
  const shield = (s) => {
    x.beginPath();
    x.moveTo(0, -150 * s);
    x.quadraticCurveTo(70 * s, -118 * s, 128 * s, -128 * s);
    x.lineTo(128 * s, 10 * s);
    x.quadraticCurveTo(112 * s, 110 * s, 0, 170 * s);
    x.quadraticCurveTo(-112 * s, 110 * s, -128 * s, 10 * s);
    x.lineTo(-128 * s, -128 * s);
    x.quadraticCurveTo(-70 * s, -118 * s, 0, -150 * s);
    x.closePath();
  };
  shield(1.12);
  x.fillStyle = accent;
  x.fill();
  shield(1);
  x.fillStyle = base;
  x.fill();
  x.save();
  shield(0.94);
  x.clip();
  x.strokeStyle = accent;
  x.lineWidth = 30;
  for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(-150, 110 + k * 62); x.lineTo(0, 10 + k * 62); x.lineTo(150, 110 + k * 62); x.stroke(); }
  x.restore();
  x.fillStyle = accent;
  x.beginPath();
  for (let k = 0; k < 10; k++) { const r = k % 2 ? 24 : 58, a = -Math.PI / 2 + (k * Math.PI) / 5; x.lineTo(Math.cos(a) * r, -50 + Math.sin(a) * r); }
  x.fill();
  x.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const BASE_SKIN = new THREE.Color("#b27c55");
const skinTint = (hex, out) => {
  const c = new THREE.Color(hex || "#c58a62");
  return out.setRGB(Math.min(1.75, c.r / BASE_SKIN.r), Math.min(1.75, c.g / BASE_SKIN.g), Math.min(1.75, c.b / BASE_SKIN.b));
};

export function createSculptedUniforms(kit) {
  const c = (hex) => ({ value: new THREE.Color(hex) });
  const u = {
    uJersey: c(kit.jersey), uAccent: c(kit.jerseyAccent), uPattern: c(kit.pattern || kit.jersey),
    uShorts: c(kit.shorts), uSocks: c(kit.socks), uSockAccent: c(kit.sockAccent),
    uBoots: c(kit.boots), uBootAccent: c(kit.bootAccent || "#111317"),
    uGloveBack: c(kit.gloves?.back || "#16181d"), uGlovePalm: c(kit.gloves?.palm || "#f3f2ea"), uGloveAccent: c(kit.gloves?.accent || kit.jersey),
    uSkinTint: { value: skinTint(kit.skin, new THREE.Color()) }, uHair: c(kit.hair || "#1c1511"),
    uGraphics: { value: null }, uHairTip: c(kit.hair || "#1c1511"), uGloss: { value: 1 },
    uDesign: { value: kit.design || 0 }, uArmband: { value: 0 }, uUnder: c(kit.under || kit.jerseyAccent),
    // Clipped sides: where the fade starts and ends, how dark the scalp gets.
    uFade: { value: new THREE.Vector3(1.7, 1.76, 0.9) }, uBeard: { value: 0.2 }, uBrow: c(kit.hair || "#1c1511"),
    // Right (-X) and left (+X) arm: compression sleeve, tattoo, wrist tape.
    uSleeves: { value: 0 }, uTattoo: { value: new THREE.Vector2() }, uTape: { value: new THREE.Vector2() },
  };
  setGraphics(u, kit, kit.number);
  return u;
}
export function setGraphics(u, kit, number) {
  u.uGraphics.value?.dispose?.();
  u.uGraphics.value = graphicsTexture({ number: number || "1", color: kit.numberColor || "#ffffff", accent: kit.jerseyAccent, base: kit.pattern || kit.jersey, sponsor: kit.sponsor });
}
export const setSkin = (u, hex) => skinTint(hex, u.uSkinTint.value);

const NOISE = /* glsl */ `
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 bumpNormal(vec3 pos, vec3 n, float h, float face) {
  vec2 d = vec2(dFdx(h), dFdy(h));
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * face;
  vec3 b = abs(det) * n - sign(det) * (d.x * r1 + d.y * r2);
  float l = dot(b, b);
  return l > 0.0 ? b * inversesqrt(l) : n;
}
// Anti-aliased edge and a detail fade for patterns finer than a pixel.
float edge(float d) { return clamp(0.5 - d / max(fwidth(d), 1e-5), 0.0, 1.0); }
float fine(float x) { return 1.0 - smoothstep(0.35, 1.1, fwidth(x)); }
`;

const KIT_PAINT = /* glsl */ `
  vec3 p = vBind;
  float ax = abs(p.x), bumpH = 0.0, rough = 0.6, sheenAmt = 0.0, coat = 0.0, metal = 0.0;
  vec3 base = uJersey;
  int rg = int(vRegion + 0.5);
  #ifdef KEEPER
  if (rg == 1 || rg == 9) rg = p.y > 1.522 + 0.042 * smoothstep(0.02, 0.095, ax) ? 9 : 1;
  #endif
  if (rg == 1 || rg == 2 || rg == 9) {
    // Jersey graphics, one per side.
    float shade = 0.0, line = 0.0;
    float back = step(p.z, -0.02);
    if (uDesign < 0.5) {
      // Storm: chevrons that tighten towards the hem over a night-blue fade.
      float d = p.y + 0.62 * ax;
      float k = (1.5 - d) * (13.0 + 9.0 * (1.5 - d));
      float cell = floor(k), g = fract(k);
      shade = smoothstep(1.42, 0.95, p.y) * 0.85 + 0.4 * step(0.5, g) * smoothstep(1.52, 1.2, d);
      line = edge(abs(g - 0.5) * 0.045 - 0.0016) * step(2.0, cell) * step(cell, 3.0) * step(ax, 0.2) * (1.0 - back);
    } else if (uDesign < 1.5) {
      // Ember: brushed streaks burning up out of a black hem.
      float n = vnoise(vec3(p.x * 85.0, p.y * 7.0, back * 9.0)) * 0.6 + vnoise(vec3(p.x * 210.0, p.y * 13.0, back * 5.0)) * 0.4;
      shade = smoothstep(0.1, -0.05, p.y - 1.075 + (n - 0.5) * 0.36 - 0.25 * max(0.0, ax - 0.17));
      line = 0.0;
    } else if (uDesign < 2.5) {
      // Volt: dark arms and flanks cut out of the bright front by lightning.
      float bolt = abs(fract(p.y * 9.0) - 0.5) * 2.0;
      float flankEdge = 0.104 + 0.075 * smoothstep(1.02, 1.36, p.y) + 0.016 * bolt;
      float armEdge = 0.33 - 0.35 * (p.z + 0.067);
      shade = max(edge(flankEdge - ax) * step(p.y, 1.36) * step(ax, 0.183), edge(armEdge - ax));
      // Hairlines of charge running down the front.
      float q = (p.x + 0.35 * abs(fract(p.y * 5.0) - 0.5)) * 62.0;
      shade = max(shade, 0.13 * edge(abs(fract(q) - 0.5) - 0.16) * smoothstep(1.42, 1.05, p.y));
    } else {
      // Flare: speed slashes thrown off one shoulder.
      float a = (p.x * 0.86 + p.y * 0.5) * 34.0, row = floor(a);
      float reach = p.y * 0.86 - p.x * 0.5 - (h12(vec2(row, 3.0 + back)) - 0.5) * 0.34;
      shade = edge((reach - 1.02) * 0.4) * (0.55 + 0.45 * h12(vec2(row, 8.0)));
      shade = max(shade, smoothstep(0.4, 0.64, ax));
    }
    base = mix(uJersey, uPattern, clamp(shade, 0.0, 1.0));
    base = mix(base, uAccent, line);
    // Mesh panel under the arms, piping along its edge.
    float panel = ax - (0.128 + 0.03 * smoothstep(1.12, 1.36, p.y));
    float flank = edge(-panel) * step(ax, 0.215) * step(p.y, 1.375) * (1.0 - smoothstep(0.05, 0.055, abs(p.z + 0.02)));
    base = mix(base, base * 0.72, flank * 0.8);
    float mesh3 = sin(p.y * 900.0) * sin((p.z + p.x) * 900.0);
    base *= 1.0 - 0.16 * flank * smoothstep(0.2, 0.8, mesh3) * fine(p.y * 280.0);
    // One line of piping from the collar over the shoulder.
    float sl = p.z + 0.067;
    float seam = step(1.44, p.y) * smoothstep(0.085, 0.1, ax);
    base = mix(base, uAccent, seam * edge(abs(sl - 0.03) - 0.0028));
    if (uArmband > 0.5 && p.x > 0.0) {
      float bd = abs(ax - 0.318) - 0.0225;
      base = mix(base, vec3(0.95, 0.72, 0.1), edge(bd));
      base = mix(base, vec3(0.03, 0.03, 0.05), edge(bd) * edge(abs(length(vec2(ax - 0.318, p.z + 0.075)) - 0.0085) - 0.0024) * step(1.45, p.y));
    }
    if (rg == 2) base = mix(uAccent, uJersey, edge(abs(fract((ax - 0.3) * 64.0) - 0.5) - 0.0) * 0.0);
    if (rg == 9) base = uAccent;
    // Crest, maker's chevrons, sponsor and number.
    float front = step(0.02, p.z) * step(rg == 1 ? 0.0 : 1.0, 0.5);
    vec2 cu = (vec2(p.x, p.y) - vec2(0.078, 1.372)) / 0.048;
    base = print(base, vec2(0.75, 0.375) + cu * 0.36, front * inside(cu));
    vec2 mk = vec2(p.x + 0.078, p.y - 1.373);
    float chev = min(abs(mk.y - abs(mk.x) * 0.62 + 0.0055), abs(mk.y - abs(mk.x) * 0.62 - 0.0035)) - 0.0021;
    base = mix(base, uAccent, front * edge(chev) * step(abs(mk.x), 0.0135));
    vec2 sp = (vec2(p.x, p.y) - vec2(0.0, 1.285)) / vec2(0.2, 0.1);
    base = print(base, vec2(0.75, 0.82) + sp * vec2(0.5, 0.25), front * inside(sp));
    vec2 bn = vec2(-p.x / 0.235 + 0.5, (p.y - 1.1) / 0.275);
    base = print(base, vec2(bn.x * 0.5, mix(0.1, 0.78, bn.y)), 0.96 * step(p.z, -0.03) * (rg == 1 ? 1.0 : 0.0) * inside(bn - 0.5));
    float knit = (p.y + p.x * 0.5) * 1400.0;
    bumpH = sin(knit) * 0.00005 * fine(knit);
    if (rg != 1) { float rib = (rg == 9 ? atan(p.x, p.z + 0.03) * 110.0 : atan(p.y - 1.45, p.z + 0.07) * 70.0); bumpH = sin(rib) * 0.00035 * fine(rib); }
    float stitch = p.y - 0.955;
    rough = 0.68; sheenAmt = 0.35;
  } else if (rg == 3) {
    base = uShorts;
    float side = abs(p.z + 0.03 - (p.y - 0.85) * 0.14) - mix(0.011, 0.019, smoothstep(0.98, 0.68, p.y));
    base = mix(base, uJersey, edge(side) * step(0.13, ax));
    base = mix(base, uAccent, edge(abs(side) - 0.0022) * step(0.13, ax));
    vec2 cu = (vec2(p.x, p.y) - vec2(-0.128, 0.735)) / 0.036;
    base = print(base, vec2(0.75, 0.375) + cu * 0.36, step(0.0, p.z) * inside(cu));
    if (p.z > 0.0 && p.x > 0.0) { vec2 mk = vec2(p.x - 0.13, p.y - 0.735); float chev = min(abs(mk.y - abs(mk.x) * 0.62 + 0.0055), abs(mk.y - abs(mk.x) * 0.62 - 0.0035)) - 0.0021; base = mix(base, uJersey, edge(chev) * step(abs(mk.x), 0.0135)); }
    float weave = (p.y - p.x) * 1200.0;
    bumpH = sin(weave) * 0.00004 * fine(weave);
    rough = 0.6; sheenAmt = 0.4;
  } else if (rg == 4 || rg == 13) {
    float a = atan(p.z + 0.06, ax - 0.12) * 60.0;
    base = uSocks;
    if (rg == 13) base = mix(uSocks, uSockAccent, edge(abs(p.y - 0.476) - 0.0075));
    base = mix(base, uSockAccent, edge(abs(p.y - 0.205 - 0.12 * abs(ax - 0.122)) - 0.004) * step(-0.09, p.z) * 0.0);
    bumpH = sin(a) * 0.0003 * fine(a);
    rough = 0.9; sheenAmt = 0.5;
  } else if (rg == 5) {
    // Upper: a colour fade to the toe with a flash wrapping the heel.
    base = mix(uBoots, uBoots * 0.72, smoothstep(0.02, 0.14, p.z) * 0.7);
    float fl = abs(p.y - (0.028 + 0.62 * max(0.0, -p.z - 0.005) + 2.0 * max(0.0, p.z) * max(0.0, p.z))) - mix(0.0015, 0.0105, smoothstep(0.06, -0.09, p.z));
    base = mix(base, uBootAccent, edge(fl) * step(-0.12, p.z) * step(p.z, 0.06));
    float tex = (p.z * 1.2 + p.y) * 800.0;
    bumpH = sin(tex) * sin((p.z - p.y * 1.4) * 800.0) * 0.00006 * fine(tex);
    rough = 0.42; coat = 0.25;
  } else if (rg == 14) {
    base = uBootAccent;
    float kn = p.y * 1300.0;
    base = mix(base, uBoots, smoothstep(0.3, 0.8, sin((p.z + 0.35 * abs(ax - 0.125)) * 470.0)) * step(p.y, 0.1) * step(-0.045, p.z));
    bumpH = sin(kn) * 0.0002 * fine(kn);
    rough = 0.8; sheenAmt = 0.3;
  } else if (rg == 6) { base = uBootAccent * 1.15; rough = 0.35; coat = 0.4; }
  else if (rg == 8) { base = vec3(0.62, 0.64, 0.67); rough = 0.28; metal = 0.85; }
  else if (rg == 10) { base = uGlovePalm; float g = (p.x + p.z) * 900.0; bumpH = sin(g) * sin((p.x - p.z) * 900.0) * 0.00012 * fine(g); rough = 0.85; }
  else if (rg == 11) { base = uGloveBack; float g = p.x * 1100.0; bumpH = sin(g) * 0.0001 * fine(g); rough = 0.75; sheenAmt = 0.3; }
  else if (rg == 12) { base = uGloveAccent; rough = 0.45; float m = abs(p.z + 0.066) - 0.016; base = mix(base, uGloveBack, edge(m) * edge(abs(ax - 0.686) - 0.006)); }
  else if (rg == 15) { base = uGloveAccent; base = mix(base, uGloveBack, edge(abs(fract((ax + p.z * 0.6) * 55.0) - 0.5) - 0.16) * step(ax, 0.793)); rough = 0.5; }
  float shadeAo = mix(1.0, vAo, 0.78);
  vec4 diffuseColor = vec4(base * mix(vec3(1.0), vec3(0.42, 0.4, 0.46), 1.0 - shadeAo) , opacity);
`;

// `lean` leaves out cloth sheen and varnish, the dearest part of the light sum.
export function createSculptedMaterial(uniforms, { keeper = false, lean = false } = {}) {
  const material = lean
    ? new THREE.MeshStandardMaterial({ roughness: 0.7 })
    : new THREE.MeshPhysicalMaterial({ roughness: 0.7, sheen: 1, sheenRoughness: 0.5, sheenColor: 0xffffff, clearcoat: 1, clearcoatRoughness: 0.18 });
  material.name = keeper ? "kit-keeper" : "kit-player";
  if (keeper) material.defines = { ...material.defines, KEEPER: 1 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aRegion;\nvarying vec3 vBind;\nflat varying float vRegion;\nvarying float vAo;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBind = position; vRegion = aRegion.x; vAo = aRegion.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
uniform float uDesign, uArmband;
uniform vec3 uJersey, uAccent, uPattern, uShorts, uSocks, uSockAccent, uBoots, uBootAccent, uGloveBack, uGlovePalm, uGloveAccent, uHair;
uniform sampler2D uGraphics;
varying vec3 vBind;
flat varying float vRegion;
varying float vAo;
${NOISE}
float inside(vec2 q) { return step(max(abs(q.x), abs(q.y)), 0.5); }
vec3 print(vec3 c, vec2 uv, float m) { vec4 t = texture2D(uGraphics, uv); return mix(c, t.rgb, t.a * m); }`)
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", KIT_PAINT)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metal;")
      // Across a thin edge the two sides' normals can cancel: face the camera there.
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nif (!(dot(vNormal, vNormal) > 1e-6)) normal = nonPerturbedNormal = normalize(vViewPosition);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = bumpNormal(-vViewPosition, normal, bumpH, faceDirection);")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>" + (lean ? "" : "\nmaterial.sheenColor = (base * 0.6 + 0.12) * sheenAmt;\nmaterial.clearcoat = coat;"))
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= vAo * vAo; reflectedLight.directSpecular *= mix(0.35, 1.0, vAo);");
  };
  material.customProgramCacheKey = () => material.name + (lean ? "-lean" : "");
  return material;
}

// Skin of the base character: its own texture and normal map, re-toned. The
// clipped scalp, stubble, ink, tape and compression sleeves are painted on.
export function createSkinMaterial(source, uniforms, { keeper = false, lean = false } = {}) {
  const material = new (lean ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial)({
    map: source.map, normalMap: source.normalMap, roughnessMap: source.roughnessMap, roughness: 0.86, metalness: 0,
    ...(lean ? {} : { sheen: 0.22, sheenRoughness: 0.5, sheenColor: new THREE.Color("#ffb59a") }),
  });
  material.name = keeper ? "skin-keeper" : "skin-player";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aAo; attribute vec3 aBind;\nvarying vec3 vBind;\nvarying float vAo;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBind = aBind; vAo = aAo;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
uniform vec3 uSkinTint, uHair, uBrow, uUnder, uFade, uJersey; uniform float uBeard, uSleeves; uniform vec2 uTattoo, uTape;
varying vec3 vBind; varying float vAo;
${NOISE}
${HAIRLINE_GLSL}
// Tattoo flash laid round the arm: bands, scales, waves and a rose window.
float ink(vec3 p) {
  float ax = abs(p.x), a = atan(p.y - 1.452, p.z + 0.067);
  vec2 q = vec2(ax * 100.0, a * 3.6);
  float d = 1.0;
  if (ax < 0.395) d = min(abs(sin(q.x * 0.9 + 1.6 * abs(fract(q.y) - 0.5) * 3.0)) - 0.24, abs(ax - 0.385) * 100.0 - 0.28);
  else if (ax < 0.475) { vec2 c = vec2(q.x - 43.5, a * 4.3 - 6.0); float r = length(c), k = atan(c.y, c.x); d = min(abs(r - 3.1 - 0.5 * cos(k * 8.0)) - 0.24, min(abs(r - 1.7 - 0.4 * cos(k * 5.0)) - 0.2, r - 0.65)); d = min(d, abs(ax - 0.4) * 100.0 - 0.14); }
  else if (ax < 0.57) { vec2 g = vec2(q.x * 0.55, a * 3.18); g.y += 0.5 * mod(floor(g.x), 2.0); vec2 f = fract(g) - vec2(0.0, 0.5); d = abs(length(f * vec2(0.9, 1.0)) - 0.52) * 2.2 - 0.16; d = min(d, abs(ax - 0.482) * 100.0 - 0.3); }
  else d = min(abs(sin(q.x * 1.15 + 1.1 * sin(a * 3.0))) - 0.3, abs(ax - 0.576) * 100.0 - 0.34);
  float w = max(fwidth(d), 0.05);
  return smoothstep(w, -w, d) * smoothstep(0.235, 0.25, ax) * (1.0 - smoothstep(0.655, 0.662, ax)) * step(1.36, p.y) * (0.75 + 0.25 * vnoise(p * 300.0));
}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
  // The base texture has a visible seam under the ears: melt it.
  float seam = smoothstep(1.6, 1.625, vBind.y) * (1.0 - smoothstep(1.652, 1.68, vBind.y)) * (1.0 - smoothstep(0.0, 0.022, vBind.z + 0.006)) * (1.0 - smoothstep(0.064, 0.07, abs(vBind.x)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.448, 0.224, 0.112), seam * 0.9);
  diffuseColor.rgb *= uSkinTint * vec3(1.1, 1.05, 1.03);
  float cloth = 0.0;
  {
    vec3 p = vBind; float ax = abs(p.x);
    float grain = vnoise(p * 1500.0) * 0.6 + vnoise(p * 700.0) * 0.4;
    // Blood under the skin: lips, cheeks, nose and ears.
    float face = step(1.58, p.y) * smoothstep(0.0, 0.03, p.z);
    float lip = 1.0 - smoothstep(0.75, 1.05, length(vec2(ax / 0.0265, (p.y - 1.6375) / 0.0088)));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.72, 0.7), lip * face * 0.7);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.03, 0.95, 0.93), face * exp(-dot(vec2(ax - 0.045, p.y - 1.664), vec2(ax - 0.045, p.y - 1.664)) * 2600.0));
    // The base texture reddens the eye sockets; bring them back to skin.
    float socket = face * exp(-dot(vec2(ax - 0.03, p.y - 1.698) * vec2(1.0, 1.3), vec2(ax - 0.03, p.y - 1.698) * vec2(1.0, 1.3)) * 2200.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.45, 0.45, 0.1))) * vec3(1.32, 0.86, 0.68), socket * 0.6);
    // Clipped sides under the hair, fading out above the ears.
    float over = p.y - hairline(ax, p.z) + 0.0035 * (grain - 0.5);
    float scalp = smoothstep(-0.0015, 0.0035, over) * (1.0 - smoothstep(0.0, 0.003, ax - 0.0825) * step(p.y, 1.735));
    float dense = smoothstep(uFade.x, uFade.y, p.y - 0.6 * max(0.0, -p.z - 0.05));
    float k = scalp * uFade.z * clamp(dense * 1.15 - (1.0 - dense) * grain * 0.35, 0.0, 1.0);
    // Stubble, clear of lips and cheeks.
    float jaw = smoothstep(1.676, 1.655, p.y - 0.032 * smoothstep(0.045, 0.07, ax) * smoothstep(0.05, 0.012, p.z)) * smoothstep(1.575, 1.6, p.y) * smoothstep(-0.018, 0.012, p.z);
    jaw *= smoothstep(0.9, 1.25, length(vec2(ax / 0.029, (p.y - 1.6375) / 0.0105))) * smoothstep(0.8, 1.2, length(vec2(ax / 0.019, (p.y - 1.662) / 0.0125)));
    k = max(k, jaw * uBeard * (0.62 + 0.5 * grain));
    vec3 hairTone = mix(uHair, uBrow, jaw * step(p.y, 1.68));
    diffuseColor.rgb = mix(diffuseColor.rgb, hairTone * 0.75 + diffuseColor.rgb * 0.1, clamp(k, 0.0, 0.95));
    // Ink, tape and base layer.
    float left = step(0.0, p.x);
    float mark = ink(p) * mix(uTattoo.x, uTattoo.y, left);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.2 + vec3(0.012, 0.02, 0.03), mark * 0.88);
    float tape = mix(uTape.x, uTape.y, left) * step(1.3, p.y) * edge(abs(ax - 0.668) - 0.017);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.79, 0.76) * (0.86 + 0.14 * step(0.5, fract((ax + 0.25 * (p.y - p.z)) * 130.0))), tape);
    float under = uSleeves * step(1.3, p.y) * step(p.y, 1.56) * step(0.2, ax) * edge(ax - 0.683);
    diffuseColor.rgb = mix(diffuseColor.rgb, uUnder * (0.9 + 0.1 * sin(ax * 2600.0) * fine(ax * 900.0)), under);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9), under * edge(abs(ax - 0.52) - 0.0016) * step(1.45, p.y) * 0.0);
    cloth = max(tape, under);
    // Skin that would peep through a stretched shirt takes the shirt's colour.
    float hidden = step(1.0, p.y) * step(p.y, 1.47) * step(ax, 0.345) * step(p.y, 1.44 + 0.03 * smoothstep(0.08, 0.13, ax)) * step(0.0, ax - 0.09 + step(p.y, 1.42));
    diffuseColor.rgb = mix(diffuseColor.rgb, uJersey, hidden * (1.0 - step(0.5, uSleeves) * step(0.3, ax)));
    diffuseColor.rgb *= mix(vec3(0.5, 0.33, 0.3), vec3(1.0), smoothstep(0.0, 0.95, vAo));
  }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.72, cloth);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, max(max(seam * 0.9, cloth * 0.7), 0.5 * smoothstep(0.2, 0.26, abs(vBind.x)))));")
      // Light bleeds a little past the shadow edge, redder where it is thin.
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
    float nl = dot(normal, directionalLights[i].direction);
    vec3 wrap = max(vec3(0.0), (nl + vec3(0.34, 0.14, 0.09)) / vec3(1.34, 1.14, 1.09)) - max(0.0, nl);
    reflectedLight.directDiffuse += directionalLights[i].color * max(vec3(0.0), wrap) * diffuseColor.rgb * 0.2 * (1.0 - cloth);
  }
  #endif`)
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= vAo;");
  };
  material.customProgramCacheKey = () => material.name + (lean ? "-lean" : "");
  return material;
}

// Puts a member of the cast (athlete-cast.js) into the uniforms.
export function setPerson(u, look = {}, fade) {
  if (look.skin) setSkin(u, look.skin);
  if (look.boots) u.uBoots.value.set(look.boots);
  if (look.hair) {
    u.uHair.value.set(look.hair);
    u.uHairTip.value.set(look.hairTip || look.hair);
    u.uBrow.value.set(look.browColor || look.hair);
  }
  if (fade) u.uFade.value.set(fade[0], fade[1], fade[2]);
  const arm = (side) => new THREE.Vector2(side === "right" || side === "both" ? 1 : 0, side === "left" || side === "both" ? 1 : 0);
  u.uBeard.value = look.beard?.shade ?? 0.06;
  u.uSleeves.value = look.sleeves ? 1 : 0;
  u.uTattoo.value.copy(arm(look.tattoo));
  u.uTape.value.copy(arm(look.tape));
  u.uArmband.value = look.armband ? 1 : 0;
}
