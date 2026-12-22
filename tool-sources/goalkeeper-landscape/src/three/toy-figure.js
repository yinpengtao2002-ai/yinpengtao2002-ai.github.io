import * as THREE from "three";
import { ARM_OUT, BONES, FIGURE, HAIR_STYLES, UNIT } from "./toy-body.js";
import { createPaint, createVinyl } from "./toy-paint.js";

// The visible body of a match character: the figure sculpted by scripts/toy.
// It is skinned straight onto the joints of the rig (athlete-rig.js), so what
// is drawn is exactly what the poses, the colliders and the replays move.

export const FIGURE_ASSET = "/tools/goalkeeper-landscape/assets/athletes/figure.mesh";

/** Reads figure.mesh: { player, keeper, hair: { style: geometry } }. */
export function parseFigure(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const { parts } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const read = (name) => readPart(buffer.slice(4 + size + parts[name].at, 4 + size + parts[name].at + parts[name].bytes));
  return { player: read("player"), keeper: read("keeper"), hair: Object.fromEntries(HAIR_STYLES.map((h) => [h, read("hair:" + h)])) };
}

function readPart(buffer) {
  const n = new DataView(buffer).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
  let at = (4 + n + 3) & ~3;
  const take = (Type, length) => {
    const a = new Type(buffer, at, length);
    at = (at + a.byteLength + 3) & ~3;
    return a;
  };
  const position = take(Uint16Array, h.v * 3);
  const normal = take(Int16Array, h.v * 3);
  const region = take(Int16Array, h.v * 4);
  const skinIndex = take(Uint8Array, h.v * 4);
  const skinWeight = take(Uint8Array, h.v * 4);
  const index = take(Uint16Array, h.i);
  const g = new THREE.BufferGeometry();
  const RANGE = [1, 30000, 20000, 30000]; // region, occlusion, way down the arm, spare
  g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(position, (x, i) => UNIT * (h.min[i % 3] + (x / 65535) * (h.max[i % 3] - h.min[i % 3]))), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(normal, (x) => x / 32767), 3));
  g.setAttribute("aReg", new THREE.BufferAttribute(Float32Array.from(region, (x, i) => x / RANGE[i % 4]), 4));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(skinIndex), 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(new Uint8Array(skinWeight), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
  g.userData = h.form;
  return g;
}

let figure = null;

export function loadFigure(url = FIGURE_ASSET) {
  if (typeof document === "undefined") return Promise.reject(new Error("no browser"));
  if (!figure) {
    const attempt = (left) => fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        return r.arrayBuffer();
      })
      .then(parseFigure)
      .catch((error) => {
        if (!left) throw error;
        return new Promise((next) => setTimeout(next, 800)).then(() => attempt(left - 1));
      });
    figure = attempt(2);
    figure.catch(() => { figure = null; });
  }
  return figure;
}

// Where every joint was while sculpting (metres at BASE_HEIGHT), inverted.
function bindInverses() {
  const F = FIGURE;
  const out = {};
  const put = (name, [x, y, z], turn = 0) => {
    out[name] = new THREE.Matrix4().makeRotationZ(turn).setPosition(x * UNIT, y * UNIT, z * UNIT).invert();
  };
  for (const j of ["pelvis", "spine", "chest"]) put(j, [0, F[j], 0]);
  put("neck", F.neck);
  put("head", F.head);
  for (const [k, side] of [["L", 1], ["R", -1]]) {
    const [x, y, z] = F.shoulder;
    const turn = side * ARM_OUT;
    const down = (d) => [side * (x + Math.sin(ARM_OUT) * d), y - Math.cos(ARM_OUT) * d, z];
    put("clav" + k, [side * F.clav[0], F.clav[1], F.clav[2]]);
    put("shoulder" + k, down(0), turn);
    put("elbow" + k, down(F.upper), turn);
    put("wrist" + k, down(F.upper + F.fore), turn);
    put("hip" + k, [side * F.hip[0], F.hip[1], F.hip[2]]);
    put("knee" + k, [side * F.hip[0], F.knee, F.hip[2]]);
    put("ankle" + k, [side * F.hip[0], F.ankle, F.hip[2]]);
  }
  return out;
}

// The two bones of each limb that lengthen when it reaches past itself, and
// the joint whose offset says how far.
const STRETCHY = [["shoulder", "elbow"], ["elbow", "wrist"], ["hip", "knee"], ["knee", "ankle"]]
  .flatMap(([bone, next]) => ["L", "R"].map((k) => [bone + k, next + k]));

export function createFigure(library, athlete, { look, lean = false, hairShadow = true }) {
  const { kit, joints, lengths } = athlete;
  const body = kit.role === "keeper" ? library.keeper : library.player;
  const paint = createPaint(kit, body.userData);
  const material = createVinyl(paint.uniforms, { lean });
  const inverses = bindInverses();
  const bones = BONES.map((name) => joints[name]);
  const size = new THREE.Matrix4().makeScale(lengths.scale, lengths.scale, lengths.scale);
  const rest = Object.fromEntries(BONES.map((name) => [name, inverses[name].clone().premultiply(size)]));
  const skeleton = new THREE.Skeleton(bones, BONES.map((name) => rest[name].clone()));

  const mesh = new THREE.SkinnedMesh(body, material);
  mesh.name = athlete.root.name + "-figure";
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  athlete.root.add(mesh);
  mesh.bind(skeleton, new THREE.Matrix4());

  const hair = new THREE.Mesh(library.hair.wave, material);
  hair.name = athlete.root.name + "-hair";
  hair.castShadow = hairShadow;
  hair.receiveShadow = true;
  hair.frustumCulled = false;
  hair.matrixAutoUpdate = false;
  hair.matrix.copy(rest.head);
  joints.head.add(hair);

  const stretch = new THREE.Matrix4();
  const restLength = Object.fromEntries(STRETCHY.map(([, next]) => [next, lengths.rest[next]]));

  function setLook(next) {
    paint.dress(next);
    hair.geometry = library.hair[next.hairStyle] || library.hair.wave;
  }
  setLook(look);

  return {
    mesh,
    hair,
    setLook,
    /** Lengthens the limbs that the last pose stretched. */
    sync() {
      for (const [bone, next] of STRETCHY) {
        const k = -joints[next].position.y / restLength[next];
        skeleton.boneInverses[BONES.indexOf(bone)].copy(rest[bone]).premultiply(stretch.makeScale(1, k, 1));
      }
    },
    setHairShadow(on) {
      hair.castShadow = on;
    },
    dispose() {
      mesh.removeFromParent();
      hair.removeFromParent();
      skeleton.dispose();
      material.dispose();
    },
  };
}
