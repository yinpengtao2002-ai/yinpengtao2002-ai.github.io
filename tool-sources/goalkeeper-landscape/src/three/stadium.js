import * as THREE from "three";
import { createCrowd, SEAT_PITCH } from "./crowd.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BOARDS, BOARD_DEPTH, BOARD_HEIGHT } from "../config/boards.js";

// A floodlit match-night stadium: striped natural grass with regulation
// markings, two-tier stands with an animated crowd, LED perimeter boards, roof
// light banks, a night sky and a matching image-based lighting environment.

const GOAL_LINE_Z = 4.65;
const PITCH = { halfWidth: 34, length: 105 };
const FAR_LINE_Z = GOAL_LINE_Z - PITCH.length;

function rand(seed) {
  let v = seed >>> 0 || 1;
  return () => {
    v = (v * 1664525 + 1013904223) >>> 0;
    return v / 4294967296;
  };
}

function canvasTex(w, h, draw, { srgb = true, repeat = false } = {}) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------------------
// Pitch

function grassTextures() {
  const random = rand(7);
  const size = 512;
  const color = canvasTex(size, size, (ctx, w, h) => {
    ctx.fillStyle = "#2a5524";
    ctx.fillRect(0, 0, w, h);
    // Thousands of short blades in varied greens.
    for (let i = 0; i < 26000; i++) {
      const x = random() * w;
      const y = random() * h;
      const l = 2 + random() * 6;
      const g = 66 + random() * 70;
      const r = 28 + random() * 46;
      ctx.strokeStyle = `rgba(${r | 0},${g | 0},${(14 + random() * 26) | 0},${0.35 + random() * 0.45})`;
      ctx.lineWidth = 0.6 + random() * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 2, y - l);
      ctx.stroke();
    }
    // Soft clumps.
    for (let i = 0; i < 160; i++) {
      const x = random() * w;
      const y = random() * h;
      const r = 6 + random() * 24;
      const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = random() < 0.5;
      grd.addColorStop(0, dark ? "rgba(20,50,15,0.18)" : "rgba(160,200,90,0.12)");
      grd.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grd;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, { repeat: true });
  const normal = canvasTex(size, size, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      img.data[i * 4] = 128 + (random() - 0.5) * 120;
      img.data[i * 4 + 1] = 128 + (random() - 0.5) * 120;
      img.data[i * 4 + 2] = 220;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, { srgb: false, repeat: true });
  return { color, normal };
}

function createPitch() {
  const geometry = new THREE.PlaneGeometry(96, 140, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, (GOAL_LINE_Z + 9 + FAR_LINE_Z - 26) / 2);
  const { color, normal } = grassTextures();
  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: color,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.92,
    metalness: 0,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGoalZ = { value: GOAL_LINE_Z };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPitchPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvPitchPos = (modelMatrix * vec4(transformed, 1.0)).xyz;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = ((modelMatrix * vec4(position,1.0)).xz) / 3.2;\n#endif\n#ifdef USE_NORMALMAP\n vNormalMapUv = ((modelMatrix * vec4(position,1.0)).xz) / 2.1;\n#endif");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vPitchPos;
uniform float uGoalZ;
// pow() of a negative number is undefined, and some drivers return NaN.
float sq(float x){ return x * x; }
float pitchHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pitchNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(pitchHash(i), pitchHash(i+vec2(1,0)), f.x), mix(pitchHash(i+vec2(0,1)), pitchHash(i+vec2(1,1)), f.x), f.y); }
float lineMask(float d, float w){ float px = max(fwidth(d), 0.0008); return 1.0 - smoothstep(w - px, w + px, abs(d)); }
float pitchLines(vec2 p){
  float x = p.x; float z = p.y; float ax = abs(x);
  float w = 0.06;
  float m = 0.0;
  float farZ = uGoalZ - 105.0;
  float inLen = step(farZ - w, z) * step(z, uGoalZ + w);
  // touchlines and goal lines
  m = max(m, lineMask(ax - 34.0, w) * inLen);
  m = max(m, lineMask(z - uGoalZ, w) * step(ax, 34.0 + w));
  m = max(m, lineMask(z - farZ, w) * step(ax, 34.0 + w));
  // halfway line + centre circle + spot
  float hz = uGoalZ - 52.5;
  m = max(m, lineMask(z - hz, w) * step(ax, 34.0));
  m = max(m, lineMask(length(vec2(x, z - hz)) - 9.15, w));
  m = max(m, 1.0 - smoothstep(0.1, 0.13, length(vec2(x, z - hz))));
  // penalty area
  float pz = uGoalZ - 16.5;
  m = max(m, lineMask(ax - 20.16, w) * step(pz, z) * step(z, uGoalZ));
  m = max(m, lineMask(z - pz, w) * step(ax, 20.16));
  // goal area
  float gz = uGoalZ - 5.5;
  m = max(m, lineMask(ax - 9.16, w) * step(gz, z) * step(z, uGoalZ));
  m = max(m, lineMask(z - gz, w) * step(ax, 9.16));
  // penalty spot and arc
  vec2 spot = vec2(0.0, uGoalZ - 11.0);
  m = max(m, 1.0 - smoothstep(0.105, 0.125, length(vec2(x, z) - spot)));
  m = max(m, lineMask(length(vec2(x, z) - spot) - 9.15, w) * step(z, pz));
  // far penalty area (seen from the keeper view)
  float fpz = farZ + 16.5;
  m = max(m, lineMask(ax - 20.16, w) * step(farZ, z) * step(z, fpz));
  m = max(m, lineMask(z - fpz, w) * step(ax, 20.16));
  float fgz = farZ + 5.5;
  m = max(m, lineMask(ax - 9.16, w) * step(farZ, z) * step(z, fgz));
  m = max(m, lineMask(z - fgz, w) * step(ax, 9.16));
  vec2 fspot = vec2(0.0, farZ + 11.0);
  m = max(m, 1.0 - smoothstep(0.105, 0.125, length(vec2(x, z) - fspot)));
  m = max(m, lineMask(length(vec2(x, z) - fspot) - 9.15, w) * step(fpz, z));
  // corner arcs
  m = max(m, lineMask(length(vec2(ax - 34.0, z - uGoalZ)) - 1.0, w) * step(ax, 34.0) * step(z, uGoalZ));
  return m;
}
`)
      .replace("#include <map_fragment>", `#include <map_fragment>
{
  vec2 p = vPitchPos.xz;
  float inside = step(abs(p.x), 34.0) * step(uGoalZ - 105.0, p.y) * step(p.y, uGoalZ);
  // Mowing stripes: the blades in each band lie towards one end, so a band is
  // light seen from one goal and dark from the other (the broadcast look).
  float band = mod(floor((uGoalZ - p.y) / 5.25), 2.0);
  float cross = mod(floor((p.x + 34.0) / 6.8), 2.0);
  vec3 toEye = normalize(cameraPosition - vPitchPos);
  float lay = band * 2.0 - 1.0;
  float facing = clamp(toEye.z * 1.6, -1.0, 1.0);
  float stripe = (1.0 + 0.2 * lay * facing + 0.05 * (band - 0.5)) * mix(0.95, 1.05, cross);
  float n = pitchNoise(p * 0.35) * 0.6 + pitchNoise(p * 1.7) * 0.4;
  vec3 grass = diffuseColor.rgb * stripe * (0.9 + 0.2 * n);
  // Floodlight pools: overlapping lamps leave a soft brighter field towards
  // the middle of each half and darker edges.
  float pools = 0.62 + 0.42 * exp(-sq(p.x / 19.0) - sq((p.y + 2.0) / 26.0)) + 0.03 * sin(p.x * 0.21 + p.y * 0.09);
  grass *= pools;
  // Grazing sheen off the blade tips.
  grass *= 1.0 + 0.16 * pow(1.0 - clamp(toEye.y, 0.0, 1.0), 3.0);
  grass *= mix(0.82, 1.0, inside);
  // Wear in the goalmouth and around the spot.
  float mouth = exp(-sq(p.x / 2.6) - sq((p.y - (uGoalZ - 1.4)) / 1.6));
  float spotWear = exp(-sq(p.x / 0.9) - sq((p.y - (uGoalZ - 11.0)) / 1.1));
  float wear = clamp((mouth * 0.75 + spotWear * 0.65) * (0.55 + 0.9 * pitchNoise(p * 2.3)), 0.0, 1.0);
  grass = mix(grass, vec3(0.32, 0.27, 0.17) * (0.8 + 0.4 * n), wear * 0.55);
  float lines = pitchLines(p);
  diffuseColor.rgb = mix(grass, vec3(0.66, 0.69, 0.66) * (0.86 + 0.2 * n), lines * 0.9);
}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.78, pitchLines(vPitchPos.xz));");
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "stadium-pitch";
  mesh.receiveShadow = true;
  mesh.position.y = -0.002;
  return mesh;
}

