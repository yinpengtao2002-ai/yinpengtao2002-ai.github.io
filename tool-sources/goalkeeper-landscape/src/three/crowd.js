import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The people in the stands. Behind the goal the player shoots at they are small
// vinyl figures like the men on the pitch: big heads, hair, scarves, arms that
// clap and go up. They sit, get up when somebody runs up, follow the ball with
// their heads and take a goal the way their colours ask for. Everywhere else, and
// on slow graphics, the same figures are photographed once into an atlas and
// stand in the bowl as flat cards.

// Scene units are metres. A fan stands FAN_TALL high with his feet at 0 and faces +Z.
export const FAN_TALL = 1.4;
export const SEAT_PITCH = 0.69;

const HEAD = [0, 1.17, 0.01];
const HEAD_R = [0.235, 0.226, 0.222];
const SHOULDER = [0.185, 0.87, 0];
const ARM = 0.36;
// What a vertex belongs to, for moving it and for colouring it.
const PART = { body: 0, head: 1, armL: 2, armR: 3, scarf: 4 };
const REGION = { skin: 0, shirt: 1, legs: 2, hair: 3, trim: 4, face: 5 };
export const FAN_HAIR = ["crop", "bob", "spikes", "bun", "curls", "cap", "beanie"];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function tag(geometry, part, region) {
  const n = geometry.attributes.position.count;
  const ids = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) ids.set([part, region], i * 2);
  geometry.setAttribute("aIds", new THREE.BufferAttribute(ids, 2));
  geometry.deleteAttribute("uv");
  return geometry;
}

// A ball pushed in and out along each direction: heads and heads of hair.
function blob(wide, high, radius, centre = HEAD) {
  const g = new THREE.SphereGeometry(1, wide, high);
  const p = g.attributes.position;
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const r = radius(d);
    p.setXYZ(i, centre[0] + d.x * HEAD_R[0] * r, centre[1] + d.y * HEAD_R[1] * r, centre[2] + d.z * HEAD_R[2] * r);
  }
  g.computeVertexNormals();
  return g;
}

// Hair stands out of the head above a line that runs from the brow to the nape.
function hairShell(wide, high, { thick, brow = 0.34, nape = -0.45, bumps = 0 }) {
  return blob(wide, high, (d) => {
    const line = brow + (nape - brow) * smooth(0.55, -0.45, d.z);
    const on = smooth(line - 0.1, line + 0.12, d.y);
    const bump = bumps * Math.sin(d.x * 9 + 1) * Math.sin(d.y * 9) * Math.sin(d.z * 9 + 2);
    return 0.86 + on * (thick - 0.86 + bump);
  });
}

function hairGeometry(style, fine) {
  const w = fine ? 16 : 10, h = fine ? 11 : 7;
  const parts = [];
  const add = (g, region = REGION.hair) => parts.push(tag(g, PART.head, region));
  const top = (y) => HEAD[1] + HEAD_R[1] * y;
  if (style === "crop") add(hairShell(w, h, { thick: 1.1, brow: 0.4, nape: -0.2 }));
  if (style === "bob") add(hairShell(w, h, { thick: 1.2, brow: 0.42, nape: -1.3 }));
  if (style === "curls") add(hairShell(w, h, { thick: 1.3, brow: 0.3, nape: -0.35, bumps: 0.28 }));
  if (style === "bun") {
    add(hairShell(w, h, { thick: 1.09, brow: 0.38, nape: -0.35 }));
    add(new THREE.SphereGeometry(0.09, fine ? 9 : 7, fine ? 7 : 5).translate(0, top(1.28), -0.05));
  }
  if (style === "spikes") {
    add(hairShell(w, h, { thick: 1.1, brow: 0.36, nape: -0.3 }));
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.5;
      const cone = new THREE.ConeGeometry(0.075, 0.19, fine ? 6 : 4, 1, true).translate(0, 0.28, 0);
      cone.rotateX(i % 2 ? -0.45 : 0.18).rotateZ(-a).translate(...HEAD);
      add(cone);
    }
  }
  if (style === "cap") {
    add(hairShell(w, h, { thick: 1.1, brow: 0.26, nape: 0.1 }), REGION.trim);
    const brim = new THREE.CylinderGeometry(0.19, 0.19, 0.025, fine ? 12 : 8, 1, false, -Math.PI / 2, Math.PI);
    add(brim.scale(1, 1, 0.95).rotateX(0.1).translate(0, top(0.42), 0.13), REGION.trim);
  }
  if (style === "beanie") {
    add(hairShell(w, h, { thick: 1.15, brow: 0.22, nape: 0 }), REGION.trim);
    add(new THREE.SphereGeometry(0.065, fine ? 8 : 6, 5).translate(0, top(1.3), 0), REGION.trim);
  }
  return parts;
}

