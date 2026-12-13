import * as THREE from "three";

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
    ctx.fillStyle = "#3f7a2c";
    ctx.fillRect(0, 0, w, h);
    // Thousands of short blades in varied greens.
    for (let i = 0; i < 26000; i++) {
      const x = random() * w;
      const y = random() * h;
      const l = 2 + random() * 6;
      const g = 95 + random() * 85;
      const r = 40 + random() * 40;
      ctx.strokeStyle = `rgba(${r | 0},${g | 0},${(25 + random() * 30) | 0},${0.35 + random() * 0.45})`;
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
  // Mowing stripes: bands across the pitch plus a faint diagonal cross-cut.
  float band = mod(floor((uGoalZ - p.y) / 5.25), 2.0);
  float cross = mod(floor((p.x + 34.0) / 6.8), 2.0);
  float stripe = mix(0.86, 1.1, band) * mix(0.975, 1.025, cross);
  float n = pitchNoise(p * 0.35) * 0.6 + pitchNoise(p * 1.7) * 0.4;
  vec3 grass = diffuseColor.rgb * stripe * (0.9 + 0.2 * n);
  grass *= mix(0.82, 1.0, inside);
  // Wear in the goalmouth and around the spot.
  float mouth = exp(-pow(p.x / 2.6, 2.0) - pow((p.y - (uGoalZ - 1.4)) / 1.6, 2.0));
  float spotWear = exp(-pow(p.x / 0.9, 2.0) - pow((p.y - (uGoalZ - 11.0)) / 1.1, 2.0));
  float wear = clamp((mouth * 0.75 + spotWear * 0.65) * (0.55 + 0.9 * pitchNoise(p * 2.3)), 0.0, 1.0);
  grass = mix(grass, vec3(0.32, 0.27, 0.17) * (0.8 + 0.4 * n), wear * 0.55);
  float lines = pitchLines(p);
  diffuseColor.rgb = mix(grass, vec3(0.93, 0.95, 0.92), lines * 0.92);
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
  // 8 figure variants; R = shirt mask, G = skin mask, B = hair/dark mask.
  return canvasTex(1024, 256, (ctx, w, h) => {
    const random = rand(11);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      const ox = i * 128;
      const lean = (random() - 0.5) * 10;
      const shoulders = 38 + random() * 14;
      const headR = 17 + random() * 4;
      // torso / shirt
      ctx.fillStyle = "rgb(255,0,0)";
      ctx.beginPath();
      ctx.moveTo(ox + 64 - shoulders, h);
      ctx.lineTo(ox + 64 - shoulders + 4, 120 + lean * 0.3);
      ctx.quadraticCurveTo(ox + 64, 96, ox + 64 + shoulders - 4, 120 - lean * 0.3);
      ctx.lineTo(ox + 64 + shoulders, h);
      ctx.closePath();
      ctx.fill();
      // arms (some raised)
      const raised = random() < 0.14;
      ctx.lineCap = "round";
      ctx.lineWidth = 15;
      for (const s of [-1, 1]) {
        ctx.strokeStyle = "rgb(255,0,0)";
        ctx.beginPath();
        ctx.moveTo(ox + 64 + s * (shoulders - 8), 132);
        if (raised && (s > 0 || random() < 0.5)) ctx.lineTo(ox + 64 + s * (shoulders + 6), 50 + random() * 20);
        else ctx.lineTo(ox + 64 + s * (shoulders + 4), 220);
        ctx.stroke();
        if (raised) {
          ctx.fillStyle = "rgb(0,255,0)";
          ctx.beginPath();
          ctx.arc(ox + 64 + s * (shoulders + 6), 48 + random() * 18, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // neck + head
      ctx.fillStyle = "rgb(0,255,0)";
      ctx.fillRect(ox + 64 - 7, 88, 14, 20);
      ctx.beginPath();
      ctx.ellipse(ox + 64 + lean * 0.2, 74, headR * 0.9, headR, 0, 0, Math.PI * 2);
      ctx.fill();
      // hair / cap
      ctx.fillStyle = "rgb(0,0,255)";
      ctx.beginPath();
      if (random() < 0.3) {
        ctx.ellipse(ox + 64 + lean * 0.2, 62, headR * 1.05, headR * 0.6, 0, Math.PI, 0);
        ctx.fillRect(ox + 64 - headR, 60, headR * 2.4, 5);
      } else {
        ctx.ellipse(ox + 64 + lean * 0.2, 64, headR * 0.95, headR * 0.7, 0, Math.PI, 0);
      }
      ctx.fill();
    }
  }, { srgb: false });
}

function createCrowd(seats) {
  const count = seats.length;
  const base = new THREE.PlaneGeometry(1, 1, 1, 1);
  base.translate(0, 0.5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute("position", base.getAttribute("position"));
  geometry.setAttribute("uv", base.getAttribute("uv"));
  const offsets = new Float32Array(count * 3);
  const shirts = new Float32Array(count * 3);
  const extra = new Float32Array(count * 4); // yaw, phase, variant, scale
  const random = rand(3);
  const palette = seats.palette;
  const c = new THREE.Color();
  seats.forEach((s, i) => {
    offsets[i * 3] = s.x;
    offsets[i * 3 + 1] = s.y;
    offsets[i * 3 + 2] = s.z;
    const r = random();
    const team = s.team || palette.home;
    c.set(r < 0.62 ? team[Math.floor(random() * team.length)] : palette.neutral[Math.floor(random() * palette.neutral.length)]);
    c.offsetHSL(0, 0, (random() - 0.5) * 0.12);
    shirts[i * 3] = c.r;
    shirts[i * 3 + 1] = c.g;
    shirts[i * 3 + 2] = c.b;
    extra[i * 4] = s.yaw;
    extra[i * 4 + 1] = random() * Math.PI * 2;
    extra[i * 4 + 2] = Math.floor(random() * 8);
    extra[i * 4 + 3] = 0.88 + random() * 0.24;
  });
  geometry.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offsets, 3));
  geometry.setAttribute("aShirt", new THREE.InstancedBufferAttribute(shirts, 3));
  geometry.setAttribute("aExtra", new THREE.InstancedBufferAttribute(extra, 4));
  geometry.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: crowdAtlas() },
      uTime: { value: 0 },
      uExcite: { value: 0 },
      fogColor: { value: new THREE.Color("#0b1424") },
      fogNear: { value: 70 },
      fogFar: { value: 260 },
    },
    vertexShader: `
      attribute vec3 aOffset; attribute vec3 aShirt; attribute vec4 aExtra;
      uniform float uTime; uniform float uExcite;
      varying vec2 vUv; varying vec3 vShirt; varying float vShade; varying float vFogDepth; varying float vSkin;
      void main(){
        float yaw = aExtra.x; float phase = aExtra.y; float variant = aExtra.z; float s = aExtra.w;
        vUv = vec2((uv.x + variant) / 8.0, uv.y);
        vShirt = aShirt;
        vSkin = fract(phase * 3.17);
        float bob = sin(uTime * (1.6 + fract(phase) * 1.4) + phase) * 0.035 + uExcite * abs(sin(uTime * 6.0 + phase)) * 0.22;
        vec3 right = vec3(cos(yaw), 0.0, -sin(yaw));
        vec3 p = aOffset + right * (position.x * 0.62 * s) + vec3(0.0, position.y * 1.02 * s + bob, 0.0);
        vShade = 0.72 + 0.28 * fract(phase * 7.3);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uAtlas; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform float uTime; uniform float uExcite;
      #define uTimeF uTime
      #define uExciteF uExcite
      varying vec2 vUv; varying vec3 vShirt; varying float vShade; varying float vFogDepth; varying float vSkin;
      void main(){
        vec4 m = texture2D(uAtlas, vUv);
        float a = max(max(m.r, m.g), m.b);
        if (a < 0.45) discard;
        vec3 skin = mix(vec3(0.95, 0.74, 0.58), vec3(0.42, 0.27, 0.18), vSkin);
        vec3 hair = vec3(0.08, 0.06, 0.05);
        vec3 col = (vShirt * m.r + skin * m.g + hair * m.b) / max(a, 0.001);
        // Lit from the roof floodlights: brighter toward the top of the figure.
        col *= vShade * (0.55 + 0.45 * vUv.y);
        // Phone and camera flashes around the bowl, more of them on a goal.
        float tick = floor(uTimeF * 7.0);
        float spark = fract(sin(vSkin * 917.3 + tick * 13.17 + vShade * 71.1) * 43758.5453);
        float flash = step(0.9985 - uExciteF * 0.004, spark) * step(0.62, vUv.y);
        col += vec3(1.4, 1.42, 1.5) * flash;
        float f = smoothstep(fogNear, fogFar, vFogDepth);
        gl_FragColor = vec4(mix(col, fogColor, f), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "stadium-crowd";
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------------------
// Stands

function seatTexture(colors) {
  return canvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = "#1b2230";
    ctx.fillRect(0, 0, w, h);
    const seatW = w / 8;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(i * seatW + 3, 10, seatW - 6, h * 0.55);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(i * seatW + 3, 10 + h * 0.45, seatW - 6, h * 0.12);
    }
    ctx.fillStyle = "#3a4252";
    ctx.fillRect(0, h - 10, w, 10);
  }, { repeat: true });
}

// A straight stand along an edge. `frame` maps (u along, d depth, h height) -> world.
function buildStand(opts, seats, group, materials) {
  const { length, tiers, place, yaw, team } = opts;
  for (const tier of tiers) {
    const rows = tier.rows;
    const rowDepth = tier.depth / rows;
    const rise = tier.rise / rows;
    // Stepped deck as a single extruded profile.
    const shape = new THREE.Shape();
    shape.moveTo(tier.d0, tier.h0 - 0.6);
    for (let r = 0; r < rows; r++) {
      shape.lineTo(tier.d0 + r * rowDepth, tier.h0 + r * rise);
      shape.lineTo(tier.d0 + (r + 1) * rowDepth, tier.h0 + r * rise);
    }
    shape.lineTo(tier.d0 + tier.depth, tier.h0 + tier.rise + 1.2);
    shape.lineTo(tier.d0 + tier.depth + 0.6, tier.h0 + tier.rise + 1.2);
    shape.lineTo(tier.d0 + tier.depth + 0.6, Math.min(0, tier.h0 - 0.6));
    shape.lineTo(tier.d0 + tier.depth * 0.55, Math.min(0, tier.h0 - 0.6));
    shape.lineTo(tier.d0, tier.h0 - 0.6);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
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
    const fill = tier.fill ?? 0.86;
    const local = new THREE.Vector3();
    for (let r = 0; r < rows; r++) {
      const count = Math.floor(length / 0.56);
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

function createStands(group) {
  const materials = {
    concrete: new THREE.MeshStandardMaterial({ color: "#2a303b", roughness: 0.92 }),
    seats: new THREE.MeshStandardMaterial({ map: seatTexture(["#22409a", "#1d3780", "#22409a", "#2a4bb0"]), roughness: 0.75 }),
    roof: new THREE.MeshStandardMaterial({ color: "#151a24", roughness: 0.8, metalness: 0.2, side: THREE.DoubleSide }),
    truss: new THREE.MeshStandardMaterial({ color: "#c9ced8", roughness: 0.45, metalness: 0.6 }),
    facade: new THREE.MeshStandardMaterial({ color: "#10141c", roughness: 0.85 }),
  };
  materials.seats.map.repeat.set(1, 1);
  const seats = [];
  seats.palette = {
    home: ["#1d3f9a", "#2a56c8", "#ffffff", "#1a2f6e"],
    away: ["#c8202b", "#e2333c", "#ffffff", "#8f1219"],
    neutral: ["#2b2f36", "#d9d9d9", "#4b5563", "#f0c419", "#1f6f50", "#6b7280"],
  };
  const tiersMain = [
    { d0: 0, depth: 14, h0: 0.9, rise: 9.2, rows: 18 },
    { d0: 17, depth: 13, h0: 13.2, rise: 9.4, rows: 15, fill: 0.8 },
  ];
  // Behind the near goal (seen in the shooter's view): faces -Z.
  const north = new THREE.Group();
  north.position.set(0, 0, 17.5);
  north.rotation.y = Math.PI;
  group.add(north);
  buildStand({ length: 96, tiers: tiersMain, yaw: Math.PI, team: seats.palette.home, place: (g) => north.add(g) }, seats, group, materials);
  // Far end (seen in the keeper's view): faces +Z.
  const south = new THREE.Group();
  south.position.set(0, 0, FAR_LINE_Z - 9);
  group.add(south);
  buildStand({ length: 96, tiers: tiersMain, yaw: 0, team: seats.palette.away, place: (g) => south.add(g) }, seats, group, materials);
  // Sides.
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(side * 43, 0, (GOAL_LINE_Z + 13 + FAR_LINE_Z - 9) / 2);
    g.rotation.y = -side * Math.PI / 2;
    group.add(g);
    buildStand({
      length: 132,
      tiers: [
        { d0: 0, depth: 13, h0: 0.9, rise: 8.6, rows: 16 },
        { d0: 16, depth: 12, h0: 12.4, rise: 9, rows: 14, fill: 0.78 },
      ],
      yaw: -side * Math.PI / 2,
      team: side < 0 ? seats.palette.home : seats.palette.away,
      place: (h) => g.add(h),
    }, seats, group, materials);
  }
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

function boardTexture() {
  const tex = canvasTex(2048, 64, (ctx, w, h) => {
    const segments = [
      ["#0a1a3c", "#6ff7d4", "守门挑战  ·  GK CHALLENGE"],
      ["#111111", "#ffd53d", "PENALTY NIGHT  点球之夜"],
      ["#c8202b", "#ffffff", "主场  HOME  ·  客场  AWAY"],
      ["#14361f", "#c9f03b", "SAVE  ·  READ  ·  REACT"],
    ];
    const segW = w / segments.length;
    segments.forEach(([bg, fg, text], i) => {
      const grd = ctx.createLinearGradient(i * segW, 0, (i + 1) * segW, 0);
      grd.addColorStop(0, bg);
      grd.addColorStop(1, shadeHex(bg, 0.12));
      ctx.fillStyle = grd;
      ctx.fillRect(i * segW, 0, segW, h);
      ctx.fillStyle = fg;
      ctx.font = "900 34px 'Arial Black', 'PingFang SC', sans-serif";
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(text, i * segW + segW / 2, h / 2 + 1);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      for (let x = i * segW; x < (i + 1) * segW; x += 4) ctx.fillRect(x, 0, 1, h);
    });
  }, { repeat: true });
  return tex;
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
    emissiveIntensity: 1.05,
    roughness: 0.4,
  });
  const backMat = new THREE.MeshStandardMaterial({ color: "#0c0f15", roughness: 0.7 });
  const boards = [];
  function board(x, z, length, rotY, repeat) {
    const geo = new THREE.BoxGeometry(length, 0.92, 0.16);
    const t = tex.clone();
    t.needsUpdate = true;
    t.repeat.set(repeat, 1);
    const m = mat.clone();
    m.emissiveMap = t;
    const mesh = new THREE.Mesh(geo, [backMat, backMat, backMat, backMat, m, backMat]);
    mesh.position.set(x, 0.46, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    boards.push(t);
  }
  board(0, GOAL_LINE_Z + 7.4, 44, Math.PI, 2.2);
  board(-30, GOAL_LINE_Z + 6.4, 16, Math.PI - 0.25, 0.8);
  board(30, GOAL_LINE_Z + 6.4, 16, Math.PI + 0.25, 0.8);
  board(0, FAR_LINE_Z - 4.5, 60, 0, 3);
  for (const s of [-1, 1]) board(s * 37.5, (GOAL_LINE_Z + FAR_LINE_Z) / 2, 108, -s * Math.PI / 2, 5.4);
  return boards;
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
        vec3 zenith = vec3(0.012, 0.022, 0.06);
        vec3 horizon = vec3(0.07, 0.1, 0.18);
        vec3 glow = vec3(0.26, 0.29, 0.4);
        vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.55, y));
        // Floodlight haze hanging over the bowl.
        col += glow * exp(-y * 4.5) * 0.55;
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

export function createStadium(renderer, scene) {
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
  const boards = createBoards(group);
  const sky = createSky();
  group.add(sky);

  // Lighting rig: one shadow-casting key from the roof plus cool/warm fills.
  const key = new THREE.DirectionalLight("#fff4e2", 2.6);
  key.position.set(-18, 34, 22);
  key.target.position.set(0, 0, -1.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -13;
  key.shadow.camera.right = 13;
  key.shadow.camera.top = 15;
  key.shadow.camera.bottom = -15;
  key.shadow.camera.near = 10;
  key.shadow.camera.far = 90;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 3;
  const counter = new THREE.DirectionalLight("#d8e6ff", 1.15);
  counter.position.set(24, 30, -32);
  counter.target.position.set(0, 0, -2);
  // Floodlit pitches throw several faint shadows; a second, softer one sells it.
  counter.castShadow = true;
  counter.shadow.mapSize.set(1024, 1024);
  counter.shadow.camera.left = -13;
  counter.shadow.camera.right = 13;
  counter.shadow.camera.top = 15;
  counter.shadow.camera.bottom = -15;
  counter.shadow.camera.near = 10;
  counter.shadow.camera.far = 95;
  counter.shadow.bias = -0.0005;
  counter.shadow.normalBias = 0.03;
  counter.shadow.intensity = 0.55;
  const rim = new THREE.DirectionalLight("#ffe7cc", 0.7);
  rim.position.set(6, 22, 40);
  rim.target.position.set(0, 1, 0);
  const hemi = new THREE.HemisphereLight("#9fb4e6", "#21301c", 0.55);
  group.add(key, key.target, counter, counter.target, rim, rim.target, hemi);

  let envTarget = null;
  try {
    envTarget = createEnvironmentMap(renderer);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.75;
  } catch {
    envTarget = null;
  }
  scene.fog = new THREE.Fog("#0b1424", 95, 300);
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
      crowd.material.uniforms.uTime.value = time;
      crowd.material.uniforms.uExcite.value = Math.min(1, excite);
      for (const t of boards) t.offset.x = (t.offset.x + dt * 0.035) % 1;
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
