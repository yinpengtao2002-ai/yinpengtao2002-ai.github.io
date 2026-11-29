import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { installTerrace } from "../src/three/training-ground.js";
import { getReadableBallScale } from "../src/three/goalkeeper-scene.js";

function fixture() {
  const scene = new THREE.Scene();
  const load = vi.fn();
  const terrace = installTerrace(scene, {load});
  const [,ready,,fail] = load.mock.calls[0];
  return {scene, terrace, mesh: scene.getObjectByName("floodlit-terrace"), ready, fail};
}

describe("floodlit training ground", () => {
  it("keeps a distant shot legible in landscape while retaining its natural size near the glove", () => {
    const perPixel = 2 * Math.tan(34*Math.PI/180) / 390;
    const releaseScale = getReadableBallScale(0.72,28,perPixel,0.12);
    expect(2*0.12*releaseScale/(28*perPixel)).toBeCloseTo(5.5);
    expect(getReadableBallScale(1.32,6,perPixel,0.12)).toBe(1.32);
    expect(getReadableBallScale(0.72,28,perPixel*10,0.12)).toBeLessThan(2.5);
  });

  it("keeps the procedural sky visible when the plate cannot be loaded", () => {
    const {mesh, fail} = fixture();
    fail(new Error("offline"));
    expect(mesh.visible).toBe(false);
  });

  it("spans desktop and wide touch screens with its base fixed at ground level", () => {
    const {mesh, terrace, ready} = fixture();
    ready(new THREE.Texture());
    expect(mesh.visible).toBe(true);
    expect(mesh.material.map.colorSpace).toBe(THREE.SRGBColorSpace);
    for (const aspect of [1.4, 16/9, 2.3]) {
      const camera = new THREE.PerspectiveCamera(68,aspect,0.05,90);
      camera.position.set(0,1.42,9.35);
      terrace.resize(camera);
      expect(mesh.position.y - 35*mesh.scale.y).toBeCloseTo(-0.55);
      const halfWidth = (camera.position.z-mesh.position.z)*Math.tan(34*Math.PI/180)*aspect;
      expect(mesh.geometry.parameters.width * mesh.scale.x / 2).toBeGreaterThan(halfWidth);
    }
    const dispose = vi.spyOn(mesh.material.map,"dispose");
    terrace.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it("disposes a texture that arrives after leaving the game", () => {
    const {scene, terrace, ready} = fixture();
    const texture = new THREE.Texture();
    const dispose = vi.spyOn(texture,"dispose");
    terrace.dispose();
    ready(texture);
    expect(scene.children).toHaveLength(0);
    expect(dispose).toHaveBeenCalledOnce();
  });
});