// ---------------------------------------------------------------------------
// Stands

function seatTexture(colors) {
  return canvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = "#070b14";
    ctx.fillRect(0, 0, w, h);
    const seatW = w / 8;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(i * seatW + 3, 10, seatW - 6, h * 0.55);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(i * seatW + 3, 10 + h * 0.45, seatW - 6, h * 0.12);
    }
    ctx.fillStyle = "#0c111d";
    ctx.fillRect(0, h - 10, w, 10);
  }, { repeat: true });
}

function stepTexture() {
  return canvasTex(64, 64, (ctx, w, h) => {
    ctx.fillStyle = "#39404e";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#232833";
    ctx.fillRect(0, h * 0.5, w, h * 0.5);
    ctx.fillStyle = "#c9a227";
    ctx.fillRect(0, h * 0.44, w, 5);
  }, { repeat: true });
}

// Triangles without area have no facing, so lighting them divides by zero. One
// such pixel is enough for the bloom to black out half the picture.
export function dropFlatTriangles(geometry) {
  const { position, normal } = geometry.attributes;
  const keep = [];
  for (let i = 0; i < position.count; i += 3) {
    if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.5) keep.push(i, i + 1, i + 2);
  }
  if (keep.length < position.count) geometry.setIndex(keep);
  return geometry;
}

// Stepped deck of one tier as a single extruded profile, in (depth, height).
export function createDeckGeometry(tier, length) {
  const rowDepth = tier.depth / tier.rows;
  const rise = tier.rise / tier.rows;
  const back = tier.d0 + tier.depth;
  const foot = Math.min(0, tier.h0 - 0.6);
  const shape = new THREE.Shape();
  shape.moveTo(tier.d0, tier.h0 - 0.6);
  for (let r = 0; r < tier.rows; r++) {
    shape.lineTo(tier.d0 + r * rowDepth, tier.h0 + r * rise);
    shape.lineTo(tier.d0 + (r + 1) * rowDepth, tier.h0 + r * rise);
  }
  shape.lineTo(back, tier.h0 + tier.rise + 0.35);
  shape.lineTo(back + 0.6, tier.h0 + tier.rise + 0.35);
  shape.lineTo(back + 0.6, foot);
  shape.lineTo(tier.d0 + tier.depth * 0.55, foot);
  shape.closePath();
  return dropFlatTriangles(new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false }));
}

