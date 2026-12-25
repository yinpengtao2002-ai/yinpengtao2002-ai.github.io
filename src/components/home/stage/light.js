import * as THREE from "three";

/**
 * 首页的光：一盏投影灯，图案（窗格、树叶、百叶窗、球网、月光）由这个着色器每帧画一次，
 * 再同时投到墙、地面和积木上。uW 的下标就是第几屏。
 */
const FRAGMENT = `
varying vec2 vUv;
uniform float uT, uWind, uDrive, uTall;
uniform float uW[7];
float band(float x, float w, float s) { return smoothstep(-w - s, -w + s, x) * (1. - smoothstep(w - s, w + s, x)); }
float leaf(vec2 p, vec2 c, float a, float l, float w, float s) {
  p -= c;
  float ca = cos(a), sa = sin(a);
  p = vec2(ca * p.x + sa * p.y, -sa * p.x + ca * p.y);
  float t = clamp(p.x / l, 0., 1.);
  float d = abs(p.y + .12 * l * t * t) - w * sin(3.14159 * pow(t, .75));
  return (1. - smoothstep(-s, s, d)) * smoothstep(-s, s, p.x) * (1. - smoothstep(l - s, l + s, p.x));
}
float leaves(vec2 q) {
  float shade = 0.;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 root = vec2(.98 - .13 * fk, .02 - .02 * fk);
    float sway = sin(uT * (.55 + .13 * fk) + fk * 1.7) * .04 + uWind * .04;
    for (int i = 0; i < 13; i++) {
      float t = float(i) / 12.;
      vec2 stem = root + vec2(-(.14 + .08 * fk) * t - .1 * t * t + sway * t, (.52 + .08 * fk) * t - .05 * t * t);
      float side = mod(float(i), 2.) * 2. - 1.;
      float angle = 1.75 + side * (.78 - .25 * t) + sin(uT * .9 + float(i) * .7 + fk) * .07 + sway;
      float size = .17 * (1. - .5 * t);
      shade = max(shade, leaf(q, stem, angle, size, size * .17, .004 + .007 * fk) * (.95 - .16 * fk));
    }
  }
  return shade;
}
float panes(vec2 q, vec2 c, vec2 halfSize, vec2 n, float gap, float s) {
  vec2 p = (q - c + halfSize) / (2. * halfSize) * n;
  if (p.x < -.5 || p.y < -.5 || p.x > n.x + .5 || p.y > n.y + .5) return 0.;
  vec2 i = clamp(floor(p), vec2(0.), n - 1.);
  vec2 cell = 2. * halfSize / n;
  vec2 f = (p - i - .5) * cell;
  return band(f.x, cell.x * .5 - gap, s) * band(f.y, cell.y * .5 - gap, s);
}
void main() {
  vec2 q = vec2(vUv.x, 1. - vUv.y);
  float light = 0.;
  float vignette = 1. - smoothstep(.36, .5, length(vUv - .5));
  if (uW[0] > .001) light += uW[0] * panes(q, vec2(.525, .47), vec2(.275, .235), vec2(3., 2.), .0065, .004) * (1. - leaves(q));
  if (uW[1] > .001) {
    // 路边的影子一道道扫过去；uDrive 转一圈正好走三道
    float c = .2;
    float f = mod(q.x + q.y * .18 + uDrive * c * 3., c) - c * .5;
    light += uW[1] * mix(.72, 1., band(f, c * .5 - .03, .02)) * band(q.y - .5, .4, .06) * vignette;
  }
  if (uW[2] > .001) light += uW[2] * vignette;
  if (uW[3] > .001) {
    float c = .052;
    float f = mod(q.y + .05 * q.x, c) - c * .5;
    light += uW[3] * mix(band(f, c * .33, .006), 1., .12) * band(q.x - .53, .29, .01) * band(q.y - .5, .3, .01);
  }
  if (uW[4] > .001) {
    vec2 g = vec2(q.x + q.y, q.x - q.y) * 16. + vec2(sin(uT * .6 + q.y * 7.), cos(uT * .5 + q.x * 6.)) * .14;
    vec2 a = abs(fract(g) - .5);
    float net = 1. - smoothstep(.035, .085, min(a.x, a.y));
    light += uW[4] * (1. - .62 * net * smoothstep(.56, .42, q.y)) * vignette;
  }
  if (uW[5] > .001) light += uW[5] * (1. - smoothstep(.12, .25, length((q - vec2(.565, .5)) * vec2(1., 1.1))));
  // 手机上看得到窗外那一大片地，窗格就一直铺出去，再慢慢暗下来，不留一个尖角
  if (uW[6] > .001) light += uW[6] * mix(panes(q, vec2(.5, .52), vec2(.36, .34), vec2(3., 2.), .007, .006), panes(q, vec2(.5, .52), vec2(.6, .68), vec2(5., 4.), .007, .006) * vignette, uTall) * (1. - .9 * leaves(q + vec2(.05, 0.)));
  gl_FragColor = vec4(vec3(light), 1.);
}`;

export function createLightPattern() {
    const target = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, generateMipmaps: false });
    const material = new THREE.ShaderMaterial({
        depthTest: false,
        uniforms: { uT: { value: 0 }, uW: { value: [1, 0, 0, 0, 0, 0, 0] }, uWind: { value: 0 }, uDrive: { value: 0 }, uTall: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
        fragmentShader: FRAGMENT,
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    const scene = new THREE.Scene();
    const camera = new THREE.Camera();
    scene.add(new THREE.Mesh(geometry, material));

    return {
        texture: target.texture,
        uniforms: material.uniforms,
        setSize: (size) => target.setSize(size, size),
        render(renderer) {
            renderer.setRenderTarget(target);
            renderer.render(scene, camera);
            renderer.setRenderTarget(null);
        },
        dispose() {
            target.dispose();
            material.dispose();
            geometry.dispose();
        },
    };
}
