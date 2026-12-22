import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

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
// Crowd

function crowdAtlas() {
  // 16 figure variants, 128x256 each. Channels carry masks with soft shading
  // baked in: R = clothing, G = skin, B = hair/dark accessories, and R+B
  // together = scarf in the team's second colour.
  return canvasTex(2048, 256, (ctx, w, h) => {
    const random = rand(11);
    ctx.clearRect(0, 0, w, h);
    const shade = (ch, v) => (ch === "r" ? `rgb(${v},0,0)` : ch === "g" ? `rgb(0,${v},0)` : ch === "b" ? `rgb(0,0,${v})` : `rgb(${v},0,${v})`);
    for (let i = 0; i < 16; i++) {
      const ox = i * 128 + 64;
      const kid = i === 13 || i === 7;
      const k = kid ? 0.82 : 1;
      const top = kid ? 40 : 0;
      const shoulders = (34 + random() * 14) * k;
      const headR = (16 + random() * 4) * k;
      const lean = (random() - 0.5) * 12;
      const hx = ox + lean * 0.35;
      const neckY = top + 92;
      const mode = [0, 3, 2, 0, 3, 0, 1, 3, 0, 2, 3, 0, 3, 2, 0, 3][i]; // 0 seated-ish, 1 scarf up, 2 clapping, 3 arms down
      // Torso with a soft vertical light gradient (lit from the roof lights).
      const torso = ctx.createLinearGradient(0, neckY, 0, h);
      torso.addColorStop(0, shade("r", 255));
      torso.addColorStop(1, shade("r", 150));
      ctx.fillStyle = torso;
      ctx.beginPath();
      ctx.moveTo(ox - shoulders, h);
      ctx.lineTo(ox - shoulders + 3, neckY + 30);
      ctx.quadraticCurveTo(ox - shoulders + 6, neckY + 10, ox - 12, neckY + 6);
      ctx.lineTo(ox + 12, neckY + 6);
      ctx.quadraticCurveTo(ox + shoulders - 6, neckY + 10, ox + shoulders - 3, neckY + 30);
      ctx.lineTo(ox + shoulders, h);
      ctx.closePath();
      ctx.fill();
      // Hood / collar shadow.
      if (random() < 0.35) {
        ctx.fillStyle = shade("r", 120);
        ctx.beginPath();
        ctx.ellipse(ox, neckY + 10, 20 * k, 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineCap = "round";
      ctx.lineWidth = 14 * k;
      const shoulderY = neckY + 24;
      if (mode === 1) {
        // Scarf held up over the head, stretched between both hands.
        const y = top + 30 + random() * 10;
        for (const sgn of [-1, 1]) {
          ctx.strokeStyle = shade("r", 220);
          ctx.beginPath();
          ctx.moveTo(ox + sgn * (shoulders - 6), shoulderY);
          ctx.lineTo(ox + sgn * (shoulders + 2), y + 8);
          ctx.stroke();
        }
        ctx.fillStyle = shade("rb", 235);
        ctx.fillRect(ox - shoulders - 4, y - 4, (shoulders + 4) * 2, 13);
        ctx.fillStyle = shade("r", 230);
        for (let s = -shoulders; s < shoulders; s += 14) ctx.fillRect(ox + s, y - 4, 6, 13);
        for (const sgn of [-1, 1]) {
          ctx.fillStyle = shade("g", 225);
          ctx.beginPath();
          ctx.arc(ox + sgn * (shoulders + 2), y + 3, 6.5 * k, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mode === 2) {
        // Clapping: forearms up in front of the chest.
        for (const sgn of [-1, 1]) {
          ctx.strokeStyle = shade("r", 200);
          ctx.beginPath();
          ctx.moveTo(ox + sgn * (shoulders - 6), shoulderY);
          ctx.lineTo(ox + sgn * (shoulders - 2), shoulderY + 44);
          ctx.lineTo(ox + sgn * 9, shoulderY + 22);
          ctx.stroke();
        }
        ctx.fillStyle = shade("g", 230);
        ctx.beginPath();
        ctx.ellipse(ox, shoulderY + 20, 11 * k, 8 * k, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (const sgn of [-1, 1]) {
          ctx.strokeStyle = shade("r", 185);
          ctx.beginPath();
          ctx.moveTo(ox + sgn * (shoulders - 6), shoulderY);
          ctx.lineTo(ox + sgn * (shoulders + 2), h - 6);
          ctx.stroke();
        }
        if (mode === 0 && random() < 0.5) {
          // Scarf round the neck.
          ctx.fillStyle = shade("rb", 230);
          ctx.fillRect(ox - 18 * k, neckY + 4, 36 * k, 10);
          ctx.fillRect(ox + 6 * k, neckY + 8, 10 * k, 46);
        }
      }
      // Neck and head with a light from above.
      ctx.fillStyle = shade("g", 190);
      ctx.fillRect(ox - 7 * k, neckY - 12, 14 * k, 18);
      const head = ctx.createRadialGradient(hx - 4, top + 66, 2, hx, top + 74, headR * 1.2);
      head.addColorStop(0, shade("g", 255));
      head.addColorStop(1, shade("g", 170));
      ctx.fillStyle = head;
      ctx.beginPath();
      ctx.ellipse(hx, top + 74, headR * 0.86, headR, 0, 0, Math.PI * 2);
      ctx.fill();
      // Hair, cap or beanie.
      const hat = random();
      ctx.fillStyle = shade("b", 200);
      ctx.beginPath();
      if (hat < 0.22) {
        ctx.ellipse(hx, top + 62, headR * 1.0, headR * 0.62, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(hx - headR * 0.4, top + 59, headR * 1.7, 5);
      } else if (hat < 0.34) {
        ctx.fillStyle = shade("rb", 210);
        ctx.ellipse(hx, top + 64, headR * 0.98, headR * 0.82, 0, Math.PI, 0);
        ctx.fill();
      } else if (hat < 0.44) {
        // Bald or very short: skin stays visible.
      } else {
        ctx.ellipse(hx, top + 66, headR * 0.92, headR * (0.6 + random() * 0.25), 0, Math.PI, 0);
        ctx.fill();
      }
    }
  }, { srgb: false });
}

// Tens of thousands of people fill the bowl, but a camera only ever sees one side
// of it. They are grouped into sectors so everyone out of view is skipped.
const CROWD_SECTORS = 24;

function createCrowd(seats) {
  const random = rand(3);
  const palette = seats.palette;
  const c = new THREE.Color();
  const sectors = Array.from({ length: CROWD_SECTORS }, () => []);
  const middle = (GOAL_LINE_Z + FAR_LINE_Z) / 2;
  for (const s of seats) {
    const r = random();
    const team = s.team || palette.home;
    c.set(r < 0.62 ? team[Math.floor(random() * team.length)] : palette.neutral[Math.floor(random() * palette.neutral.length)]);
    c.offsetHSL(0, 0, (random() - 0.5) * 0.12);
    const shirt = c.toArray();
    const scarf = c.set(team[(Math.floor(random() * team.length) + 1) % team.length]).toArray();
    const person = { seat: s, shirt, scarf, phase: random() * Math.PI * 2, variant: Math.floor(random() * 16), scale: 0.88 + random() * 0.24 };
    const turn = Math.atan2(s.x, s.z - middle) / (Math.PI * 2) + 0.5;
    sectors[Math.min(CROWD_SECTORS - 1, Math.floor(turn * CROWD_SECTORS))].push(person);
  }
  const geometries = sectors.filter((people) => people.length).map((people) => {
    const n = people.length * 4;
    const position = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    const shirt = new Uint16Array(n * 3), scarf = new Uint16Array(n * 3), extra = new Float32Array(n * 2); // phase, foot height
    const index = new Uint32Array(people.length * 6);
    people.forEach((person, i) => {
      const { seat, scale, phase, variant } = person;
      for (let k = 0; k < 4; k++) {
        const v = i * 4 + k, across = (k % 2) - 0.5, up = k < 2 ? 1 : 0;
        position[v * 3] = seat.x + Math.cos(seat.yaw) * across * 0.64 * scale;
        position[v * 3 + 1] = seat.y + up * 1.04 * scale;
        position[v * 3 + 2] = seat.z - Math.sin(seat.yaw) * across * 0.64 * scale;
        uv[v * 2] = (across + 0.5 + variant) / 16;
        uv[v * 2 + 1] = up;
        for (let j = 0; j < 3; j++) {
          shirt[v * 3 + j] = Math.round(Math.min(1, Math.max(0, person.shirt[j])) * 65535);
          scarf[v * 3 + j] = Math.round(Math.min(1, Math.max(0, person.scarf[j])) * 65535);
        }
        extra[v * 2] = phase;
        extra[v * 2 + 1] = seat.y;
      }
      index.set([0, 2, 1, 2, 3, 1].map((k) => i * 4 + k), i * 6);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute("aShirt", new THREE.BufferAttribute(shirt, 3, true));
    geometry.setAttribute("aScarf", new THREE.BufferAttribute(scarf, 3, true));
    geometry.setAttribute("aExtra", new THREE.BufferAttribute(extra, 2));
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius += 0.5; // room to jump
    return geometry;
  });
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: crowdAtlas() },
      uTime: { value: 0 },
      uExcite: { value: 0 },
      fogColor: { value: new THREE.Color("#16233f") },
      fogNear: { value: 40 },
      fogFar: { value: 230 },
    },
    vertexShader: `
      attribute vec3 aShirt; attribute vec3 aScarf; attribute vec2 aExtra;
      uniform float uTime; uniform float uExcite;
      varying vec2 vUv; varying vec3 vShirt; varying vec3 vScarf; varying float vShade; varying float vFogDepth; varying float vSkin; varying float vFar; varying float vTop;
      void main(){
        float phase = aExtra.x;
        vUv = uv;
        vShirt = aShirt;
        vScarf = aScarf;
        vSkin = fract(phase * 3.17);
        float bob = sin(uTime * (1.6 + fract(phase) * 1.4) + phase) * 0.035 + uExcite * abs(sin(uTime * 6.0 + phase)) * 0.22;
        vec3 p = position + vec3(0.0, bob, 0.0);
        // Floodlit front rows, the back rows in the shade of the roof.
        vShade = (0.55 + 0.45 * fract(phase * 7.3)) * mix(0.62, 0.2, smoothstep(1.0, 24.0, aExtra.y));
        vTop = uv.y;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFogDepth = -mv.z;
        vFar = smoothstep(32.0, 105.0, vFogDepth);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uAtlas; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform float uTime; uniform float uExcite;
      varying vec2 vUv; varying vec3 vShirt; varying vec3 vScarf; varying float vShade; varying float vFogDepth; varying float vSkin; varying float vFar; varying float vTop;
      void main(){
        vec4 m = texture2D(uAtlas, vUv);
        float scarf = min(m.r, m.b);
        float cloth = max(m.r - scarf, 0.0);
        float dark = max(m.b - scarf, 0.0);
        float a = max(max(m.r, m.g), m.b);
        // Far away the silhouettes fill out so the stand reads as a packed
        // crowd instead of flickering dots.
        if (a < mix(0.4, 0.2, vFar)) discard;
        vec3 skin = mix(vec3(0.93, 0.72, 0.56), vec3(0.36, 0.23, 0.15), vSkin);
        vec3 hair = mix(vec3(0.07, 0.05, 0.04), vec3(0.3, 0.22, 0.14), step(0.8, fract(vSkin * 5.3)));
        vec3 col = vShirt * cloth + vScarf * scarf + skin * m.g + hair * dark;
        col /= max(a, 0.2);
        col *= a;
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, mix(vec3(luma), vShirt * 0.75, 0.5), 0.12 + vFar * 0.3);
        // Whites are the first thing to jump out of a dark stand.
        col *= mix(1.0, 0.5, smoothstep(0.45, 0.9, luma));
        // Roof lamps catch heads and shoulders; laps and rows sink into shade.
        col *= vShade * mix(0.18, 1.25, smoothstep(0.1, 0.78, vTop)) * vec3(0.9, 0.96, 1.14);
        // Phone and camera flashes around the bowl, more of them on a goal.
        float tick = floor(uTime * 7.0);
        float spark = fract(sin(vSkin * 917.3 + tick * 13.17 + vShade * 71.1) * 43758.5453);
        float flash = step(0.9992 - uExcite * 0.004, spark) * step(0.66, vUv.y) * step(vUv.y, 0.74);
        col += vec3(1.5, 1.6, 1.9) * flash;
        float f = smoothstep(fogNear, fogFar, vFogDepth);
        gl_FragColor = vec4(mix(col, fogColor, f), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const crowd = new THREE.Group();
  crowd.name = "stadium-crowd";
  crowd.userData.uniforms = material.uniforms;
  for (const geometry of geometries) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "stadium-crowd-sector";
    crowd.add(mesh);
  }
  return crowd;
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

// A straight stand along an edge. `frame` maps (u along, d depth, h height) -> world.
function buildStand(opts, seats, group, materials) {
  const { length, tiers, place, yaw, team } = opts;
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
      if (i % 2 === 0) arr[i] *= length / 4.4;
      else arr[i] *= rows;
    });
    seatPlane.rotation.x = -Math.PI / 2 + slope;
    seatPlane.position.set(0, tier.h0 + tier.rise / 2 + 0.25, -(tier.d0 + tier.depth / 2));
    const seatHolder = new THREE.Group();
    seatHolder.add(seatPlane);
    place(seatHolder);
    // Crowd positions.
    const random = rand(Math.floor(length * 13 + tier.h0 * 7));
    const fill = tier.fill ?? 0.95;
    const local = new THREE.Vector3();
    for (let r = 0; r < rows; r++) {
      const count = Math.floor(length / 0.52);
      for (let i = 0; i < count; i++) {
        if (random() > fill) continue;
        local.set(-length / 2 + (i + 0.5 + (random() - 0.5) * 0.2) * (length / count), tier.h0 + r * rise + 0.02, -(tier.d0 + (r + 0.55) * rowDepth));
        holder.updateWorldMatrix(true, false);
        const world = local.clone().applyMatrix4(holder.matrixWorld);
        seats.push({ x: world.x, y: world.y, z: world.z, yaw, team });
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
    const first = "点球之夜  PENALTY NIGHT";
    const second = "守门挑战  GK";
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

function createStands(group) {
  const materials = {
    concrete: new THREE.MeshLambertMaterial({ color: "#070a12" }),
    seats: new THREE.MeshLambertMaterial({ map: seatTexture(["#0f1d4a", "#0c183e", "#0f1d4a", "#132458"]) }),
    roof: new THREE.MeshLambertMaterial({ color: "#06080f", side: THREE.DoubleSide }),
    truss: new THREE.MeshStandardMaterial({ color: "#c9ced8", roughness: 0.45, metalness: 0.6 }),
    facade: new THREE.MeshLambertMaterial({ color: "#05070d" }),
  };
  materials.seats.map.repeat.set(1, 1);
  const seats = [];
  seats.palette = {
    home: ["#1d3f9a", "#2a56c8", "#1a2f6e", "#1d3f9a", "#f2f2f2"],
    away: ["#c8202b", "#e2333c", "#8f1219", "#c8202b", "#f2f2f2"],
    neutral: ["#2b2f36", "#3b4250", "#4b5563", "#c9a227", "#1f6f50", "#6b7280", "#5a3b2e", "#1d2a44"],
  };
  const tiersMain = [
    { d0: 0, depth: 14, h0: 0.9, rise: 9.2, rows: 18 },
    { d0: 17, depth: 13, h0: 13.2, rise: 9.4, rows: 15, fill: 0.9 },
  ];
  // Behind the near goal (seen in the shooter's view): faces -Z.
  const north = new THREE.Group();
  north.position.set(0, 0, 17.5);
  north.rotation.y = Math.PI;
  group.add(north);
  buildStand({ length: 86, tiers: tiersMain, yaw: Math.PI, team: seats.palette.home, place: (g) => north.add(g) }, seats, group, materials);
  // Far end (seen in the keeper's view): faces +Z.
  const south = new THREE.Group();
  south.position.set(0, 0, FAR_LINE_Z - 9);
  group.add(south);
  buildStand({ length: 86, tiers: tiersMain, yaw: 0, team: seats.palette.away, place: (g) => south.add(g) }, seats, group, materials);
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
        { d0: 0, depth: 13, h0: 0.9, rise: 8.6, rows: 16 },
        { d0: 17, depth: 12, h0: 12.6, rise: 9, rows: 14, fill: 0.9 },
      ],
      yaw: -side * Math.PI / 2,
      team: side < 0 ? seats.palette.home : seats.palette.away,
      place: (h) => g.add(h),
    }, seats, group, materials);
  }
  // Curved corner stands close the bowl: fans of short straight sections
  // turning from each end stand into the side stand, with crowd all the way.
  const cornerTiers = [
    { d0: 0, depth: 13.5, h0: 0.9, rise: 8.9, rows: 17 },
    { d0: 16.5, depth: 12.5, h0: 12.8, rise: 9.2, rows: 14, fill: 0.9 },
  ];
  const fanFront = 0.5;
  const SEGMENTS = 12;
  const corners = [];
  for (const sx of [-1, 1]) {
    for (const [sz, zFront, team] of [[1, NEAR_FRONT, seats.palette.home], [-1, FAR_FRONT, seats.palette.away]]) {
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
            team: sx > 0 === sz > 0 ? seats.palette.away : team,
            place: (h) => g.add(h),
          }, seats, group, materials);
        }
      }
      corners.push({ sx, sz, zFront });
    }
  }
  group.add(createRibbon(NEAR_FRONT, FAR_FRONT));
  group.updateMatrixWorld(true);
  // Rebuild crowd positions now that every holder has its final transform.
  const crowd = createCrowd(seats);
  group.add(crowd);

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

// Four pages of six panels. Every brand here is invented for the game.
const BOARD_PAGES = [
  [
    ["#06122e", "#33c7ff", "NOVA·SPORT", "wave", "#ffffff"],
    ["#101010", "#ffd53d", "点球之夜  PENALTY NIGHT", "bars", "#ffffff"],
    ["#c8202b", "#ffffff", "极光能量饮  AURORA", "sun", "#ffe2a8"],
    ["#0d3b2a", "#c9f03b", "SAVE · READ · REACT", "chev", "#ffffff"],
    ["#1b1240", "#b38cff", "星河银行  GALAXY BANK", "ring", "#ffffff"],
    ["#f2f2f2", "#d4142a", "FLEETRUN", "swoosh", "#1a1a1a"],
  ],
  [
    ["#0a0a0a", "#6ff7d4", "守门挑战  GK CHALLENGE", "glove", "#ffffff"],
    ["#ff7a1a", "#ffffff", "橙子出行  ORANGO", "dot", "#3a1600"],
    ["#002e6d", "#ffffff", "HELIX MOBILE  5G", "wave", "#7fd6ff"],
    ["#ffd53d", "#121212", "金麦啤酒  GOLDEN WHEAT", "bars", "#7a4a00"],
    ["#1d1d1d", "#ff4f8b", "PULSE  耳机", "ring", "#ffffff"],
    ["#14532d", "#ffffff", "绿野保险  GREENFIELD", "chev", "#b7f7c9"],
  ],
  [
    ["#3b0d0d", "#ffcc66", "主场 HOME  ·  客场 AWAY", "bars", "#ffffff"],
    ["#0e1a33", "#ffffff", "VERTEX TYRES", "chev", "#33c7ff"],
    ["#ececec", "#0b4fd6", "蓝湾航空  BLUEBAY AIR", "swoosh", "#0b1a33"],
    ["#101820", "#28e0b8", "KINETIC  智能手表", "dot", "#ffffff"],
    ["#c8202b", "#ffd53d", "火焰炸鸡  BLAZE", "sun", "#ffffff"],
    ["#06122e", "#ffffff", "FAIR PLAY  公平竞赛", "ring", "#33c7ff"],
  ],
  [
    ["#000000", "#ffffff", "GOAL?  进还是扑", "bars", "#6ff7d4"],
    ["#2a0d4a", "#ffd53d", "梦幻游戏  DREAMPLAY", "ring", "#ffffff"],
    ["#0b3d91", "#ffffff", "OCEANIC WATER", "wave", "#9be7ff"],
    ["#1a1a1a", "#c9f03b", "极速物流  SWIFT", "chev", "#ffffff"],
    ["#e9e4d8", "#7a1020", "老城咖啡  OLD TOWN", "dot", "#3a2a1a"],
    ["#0d2b1d", "#ffffff", "RESPECT  尊重", "glove", "#c9f03b"],
  ],
];

function boardTexture() {
  const pageH = 128;
  return canvasTex(2048, pageH * BOARD_PAGES.length, (ctx, w) => {
    BOARD_PAGES.forEach((page, p) => {
      const y0 = p * pageH;
      const segW = w / page.length;
      page.forEach(([bg, fg, text, mark, accent], i) => {
        const x0 = i * segW;
        const grd = ctx.createLinearGradient(x0, y0, x0 + segW, y0 + pageH);
        grd.addColorStop(0, bg);
        grd.addColorStop(1, shadeHex(bg, 0.1));
        ctx.fillStyle = grd;
        ctx.fillRect(x0, y0, segW, pageH);
        // Brand mark.
        const mx = x0 + 48;
        const my = y0 + pageH / 2;
        ctx.fillStyle = accent;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 7;
        ctx.beginPath();
        if (mark === "wave") {
          ctx.moveTo(mx - 26, my + 6);
          ctx.bezierCurveTo(mx - 12, my - 22, mx + 2, my + 26, mx + 26, my - 8);
          ctx.stroke();
        } else if (mark === "bars") {
          for (let b = 0; b < 4; b++) ctx.fillRect(mx - 24 + b * 13, my + 18 - b * 10, 9, b * 10 + 8);
        } else if (mark === "sun") {
          ctx.arc(mx, my, 16, 0, Math.PI * 2);
          ctx.fill();
        } else if (mark === "chev") {
          ctx.moveTo(mx - 24, my - 18);
          ctx.lineTo(mx, my + 2);
          ctx.lineTo(mx + 24, my - 18);
          ctx.moveTo(mx - 24, my);
          ctx.lineTo(mx, my + 20);
          ctx.lineTo(mx + 24, my);
          ctx.stroke();
        } else if (mark === "ring") {
          ctx.arc(mx, my, 20, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(mx + 8, my - 8, 6, 0, Math.PI * 2);
          ctx.fill();
        } else if (mark === "swoosh") {
          ctx.moveTo(mx - 28, my + 10);
          ctx.quadraticCurveTo(mx + 4, my + 22, mx + 30, my - 20);
          ctx.quadraticCurveTo(mx + 2, my + 6, mx - 28, my + 10);
          ctx.fill();
        } else if (mark === "glove") {
          ctx.fillRect(mx - 16, my - 4, 32, 26);
          for (let f = 0; f < 4; f++) ctx.fillRect(mx - 16 + f * 8.5, my - 24, 6.5, 22);
        } else {
          ctx.arc(mx, my, 11, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = fg;
        ctx.font = "900 50px 'Arial Black', 'PingFang SC', 'Microsoft YaHei', sans-serif";
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        const maxW = segW - 110;
        const textW = ctx.measureText(text).width;
        ctx.save();
        ctx.translate(x0 + 92, my + 2);
        ctx.scale(Math.min(1, maxW / textW), 1);
        ctx.fillText(text, 0, 0);
        ctx.restore();
      });
    });
    // LED pixel grid.
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, pageH * BOARD_PAGES.length);
    for (let y = 0; y < pageH * BOARD_PAGES.length; y += 4) ctx.fillRect(0, y, w, 1);
  }, { repeat: true });
}

function shadeHex(hex, amount) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amount);
  return "#" + c.getHexString();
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
    const geo = new THREE.BoxGeometry(length, 0.92, 0.16);
    const t = tex.clone();
    t.needsUpdate = true;
    // One 6-panel page spans ~ 6 x 8.5 m of board.
    t.repeat.set(length / 51, 1 / pages);
    const m = mat.clone();
    m.emissiveMap = t;
    const mesh = new THREE.Mesh(geo, [backMat, backMat, backMat, backMat, m, backMat]);
    mesh.position.set(x, 0.46, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    t.userData = { phase: random() * 40, shift: Math.floor(random() * 6) / 6, material: m };
    t.offset.x = t.userData.shift;
    boards.push(t);
  }
  board(0, GOAL_LINE_Z + 7.4, 44, Math.PI);
  board(-30, GOAL_LINE_Z + 6.4, 16, Math.PI - 0.25);
  board(30, GOAL_LINE_Z + 6.4, 16, Math.PI + 0.25);
  board(0, FAR_LINE_Z - 4.5, 60, 0);
  for (const s of [-1, 1]) {
    // The long sides run as separate boards so their pages flip out of step.
    for (let k = 0; k < 4; k++) board(s * 37.5, GOAL_LINE_Z - 13.5 - k * 27, 26.6, -s * Math.PI / 2);
  }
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
  const { crowd } = createStands(group);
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
  let excite = 0;
  return {
    group,
    pitch,
    crowd,
    keyLight: key,
    update(dt) {
      time += dt;
      excite = Math.max(0, excite - dt * 0.45);
      crowd.userData.uniforms.uTime.value = time;
      crowd.userData.uniforms.uExcite.value = Math.min(1, excite);
      updateBoards(boards, time, Math.min(1, excite));
      if (ribbon) ribbon.userData.scroll.offset.x = (time * 0.05) % 1;
    },
    setShadowSize(size) {
      for (const light of [key, far]) {
        if (!light.castShadow || light.shadow.mapSize.x === size) continue;
        light.shadow.mapSize.set(size, size);
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
    },
    cheer(amount = 1) {
      excite = Math.max(excite, amount);
    },
    dispose() {
      group.traverse((n) => {
        n.geometry?.dispose();
        const mats = Array.isArray(n.material) ? n.material : n.material ? [n.material] : [];
        mats.forEach((m) => {
          m.map?.dispose();
          m.emissiveMap?.dispose();
          m.normalMap?.dispose();
          m.uniforms?.uAtlas?.value?.dispose?.();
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
