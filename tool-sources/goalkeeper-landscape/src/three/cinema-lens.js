import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

// The broadcast look: a long lens that lets the stands melt behind the
// players, and a night-match grade (cool shadows, warm lamps, rich mid-tones).

const VERTEX = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";

// Render target whose depth the lens can read, multisampled so that limbs,
// lines and the net stay clean in motion.
export function createSceneTarget(samples = 4) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
  target.texture.name = "EffectComposer.rt1";
  target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  return target;
}

// Blurs only what lies behind the subject. `focus` is where the blur starts
// and `range` how far behind it is complete, both in metres from the camera.
export function createLensPass(guardTexel) {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 0.1 }, uFar: { value: 650 }, uFocus: { value: 20 }, uRange: { value: 14 }, uRadius: { value: 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: guardTexel(`
      uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform vec2 uTexel;
      uniform float uNear, uFar, uFocus, uRange, uRadius; varying vec2 vUv;
      float softness(vec2 uv){
        float d = texture2D( tDepth, uv ).x;
        float z = uNear * uFar / max(uFar - d * (uFar - uNear), 1e-4);
        return smoothstep(uFocus, uFocus + uRange, z);
      }
      void main(){
        vec4 c = texture2D( tDiffuse, vUv );
        float s = softness(vUv);
        if (s > 0.02 && uRadius > 0.0) {
          vec3 sum = c.rgb; float total = 1.0;
          for (int i = 0; i < 20; i++) {
            float f = float(i) + 0.5, r = sqrt(f / 20.0) * uRadius * s, a = f * 2.399963;
            vec2 q = vUv + vec2(cos(a), sin(a)) * r * uTexel;
            float w = softness(q);
            vec3 t = min(finiteTexel(texture2D(tDiffuse, q)).rgb, vec3(6.0));
            // Lamps and phones open into discs.
            w *= 0.03 + w * (1.0 + 2.0 * smoothstep(0.7, 2.5, max(t.r, max(t.g, t.b))));
            sum += t * w; total += w;
          }
          c.rgb = sum / total;
        }
        gl_FragColor = c;
      }`),
  });
  pass.setView = (camera, view, height) => {
    const u = pass.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uFocus.value = view.focus;
    u.uRange.value = view.range;
    // Radius is given for a 1080-line picture.
    u.uRadius.value = (view.radius * height) / 1080;
  };
  return pass;
}

export function createGradePass(guardTexel) {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uVignette: { value: 0.42 } },
    vertexShader: VERTEX,
    fragmentShader: guardTexel(`uniform sampler2D tDiffuse; uniform float uVignette; varying vec2 vUv;
      void main(){
        vec4 c = texture2D( tDiffuse, vUv );
        vec2 d = vUv - 0.5; d.x *= 1.2;
        vec3 col = max(c.rgb, 0.0) * (1.0 - uVignette * smoothstep(0.18, 0.95, dot(d, d) * 2.4));
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        // Shadows lean to blue, lamps to amber.
        vec3 tint = mix(vec3(0.9, 0.98, 1.16), vec3(1.045, 1.0, 0.94), smoothstep(0.015, 0.42, l));
        col = mix(vec3(l), col, 1.1) * tint;
        col = max(col, 0.0) + vec3(0.0014, 0.0022, 0.0042);
        gl_FragColor = vec4(col, c.a);
      }`),
  });
}