const AISLE_WIDTH = 1.15;

// A straight stand along an edge. `frame` maps (u along, d depth, h height) -> world.
function buildStand(opts, seats, group, materials) {
  const { length, tiers, place, yaw, side } = opts;
  for (const tier of tiers) {
    const rows = tier.rows;
    const rowDepth = tier.depth / rows;
    const rise = tier.rise / rows;
    const geo = createDeckGeometry(tier, length);
    // Shape lives in (depth, height); extrusion runs along the stand.
    const mesh = new THREE.Mesh(geo, materials.concrete);
    mesh.receiveShadow = true;
    const holder = new THREE.Group();
    holder.add(mesh);
    mesh.rotation.y = Math.PI / 2;
    mesh.position.set(-length / 2, 0, 0);
    mesh.castShadow = false;
    place(holder);
    // Seat rows (a textured sloped plane hugging the steps).
    const slope = Math.atan2(tier.rise, tier.depth);
    const seatPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(length, Math.hypot(tier.depth, tier.rise)),
      materials.seats,
    );
    const mat = seatPlane.material;
    void mat;
    seatPlane.geometry.attributes.uv.array.forEach((_, i, arr) => {
      if (i % 2 === 0) arr[i] *= length / (8 * SEAT_PITCH);
      else arr[i] *= rows;
    });
    seatPlane.rotation.x = -Math.PI / 2 + slope;
    seatPlane.position.set(0, tier.h0 + tier.rise / 2 + 0.25, -(tier.d0 + tier.depth / 2));
    const seatHolder = new THREE.Group();
    seatHolder.add(seatPlane);
    place(seatHolder);
    // Gangways: bare steps with a painted edge, as wide as two seats.
    for (const along of opts.aisles || []) {
      const steps = new THREE.Mesh(new THREE.PlaneGeometry(AISLE_WIDTH, Math.hypot(tier.depth, tier.rise)), materials.steps);
      steps.geometry.attributes.uv.array.forEach((_, i, arr) => { if (i % 2) arr[i] *= rows; });
      steps.rotation.x = -Math.PI / 2 + slope;
      steps.position.set(along, tier.h0 + tier.rise / 2 + 0.29, -(tier.d0 + tier.depth / 2));
      const stepHolder = new THREE.Group();
      stepHolder.add(steps);
      place(stepHolder);
    }
    // Crowd positions.
    const random = rand(Math.floor(length * 13 + tier.h0 * 7));
    const aisles = opts.aisles || [];
    const fill = tier.fill ?? 0.95;
    const local = new THREE.Vector3();
    for (let r = 0; r < rows; r++) {
      const count = Math.floor(length / SEAT_PITCH);
      for (let i = 0; i < count; i++) {
        if (random() > fill) continue;
        // Every other row sits half a place along, so nobody is hidden behind a head.
        const along = -length / 2 + (i + 0.5 + (r % 2) * 0.5 + (random() - 0.5) * 0.16) * (length / count);
        if (Math.abs(along) > length / 2 || aisles.some((a) => Math.abs(along - a) < AISLE_WIDTH / 2 + 0.24)) continue;
        local.set(along, tier.h0 + r * rise + 0.02, -(tier.d0 + (r + 0.55) * rowDepth));
        holder.updateWorldMatrix(true, false);
        const world = local.clone().applyMatrix4(holder.matrixWorld);
        seats.push({ x: world.x, y: world.y, z: world.z, yaw, side, near: opts.near && tier === tiers[0] ? r : null });
      }
    }
  }
}

