import { expect, it } from "vitest";
import * as THREE from "three";
import { createPenaltyEnd } from "../src/three/penalty-end.js";
import { KEEPER_PARTS, readyKeeper, strikeSpread } from "../src/game/player-penalty.js";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";

it("keeps both animated gloves on their physical colliders throughout mirrored dives", async () => {
  const physics = await createRapierGoalkeeperWorld();
  const end = createPenaltyEnd();
  try {
    const restHeight = {};
    for (const roll of [0, -1.05, 0.6, 1.05, 0]) {
      const pose = { ...readyKeeper(0), roll };
      physics.setPenaltyKeeper(pose);
      end.update({ pose, phase: "flight", aim: { x: 0, y: 1, z: 0 }, charge: 0 });
      for (const side of [-1, 1]) {
        const name = "glove" + side;
        const index = KEEPER_PARTS.findIndex((part) => part[0] === name);
        const [, , a, b] = KEEPER_PARTS[index];
        const limb = end.group.getObjectByName("glove" + side);
        expect(limb).toBeDefined();
        limb.updateMatrix();
        const palm = new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), 0.5).applyMatrix4(limb.matrix);
        const collider = physics.penaltyKeeper.collider(index).translationWrtParent();
        expect(palm.distanceTo(new THREE.Vector3(collider.x, collider.y, collider.z))).toBeLessThan(
          0.00001,
        );
        if (!roll) restHeight[side] = palm.y;
        if (roll * side < -1) expect(palm.y).toBeGreaterThan(restHeight[side] + 0.18);
      }
    }
    const athlete = end.group.getObjectByName("penalty-athlete");
    const meshes = [];
    athlete.traverse((n) => {
      if (n.isMesh) meshes.push(n);
    });
    expect(meshes.length).toBeLessThanOrEqual(14);
    expect(meshes.every((m) => [...m.geometry.attributes.position.array].every(Number.isFinite))).toBe(
      true,
    );
  } finally {
    end.dispose();
    physics.dispose();
  }
});

it("keeps the soles planted while the hips shift and the palms stay low and forward", () => {
  const end = createPenaltyEnd();
  try {
    const feet = {};
    for (const t of [0, 0.4, 1, 2]) {
      const pose = readyKeeper(t);
      end.update({ pose, phase: "aim", aim: { x: 0, y: 1, z: 0 }, charge: 0 });
      for (const s of [-1, 1]) {
        const foot = end.group
          .getObjectByName("boot" + s)
          .localToWorld(new THREE.Vector3(s * 0.3, -0.728, -0.05));
        if (!t) feet[s] = foot;
        expect(Math.abs(foot.y)).toBeLessThan(0.012);
        expect(foot.distanceTo(feet[s])).toBeLessThan(0.008);
        const palm = end.group
          .getObjectByName("glove" + s)
          .localToWorld(new THREE.Vector3(s * 0.625, 0.47, -0.155));
        expect(palm.y - pose.y).toBeLessThan(0.23);
        expect(palm.z - pose.z).toBeLessThan(-0.22);
      }
    }
  } finally {
    end.dispose();
  }
});

it("draws the same accuracy envelope the shot samples at every charge level", () => {
  const end = createPenaltyEnd();
  try {
    const aim = { x: 3.48, y: 2.36, z: 4.65 };
    for (const charge of [0, 0.45, 0.85, 0]) {
      end.update({ pose: readyKeeper(0), phase: "aim", aim, charge });
      const edge = end.group.getObjectByName("strike-envelope").geometry.attributes.position;
      const spread = strikeSpread(aim, charge);
      expect((edge.getX(0) + edge.getX(65)) / 2).toBeCloseTo(spread.x, 6);
      expect((edge.getY(16) + edge.getY(81)) / 2).toBeCloseTo(spread.y, 6);
    }
  } finally {
    end.dispose();
  }
});
