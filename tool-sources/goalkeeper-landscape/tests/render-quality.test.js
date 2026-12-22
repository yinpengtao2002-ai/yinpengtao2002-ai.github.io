import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createQualityGovernor, guessTier, LEAN_FROM, QUALITY_TIERS, readStartTier } from "../src/three/render-quality.js";
import { mergeStatic } from "../src/three/stadium.js";
import { getRenderQualityPlan } from "../src/three/goalkeeper-scene.js";

const LAST = QUALITY_TIERS.length - 1;
function browser(search = "") {
  const store = new Map();
  return { location: { search }, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
}
// Plays `seconds` on a machine whose frame time depends on the tier.
function play(governor, frameTime, seconds) {
  for (let t = 0; t < seconds;) {
    const f = frameTime(governor.tier);
    governor.frame(f);
    t += f;
  }
}
const make = (tier, windowRef = browser(), changes = []) => createQualityGovernor({
  start: { tier, ceiling: 0, fixed: false }, windowRef, gpu: "x", onChange: (t) => changes.push(t),
});

describe("picture quality follows the machine", () => {
  it("starts office graphics on the light picture and software drawing on the smallest", () => {
    expect(guessTier("ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe(LEAN_FROM);
    expect(guessTier("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)")).toBe(LAST);
    expect(guessTier("ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)")).toBe(LAST);
    expect(guessTier("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)")).toBe(0);
    expect(guessTier("ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)")).toBe(0);
    expect(guessTier("")).toBe(1);
  });

  it("steps down within seconds until play is smooth, and remembers it", () => {
    const windowRef = browser();
    const governor = make(0, windowRef);
    play(governor, (t) => [0.4, 0.3, 0.06, 0.03, 0.016][t], 8);
    expect(governor.tier).toBe(LAST);
    expect(readStartTier(windowRef, "x").tier).toBe(LAST);
    expect(readStartTier(windowRef, "another card").tier).toBe(1);
  });

  it("leaves a smooth machine alone, single hitches included", () => {
    const changes = [];
    const governor = make(0, browser(), changes);
    for (let i = 0; i < 900; i++) governor.frame(i % 60 === 0 ? 0.12 : 1 / 60);
    expect(changes).toEqual([]);
  });

  it("gives the picture back when fewer pixels do not help", () => {
    const governor = make(0);
    play(governor, () => 1 / 30, 10);
    expect(governor.tier).toBe(0);
  });

  it("tries one step better only between rounds, and not a tier that was too slow", () => {
    const governor = make(2);
    play(governor, () => 1 / 60, 15);
    expect(governor.tier).toBe(2);
    governor.roundStart();
    expect(governor.tier).toBe(1);
    play(governor, (t) => (t < 2 ? 0.035 : 1 / 60), 20);
    expect(governor.tier).toBe(2);
    governor.roundStart();
    expect(governor.tier).toBe(2);
  });

  it("can be fixed from the address and survives blocked storage", () => {
    expect(readStartTier(browser("?quality=low"), "Apple M2")).toMatchObject({ tier: 3, fixed: true });
    const blocked = { location: { search: "" }, get localStorage() { throw new Error("blocked"); } };
    expect(readStartTier(blocked, "Apple M2").tier).toBe(0);
    const governor = make(0, blocked);
    play(governor, (t) => (t < 1 ? 0.04 : 0.016), 4);
    expect(governor.tier).toBe(1);
  });

  it("draws each tier inside its pixel budget, down to below the page's own size", () => {
    const pixels = QUALITY_TIERS.map((t) => getRenderQualityPlan(1920, 1080, 2, { pixelRatioCap: 2.5, maxPixelCount: t.pixels, minPixelRatio: t.minRatio }).pixelCount);
    pixels.forEach((p, i) => expect(p).toBeLessThanOrEqual(QUALITY_TIERS[i].pixels * 1.001));
    expect([...pixels].sort((a, b) => b - a)).toEqual(pixels);
  });
});

describe("the bowl as few meshes", () => {
  it("merges fixed pieces per material without moving a corner", () => {
    const root = new THREE.Group(), a = new THREE.MeshLambertMaterial(), b = new THREE.MeshLambertMaterial();
    root.position.set(3, 0, 1);
    const box = () => { root.updateMatrixWorld(true); return new THREE.Box3().setFromObject(root); };
    for (let i = 0; i < 10; i++) {
      const holder = new THREE.Group();
      holder.position.set(i * 2, 0, -i);
      holder.rotation.y = i;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3), i % 2 ? a : b);
      holder.add(mesh);
      root.add(holder);
    }
    const kept = new THREE.Mesh(new THREE.BoxGeometry(), a);
    kept.name = "stadium-pitch";
    root.add(kept);
    const before = box();
    mergeStatic(root);
    const meshes = [];
    root.traverse((n) => n.isMesh && meshes.push(n));
    expect(meshes).toHaveLength(3);
    expect(meshes).toContain(kept);
    const after = box();
    expect(after.min.distanceTo(before.min)).toBeLessThan(0.7);
    expect(after.max.distanceTo(before.max)).toBeLessThan(0.7);
    expect(meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0)).toBe(11 * 24);
  });
});