/** One fan as a single geometry; `fine` for the rows nearest the goal. */
export function createFanGeometry(style, fine = true) {
  const radial = fine ? 10 : 7;
  const parts = [];
  const profile = [[0.1, 0], [0.13, 0.3], [0.17, 0.42], [0.2, 0.58], [0.205, 0.74], [0.175, 0.87], [0.09, 0.96]];
  const torso = new THREE.LatheGeometry(profile.slice(2).map((p) => new THREE.Vector2(...p)), radial).scale(1, 1, 0.78);
  const legs = new THREE.LatheGeometry(profile.slice(0, 3).map((p) => new THREE.Vector2(...p)), radial).scale(1, 1, 0.78);
  parts.push(tag(torso, PART.body, REGION.shirt), tag(legs, PART.body, REGION.legs));
  // A touch of cheek and chin, so the head is not a plain ball.
  const head = blob(fine ? 16 : 11, fine ? 12 : 8, (d) => 1 + 0.045 * smooth(0.1, -0.5, d.y) * smooth(-0.2, 0.7, d.z) - 0.03 * smooth(0.5, 1, d.y));
  parts.push(tag(head, PART.head, REGION.face));
  for (const s of [-1, 1]) {
    if (fine) parts.push(tag(new THREE.SphereGeometry(0.045, 6, 5).scale(0.6, 1, 1).translate(s * 0.232, HEAD[1] - 0.02, 0), PART.head, REGION.skin));
    const sleeve = new THREE.CylinderGeometry(0.045, 0.07, ARM, fine ? 8 : 6, 1).translate(s * SHOULDER[0], SHOULDER[1] - ARM / 2, 0);
    // (Cylinders are built upwards: the wide end goes to the shoulder.)
    sleeve.rotateX(Math.PI).translate(0, 2 * SHOULDER[1] - ARM, 0);
    const hand = new THREE.SphereGeometry(0.062, fine ? 8 : 6, fine ? 6 : 4).translate(s * SHOULDER[0], SHOULDER[1] - ARM - 0.03, 0);
    const part = s > 0 ? PART.armL : PART.armR;
    parts.push(tag(sleeve, part, REGION.shirt), tag(hand, part, REGION.skin));
  }
  const scarf = new THREE.TorusGeometry(0.115, 0.05, fine ? 6 : 4, fine ? 12 : 8).rotateX(Math.PI / 2).translate(0, 0.95, 0);
  const tail = new THREE.BoxGeometry(0.085, 0.26, 0.03).translate(0.07, 0.8, 0.165);
  parts.push(tag(scarf, PART.scarf, REGION.trim), tag(tail, PART.scarf, REGION.trim));
  parts.push(...hairGeometry(style, fine));
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

// ---------------------------------------------------------------------------
// How they move, shared by everything a fan holds.

const MOTION = `
  uniform float uTime, uHome, uAway, uTense; uniform vec3 uBall;
  attribute vec3 iPos; attribute vec4 iFan; // phase, scale, colours (+1 home, -1 away), what he holds
  float ph, happy, sad, up;
  mat2 turn(float a){ float s = sin(a), c = cos(a); return mat2(c, s, -s, c); }
  float own(float k){ return fract(ph * k); }
  void mood(){
    ph = iFan.x;
    float glad = iFan.z > 0.0 ? uHome : uAway, sorry = iFan.z > 0.0 ? uAway : uHome;
    // Nobody reacts at the same instant.
    happy = smoothstep(own(3.1) * 0.35, own(3.1) * 0.35 + 0.2, glad);
    sad = smoothstep(own(5.3) * 0.5, own(5.3) * 0.5 + 0.2, sorry) * step(0.25, own(8.9)) * (1.0 - happy);
    // Part of the stand always stands; the rest get up for a kick.
    float stands = step(0.45, own(6.7));
    up = max(stands, max(happy, smoothstep(own(2.3) * 0.6, own(2.3) * 0.6 + 0.3, uTense)));
  }
  float rise(){
    return -0.17 * (1.0 - up) + happy * abs(sin(uTime * (5.0 + own(4.1)) + ph)) * 0.26 + sin(uTime * (1.2 + own(1.7)) + ph) * 0.012;
  }
  float lean(){ return sin(uTime * (0.7 + 0.5 * own(9.3)) + ph * 2.0) * 0.045 * (1.0 + 1.4 * happy); }
  // Arm: how far out to the side and up (0 hangs, pi straight up), and how far forward.
  vec2 arm(float side){
    float holds = iFan.w;
    vec2 a = vec2(0.24 + 0.1 * own(7.1), 0.25);
    float claps = step(0.72, own(11.3)) * step(holds, 0.5);
    a = mix(a, vec2(-0.33 - 0.13 * sin(uTime * 9.0 + ph), 1.35), claps * (1.0 - uTense));
    vec2 cheer = vec2(2.55 + 0.32 * sin(uTime * 7.0 + ph + side * own(2.9) * 2.0), 0.0);
    a = mix(a, cheer, happy);
    a = mix(a, vec2(3.02, -0.3), sad); // hands on his head
    if (holds > 0.5) a = vec2(2.62 + 0.1 * sin(uTime * (1.6 + 3.0 * happy) + ph), 0.1);
    return a;
  }
  void move(inout vec3 p, inout vec3 n, float part){
    if (part > 0.5 && part < 1.5) {
      vec3 pivot = vec3(0.0, 0.98, 0.0);
      vec2 to = uBall.xz - iPos.xz;
      // The stand faces down the pitch, so the ball's side is its own mirrored.
      float yaw = clamp(atan(-to.x, -to.y), -0.75, 0.75) * (0.55 + 0.45 * own(4.7)) + 0.16 * sin(uTime * 0.6 + ph * 3.0);
      float nod = 0.1 + 0.3 * sad - 0.28 * happy + 0.05 * sin(uTime * 1.7 + ph);
      p -= pivot;
      mat2 r = turn(nod); p.yz = r * p.yz; n.yz = r * n.yz;
      r = turn(-yaw); p.xz = r * p.xz; n.xz = r * n.xz;
      p += pivot;
    } else if (part > 1.5 && part < 3.5) {
      float side = part < 2.5 ? 1.0 : -1.0;
      vec3 pivot = vec3(side * ${SHOULDER[0]}, ${SHOULDER[1]}, 0.0);
      vec2 a = arm(side);
      p -= pivot;
      mat2 r = turn(side * a.x); p.xy = r * p.xy; n.xy = r * n.xy;
      r = turn(-a.y); p.yz = r * p.yz; n.yz = r * n.yz;
      p += pivot;
    }
    mat2 l = turn(lean()); p.xy = l * p.xy; n.xy = l * n.xy;
    p.y += rise();
  }
  vec3 stand(vec3 p){
    // Turned round to face the pitch.
    return iPos + vec3(-p.x, p.y, -p.z) * iFan.y;
  }
`;

// Lamps along the roof edge over the pitch, in front of and above the stand.
const LIGHT = `
  vec3 lampLight(vec3 n, vec3 toEye, float gloss){
    vec3 l = normalize(vec3(-0.28, 0.72, -0.62));
    float d = dot(n, l);
    vec3 light = vec3(1.0, 0.95, 0.86) * (0.95 * smoothstep(-0.25, 1.0, d)) + mix(vec3(0.05, 0.07, 0.12), vec3(0.2, 0.25, 0.38), n.y * 0.5 + 0.5);
    float s = pow(max(dot(n, normalize(l + toEye)), 0.0), 38.0) * gloss;
    return light + s;
  }
`;

const COLOUR = `
  // Eyes, brows, cheeks and a mouth that opens when he shouts, on the front of the head.
  vec3 face(vec3 skin, vec3 q, float open, float paint, vec3 trim){
    if (q.z < 0.15) return skin;
    float w = max(fwidth(q.x) + fwidth(q.y), 0.02);
    vec2 a = vec2(abs(q.x), q.y);
    vec3 c = mix(skin, vec3(0.9, 0.34, 0.27), 0.3 * smoothstep(0.24, 0.05, length(a - vec2(0.56, -0.28))));
    if (paint > 0.0) c = mix(c, trim, smoothstep(w, -w, max(abs(a.x - 0.56) - 0.17, abs(abs(a.y + 0.24) - 0.07) - 0.04)));
    float eye = length((a - vec2(0.34, -0.02)) / vec2(0.095, 0.15 - 0.03 * open)) - 1.0;
    c = mix(c, vec3(0.03, 0.022, 0.025), smoothstep(w * 7.0, -w * 7.0, eye));
    c = mix(c, vec3(0.9), smoothstep(w, -w, length(a - vec2(0.31, 0.05)) - 0.035));
    float mouth = length((q.xy - vec2(0.0, -0.43)) / vec2(0.15 + 0.05 * open, 0.035 + 0.15 * open)) - 1.0;
    return mix(c, vec3(0.2, 0.035, 0.04), smoothstep(w * 6.0, -w * 6.0, mouth));
  }
`;

const FAN_VERTEX = `
  attribute vec2 aIds; attribute vec3 iShirt, iTrim, iSkin, iHair;
  ${MOTION}
  varying vec3 vNormal, vWorld, vLocal, vShirt, vTrim, vSkin, vHair; varying float vRegion, vOpen, vFogDepth; varying vec2 vKind;
  void main(){
    mood();
    vec3 p = position, n = normal;
    vRegion = aIds.y;
    vLocal = aIds.x > 0.5 && aIds.x < 1.5 ? (p - vec3(${HEAD})) / vec3(${HEAD_R}) : p;
    // Two in five wear a scarf; on the others it shrinks away inside the neck.
    if (aIds.x > 3.5 && fract(iFan.x * 13.7) > 0.4) p = vec3(0.0, 0.9, 0.0);
    move(p, n, aIds.x);
    vWorld = stand(p);
    vNormal = vec3(-n.x, n.y, -n.z);
    vShirt = iShirt; vTrim = iTrim; vSkin = iSkin; vHair = iHair;
    vOpen = max(happy, 0.5 * sad);
    vKind = vec2(fract(iFan.x * 17.3), fract(iFan.x * 23.9));
    vec4 mv = viewMatrix * vec4(vWorld, 1.0);
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const FAN_FRAGMENT = `
  uniform vec3 fogColor; uniform float fogNear, fogFar, uBake;
  varying vec3 vNormal, vWorld, vLocal, vShirt, vTrim, vSkin, vHair; varying float vRegion, vOpen, vFogDepth; varying vec2 vKind;
  ${LIGHT}
  ${COLOUR}
  void main(){
    vec3 n = normalize(vNormal), eye = normalize(cameraPosition - vWorld);
    vec3 col = vSkin; float gloss = 0.18;
    if (vRegion > 4.5) col = face(vSkin, vLocal, vOpen, step(vKind.y, 0.2), vTrim);
    else if (vRegion > 3.5) { col = mix(vTrim, vShirt, step(0.55, fract((vLocal.x + vLocal.y) * 9.0)) * step(vLocal.y, 1.0)); gloss = 0.05; }
    else if (vRegion > 2.5) { col = vHair; gloss = 0.5; }
    else if (vRegion > 1.5) { col = vec3(0.05, 0.065, 0.12); gloss = 0.0; }
    else if (vRegion > 0.5) {
      // Shirts like the team's own hoops, halves, or plain.
      float hoop = step(0.5, fract(vLocal.y * 6.2)), half_ = step(0.0, vLocal.x);
      col = vKind.x < 0.42 ? mix(vShirt, vTrim, hoop) : vKind.x < 0.52 ? mix(vShirt, vTrim, half_) : vShirt;
      gloss = 0.1;
    }
    // Laps and the gaps between people sink into shade.
    float body = vRegion > 4.5 || (vRegion > 2.5 && vRegion < 3.5) ? 1.0 : smoothstep(0.3, 0.95, vLocal.y);
    vec3 lit = lampLight(n, eye, gloss);
    if (uBake > 0.5) {
      // For the cards: which colour goes here, and how much light falls on it.
      float v = clamp(dot(lit, vec3(0.34)) * mix(0.35, 1.0, body), 0.0, 1.0);
      float drawn = vRegion > 4.5 ? dot(col, vec3(0.333)) / max(dot(vSkin, vec3(0.333)), 0.01) : 1.0;
      vec3 mask = vRegion > 4.5 || vRegion < 0.5 ? vec3(0.0, min(drawn, 1.0), 0.0) : vRegion > 3.5 ? vec3(1.0, 0.0, 1.0) : vRegion > 1.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
      gl_FragColor = vec4(mask * v, 1.0);
      return;
    }
    col *= lit * mix(0.28, 1.0, body);
    // The front rows catch the pitch lights, the back sinks under the roof.
    col *= mix(0.66, 0.34, smoothstep(1.0, 11.0, vWorld.y)) * vec3(1.05, 0.99, 0.96);
    col = mix(col, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------
// Scarves held up between two hands, and flags on poles.

const HELD_VERTEX = `
  attribute vec2 aIds; attribute vec3 iShirt, iTrim;
  ${MOTION}
  varying vec3 vNormal, vWorld, vA, vB; varying vec2 vAt, vKind; varying float vFogDepth;
  void main(){
    mood();
    vec3 p = position, n = normal; vAt = uv;
    float flag = aIds.x;
    if (flag > 0.5) {
      float t = uTime * (2.2 + own(3.3) + 2.5 * happy) + ph * 4.0, along = uv.x * step(aIds.y, 0.5);
      if (aIds.y < 0.5) {
        float a = along * 7.0 - t * 2.2;
        p.z += sin(a) * 0.16 * along; p.y -= 0.22 * along * along; p.x -= 0.1 * along * along;
        n = normalize(vec3(-cos(a) * 0.7, 0.0, 1.0));
      }
      mat2 r = turn(0.2 + (0.26 + 0.2 * happy) * sin(t * 0.55)); p.y -= 0.9; p.xy = r * p.xy; p += vec3(0.38, 0.9, 0.0);
    } else {
      // Between the raised hands.
      vec2 a = arm(1.0);
      vec2 hand = vec2(${SHOULDER[0]} + sin(a.x) * ${(ARM + 0.03).toFixed(3)}, ${SHOULDER[1]} - cos(a.x) * ${(ARM + 0.03).toFixed(3)});
      p.x *= hand.x / 0.5; p.y += hand.y - 0.05 * (1.0 - 4.0 * position.x * position.x) * (1.0 + 0.6 * sin(uTime * 3.0 + ph));
    }
    mat2 l = turn(lean()); p.xy = l * p.xy; p.y += rise();
    vWorld = stand(p);
    vNormal = vec3(-n.x, n.y, -n.z);
    vA = iShirt; vB = iTrim; vKind = vec2(flag, flag > 0.5 && aIds.y > 0.5 ? -1.0 : floor(own(19.1) * 3.0));
    vec4 mv = viewMatrix * vec4(vWorld, 1.0);
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const HELD_FRAGMENT = `
  uniform vec3 fogColor; uniform float fogNear, fogFar;
  varying vec3 vNormal, vWorld, vA, vB; varying vec2 vAt, vKind; varying float vFogDepth;
  ${LIGHT}
  void main(){
    vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0), eye = normalize(cameraPosition - vWorld);
    vec3 col;
    if (vKind.y < -0.5) col = vec3(0.5, 0.52, 0.56);
    else if (vKind.x < 0.5) col = mix(vA, vB, abs(vAt.x - 0.5) > 0.36 ? step(0.5, fract(vAt.x * 14.0)) : step(0.3, abs(vAt.y - 0.5)));
    else if (vKind.y < 0.5) col = mix(vA, vB, step(0.5, fract(vAt.y * 2.5 + 0.25)));
    else if (vKind.y < 1.5) col = mix(vA, vB, step(length((vAt - 0.5) * vec2(1.55, 1.0)), 0.27));
    else col = mix(vA, vB, step(abs(vAt.y - vAt.x), 0.17));
    col *= lampLight(n, eye, 0.0) * 0.72;
    col = mix(col, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function heldScarf() {
  return tag2(new THREE.PlaneGeometry(1, 0.13, 8, 1).translate(0, 0, 0.02), 0);
}

function bigFlag() {
  const cloth = tag2(new THREE.PlaneGeometry(1.7, 1.1, 14, 4).translate(0.87, 2.6, 0), 1);
  const pole = tag2(new THREE.CylinderGeometry(0.022, 0.022, 2.4, 5).translate(0, 1.98, 0), 1, 1);
  const g = mergeGeometries([cloth, pole]);
  cloth.dispose();
  pole.dispose();
  return g;
}

function tag2(g, flag, pole = 0) {
  const n = g.attributes.position.count;
  const ids = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) ids.set([flag, pole], i * 2);
  g.setAttribute("aIds", new THREE.BufferAttribute(ids, 2));
  return g;
}

// ---------------------------------------------------------------------------
// Cards

const CARD = { columns: 16, rows: 2, w: 1.08, h: 1.66, cell: [128, 256] };

// Photographs the figures, quiet in the first row and cheering in the second.
// Read back into an ordinary texture, so a lost graphics context can restore it.
function photographFans(renderer, uniforms) {
  const width = CARD.columns * CARD.cell[0], height = CARD.rows * CARD.cell[1];
  const target = new THREE.WebGLRenderTarget(width, height, { samples: 4 });
  const bake = new THREE.ShaderMaterial({
    vertexShader: FAN_VERTEX, fragmentShader: FAN_FRAGMENT,
    uniforms: { ...uniforms, uTime: { value: 1.3 }, uHome: { value: 0 }, uAway: { value: 0 }, uTense: { value: 1 }, uBall: { value: new THREE.Vector3(0, 0, -200) }, uBake: { value: 1 } },
  });
  const scene = new THREE.Scene();
  const random = rand(23);
  const white = [1, 1, 1];
  const geometries = [];
  for (let row = 0; row < CARD.rows; row++) {
    for (let i = 0; i < CARD.columns; i++) {
      const style = FAN_HAIR[i % FAN_HAIR.length];
      // Cheering is a matter of colours: these wear the ones that just scored.
      const g = instanced(createFanGeometry(style), [{
        pos: [(i + 0.5) * CARD.w, row * CARD.h + 0.05, 0], fan: [0.35 + random() * 6, 1, row ? 1 : -1, 0], shirt: white, trim: white, skin: white, hair: white,
      }]);
      geometries.push(g);
      const mesh = new THREE.Mesh(g, bake);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
  }
  const camera = new THREE.OrthographicCamera(-CARD.columns * CARD.w / 2, CARD.columns * CARD.w / 2, CARD.rows * CARD.h, 0, 0.1, 50);
  camera.position.set(CARD.columns * CARD.w / 2, 0, -10);
  camera.rotation.y = Math.PI;
  const before = { target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), colour: renderer.getClearColor(new THREE.Color()), auto: renderer.autoClear };
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  const pixels = new Uint8Array(width * height * 4);
  for (const row of [0, 1]) {
    bake.uniforms.uHome.value = row;
    scene.children.forEach((m, i) => { m.visible = Math.floor(i / CARD.columns) === row; });
    renderer.autoClear = false;
    renderer.render(scene, camera);
  }
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.colour, before.alpha);
  renderer.autoClear = before.auto;
  target.dispose();
  bake.dispose();
  geometries.forEach((g) => g.dispose());
  const texture = new THREE.DataTexture(pixels, width, height);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const CARD_VERTEX = `
  attribute vec3 aShirt, aTrim; attribute vec4 aExtra; // phase, seat height, colours, how far it is from being his own height
  uniform float uTime, uHome, uAway, uTense;
  varying vec2 vUv; varying vec3 vShirt, vTrim; varying float vShade, vFogDepth, vSkin, vFar;
  void main(){
    float ph = aExtra.x, glad = aExtra.z > 0.0 ? uHome : uAway;
    float happy = smoothstep(fract(ph * 3.1) * 0.35, fract(ph * 3.1) * 0.35 + 0.2, glad);
    float cheers = step(0.5, happy) * step(0.18, fract(ph * 8.3));
    vUv = vec2(uv.x, (uv.y + cheers) * 0.5);
    vShirt = aShirt; vTrim = aTrim;
    vSkin = fract(ph * 3.17);
    float bob = sin(uTime * (1.2 + fract(ph) * 1.2) + ph) * 0.02 - 0.15 * step(fract(ph * 6.7), 0.45) * (1.0 - max(happy, uTense)) + happy * abs(sin(uTime * 5.4 + ph)) * 0.24;
    vec3 p = position + vec3(0.0, bob, 0.0);
    // Front rows in the pitch lights, the back rows in the shade of the roof.
    vShade = (0.78 + 0.22 * fract(ph * 7.3)) * mix(0.72, 0.26, smoothstep(1.0, 24.0, aExtra.y));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vFogDepth = -mv.z;
    vFar = smoothstep(32.0, 105.0, vFogDepth);
    gl_Position = projectionMatrix * mv;
  }
`;

const CARD_FRAGMENT = `
  uniform sampler2D uAtlas; uniform vec3 fogColor; uniform float fogNear, fogFar, uTime, uHome, uAway;
  varying vec2 vUv; varying vec3 vShirt, vTrim; varying float vShade, vFogDepth, vSkin, vFar;
  void main(){
    vec4 m = texture2D(uAtlas, vUv);
    // Far away the silhouettes fill out, so the stand reads as packed instead of flickering.
    if (m.a < mix(0.5, 0.25, vFar)) discard;
    m.rgb /= m.a;
    float trim = min(m.r, m.b), cloth = m.r - trim, dark = m.b - trim;
    vec3 skin = mix(vec3(0.9, 0.62, 0.45), vec3(0.24, 0.13, 0.075), smoothstep(0.35, 1.0, vSkin));
    vec3 hair = mix(vec3(0.05, 0.03, 0.025), vec3(0.42, 0.2, 0.07), step(0.62, fract(vSkin * 5.3)));
    vec3 col = vShirt * cloth + vTrim * trim + skin * m.g + hair * dark;
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, mix(vec3(luma), vShirt * 0.5, 0.5), vFar * 0.25);
    col *= vShade * mix(vec3(1.05, 0.99, 0.96), vec3(0.92, 0.98, 1.1), vFar);
    // Phone and camera flashes round the bowl, more of them on a goal.
    float spark = fract(sin(vSkin * 917.3 + floor(uTime * 7.0) * 13.17 + vShade * 71.1) * 43758.5453);
    col += vec3(1.5, 1.6, 1.9) * step(0.9994 - max(uHome, uAway) * 0.003, spark) * step(length((vUv - vec2(floor(vUv.x * 16.0) / 16.0 + 0.031, floor(vUv.y * 2.0) * 0.5 + 0.3)) * vec2(16.0, 6.0)), 0.12);
    col = mix(col, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function cardGeometry(people) {
  const n = people.length * 4;
  const position = new Float32Array(n * 3), uv = new Float32Array(n * 2), extra = new Float32Array(n * 4);
  const shirt = new Float32Array(n * 3), trim = new Float32Array(n * 3);
  const index = new Uint32Array(people.length * 6);
  people.forEach((f, i) => {
    for (let k = 0; k < 4; k++) {
      const v = i * 4 + k, across = (k % 2) - 0.5, up = k < 2 ? 1 : 0;
      position[v * 3] = f.seat.x + Math.cos(f.seat.yaw) * across * CARD.w * f.scale;
      position[v * 3 + 1] = f.seat.y + (up * CARD.h - 0.05) * f.scale;
      position[v * 3 + 2] = f.seat.z - Math.sin(f.seat.yaw) * across * CARD.w * f.scale;
      uv[v * 2] = (across + 0.5 + f.card) / CARD.columns;
      uv[v * 2 + 1] = up;
      shirt.set(f.shirt, v * 3);
      trim.set(f.trim, v * 3);
      extra.set([f.phase, f.seat.y, f.side, 0], v * 4);
    }
    index.set([0, 2, 1, 2, 3, 1].map((k) => i * 4 + k), i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(index, 1));
  for (const [name, array, size] of [["position", position, 3], ["uv", uv, 2], ["aShirt", shirt, 3], ["aTrim", trim, 3], ["aExtra", extra, 4]]) g.setAttribute(name, new THREE.BufferAttribute(array, size));
  g.computeBoundingSphere();
  g.boundingSphere.radius += 0.5; // room to jump
  return g;
}

function instanced(source, list) {
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(source.index);
  for (const [name, attribute] of Object.entries(source.attributes)) g.setAttribute(name, attribute);
  const add = (name, size, pick) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(pick)), size));
  add("iPos", 3, (f) => f.pos);
  add("iFan", 4, (f) => f.fan);
  add("iShirt", 3, (f) => f.shirt);
  add("iTrim", 3, (f) => f.trim);
  add("iSkin", 3, (f) => f.skin);
  add("iHair", 3, (f) => f.hair);
  g.instanceCount = list.length;
  const box = new THREE.Box3();
  for (const f of list) box.expandByPoint(new THREE.Vector3(...f.pos));
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  g.boundingSphere.radius += 2.6;
  return g;
}

const SKINS = ["#ffd2b0", "#ffcfae", "#f0b98f", "#d99c6c", "#a86a45", "#7a4a30", "#5f3823"];
const HAIRS = ["#1c1426", "#2a1a14", "#4a2817", "#6b3a1c", "#a5622a", "#e3b054", "#c9552a", "#c9c3bd"];

// Most of the bowl is always out of view: people are grouped by where they sit,
// and groups outside the picture are skipped.
const CARD_SECTORS = 24;
const BAYS = 5;
const FINE_ROWS = 3;
const FIGURE_ROWS = 9; // further up cards do, told apart by nobody

/**
 * @param seats [{x, y, z, yaw, side: 1 home | -1 away, near?: row number behind the near goal}]
 */
export function createCrowd(seats, { renderer, palette, middle, detail = true }) {
  const random = rand(3);
  const c = new THREE.Color();
  const pick = (list) => list[Math.floor(random() * list.length)];
  const rgb = (hex, spread = 0) => c.set(hex).offsetHSL(0, 0, (random() - 0.5) * spread).toArray();
  const uniforms = {
    uTime: { value: 0 }, uHome: { value: 0 }, uAway: { value: 0 }, uTense: { value: 0 }, uBall: { value: new THREE.Vector3() }, uBake: { value: 0 },
    fogColor: { value: new THREE.Color("#16233f") }, fogNear: { value: 34 }, fogFar: { value: 230 },
  };
  const people = seats.map((seat) => {
    const team = seat.side > 0 ? palette.home : palette.away;
    const ours = random() < (seat.near == null ? 0.78 : 0.9);
    const main = ours ? pick(team) : pick(palette.neutral);
    const other = team[(team.indexOf(main) + 1 + Math.floor(random() * (team.length - 1))) % team.length];
    return {
      seat, side: seat.side, pos: [seat.x, seat.y, seat.z], phase: 0.1 + random() * 6.2, scale: random() < 0.08 ? 0.88 : 1.02 + random() * 0.14,
      shirt: rgb(main, 0.07), trim: rgb(other, 0.04), skin: rgb(pick(SKINS), 0.05), hair: rgb(pick(HAIRS), 0.04),
      card: Math.floor(random() * CARD.columns), style: Math.floor(random() * FAN_HAIR.length), holds: 0,
    };
  });
  const group = new THREE.Group();
  group.name = "stadium-crowd";
  const geometries = [], materials = [];
  const cards = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uAtlas: { value: null } }, vertexShader: CARD_VERTEX, fragmentShader: CARD_FRAGMENT });
  cards.uniforms.uAtlas.value = renderer ? photographFans(renderer, uniforms) : null;
  materials.push(cards);
  const addCards = (list, parent, name) => {
    if (!list.length) return;
    const g = cardGeometry(list);
    geometries.push(g);
    const mesh = new THREE.Mesh(g, cards);
    mesh.name = name;
    parent.add(mesh);
  };
  const sectors = Array.from({ length: CARD_SECTORS }, () => []);
  const near = [];
  for (const f of people) {
    if (f.seat.near != null && f.seat.near < FIGURE_ROWS) near.push(f);
    else sectors[Math.min(CARD_SECTORS - 1, Math.floor((Math.atan2(f.seat.x, f.seat.z - middle) / (Math.PI * 2) + 0.5) * CARD_SECTORS))].push(f);
  }
  for (const list of sectors) addCards(list, group, "stadium-crowd-sector");

  // Behind the near goal: cards and figures in the same seats, one of them shown.
  const flat = new THREE.Group();
  const solid = new THREE.Group();
  group.add(flat, solid);
  const halfSpan = near.reduce((m, f) => Math.max(m, Math.abs(f.seat.x)), 1);
  const bays = Array.from({ length: BAYS }, () => []);
  for (const f of near) bays[Math.min(BAYS - 1, Math.floor(((f.seat.x / halfSpan + 1) / 2) * BAYS))].push(f);
  for (const list of bays) addCards(list, flat, "stadium-crowd-bay");
  let built = false;
  function buildFigures() {
    built = true;
    const figure = new THREE.ShaderMaterial({ uniforms, vertexShader: FAN_VERTEX, fragmentShader: FAN_FRAGMENT });
    const held = new THREE.ShaderMaterial({ uniforms, vertexShader: HELD_VERTEX, fragmentShader: HELD_FRAGMENT, side: THREE.DoubleSide });
    materials.push(figure, held);
    for (const f of near) {
      const roll = random();
      f.holds = f.seat.near > 1 && roll < 0.016 ? 2 : roll > 0.93 ? 1 : 0;
      f.fan = [f.phase, f.scale, f.side, f.holds];
    }
    const add = (source, list, material, name) => {
      if (!list.length) return;
      const g = instanced(source, list);
      geometries.push(g);
      const mesh = new THREE.Mesh(g, material);
      mesh.name = name;
      solid.add(mesh);
    };
    for (const fine of [true, false]) {
      FAN_HAIR.forEach((style, k) => {
        const source = createFanGeometry(style, fine);
        for (const list of bays) add(source, list.filter((f) => f.style === k && f.seat.near < FINE_ROWS === fine), figure, "stadium-fans");
      });
    }
    add(heldScarf(), near.filter((f) => f.holds === 1), held, "stadium-scarves");
    add(bigFlag(), near.filter((f) => f.holds === 2), held, "stadium-flags");
  }
  function setDetail(on) {
    if (on && !built) buildFigures();
    solid.visible = on;
    flat.visible = !on;
  }
  setDetail(detail);

  return {
    group, setDetail, uniforms,
    dispose() {
      cards.uniforms.uAtlas.value?.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
