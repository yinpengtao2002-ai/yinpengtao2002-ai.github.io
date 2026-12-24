import * as THREE from "three";
import { DRIVE } from "./poses.js";

/**
 * 地面的倒影和水。先从地面下方把场景倒着画一遍（mirror），再由墙地那张纸的材质取用：
 * 离地面越远的东西倒影越糊；有水的屏再加波纹，水从中间漫开。
 * 倒影贴图按成品颜色存（isXRRenderTarget），这样倒着画时每种材质不用另编一套着色器。
 */
const RINGS = 5;
/** 远山多长重复一次。传送带转一圈，它正好走一段，循环录像才接得上。 */
const HILLS = 24;

const HEADER = `
uniform sampler2D uMirror, uMirrorDepth;
uniform float uGloss, uBlur, uWater, uCalm, uTime, uRoad, uRun;
uniform vec2 uScreen, uRange;
uniform vec4 uSun, uFar, uPaint;
uniform vec3 uSunColor, uNear;
uniform vec4 uRings[${RINGS}];
uniform int uTaps;
varying vec3 vWorld;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
// 水面的坡度：几道方向不同的细浪，加上落进水里的圈
vec2 waves(vec2 p) {
  vec2 q = p + vec2(noise(p * .7 + uTime * .12), noise(p * .7 + 9. - uTime * .1)) * 1.6;
  vec2 slope = vec2(0.);
  slope += vec2(.35, .94) * cos(dot(q, vec2(.35, .94)) * 3.1 + uTime * 1.1) * .5;
  slope += vec2(-.62, .78) * cos(dot(q, vec2(-.62, .78)) * 5.3 - uTime * 1.4) * .32;
  slope += vec2(.88, .47) * cos(dot(q, vec2(.88, .47)) * 8.7 + uTime * 1.9) * .2;
  slope += vec2(-.2, .98) * cos(dot(q, vec2(-.2, .98)) * 13.1 - uTime * 2.3) * .13;
  slope *= uCalm;
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 ring = uRings[i];
    if (ring.w <= 0.) continue;
    vec2 away = p - ring.xy;
    float d = max(length(away), .001), front = d - ring.z * 1.5;
    slope += away / d * sin(front * 9.) * exp(-front * front * 2.2) * ring.w / (1. + d * .5);
  }
  return slope;
}
// 公路：从远处铺过来，铺到 uRoad 那么远。x 是路在不在，y 是白线和路肩，z 是路肩的红白格
vec3 roadAt(vec3 p) {
  if (uRoad < .001 || p.y > .02) return vec3(0.);
  float reach = mix(-34., 24., uRoad), soft = fwidth(p.z) + .004, along = p.x + uRun, run = fwidth(p.x) + ${(DRIVE.speed / 60 / 2).toFixed(2)};
  float on = (1. - smoothstep(reach - .3, reach, p.x)) * smoothstep(-2. - soft, -2. + soft, p.z) * (1. - smoothstep(2.25 - soft, 2.25 + soft, p.z));
  float dash = abs(mod(along, 4.) - 2.);
  float line = (1. - smoothstep(.055, .055 + soft, abs(p.z + 1.72))) + (1. - smoothstep(.06, .06 + soft, abs(p.z - 1.5))) * (1. - smoothstep(.95 - run, .95 + run, dash));
  float kerb = smoothstep(1.98 - soft, 1.98 + soft, p.z);
  float block = smoothstep(.8 - run, .8 + run, abs(mod(along, 3.2) - 1.6));
  return vec3(on, clamp(line + kerb, 0., 1.) * on, kerb * block * on);
}
vec3 mirrorColor(vec2 at) {
  vec3 c = texture2D(uMirror, clamp(at, .002, .998)).rgb;
  c = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
  float low = min(c.r, min(c.g, c.b));
  c += low < .04 ? sqrt(low / 6.25) - low : .04;
  return c * (1. + smoothstep(.82, 1., dot(c, vec3(.3, .6, .1))) * .9);
}
float mirrorGap(vec2 at, float here) {
  float z = texture2D(uMirrorDepth, clamp(at, .002, .998)).r;
  return clamp(uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x)) - here, 0., 14.);
}`;