// A continuous LED ribbon between the tiers, all round the bowl: the end and
// side stands' fronts offset by a constant distance with arcs at the corners.
function createRibbon(nearFront, farFront) {
  const R = 16.7;
  const bottom = 9.3;
  const top = 12.6;
  const pts = [];
  const add = (x, z, nx, nz) => pts.push([x, z, nx, nz]);
  const arc = (cx, cz, a0, a1) => {
    for (let i = 0; i <= 16; i++) {
      const a = a0 + ((a1 - a0) * i) / 16;
      add(cx + Math.cos(a) * R, cz + Math.sin(a) * R, -Math.cos(a), -Math.sin(a));
    }
  };
  // Walk round: near end (z = nearFront + R, faces -z), right side (x = 43 + R),
  // far end (z = farFront - R), left side, closing the loop.
  for (let i = 0; i <= 12; i++) add(-43 + (86 * i) / 12, nearFront + R, 0, -1);
  arc(43, nearFront, Math.PI / 2, 0);
  for (let i = 1; i < 16; i++) add(43 + R, nearFront - ((nearFront - farFront) * i) / 16, -1, 0);
  arc(43, farFront, 0, -Math.PI / 2);
  for (let i = 1; i < 12; i++) add(43 - (86 * i) / 12, farFront - R, 0, 1);
  arc(-43, farFront, -Math.PI / 2, -Math.PI);
  for (let i = 1; i < 16; i++) add(-43 - R, farFront + ((nearFront - farFront) * i) / 16, 1, 0);
  arc(-43, nearFront, Math.PI, Math.PI / 2);
  // Walk the loop so text reads left to right from the pitch on every side.
  pts.reverse();
  const positions = [];
  const normals = [];
  const uvs = [];
  const index = [];
  let along = 0;
  pts.forEach(([x, z, nx, nz], i) => {
    if (i > 0) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    positions.push(x, bottom, z, x, top, z);
    normals.push(nx, 0, nz, nx, 0, nz);
    uvs.push(along / 24, 0, along / 24, 1);
    if (i > 0) {
      const k = i * 2;
      index.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  const tex = canvasTex(1024, 96, (ctx, w, h) => {
    const grd = ctx.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, "#08122c");
    grd.addColorStop(0.5, "#0d1d48");
    grd.addColorStop(1, "#08122c");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2a56c8";
    ctx.fillRect(0, 0, w, 10);
    ctx.fillStyle = "#c8202b";
    ctx.fillRect(0, h - 10, w, 10);
    ctx.font = "900 44px 'Arial Black', 'PingFang SC', sans-serif";
    ctx.textBaseline = "middle";
    const first = "LUCAS YIN  ·  yinpengtao.cn";
    const second = "财务模型 & AI";
    const gap = (w - ctx.measureText(first).width - ctx.measureText(second).width) / 2;
    ctx.fillStyle = "#e8f1ff";
    ctx.fillText(first, gap / 2, h / 2 + 2);
    ctx.fillStyle = "#6ff7d4";
    ctx.fillText(second, gap * 1.5 + ctx.measureText(first).width, h / 2 + 2);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);
  }, { repeat: true });
  const material = new THREE.MeshStandardMaterial({
    color: "#000000",
    emissive: "#ffffff",
    emissiveMap: tex,
    emissiveIntensity: 0.55,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "stadium-led-ribbon";
  mesh.userData.scroll = tex;
  return mesh;
}

// The wall in front of the fans behind the goal, hung with what they brought.
function createFanWall() {
  const LENGTH = 48, HEIGHT = 1.05;
  const texture = canvasTex(3072, 72, (ctx, w, h) => {
    const m = w / LENGTH;
    ctx.fillStyle = "#141b30";
    ctx.fillRect(0, 0, w, h);
    const cloth = (x, width, back, draw) => {
      ctx.save();
      ctx.translate(x * m, 4);
      ctx.beginPath();
      ctx.rect(0, 0, width * m, h - 10);
      ctx.clip();
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, width * m, h);
      draw(width * m, h - 10);
      // Folds where it hangs from its corners.
      for (let i = 0; i < width * 2; i++) {
        ctx.fillStyle = i % 2 ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.06)";
        ctx.fillRect((i + 0.3) * m * 0.5, 0, m * 0.17, h);
      }
      ctx.restore();
    };
    const words = (text, colour) => (bw, bh) => {
      ctx.fillStyle = colour;
      ctx.font = `900 ${bh * 0.72}px "Arial Black", "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, bw / 2, bh / 2 + 2, bw * 0.92);
    };
    const hoops = (colour) => (bw, bh) => {
      ctx.fillStyle = colour;
      for (let y = 0; y < bh; y += bh / 2.5) ctx.fillRect(0, y, bw, bh / 5);
    };
    const O = "#ff7a1a", W = "#fff3e2", N = "#26314f", T = "#28c7b7";
    let x = 0.7;
    for (const [width, back, draw] of [
      [3.6, O, hoops(W)], [5, W, words("加油！", O)], [3.2, N, words("10", O)], [5.6, O, words("LUCAS YIN", W)], [3.6, W, hoops(N)], [4.6, T, words("进一个！", W)],
      [3.4, O, hoops(N)], [5.2, N, words("yinpengtao.cn", W)], [3.2, W, words("7", O)], [4.6, O, words("守住！", W)],
    ]) {
      cloth(x, width, back, draw);
      x += width + 0.48;
    }
  });
  const material = new THREE.MeshLambertMaterial({ map: texture, color: "#b9bdc8" });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(LENGTH, HEIGHT), material);
  wall.rotation.y = Math.PI;
  wall.position.set(0, 0.95, 17.32);
  wall.name = "stadium-fan-wall";
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, LENGTH, 6), new THREE.MeshLambertMaterial({ color: "#aab2c2" }));
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, 1.5, 17.32);
  return [wall, rail];
}

function createStands(group, renderer, lean) {
  const materials = {
    concrete: new THREE.MeshLambertMaterial({ color: "#070a12" }),
    seats: new THREE.MeshLambertMaterial({ map: seatTexture(["#1a2547", "#16203e", "#1a2547", "#1e2a50"]) }),
    steps: new THREE.MeshLambertMaterial({ map: stepTexture() }),
    roof: new THREE.MeshLambertMaterial({ color: "#06080f", side: THREE.DoubleSide }),
    truss: new THREE.MeshStandardMaterial({ color: "#c9ced8", roughness: 0.45, metalness: 0.6 }),
    facade: new THREE.MeshLambertMaterial({ color: "#05070d" }),
  };
  materials.seats.map.repeat.set(1, 1);
  const seats = [];
  // The colours the two sides play in.
  const palette = {
    home: ["#ff7a1a", "#fff3e2", "#f2660a", "#ff8a2e", "#26314f"],
    away: ["#2b6cff", "#fff3e2", "#1f55d6", "#3f7dff", "#14245e"],
    neutral: ["#2b2f36", "#3b4250", "#8b95a5", "#ffc83a", "#1f8f78", "#c93a4b", "#7b5cff", "#1d2a44"],
  };
  const tiersMain = [
    { d0: 0, depth: 14, h0: 0.9, rise: 9.2, rows: 14, fill: 0.98 },
    { d0: 17, depth: 13, h0: 13.2, rise: 9.4, rows: 13, fill: 0.9 },
  ];
  // Behind the near goal (seen in the shooter's view): faces -Z.
  const north = new THREE.Group();
  north.position.set(0, 0, 17.5);
  north.rotation.y = Math.PI;
  group.add(north);
  buildStand({ length: 86, tiers: tiersMain, yaw: Math.PI, side: 1, near: true, aisles: [-34, -22.5, -11.5, 11.5, 22.5, 34], place: (g) => north.add(g) }, seats, group, materials);
  // Far end (seen in the keeper's view): faces +Z.
  const south = new THREE.Group();
  south.position.set(0, 0, FAR_LINE_Z - 9);
  group.add(south);
  buildStand({ length: 86, tiers: tiersMain, yaw: 0, side: -1, aisles: [-34, -22.5, -11.5, 0, 11.5, 22.5, 34], place: (g) => south.add(g) }, seats, group, materials);
  // Sides, running exactly between the two end stands' front lines.
  const NEAR_FRONT = 17.5;
  const FAR_FRONT = FAR_LINE_Z - 9;
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(side * 43, 0, (NEAR_FRONT + FAR_FRONT) / 2);
    g.rotation.y = -side * Math.PI / 2;
    group.add(g);
    buildStand({
      length: NEAR_FRONT - FAR_FRONT,
      tiers: [
        { d0: 0, depth: 13, h0: 0.9, rise: 8.6, rows: 13 },
        { d0: 17, depth: 12, h0: 12.6, rise: 9, rows: 12, fill: 0.9 },
      ],
      yaw: -side * Math.PI / 2,
      side: side < 0 ? 1 : -1,
      place: (h) => g.add(h),
    }, seats, group, materials);
  }
  // Curved corner stands close the bowl: fans of short straight sections
  // turning from each end stand into the side stand, with crowd all the way.
  const cornerTiers = [
    { d0: 0, depth: 13.5, h0: 0.9, rise: 8.9, rows: 13 },
    { d0: 16.5, depth: 12.5, h0: 12.8, rise: 9.2, rows: 12, fill: 0.9 },
  ];
  const fanFront = 0.5;
  const SEGMENTS = 12;
  const corners = [];
  for (const sx of [-1, 1]) {
    for (const [sz, zFront, team] of [[1, NEAR_FRONT, 1], [-1, FAR_FRONT, -1]]) {
      for (let i = 0; i < SEGMENTS; i++) {
        const phi = ((i + 0.5) / SEGMENTS) * (Math.PI / 2);
        const dPhi = Math.PI / 2 / SEGMENTS;
        const yaw = Math.atan2(-sx * Math.sin(phi), -sz * Math.cos(phi));
        const g = new THREE.Group();
        g.position.set(sx * 43, 0, zFront);
        g.rotation.y = yaw;
        group.add(g);
        for (const tier of cornerTiers) {
          const radius = fanFront + tier.d0 + tier.depth / 2;
          buildStand({
            length: radius * dPhi * 1.12,
            tiers: [{ ...tier, d0: tier.d0 + fanFront }],
            yaw,
            side: sx > 0 === sz > 0 ? -1 : team,
            place: (h) => g.add(h),
          }, seats, group, materials);
        }
      }
      corners.push({ sx, sz, zFront });
    }
  }
  group.add(createRibbon(NEAR_FRONT, FAR_FRONT), ...createFanWall());
  group.updateMatrixWorld(true);
  // Rebuild crowd positions now that every holder has its final transform.
  const crowd = createCrowd(seats, { renderer, palette, middle: (GOAL_LINE_Z + FAR_LINE_Z) / 2, detail: !lean });
  group.add(crowd.group);

  // Roofs with floodlight banks along the front edge.
  const lightGeo = new THREE.BoxGeometry(1.3, 0.35, 0.9);
  const lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff6e6").multiplyScalar(6), toneMapped: true });
  const lights = [];
  const roofs = [
    { pos: [0, 31.5, 28], size: [100, 26], rot: Math.PI, front: [0, 30.6, 15.8], along: 96 },
    { pos: [0, 31.5, FAR_LINE_Z - 19], size: [100, 26], rot: 0, front: [0, 30.6, FAR_LINE_Z - 7.4], along: 96 },
  ];
  for (const roof of roofs) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(roof.size[0], roof.size[1]), materials.roof);
    plane.rotation.x = Math.PI / 2 - 0.06 * (roof.rot ? -1 : 1);
    plane.position.set(...roof.pos);
    group.add(plane);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(roof.along + 4, 1.4, 1.2), materials.truss);
    edge.position.set(roof.front[0], roof.front[1] + 0.9, roof.front[2]);
    group.add(edge);
    for (let i = 0; i < 40; i++) lights.push([roof.front[0] - roof.along / 2 + (i + 0.5) * (roof.along / 40), roof.front[1], roof.front[2], 0]);
  }
  for (const side of [-1, 1]) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(26, 136), materials.roof);
    plane.rotation.x = -Math.PI / 2;
    plane.rotation.z = side * 0.06;
    plane.position.set(side * 57, 30.2, (GOAL_LINE_Z + FAR_LINE_Z) / 2);
    group.add(plane);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 134), materials.truss);
    edge.position.set(side * 44.5, 30.0, (GOAL_LINE_Z + FAR_LINE_Z) / 2);
    group.add(edge);
    for (let i = 0; i < 52; i++) lights.push([side * 44.5, 29.1, GOAL_LINE_Z + 10 - (i + 0.5) * (130 / 52), Math.PI / 2]);
  }
  // Corner roofs: quarter discs joining the end and side roofs.
  for (const { sx, sz, zFront } of corners) {
    // RingGeometry angle θ lands at (cos θ, 0, -sin θ) once laid flat.
    const start = sz > 0 ? (sx > 0 ? -Math.PI / 2 : Math.PI) : (sx > 0 ? 0 : Math.PI / 2);
    const sector = new THREE.Mesh(new THREE.RingGeometry(12, 40, 24, 1, start, Math.PI / 2), materials.roof);
    sector.rotation.x = -Math.PI / 2;
    sector.position.set(sx * 43, 30.4, zFront);
    group.add(sector);
  }
  const lightMesh = new THREE.InstancedMesh(lightGeo, lightMat, lights.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  lights.forEach(([x, y, z, r], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    lightMesh.setMatrixAt(i, m);
  });
  lightMesh.name = "stadium-floodlight-banks";
  group.add(lightMesh);

  // Back walls / facades to close the bowl.
  const facades = [
    [0, 14, 48, 110, 28, 0],
    [0, 14, FAR_LINE_Z - 40, 110, 28, 0],
    [-73, 14, (GOAL_LINE_Z + FAR_LINE_Z) / 2, 150, 28, Math.PI / 2],
    [73, 14, (GOAL_LINE_Z + FAR_LINE_Z) / 2, 150, 28, Math.PI / 2],
  ];
  for (const [x, y, z, w, h, r] of facades) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, h), materials.facade);
    wall.position.set(x, y, z);
    wall.rotation.y = r;
    wall.material.side = THREE.DoubleSide;
    group.add(wall);
  }
  return { crowd, materials };
}

// ---------------------------------------------------------------------------
// LED boards

// The boards carry the site this game lives on, in the colours of its home page:
// its name, its models and its tools. Four pages of five panels.
const INK = "#1b1a17", CREAM = "#fff6e6", YELLOW = "#f2b62c", RED = "#df3f2a", NAVY = "#1d2c66", GREEN = "#23895a", SKY = "#86ade2";
const NAME = ["LUCAS YIN", "FINANCIAL MODELING & AI", "blocks"];
const SITE = ["yinpengtao.cn", "LUCAS YIN 的个人网站", "blocks"];
const BC = ["BC 经济性分析", "净收入 · 毛利 · EBIT", "bars"];
const UNIT = ["单车归因", "结构效应 · 费率效应", "steps"];
const CHARTS = ["图表制作工具", "柱状图 · 条形排名 · 气泡图", "bubbles"];
const BUDGET = ["部门预算看板", "验收预算 · 实绩", "ring"];
const SUBTITLES = ["字幕工作台", "SUBTITLE WORKBENCH", "lines"];
const MODELS = ["财务模型", "FINANCE MODELS", "steps"];
const GAME = ["守门小游戏", "PENALTY SHOOTOUT", "glove"];
const BOARD_PAGES = [
  // [background, text, mark, panel]
  [[NAVY, CREAM, YELLOW, NAME], [CREAM, INK, RED, BC], [RED, CREAM, YELLOW, SITE], [YELLOW, INK, NAVY, UNIT], [GREEN, CREAM, YELLOW, CHARTS]],
  [[CREAM, INK, GREEN, BUDGET], [RED, CREAM, YELLOW, GAME], [INK, CREAM, YELLOW, SITE], [SKY, INK, NAVY, SUBTITLES], [NAVY, CREAM, SKY, MODELS]],
  [[YELLOW, INK, RED, BC], [NAVY, CREAM, YELLOW, GAME], [CREAM, INK, NAVY, NAME], [GREEN, CREAM, YELLOW, UNIT], [RED, CREAM, CREAM, CHARTS]],
  [[INK, CREAM, RED, SITE], [SKY, INK, NAVY, BC], [YELLOW, INK, GREEN, BUDGET], [NAVY, CREAM, RED, UNIT], [CREAM, INK, RED, NAME]],
];

const BOARD_MARKS = {
  // Drawn round (0, 0) in a 56 px square.
  blocks(ctx) {
    ctx.fillRect(-25, 2, 24, 24);
    ctx.beginPath();
    ctx.arc(14, 14, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-25, -2);
    ctx.lineTo(0, -27);
    ctx.lineTo(25, -2);
    ctx.fill();
  },
  bars(ctx) {
    [16, 28, 22, 46].forEach((h, i) => ctx.fillRect(-27 + i * 14.5, 24 - h, 10.5, h));
  },
  steps(ctx) {
    ctx.fillRect(-27, -8, 10.5, 32);
    ctx.fillRect(-12.5, -20, 10.5, 14);
    ctx.fillRect(2, -24, 10.5, 10);
    ctx.fillRect(16.5, -24, 10.5, 48);
  },
  bubbles(ctx) {
    for (const [x, y, r] of [[-14, 8, 14], [13, -10, 11], [15, 16, 7]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  ring(ctx) {
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.arc(0, 0, 19, -Math.PI / 2, Math.PI * 1.05);
    ctx.stroke();
  },
  lines(ctx) {
    ctx.fillRect(-26, -18, 52, 9);
    ctx.fillRect(-26, -2, 34, 9);
    ctx.fillRect(-26, 14, 44, 9);
  },
  glove(ctx) {
    ctx.fillRect(-16, -4, 32, 28);
    for (let f = 0; f < 4; f++) ctx.fillRect(-16 + f * 8.5, -26, 6.5, 24);
    ctx.fillRect(-26, 2, 8, 14);
  },
};

const BOARD_SPAN = 26.5; // metres of board one page covers
const BOARD_FONT = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif";

function boardTexture() {
  const pageH = 128;
  return canvasTex(3072, pageH * BOARD_PAGES.length, (ctx, pixels) => {
    // Drawn in the board's own proportions, so nothing comes out stretched.
    const w = (BOARD_SPAN / BOARD_HEIGHT) * pageH;
    ctx.save();
    ctx.scale(pixels / w, 1);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    BOARD_PAGES.forEach((page, p) => {
      const y0 = p * pageH;
      const segW = w / page.length;
      page.forEach(([bg, fg, accent, [title, note, mark]], i) => {
        const x0 = i * segW;
        ctx.fillStyle = bg;
        ctx.fillRect(x0, y0, segW + 1, pageH);
        const font = (size, weight) => `${weight} ${size}px ${/[^\x00-\x7f]/.test(title) ? "" : "'Arial Black', "}${BOARD_FONT}`;
        const room = segW - 140;
        const fit = (text, size, weight) => {
          ctx.font = font(size, weight);
          const s = Math.min(size, (size * room) / ctx.measureText(text).width);
          ctx.font = font(s, weight);
          return ctx.measureText(text).width;
        };
        // Mark and words centred on the panel as one.
        const wide = Math.max(fit(title, 66, 900), fit(note, 25, 600));
        const left = x0 + (segW - wide - 84) / 2;
        ctx.save();
        ctx.translate(left + 28, y0 + pageH / 2);
        ctx.fillStyle = accent;
        ctx.strokeStyle = accent;
        BOARD_MARKS[mark](ctx);
        ctx.restore();
        ctx.fillStyle = fg;
        fit(title, 66, 900);
        ctx.fillText(title, left + 84, y0 + 74);
        fit(note, 25, 600);
        ctx.globalAlpha = 0.82;
        ctx.fillText(note, left + 86, y0 + 108);
        ctx.globalAlpha = 1;
      });
    });
    ctx.restore();
    // LED pixel grid.
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    for (let x = 0; x < pixels; x += 4) ctx.fillRect(x, 0, 1, pageH * BOARD_PAGES.length);
    for (let y = 0; y < pageH * BOARD_PAGES.length; y += 4) ctx.fillRect(0, y, pixels, 1);
  }, { repeat: true });
}

function createBoards(group) {
  const tex = boardTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: "#000000",
    emissive: "#ffffff",
    emissiveMap: tex,
    emissiveIntensity: 0.62,
    roughness: 0.35,
  });
  const backMat = new THREE.MeshStandardMaterial({ color: "#0c0f15", roughness: 0.7 });
  const boards = [];
  const random = rand(23);
  const pages = BOARD_PAGES.length;
  function board(x, z, length, rotY) {
    const geo = new THREE.BoxGeometry(length, BOARD_HEIGHT, BOARD_DEPTH);
    const t = tex.clone();
    t.needsUpdate = true;
    t.repeat.set(length / BOARD_SPAN, 1 / pages);
    const m = mat.clone();
    m.emissiveMap = t;
    const mesh = new THREE.Mesh(geo, [backMat, backMat, backMat, backMat, m, backMat]);
    mesh.position.set(x, BOARD_HEIGHT / 2, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    t.userData = { phase: random() * 40, shift: Math.floor(random() * 5) / 5, material: m };
    t.offset.x = t.userData.shift;
    boards.push(t);
  }
  for (const b of BOARDS) board(b.x, b.z, b.length, b.yaw);
  return boards;
}

// Page flips with a quick vertical wipe, like real LED perimeter boards.
function updateBoards(boards, time, excite) {
  const pages = BOARD_PAGES.length;
  for (const t of boards) {
    const cycle = (time + t.userData.phase) / 7;
    const page = Math.floor(cycle) % pages;
    const wipe = Math.min(1, (cycle % 1) * 7 / 0.35);
    const shown = page - 1 + (wipe < 1 ? wipe * wipe * (3 - 2 * wipe) : 1);
    t.offset.y = 1 - (((shown % pages) + pages) % pages + 1) / pages;
    t.userData.material.emissiveIntensity = 0.62 + 0.5 * excite * (0.5 + 0.5 * Math.sin(time * 14));
  }
}

// ---------------------------------------------------------------------------
// Sky + environment

function createSky() {
  const geometry = new THREE.SphereGeometry(420, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uTime;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      void main(){
        float y = clamp(vDir.y, -0.2, 1.0);
        vec3 zenith = vec3(0.004, 0.009, 0.03);
        vec3 horizon = vec3(0.02, 0.036, 0.085);
        vec3 glow = vec3(0.12, 0.16, 0.27);
        vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.55, y));
        // Floodlight haze hanging over the bowl.
        col += glow * exp(-y * 4.5) * 0.4;
        // Stars.
        vec3 d = floor(vDir * 380.0);
        float s = step(0.9965, h(d)) * smoothstep(0.15, 0.6, y);
        col += vec3(0.9, 0.95, 1.0) * s * (0.4 + 0.6 * h(d + 3.1));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "stadium-night-sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function createEnvironmentMap(renderer) {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.MeshBasicMaterial({ color: "#0e1626", side: THREE.BackSide }),
  );
  env.add(dome);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(48, 32), new THREE.MeshBasicMaterial({ color: "#1f3d1a" }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -6;
  env.add(floor);
  // Ring of bright floodlight banks above the horizon.
  const lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff3df").multiplyScalar(14) });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(26, 3), lightMat);
    panel.position.set(Math.cos(a) * 34, 22, Math.sin(a) * 34);
    panel.lookAt(0, 0, 0);
    env.add(panel);
  }
  const standMat = new THREE.MeshBasicMaterial({ color: "#2a3346" });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const stand = new THREE.Mesh(new THREE.PlaneGeometry(60, 18), standMat);
    stand.position.set(Math.cos(a) * 40, 6, Math.sin(a) * 40);
    stand.lookAt(0, 6, 0);
    env.add(stand);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(env, 0.035);
  pmrem.dispose();
  env.traverse((n) => {
    n.geometry?.dispose();
    n.material?.dispose();
  });
  return target;
}

// ---------------------------------------------------------------------------

// The bowl is built from hundreds of fixed pieces in a handful of materials.
// Drawn as one mesh per material it costs a few draw calls instead.
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const batches = new Map();
  root.traverse((node) => {
    if (!node.isMesh || node.isInstancedMesh || node.name || node.children.length || Array.isArray(node.material) || !node.visible) return;
    const layout = Object.entries(node.geometry.attributes).map(([k, a]) => k + a.itemSize + a.array.constructor.name).sort().join();
    const key = [node.material.uuid, layout, Boolean(node.geometry.index), node.receiveShadow, node.castShadow, node.renderOrder].join();
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(node);
  });
  for (const nodes of batches.values()) {
    if (nodes.length < 2) continue;
    const parts = nodes.map((n) => n.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, n.matrixWorld)));
    const geometry = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, nodes[0].material);
    mesh.name = "stadium-merged";
    mesh.receiveShadow = nodes[0].receiveShadow;
    mesh.castShadow = nodes[0].castShadow;
    mesh.renderOrder = nodes[0].renderOrder;
    root.add(mesh);
    for (const n of nodes) { n.geometry.dispose(); n.removeFromParent(); }
  }
}

export function createStadium(renderer, scene, { lean = false } = {}) {
  const group = new THREE.Group();
  group.name = "matchday-stadium";
  const pitch = createPitch();
  group.add(pitch);
  const surround = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 260),
    new THREE.MeshStandardMaterial({ color: "#1c2a1a", roughness: 0.95 }),
  );
  surround.rotation.x = -Math.PI / 2;
  surround.position.set(0, -0.03, (GOAL_LINE_Z + FAR_LINE_Z) / 2);
  surround.receiveShadow = true;
  group.add(surround);
  const { crowd } = createStands(group, renderer, lean);
  const ribbon = group.getObjectByName("stadium-led-ribbon");
  mergeStatic(group);
  const boards = createBoards(group);
  const sky = createSky();
  group.add(sky);

  // Lighting rig: four floodlight masts, as at a real night match. Two throw
  // the shadows that anchor the players, and both ends of the pitch are lit so
  // takers and keepers have a modelled face; a cool rim cuts them out of the
  // dark stands.
  const lamp = (color, intensity, position, shadow) => {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(...position);
    light.target.position.set(0, 0, -1.5);
    if (shadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(shadow.size, shadow.size);
      Object.assign(light.shadow.camera, { left: -12, right: 12, top: 13, bottom: -13, near: 10, far: 95 });
      light.shadow.bias = -0.0004;
      light.shadow.normalBias = 0.022;
      light.shadow.radius = shadow.radius;
      light.shadow.intensity = shadow.intensity;
    }
    group.add(light, light.target);
    return light;
  };
  const key = lamp("#fff0da", 3.1, [-22, 30, 24], { size: 2048, radius: 3, intensity: 0.92 });
  // Slow graphics get two lamps: one shadow, and a stronger far lamp in place of
  // the rims.
  const far = lamp("#fff3e2", lean ? 3 : 2.5, [21, 25, -30], lean ? null : { size: 2048, radius: 4, intensity: 0.8 });
  if (!lean) {
    lamp("#a9c6ff", 1.5, [-30, 13, -22]);
    lamp("#b9d0ff", 1.25, [30, 12, 26]);
  }
  group.add(new THREE.HemisphereLight("#6f8fd6", "#1d3316", lean ? 0.75 : 0.34));

  let envTarget = null;
  try {
    envTarget = createEnvironmentMap(renderer);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.5;
  } catch {
    envTarget = null;
  }
  scene.fog = new THREE.Fog("#101b33", 45, 260);
  scene.background = null;

  let time = 0;
  // How loudly each end is celebrating, 1 home and -1 away, and whether a kick is on.
  let home = 0, away = 0, tense = 0, waiting = 0;
  const people = crowd.uniforms;
  return {
    group,
    pitch,
    crowd,
    keyLight: key,
    update(dt) {
      time += dt;
      home = Math.max(0, home - dt * 0.28);
      away = Math.max(0, away - dt * 0.28);
      tense += (waiting - tense) * (1 - Math.exp(-dt * 2.5));
      people.uTime.value = time;
      people.uHome.value = Math.min(1, home);
      people.uAway.value = Math.min(1, away);
      people.uTense.value = tense;
      updateBoards(boards, time, Math.min(1, Math.max(home, away)));
      if (ribbon) ribbon.userData.scroll.offset.x = (time * 0.05) % 1;
    },
    /** What the people are looking at, and whether somebody is about to kick it. */
    watch(ball, kicking) {
      if (ball) people.uBall.value.set(ball.x, ball.y, ball.z);
      waiting = kicking ? 1 : 0;
    },
    calm() {
      home = away = 0;
    },
    setCrowdDetail(on) {
      crowd.setDetail(on);
    },
    setShadowSize(size) {
      for (const light of [key, far]) {
        if (!light.castShadow || light.shadow.mapSize.x === size) continue;
        light.shadow.mapSize.set(size, size);
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
    },
    /** One end is happy: `side` 1 for the home fans, -1 for the visitors. */
    cheer(amount = 1, side = 1) {
      if (side > 0) home = Math.max(home, amount * 1.25);
      else away = Math.max(away, amount * 1.25);
    },
    dispose() {
      crowd.dispose();
      group.traverse((n) => {
        n.geometry?.dispose();
        const mats = Array.isArray(n.material) ? n.material : n.material ? [n.material] : [];
        mats.forEach((m) => {
          m.map?.dispose();
          m.emissiveMap?.dispose();
          m.normalMap?.dispose();
          m.dispose();
        });
      });
      if (envTarget) {
        if (scene.environment === envTarget.texture) scene.environment = null;
        envTarget.dispose();
      }
    },
  };
}
