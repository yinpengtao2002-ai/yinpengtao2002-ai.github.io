import { expect, it } from "vitest";
import * as THREE from "three";
import { createPenaltyEnd } from "../src/three/penalty-end.js";
import { KEEPER_PARTS, readyKeeper, strikeSpread } from "../src/game/player-penalty.js";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import { chooseDive, playerShot } from "../src/game/player-penalty.js";
import { keeperBone } from "../src/game/penalty-rig.js";

it("keeps the articulated model on its colliders before, during and after landing", async () => {
  const w = await createRapierGoalkeeperWorld(), end = createPenaltyEnd();
  try {
    const ready = readyKeeper(0), aim = {x:2.8,y:2.1,z:ready.z};
    w.setPenaltyKeeper(ready); w.drivePenaltyDive(chooseDive(playerShot(aim,.2,()=>0),ready,"hard",0));
    let worst = 0, sample;
    for (let tick=1;tick<=270;tick++) {
      w.step(1/120);
      if(tick%6) continue;
      end.update({pose:w.getPenaltyPose(),aim,phase:"flight",charge:0});
      for (const [name,,a,b] of KEEPER_PARTS) {
        const key=keeperBone(name);
        if(key==="body") continue;
        const center = new THREE.Vector3(...a).lerp(new THREE.Vector3(...b),.5);
        end.group.getObjectByName(key).localToWorld(center);
        const part=[...w.opponent.parts.values()].find(p=>p.key===key);
        const p=part.collider.translation();
        const delta = center.distanceTo(new THREE.Vector3(p.x,p.y,p.z));
        if (delta > worst) { worst=delta; sample=key+" at tick "+tick; }
      }
    }
    expect(worst, sample).toBeLessThan(.018);
  } finally {end.dispose();w.dispose();}
});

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

it("grounds the two standing boots, fading their contact shadows when the keeper leaves the turf", () => {
  const end = createPenaltyEnd(), pose = readyKeeper(.24);
  const kick = { pose, phase: "flight", aim: {x:0,y:1,z:0}, charge:0 };
  try {
    end.update(kick);
    const mesh = end.group.getObjectByName("keeper-contact-shadows");
    expect(mesh?.isInstancedMesh).toBe(true);
    const alpha = mesh.geometry.attributes.contactOpacity;
    expect(alpha.getX(1)).toBeGreaterThan(.24);
    expect(alpha.getX(2)).toBeGreaterThan(.24);
    end.update({...kick, pose:{...pose,y:pose.y+1}});
    expect(alpha.getX(1)).toBe(0);
    expect(alpha.getX(2)).toBe(0);
    expect(alpha.getX(0)).toBeGreaterThan(0);
  } finally { end.dispose(); }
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

it.each([0,.6,1.2,-2.8])("keeps the visible boots and shins above turf on a low save at x=%s", async (x) => {
  const end=createPenaltyEnd(),w=await createRapierGoalkeeperWorld();
  try {
    const ready=readyKeeper(.5),aim={x,y:.2,z:4.65};
    w.setPenaltyKeeper(ready);w.drivePenaltyDive(chooseDive(playerShot(aim,.44,()=>0),ready,"hard",.18));
    let minY=Infinity;
    for(let tick=1;tick<=240;tick++){
      w.step(1/120);
      if(tick%3)continue;
      end.update({pose:w.getPenaltyPose(),aim,phase:"flight",charge:0});end.group.updateMatrixWorld(true);
      for(const name of ["boot-1","boot1","shin-1","shin1"]){
        const mesh=end.group.getObjectByName(name),p=mesh.geometry.attributes.position.array,e=mesh.matrixWorld.elements;
        for(let j=0;j<p.length;j+=6)minY=Math.min(minY,e[1]*p[j]+e[5]*p[j+1]+e[9]*p[j+2]+e[13]);
      }
    }
    expect(minY).toBeGreaterThan(-.025);
  } finally {end.dispose();w.dispose();}
});
