import * as T from "three";
import { keeperAnchors } from "../game/penalty-rig.js";
import { createContactShadowGeometry } from "./training-ground.js";

export function createKeeperShadow(athlete) {
  const lobes = [];
  for (const [part, bone, radius, width, depth] of [
    ["boot", "boot", .071, .17, .22], ["glove", "glove", .088, .19, .16],
    ["thigh", "hip", .108, .31, .21], ["sleeve", "shoulder", .091, .25, .18],
  ]) {
    for (const side of [-1, 1]) {
      const {a, b} = keeperAnchors[part + side];
      lobes.push({ mesh: athlete.getObjectByName(bone + side), radius, width, depth,
        center: new T.Vector3(...a).lerp(new T.Vector3(...b), .5) });
    }
  }
  const geometry = createContactShadowGeometry(1), count = 1 + lobes.length;
  const alpha = new T.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("contactOpacity", alpha);
  const material = new T.MeshBasicMaterial({color:0x162720,vertexColors:true,transparent:true,depthWrite:false});
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = "attribute float contactOpacity;\n" + shader.vertexShader.replace(
      "#include <color_vertex>", "#include <color_vertex>\n vColor.a *= contactOpacity;");
  };
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.name = "keeper-contact-shadows";
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const stamp = new T.Object3D(), at = new T.Vector3();
  stamp.rotation.x = -Math.PI / 2;
  function place(i, x, z, w, d, opacity) {
    stamp.position.set(x, .008, z);
    stamp.scale.set(w, d, 1);
    stamp.updateMatrix(); mesh.setMatrixAt(i, stamp.matrix); alpha.setX(i, opacity);
  }
  return {
    mesh,
    update(pose) {
      const height = Math.max(0, pose.y - .52);
      place(0, pose.x - .12 * Math.sin(pose.roll), pose.z,
        .67 + .55 * Math.abs(Math.sin(pose.roll)), .34 + .17 * height, .28 / (1 + 1.6 * height));
      athlete.updateMatrixWorld(true);
      lobes.forEach(({mesh: limb, center, radius, width, depth}, i) => {
        at.copy(center).applyMatrix4(limb.matrixWorld);
        const gap = Math.max(0, at.y - radius), weight = Math.max(0, 1 - gap / .24);
        place(i + 1, at.x, at.z, width + .2 * gap, depth + .2 * gap, .42 * weight * weight);
      });
      mesh.instanceMatrix.needsUpdate = alpha.needsUpdate = true;
    },
  };
}
