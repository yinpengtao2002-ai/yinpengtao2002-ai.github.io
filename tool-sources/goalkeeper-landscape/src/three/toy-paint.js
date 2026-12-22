import * as THREE from "three";
import { ARM_OUT, FIGURE, UNIT } from "./toy-body.js";

// Everything on the figure is painted: faces and shirt prints as canvas art,
// the kit's bands and hoops by the shader in the pose it was sculpted in, so
// they stay razor sharp and wrap round the body.

// ---------------------------------------------------------------------------
// Faces. 1 unit = 1 mm in head space; x to his left, y up from the chin.

const FACE_SIZE = 1024;

const both = (g, f) => {
  for (const s of [1, -1]) {
    g.save();
    g.scale(s, 1);
    f(s);
    g.restore();
  }
};
const dot = (g, x, y, rx, ry, color) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, 7);
  g.fillStyle = color;
  g.fill();
};

// A stroke along a cubic curve whose width swells and thins.
function brush(g, [a, b, c, d], widths, color) {
  const N = 24;
  const at = (t) => {
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]);
  };
  const width = (t) => {
    const n = widths.length - 1;
    const i = Math.min(n - 1, Math.floor(t * n));
    const f = t * n - i;
    return widths[i] + (widths[i + 1] - widths[i]) * f * f * (3 - 2 * f);
  };
  const edge = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = at(Math.max(0, t - 0.01));
    const q = at(Math.min(1, t + 0.01));
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const h = width(t) / 2;
    edge.push([at(t), [(-(q[1] - p[1]) / l) * h, ((q[0] - p[0]) / l) * h]]);
  }
  g.beginPath();
  edge.forEach(([p, n], i) => g[i ? "lineTo" : "moveTo"](p[0] + n[0], p[1] + n[1]));
  edge.reverse().forEach(([p, n]) => g.lineTo(p[0] - n[0], p[1] - n[1]));
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

const MOUTHS = {
  grin(g) {
    g.beginPath();
    g.moveTo(-15, 30);
    g.quadraticCurveTo(2, 24.5, 21, 33);
    g.quadraticCurveTo(17, 14, 3, 13.5);
    g.quadraticCurveTo(-11, 14.5, -15, 30);
    g.fillStyle = "#6e1b22";
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = "#fff";
    g.beginPath();
    g.moveTo(-16, 32);
    g.lineTo(22, 34);
    g.lineTo(20, 25);
    g.quadraticCurveTo(2, 19, -14, 25);
    g.fill();
    dot(g, 3, 12, 10, 5, "#e4616a");
    g.restore();
  },
  smile: (g) => brush(g, [[-13, 26], [-4, 22.5], [6, 22], [15, 27.5]], [2.2, 3.6, 2.2], "#6e2a22"),
  smirk(g) {
    brush(g, [[-10, 23], [-2, 21.5], [9, 22.5], [18, 30]], [1.8, 3.4, 2.6], "#6e2a22");
    brush(g, [[17, 33], [19.5, 31.5], [20, 29.5], [19, 27.5]], [0.6, 2, 0.6], "#6e2a22");
  },
  grit(g) {
    g.beginPath();
    g.roundRect(-16, 17, 32, 12.5, 5.5);
    g.fillStyle = "#6e1b22";
    g.fill();
    g.beginPath();
    g.roundRect(-13.8, 19, 27.6, 8.5, 3.6);
    g.fillStyle = "#fff";
    g.fill();
    g.fillStyle = "rgba(110,27,34,.55)";
    for (const x of [-7, 0, 7]) g.fillRect(x - 0.5, 19, 1, 8.5);
    g.fillRect(-13, 22.8, 26, 0.9);
  },
};

