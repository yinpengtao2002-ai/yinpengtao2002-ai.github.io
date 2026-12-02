import * as THREE from "three";
import { PENALTY_SPOT, strikeSpread } from "../game/player-penalty.js";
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
  const rim = ring(0.9, 1, 0x213138);
  const edge = ring(0.9, 1, 0xfff8dd);
  edge.name = "strike-envelope";
  edge.renderOrder = 21;
  const charge = ring(0.9, 1, 0xffb96c);
  charge.renderOrder = 22;
  ring(0.013, 0.033, 0x213138);
  ring(0, 0.022, 0xfff8dd).renderOrder = 23;
  const circle = Array.from({ length: 65 }, (_, i) => [
    Math.cos((i * Math.PI) / 32),
    Math.sin((i * Math.PI) / 32),
  ]);
  let previousWidth = -1;
  function updateSight(kick) {
    const spread = strikeSpread(kick.aim, kick.charge);
    charge.geometry.setDrawRange(0, 6 * Math.round(64 * spread.power));
    if (spread.x === previousWidth) return;
    previousWidth = spread.x;
    // Keep the line weight legible on mobile as the world-space accuracy envelope expands.
    for (const [mesh, inner, outer] of [
      [rim, -0.017, 0.017],
      [edge, -0.008, 0.008],
      [charge, -0.009, 0.009],
    ]) {
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < circle.length; i++) {
        const [c, s] = circle[i];
        pos.setXY(i, c * (spread.x + inner), s * (spread.y + inner));
        pos.setXY(i + circle.length, c * (spread.x + outer), s * (spread.y + outer));
      }
      pos.needsUpdate = true;
    }
  }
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
      const sideways = Math.abs(Math.sin(pose.roll)),
        height = Math.max(0, pose.y - 0.52);
      shadow.position.set(pose.x - 0.12 * Math.sin(pose.roll), 0.008, pose.z);
      shadow.scale.set(0.67 + sideways * 0.55, 0.34 + 0.17 * height, 1);
      shadow.material.opacity = 0.36 / (1 + height * 1.6);
      sight.visible = kick.phase === "aim";
      sight.position.set(kick.aim.x, kick.aim.y, kick.aim.z - 0.18);
      if (sight.visible) updateSight(kick);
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