// 路面、远山和太阳直接画在墙地的底色上，光影照常打在上面
const PAINT = `#include <map_fragment>
vec3 road = roadAt(vWorld);
float sunlit = 0.;
if (uRoad > .001) {
  float grit = noise(vec2((vWorld.x + uRun) * .5, vWorld.z * 16.)) * .6 + noise(vec2((vWorld.x + uRun) * 2.4, vWorld.z * 40.)) * .4;
  vec3 asphalt = vec3(.034, .036, .045) * (.75 + grit * .6);
  vec3 mark = mix(vec3(.87, .82, .7), vec3(.72, .09, .045), road.z);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(asphalt, mark, road.y), road.x);
}
// uPaint：x 对岸城市，y 星星，z 方格纸，w 球场
float pitch = 1. - step(.06, vWorld.y);
if (uPaint.w * pitch > .001) {
  float soft = fwidth(vWorld.z) + .01, wide = fwidth(vWorld.x) + .01;
  float mown = smoothstep(-soft, soft, abs(mod(vWorld.z + 1.6, 3.) - 1.5) - .75);
  float goalLine = (1. - smoothstep(.045, .045 + soft, abs(vWorld.z + 1.6))) * smoothstep(-6.4, -4.6, vWorld.x);
  float boxFront = (1. - smoothstep(.045, .045 + soft, abs(vWorld.z - 1.3))) * step(abs(vWorld.x), 3.9);
  float boxSide = (1. - smoothstep(.045, .045 + wide, abs(abs(vWorld.x) - 3.9))) * step(-1.6, vWorld.z) * step(vWorld.z, 1.3);
  float ring = abs(length(vec2(vWorld.x, vWorld.z - 3.4)) - 1.9);
  float arc = (1. - smoothstep(.045, .045 + max(soft, wide), ring)) * step(4.1, vWorld.z);
  float spot = 1. - smoothstep(.16, .16 + soft, length(vec2(vWorld.x, vWorld.z - 3.4)));
  diffuseColor.rgb *= 1. - .2 * mown * uPaint.w;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .88, .78), max(max(max(goalLine, boxFront), max(boxSide, arc)), spot) * uPaint.w * .85);
}
{
  if (uPaint.z > .001 && vWorld.y > .9) {
    vec2 cell = abs(fract(vWorld.xy / .8) - .5) * .8, thin = fwidth(vWorld.xy);
    float lines = max(smoothstep(.392 - thin.x, .4, cell.x), smoothstep(.392 - thin.y, .4, cell.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .97, 1.), lines * .3 * uPaint.z * smoothstep(.9, 2., vWorld.y));
  }
  if (vWorld.y > .5 && uFar.w + uPaint.x > .001) {
    // 镜头斜着看墙，太阳横向拉宽一点看着才圆
    vec3 sky = diffuseColor.rgb;
    float hills = uFar.w;
    float sun = 1. - smoothstep(uSun.z - .04, uSun.z, length((vWorld.xy - uSun.xy) * vec2(uSun.w, 1.)));
    diffuseColor.rgb = mix(sky, uSunColor, sun * .9);
    sunlit = sun;
    if (uPaint.y > .001) {
      vec2 star = vWorld.xy * 1.5, seat = floor(star), off = fract(star) - .5 - (vec2(hash(seat), hash(seat + 7.)) - .5) * .7;
      sunlit = max(sunlit, smoothstep(.4, 1., uPaint.y) * step(.8, hash(seat + 3.)) * (1. - smoothstep(.02, .05 + .03 * hash(seat + 5.), length(off))) * smoothstep(2.6, 4., vWorld.y) * (1. - smoothstep(.88, .92, gl_FragCoord.y / uScreen.y))); // 最上面是导航，不放星星
    }
    float far = vWorld.x + uRun * ${(HILLS / DRIVE.belt).toFixed(5)}, near = vWorld.x + uRun * ${((HILLS * 2) / DRIVE.belt).toFixed(5)}, turn = ${((2 * Math.PI) / HILLS).toFixed(5)};
    float ridge = 2.3 + sin(far * turn * 2.) * .5 + sin(far * turn * 5. + 1.) * .28 + sin(far * turn * 11. + 2.) * .07;
    float hill = 1.35 + sin(near * turn * 3. + 2.) * .38 + sin(near * turn * 7.) * .2;
    float edge = fwidth(vWorld.y) + .01, windows = 0.;
    if (uPaint.x > .001) {
      // 对岸的房子：高低不一，亮着几扇窗
      float plot = vWorld.x / 1.15, house = floor(plot), inside = fract(plot), roofs = 1.1 + 1.75 * hash(vec2(house, 2.)) * hash(vec2(house, 9.)) + .35 * hash(vec2(house, 4.));
      hill = mix(hill, roofs, uPaint.x);
      vec2 pane = vec2(inside * 4., vWorld.y * 3.4), one = floor(pane), at = abs(fract(pane) - .5);
      windows = smoothstep(.55, 1., uPaint.x) * step(max(at.x, at.y * .8), .24) * step(.42, hash(one + vec2(house * 5., 1.))) * step(.5, one.x) * step(one.x, 2.5) * step(vWorld.y, roofs - .2) * step(.75, vWorld.y);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, sky * uFar.rgb, (1. - smoothstep(ridge - edge, ridge + edge, vWorld.y)) * hills);
    diffuseColor.rgb = mix(diffuseColor.rgb, sky * uNear, (1. - smoothstep(hill - edge, hill + edge, vWorld.y)) * hills);
    sunlit *= smoothstep(ridge - edge, ridge + edge, vWorld.y) * smoothstep(hill - edge, hill + edge, vWorld.y);
    sunlit = max(sunlit, windows);
  }
}`;