function faceTexture({ iris = "#1d6fe0", brow = "#3a1d12", lash = "#1b1216", mouth = "grin", plaster = false, freckles = false, warpaint = null, stern = 0, brows = 1, beard = null, goatee = null }) {
  const c = document.createElement("canvas");
  c.width = c.height = FACE_SIZE;
  const g = c.getContext("2d");
  const k = FACE_SIZE / 200; // x -100..100, y -30..170
  g.setTransform(k, 0, 0, -k, FACE_SIZE / 2, FACE_SIZE - 30 * k);
  g.lineCap = g.lineJoin = "round";
  if (beard) {
    g.beginPath();
    g.moveTo(-84, 62);
    g.bezierCurveTo(-70, 44, -52, 36, -30, 37);
    g.quadraticCurveTo(0, 43, 30, 37);
    g.bezierCurveTo(52, 36, 70, 44, 84, 62);
    g.lineTo(84, -30);
    g.lineTo(-84, -30);
    g.fillStyle = beard;
    g.fill();
  }
  if (goatee) {
    dot(g, 0, -2, 17, 13, goatee);
    brush(g, [[-22, 27], [-12, 35], [-4, 36.5], [0, 34]], [1, 4.5, 5, 3], goatee);
    brush(g, [[22, 27], [12, 35], [4, 36.5], [0, 34]], [1, 4.5, 5, 3], goatee);
  }
  both(g, (s) => {
    dot(g, 38, 64, 15.5, 20.5, "#fff");
    g.save();
    g.clip();
    dot(g, 35.5, 62.5, 11.8, 16, iris);
    dot(g, 35.5, 57, 8.5, 8, "rgba(255,255,255,.32)");
    dot(g, 35.5, 64, 6.6, 9.4, "#0d0f18");
    g.fillStyle = "rgba(20,20,50,.22)";
    g.fillRect(18, 77, 40, 12);
    g.restore();
    dot(g, 35.5 - s * 4, 71, 4.1, 5, "#fff");
    dot(g, 35.5 + s * 4.4, 54.6, 1.9, 2.3, "#fff");
    brush(g, [[20, 72], [25, 88], [48, 91], [57.5, 72.5]], [1.4, 5, 5.4, 1.8], lash);
    brush(g, [[13.5, 91 - stern], [26, 97 - stern * 0.6], [44, 108], [62, 97 + stern * 0.5]], [6.5 * brows, 10.5 * brows, 9.5 * brows, 4 * brows], brow);
    const blush = g.createRadialGradient(61, 36, 0, 61, 36, 17);
    blush.addColorStop(0, "rgba(255,92,80,.42)");
    blush.addColorStop(1, "rgba(255,92,80,0)");
    g.fillStyle = blush;
    g.fillRect(40, 18, 42, 36);
    if (freckles) for (const [x, y] of [[50, 40], [57, 43.5], [64, 40], [54, 35], [61, 35.5]]) dot(g, x, y, 1.5, 1.4, "rgba(150,72,40,.6)");
    if (warpaint) {
      g.save();
      g.translate(39, 37);
      g.rotate(0.06);
      g.beginPath();
      g.roundRect(-13, -3.6, 27, 7.2, 3);
      g.fillStyle = warpaint;
      g.fill();
      g.restore();
    }
  });
  (MOUTHS[mouth] || MOUTHS.grin)(g);
  if (plaster) {
    g.save();
    g.translate(0, 48.5);
    g.rotate(0.05);
    g.beginPath();
    g.roundRect(-14, -4.6, 28, 9.2, 4);
    g.fillStyle = "#fff";
    g.fill();
    g.fillStyle = "#e8e2da";
    g.fillRect(-5, -4.6, 10, 9.2);
    g.restore();
  }
  return canvasTexture(c);
}

// Shirt number: large on the back (left half), on the chest (right half).
function numberTexture(number, color) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  g.textAlign = "center";
  g.fillStyle = color;
  const squeeze = String(number).length > 1 ? 0.8 : 1.1;
  g.save();
  g.translate(128, 200);
  g.scale(squeeze, 1.12);
  g.font = "900 165px 'Arial Black',Impact,sans-serif";
  g.fillText(number, 0, 0);
  g.restore();
  g.translate(384, 105);
  g.transform(squeeze * 0.9, 0, -0.2, 1, 0, 0);
  g.font = "900 100px 'Arial Black',Arial,sans-serif";
  g.fillText(number, 0, 0);
  return canvasTexture(c);
}

