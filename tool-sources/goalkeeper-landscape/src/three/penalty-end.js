import * as THREE from "three";
import { PENALTY_SPOT } from "../game/player-penalty.js";
import { createContactShadowGeometry } from "./training-ground.js";

import { createPenaltyAthlete } from "./penalty-athlete.js";

export function createPenaltyEnd() {
  const group = new THREE.Group();
  const athlete = createPenaltyAthlete();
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
  group.add(athlete.root, shadow, sight, spot);
  group.visible = false;
  return {
    group,
    update(kick) {
      group.visible = Boolean(kick);
      if (!kick) return;
      const pose = kick.pose;
      athlete.pose(pose);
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