const SHADE = `
// 太阳、星星和窗户自己发光，影子落不到它们上面
outgoingLight = mix(outgoingLight, uSunColor, sunlit * .85);
{
  // 地面到墙是弯过去的：倒影沿弯角慢慢收掉，水只到地面为止
  float level = 1. - smoothstep(.0, 1.15, vWorld.y), even = 1. - smoothstep(.0, .1, vWorld.y);
  float wet = 0.;
  if (level > 0. && uWater > .001) {
    float spill = noise(vWorld.xz * .55) * 2.4 + noise(vWorld.xz * 2.1) * .5, reach = uWater * 34. - 3.;
    wet = 1. - smoothstep(reach - .5, reach, length(vWorld.xz * vec2(.8, 1.)) + spill);
  }
  if (level > 0. && uGloss + wet > .003) {
    vec2 at = gl_FragCoord.xy / uScreen;
    at.x = 1. - at.x;
    float here = vViewPosition.z;
    vec2 slope = wet * even > 0. ? waves(vWorld.xz) * wet * even * smoothstep(-4.6, -2.4, vWorld.z) : vec2(0.);
    vec3 toEye = normalize(cameraPosition - vWorld);
    float gap = (mirrorGap(at, here) + mirrorGap(at + vec2(.004, .006), here) + mirrorGap(at + vec2(-.004, .006), here) + mirrorGap(at - vec2(0., .008), here)) * .25;
    float throwing = gap / (gap + here);
    at += vec2(-slope.x, slope.y * 2.2) * throwing * .16;
    float spread = uBlur * (1. - wet * .75) * throwing;
    int taps = wet > .5 ? min(uTaps, 5) : uTaps; // 水里的倒影本来就清楚，少取几次
    vec3 seen = vec3(0.);
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
    for (int i = 0; i < 16; i++) {
      if (i >= taps) break;
      float a = float(i) * 2.39996 + turn, r = sqrt((float(i) + .5) / float(taps)) * spread;
      seen += mirrorColor(at + vec2(cos(a) * uScreen.y / uScreen.x, sin(a) * 1.7) * r);
    }
    seen /= float(taps);
    float facing = clamp(dot(toEye, normalize(vec3(-slope.x * .22, 1., -slope.y * .22))), 0., 1.);
    float share = (.03 + .97 * pow(1. - facing, 4.)) * mix(mix(uGloss, uGloss * .35, uRoad * (1. - road.x)), 1., wet) * level;
    vec3 deep = outgoingLight * mix(vec3(1.), diffuseColor.rgb * .55 + .3, wet * even);
    outgoingLight = mix(deep, seen, clamp(share, 0., .92));
  }
  // 水把光晃到墙上
  if (uWater > .01 && level < 1.) {
    vec2 q = vec2(vWorld.x, vWorld.y * 1.7) * .75;
    q += vec2(noise(q * 1.3 + uTime * .25), noise(q * 1.3 + 7. - uTime * .22)) * 1.5;
    float shine = pow(1. - abs(sin(q.x * 2.1 + uTime * .3) * cos(q.y * 2.6 - uTime * .24)), 5.);
    outgoingLight += outgoingLight * shine * uWater * (1. - level) * (1. - smoothstep(.6, 5.5, vWorld.y)) * .15;
  }
}
#include <opaque_fragment>`;