function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const faces = new Map();
const numbers = new Map();
const kept = (cache, key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

// ---------------------------------------------------------------------------
// The paint shader

const num = (x) => Number(x).toFixed(5);
const ARM = FIGURE.upper + FIGURE.fore;

const PAINT = /* glsl */ `
uniform vec3 uJersey, uAccent, uPattern, uShorts, uSocks, uSockAccent, uBoot, uBootAccent, uSkin, uHair, uGlove, uGlovePalm, uBand;
uniform vec4 uHead; // origin, size
uniform vec4 uBody; // hem, shoulder, half width, short sleeve's cuff
uniform float uSockTop, uDesign;
uniform sampler2D uFace, uPrint;
varying vec3 vBind; varying vec4 vReg; varying vec3 vBindN;
float edge(float d) { return clamp(0.5 - d / max(fwidth(d), 1e-5), 0.0, 1.0); }
vec3 over(vec3 c, sampler2D t, vec2 uv, float m) {
  vec4 s = texture2D(t, uv);
  return mix(c, s.rgb, s.a * m * step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0));
}
vec3 paint(out float kind) {
  int r = int(vReg.x + 0.5);
  vec3 p = vBind, c = uJersey;
  kind = float(r);
  // Along the arm, and across it.
  vec2 al = vec2(abs(p.x) - ${num(FIGURE.shoulder[0])}, p.y - ${num(FIGURE.shoulder[1])});
  float as = al.x * ${num(Math.sin(ARM_OUT))} - al.y * ${num(Math.cos(ARM_OUT))}, aw = al.x * ${num(Math.cos(ARM_OUT))} + al.y * ${num(Math.sin(ARM_OUT))};
  float sz = uBody.z, H = uBody.y - uBody.x, v = (p.y - uBody.x) / H;
  // Raglan seam, from the armpit to the collar.
  float arm = r == 1 ? edge(-(as - 0.0138 + 0.55 * max(0.0, aw - 0.0046))) * step(-0.036, aw) * step(${num(FIGURE.shoulder[1])} - 0.24, p.y) : 0.0;
  if (r == 0) {
    c = uSkin;
    vec3 h = (p - uHead.xyz) / uHead.w;
    if (h.y > -0.03) c = over(c, uFace, vec2(h.x / 0.2 + 0.5, (h.y + 0.03) / 0.2), smoothstep(0.02, 0.045, h.z));
  } else if (r == 1) {
    float ax = abs(p.x) / sz;
    if (uDesign < 0.5) { // one broad sash, split by a fine line
      float d = p.x / sz * 0.62 + v - 0.52;
      c = mix(mix(mix(c, uPattern, edge(abs(d) - 0.115)), uAccent, edge(abs(d - 0.165) - 0.014)), c, arm);
    } else if (uDesign < 1.5) { // keeper: dark flanks and arms, bright chest
      float d = ax - 0.42 - 0.62 * smoothstep(0.1, 1.0, v) + 0.05 * abs(fract(v * 4.0) - 0.5);
      vec3 body = mix(mix(c, uPattern, edge(-d)), uAccent, edge(abs(d + 0.05) - 0.014));
      float ring = abs(as / ${num(ARM)} - 0.62);
      c = mix(body, mix(mix(uPattern, uJersey, edge(ring - 0.085)), uAccent, edge(abs(ring - 0.115) - 0.012)), arm);
    } else if (uDesign < 2.5) { // hoops
      c = mix(c, uPattern, edge(abs(fract(v * 3.5 + 0.2) - 0.5) - 0.24) * (1.0 - arm));
    } else { // chevrons
      c = mix(c, uPattern, edge(abs(fract((v + 0.35 * ax) * 3.2) - 0.5) - 0.16) * step(v, 0.62) * (1.0 - arm));
    }
    c = mix(c, uAccent, arm > 0.5 ? edge(uBody.w - as) : edge(v * H - 0.085 * sz));
    if (arm < 0.5) c = p.z < 0.0
      ? over(c, uPrint, vec2(0.25 - p.x / sz * 0.29, (v - 0.27) / 0.5), 1.0)
      : over(c, uPrint, vec2(0.75 + p.x / sz * 0.29, (v - 0.3) / 0.54), step(0.44, (v - 0.3) / 0.54));
  } else if (r == 2) c = uAccent;
  else if (r == 3) {
    float s = abs(p.z) / sz - 0.13 - 0.1 * (1.0 - v), side = step(0.75, abs(p.x) / sz);
    c = mix(mix(uShorts, uJersey, edge(s) * side), uAccent, edge(abs(s) - 0.02) * side);
  } else if (r == 4) {
    float t = (uSockTop - p.y) / sz;
    c = mix(uSocks, uSockAccent, edge(abs(t - 0.1) - 0.045) + edge(abs(t - 0.225) - 0.02));
  } else if (r == 5) {
    float y = p.y / sz, z = p.z / sz;
    c = mix(uBoot, uBootAccent, edge(abs(y - 0.08 - 0.62 * max(0.0, 0.35 - z)) - 0.045) * step(z, 0.62) * step(-0.42, z));
  } else if (r == 6) c = uBootAccent;
  else if (r == 7) c = uHair;
  else if (r == 8) {
    c = vBindN.z > 0.15 ? uGlovePalm : uGlove;
    if (abs(vReg.z / ${num(ARM)} - 0.965) < 0.04) c = uAccent;
  } else if (r == 9) c = uBand;
  return c;
}
`;

const faceOf = (look) => kept(faces, look, () => faceTexture({ brow: look.hair, ...look.face }));

/** Paints a face ahead of time. */
export const prepareFace = (look) => void faceOf(look);

/** Uniforms of one person; `dress` changes who it is. */
export function createPaint(kit, form) {
  const color = (x) => ({ value: new THREE.Color(x || "#ffffff") });
  const u = {
    uJersey: color(kit.jersey), uAccent: color(kit.accent), uPattern: color(kit.pattern), uShorts: color(kit.shorts),
    uSocks: color(kit.socks), uSockAccent: color(kit.sockAccent), uBoot: color(kit.boots), uBootAccent: color(kit.bootAccent),
    uSkin: color(), uHair: color(), uBand: color(), uGlove: color(kit.gloves?.back), uGlovePalm: color(kit.gloves?.palm),
    uHead: { value: new THREE.Vector4(...form.head, form.headSize) },
    uBody: { value: new THREE.Vector4(form.hem, FIGURE.shoulder[1], form.chest, kit.role === "keeper" ? 9 : form.cuff) },
    uSockTop: { value: form.sockTop }, uDesign: { value: kit.design || 0 },
    uFace: { value: null }, uPrint: { value: null },
  };
  return {
    uniforms: u,
    dress(look) {
      u.uSkin.value.set(look.skin);
      u.uHair.value.set(look.hair);
      u.uBand.value.set(look.band || kit.accent);
      u.uBoot.value.set(look.boots || kit.boots);
      u.uFace.value = faceOf(look);
      const number = String(look.number || kit.number);
      u.uPrint.value = kept(numbers, number + kit.numberColor, () => numberTexture(number, kit.numberColor));
    },
  };
}

/** Polished vinyl: painted colour under a clear coat (`lean`: without the coat). */
export function createVinyl(uniforms, { lean = false } = {}) {
  const material = lean
    ? new THREE.MeshStandardMaterial({ roughness: 0.4 })
    : new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.16 });
  material.name = "vinyl";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aReg; varying vec3 vBind; varying vec4 vReg; varying vec3 vBindN;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvBind = position * ${num(1 / UNIT)}; vReg = aReg; vBindN = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + PAINT)
      .replace("#include <map_fragment>", "float kind; diffuseColor.rgb = paint(kind) * mix(vec3(0.62, 0.5, 0.55), vec3(1.0), smoothstep(0.1, 0.95, vReg.y));")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = kind < 0.5 ? 0.46 : kind > 4.5 && kind < 6.5 ? 0.24 : kind > 6.5 && kind < 7.5 ? 0.36 : roughness;")
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= vReg.y; reflectedLight.indirectSpecular *= vReg.y * vReg.y;");
  };
  material.customProgramCacheKey = () => (lean ? "vinyl-lean" : "vinyl");
  return material;
}
