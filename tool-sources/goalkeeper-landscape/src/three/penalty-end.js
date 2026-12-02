import * as THREE from "three";
import { KEEPER_PARTS, PENALTY_SPOT } from "../game/player-penalty.js";
import { createContactShadowGeometry } from "./training-ground.js";

export function createPenaltyEnd() {
  const group = new THREE.Group(),
    keeper = new THREE.Group();
  const palette = Object.fromEntries(
    Object.entries({
      kit: 0xe4b943,
      shorts: 0x23333b,
      skin: 0xae7657,
      glove: 0xfff5e0,
      hair: 0x382e2c,
    }).map(([name, color]) => [
      name,
      new THREE.MeshStandardMaterial({ color, roughness: 0.8 }),
    ]),
  );
  const up = new THREE.Vector3(0, 1, 0);
  for (const [name, material, start, end, radius] of KEEPER_PARTS) {
    const a = new THREE.Vector3(...start),
      b = new THREE.Vector3(...end);
    const bone = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius, a.distanceTo(b), 5, 14),
      palette[material],
    );
    bone.position.copy(a).lerp(b, 0.5);
    bone.quaternion.setFromUnitVectors(up, b.sub(a).normalize());
    keeper.add(bone);
    if (name.startsWith("glove")) {
      const wrist = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.86, radius * 0.8, 0.047, 12),
        palette.shorts,
      );
      wrist.position.y = -0.069;
      bone.add(wrist);
    }
  }
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.127, 14, 8, 0, Math.PI * 2, 0, 1.26),
    palette.hair,
  );
  hair.position.set(0, 0.84, -0.035);
  keeper.add(hair);
  const detail = (mat, x, y, z, sx, sy, sz) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    keeper.add(mesh);
  };
  detail(palette.skin, 0, 0.8, -0.154, 0.026, 0.033, 0.028);
  for (const side of [-1, 1]) {
    detail(palette.hair, side * 0.048, 0.83, -0.149, 0.021, 0.007, 0.009);
    detail(palette.skin, side * 0.122, 0.8, -0.029, 0.024, 0.039, 0.027);
  }
  const bib = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.035, 0.012),
    palette.shorts,
  );
  bib.position.set(0, 0.43, -0.218);
  keeper.add(bib);
  const shadow = new THREE.Mesh(
    createContactShadowGeometry(1),
    new THREE.MeshBasicMaterial({
      color: 0x182a26,
      vertexColors: true,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.69, 0.34, 1);
  const sight = new THREE.Group();
  const ring = (inner, outer, color) => {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, 64),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    mesh.renderOrder = 20;
    sight.add(mesh);
    return mesh;
  };
  ring(0.113, 0.155, 0x213138);
  ring(0.123, 0.145, 0xfff8dd).renderOrder = 21;
  const charge = ring(0.154, 0.185, 0xffb96c);
  charge.renderOrder = 22;
  const spot = new THREE.Mesh(
    new THREE.CircleGeometry(0.105, 32),
    new THREE.MeshBasicMaterial({ color: 0xd2ded5 }),
  );
  spot.rotation.x = -Math.PI / 2;
  spot.position.set(PENALTY_SPOT.x, -0.014, PENALTY_SPOT.z);
  group.add(keeper, shadow, sight, spot);
  group.visible = false;
  return {
    group,
    update(kick) {
      group.visible = Boolean(kick);
      if (!kick) return;
      const pose = kick.pose;
      keeper.position.set(pose.x, pose.y, pose.z);
      keeper.rotation.z = pose.roll;
      shadow.position.set(pose.x, 0.008, pose.z);
      sight.visible = kick.phase === "aim";
      sight.position.set(kick.aim.x, kick.aim.y, kick.aim.z - 0.18);
      charge.geometry.setDrawRange(
        0,
        6 * Math.round(64 * Math.min(1, kick.charge / 0.85)),
      );
    },
    dispose() {
      const materials = new Set();
      group.traverse((node) => {
        node.geometry?.dispose();
        if (node.material) materials.add(node.material);
      });
      materials.forEach((material) => material.dispose());
    },
  };
}