export function createFloor(material) {
    const target = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    target.texture.colorSpace = THREE.SRGBColorSpace;
    target.isXRRenderTarget = true;
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    blank.needsUpdate = true;
    const uniforms = {
        uMirror: { value: blank }, uMirrorDepth: { value: blank }, uGloss: { value: 0 }, uBlur: { value: 0 }, uWater: { value: 0 }, uCalm: { value: 1 }, uTime: { value: 0 },
        uScreen: { value: new THREE.Vector2(1, 1) }, uRange: { value: new THREE.Vector2(1, 260) }, uTaps: { value: 12 }, uRoad: { value: 0 }, uRun: { value: 0 }, uSun: { value: new THREE.Vector4() }, uSunColor: { value: new THREE.Color() }, uFar: { value: new THREE.Vector4() }, uNear: { value: new THREE.Color() }, uPaint: { value: new THREE.Vector4() },
        uRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.)).xyz;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${HEADER}`).replace("#include <map_fragment>", PAINT).replace("#include <opaque_fragment>", SHADE);
    };

    const below = new THREE.PerspectiveCamera();
    below.matrixAutoUpdate = false;
    const flipX = new THREE.Matrix4().makeScale(-1, 1, 1), flipY = new THREE.Matrix4().makeScale(1, -1, 1);
    const strength = new Float32Array(RINGS);
    let scale = 0.5, nextRing = 0;

    return {
        /** scale 是倒影贴图相对画布的大小，0 表示不画倒影。 */
        setQuality(value, taps) { scale = value; uniforms.uTaps.value = taps; },
        /** 水面上起一圈波纹。 */
        ripple(x, z, power = 1) {
            uniforms.uRings.value[nextRing].set(x, z, 0, power);
            strength[nextRing] = power;
            nextRing = (nextRing + 1) % RINGS;
        },
        update({ gloss, blur, water, calm, road, run, sky, time, dt }) {
            uniforms.uRoad.value = road;
            uniforms.uRun.value = run % DRIVE.belt;
            uniforms.uSun.value.fromArray(sky.sun);
            uniforms.uSunColor.value.fromArray(sky.light);
            uniforms.uFar.value.fromArray(sky.far);
            uniforms.uNear.value.fromArray(sky.near);
            uniforms.uPaint.value.fromArray(sky.paint);
            uniforms.uGloss.value = scale ? gloss : 0;
            uniforms.uBlur.value = blur;
            uniforms.uWater.value = scale ? water : 0;
            uniforms.uCalm.value = calm;
            uniforms.uTime.value = time;
            uniforms.uRings.value.forEach((ring, i) => {
                if (ring.w <= 0) return;
                ring.z += dt;
                ring.w = strength[i] * Math.max(0, 1 - ring.z / 3.2) * Math.min(1, ring.z * 6);
                if (ring.z > 3.2) ring.w = 0;
                else if (!ring.w) ring.w = 1e-4;
            });
        },
        /** 在正常画面之前调用。 */
        render(renderer, scene, camera) {
            renderer.getDrawingBufferSize(uniforms.uScreen.value);
            const { uGloss, uWater, uMirror, uMirrorDepth, uScreen, uRange } = uniforms, gloss = uGloss.value, water = uWater.value;
            if (!scale || gloss + water < 0.003) return false;
            const width = Math.max(1, Math.round(uScreen.value.x * scale)), height = Math.max(1, Math.round(uScreen.value.y * scale));
            if (target.width !== width || target.height !== height) target.setSize(width, height);
            uRange.value.set(camera.near, camera.far);
            // 沿地面翻过来看；左右再翻一次，三角形的正反面就不会颠倒
            below.matrixWorldInverse.copy(camera.matrixWorldInverse).multiply(flipY).premultiply(flipX);
            below.matrix.copy(below.matrixWorldInverse).invert();
            below.matrixWorldNeedsUpdate = true;
            below.projectionMatrix.copy(camera.projectionMatrix).multiply(flipX).premultiply(flipX);
            below.projectionMatrixInverse.copy(below.projectionMatrix).invert();
            uGloss.value = 0;
            uWater.value = 0;
            uMirror.value = uMirrorDepth.value = blank;
            renderer.setRenderTarget(target);
            renderer.render(scene, below);
            renderer.setRenderTarget(null);
            uGloss.value = gloss;
            uWater.value = water;
            uMirror.value = target.texture;
            uMirrorDepth.value = target.depthTexture;
            return true;
        },
        dispose() {
            target.dispose();
            target.depthTexture.dispose();
            blank.dispose();
        },
    };
}
