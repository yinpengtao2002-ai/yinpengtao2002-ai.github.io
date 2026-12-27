import * as THREE from "three";
import {
  GOAL_CAGE_POINTS,
  GOAL_FRAME_SEGMENTS,
  GOAL_NET_GEOMETRY,
  GOAL_NET_GRID,
  getGoalNetPocketVertex,
  getGoalRoofHeightAtZ,
  getGoalSideHalfWidthAtZ,
  isInsideCage,
} from "../physics/goal-net-geometry.js";

const { netPlaneZ, cageDepth, halfWidth, height, rearHeight, frameRadius } = GOAL_NET_GEOMETRY;
const UP = new THREE.Vector3(0, 1, 0);

// ---- the cloth -------------------------------------------------------------

// Each panel is a grid of knots: point(u, v) at rest, the axis it faces, and
// how strongly its cords show from the keeper's own camera behind the net.
const PANELS = [
  {
    name: "rear", axis: 2, sign: 1, columns: GOAL_NET_GRID.widthDivisions, rows: GOAL_NET_GRID.rearHeightDivisions,
    point(u, v) {
      const p = getGoalNetPocketVertex((u - 0.5) * 2 * GOAL_NET_GEOMETRY.rearHalfWidth, (v - 0.5) * rearHeight);
      return [p.x, p.y + rearHeight / 2, p.z + netPlaneZ + GOAL_NET_GEOMETRY.shellOffsetZ];
    },
    // Faint in the middle: the ball has to be read through it.
    keeperAlpha(u, v) {
      const edge = THREE.MathUtils.smoothstep(Math.max(Math.abs(u - 0.5) * 2, Math.abs(v - 0.5) * 1.56), 0.12, 0.92);
      const top = THREE.MathUtils.smoothstep(v, 0.74, 1);
      return 0.13 * Math.max(0.075 + 0.925 * edge, 0.075 + 0.745 * top);
    },
  },
  ...[-1, 1].map((sign) => ({
    name: sign < 0 ? "left" : "right", axis: 0, sign, columns: GOAL_NET_GRID.depthDivisions, rows: GOAL_NET_GRID.frontHeightDivisions,
    point(u, v) {
      const z = netPlaneZ + u * cageDepth;
      const sag = Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 0.028;
      return [sign * getGoalSideHalfWidthAtZ(z), v * getGoalRoofHeightAtZ(z) - sag, z];
    },
    keeperAlpha: () => 0.14,
  })),
  {
    name: "top", axis: 1, sign: 1, columns: GOAL_NET_GRID.widthDivisions, rows: GOAL_NET_GRID.depthDivisions,
    point(u, v) {
      const z = netPlaneZ + v * cageDepth;
      const sag = Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 0.065;
      return [(u - 0.5) * 2 * getGoalSideHalfWidthAtZ(z), getGoalRoofHeightAtZ(z) - sag, z];
    },
    keeperAlpha: () => 0.1,
  },
];

const STEP = 1 / 240;
const SPREAD = (9 / GOAL_NET_GRID.targetCellSize) ** 2; // a jolt runs through the net at 9 m/s
const HANG = 26; // 1/s^2, its own weight pulling it back into shape
const LOSS = 2.4; // 1/s
const FRICTION = 26; // 1/s, takes out knot-to-knot jitter
const BALL = 0.135; // the ball with a cord's thickness round it

/**
 * The net as one piece of cloth: four panels sewn together, tied to the posts,
 * the bar and the ground. Wherever the ball leans on it, it gives way; after
 * that it swings and settles by itself.
 */
export function createNetCloth() {
  const rest = [];
  const known = new Map();
  const panels = PANELS.map((panel) => {
    const nodes = [];
    for (let row = 0; row <= panel.rows; row += 1) {
      for (let column = 0; column <= panel.columns; column += 1) {
        const p = panel.point(column / panel.columns, row / panel.rows);
        const key = p.map((n) => Math.round(n * 200)).join();
        if (!known.has(key)) {
          known.set(key, rest.length / 3);
          rest.push(...p);
        }
        nodes.push(known.get(key));
      }
    }
    return { ...panel, nodes };
  });
  const count = rest.length / 3;
  const links = Array.from({ length: count }, () => new Set());
  for (const { nodes, columns, rows } of panels) {
    const wide = columns + 1;
    for (let i = 0; i < nodes.length; i += 1) {
      const right = i % wide < columns ? nodes[i + 1] : null;
      const above = i < wide * rows ? nodes[i + wide] : null;
      for (const other of [right, above]) {
        if (other == null) continue;
        links[nodes[i]].add(other);
        links[other].add(nodes[i]);
      }
    }
  }
  const neighbours = new Int32Array(count * 4).fill(-1);
  links.forEach((set, i) => [...set].forEach((other, k) => { neighbours[i * 4 + k] = other; }));
  const free = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) free[i] = rest[i * 3 + 1] > 0.02 && rest[i * 3 + 2] > netPlaneZ + 0.03 ? 1 : 0;

  const moved = new Float32Array(count * 3); // metres from rest
  const speed = new Float32Array(count * 3);
  const force = new Float32Array(count * 3);
  const last = new Map(); // where each ball was, and the last knock it gave from outside
  let awake = false;

  function reset() {
    moved.fill(0);
    speed.fill(0);
    last.clear();
    awake = false;
  }

  function swing(h) {
    for (let i = 0; i < count; i += 1) {
      if (!free[i]) continue;
      for (let axis = 0; axis < 3; axis += 1) {
        const at = i * 3 + axis;
        let pull = 0;
        let rub = 0;
        for (let k = 0; k < 4; k += 1) {
          const other = neighbours[i * 4 + k];
          if (other < 0) continue;
          pull += moved[other * 3 + axis] - moved[at];
          rub += speed[other * 3 + axis] - speed[at];
        }
        force[at] = pull * SPREAD - moved[at] * HANG - speed[at] * LOSS + rub * FRICTION;
      }
    }
    let most = 0;
    for (let at = 0; at < moved.length; at += 1) {
      speed[at] += force[at] * h;
      moved[at] += speed[at] * h;
      most = Math.max(most, Math.abs(moved[at]), Math.abs(speed[at]) * 0.1);
    }
    return most;
  }

  // The cords lie against the outside of the ball.
  function press(ball, velocity) {
    let touched = false;
    for (const { nodes, axis, sign } of panels) {
      const a = (axis + 1) % 3;
      const b = (axis + 2) % 3;
      for (const node of nodes) {
        if (!free[node]) continue;
        const at = node * 3;
        const da = rest[at + a] + moved[at + a] - ball[a];
        const db = rest[at + b] + moved[at + b] - ball[b];
        const r2 = da * da + db * db;
        if (r2 >= BALL * BALL) continue;
        const out = (ball[axis] - rest[at + axis]) * sign + Math.sqrt(BALL * BALL - r2);
        if (moved[at + axis] * sign >= out) continue;
        moved[at + axis] = out * sign;
        speed[at + axis] = velocity[axis];
        touched = true;
      }
    }
    return touched;
  }

  function knock(contact) {
    const panel = panels.find((p) => p.name === contact.panel);
    if (!panel) return;
    const { x, y, z } = contact.point;
    const push = Math.min(5, contact.strength * 0.35);
    for (const node of new Set(panel.nodes)) {
      const at = node * 3;
      const far = Math.hypot(rest[at] - x, rest[at + 1] - y, rest[at + 2] - z);
      if (free[node] && far < 0.4) speed[at + panel.axis] -= panel.sign * push * (1 - far / 0.4);
    }
    awake = true;
  }

  /** `balls`: [{ key, position, contact }], `contact` being that ball's netContact. */
  function step(dt, balls = []) {
    if (dt <= 0) return awake;
    const steps = Math.max(1, Math.ceil(dt / STEP));
    const h = dt / steps;
    const pressing = [];
    for (const { key, position, contact } of balls) {
      if (!position) continue;
      const now = [position.x, position.y, position.z];
      const before = last.get(key);
      if (contact?.point && !contact.inside) {
        const hit = contact.eventId + ":" + contact.impactCount;
        if (before?.hit !== hit) knock(contact);
        last.set(key, { at: now, hit });
        continue;
      }
      const from = before && Math.hypot(...now.map((n, i) => n - before.at[i])) < 45 * dt + 0.3 ? before.at : now;
      last.set(key, { at: now, hit: before?.hit });
      if (contact?.inside || isInsideCage(position)) pressing.push({ from, now, velocity: now.map((n, i) => (n - from[i]) / dt) });
    }
    if (!awake && !pressing.length) return false;
    let most = 0;
    let touched = false;
    for (let i = 1; i <= steps; i += 1) {
      if (awake) most = swing(h);
      for (const { from, now, velocity } of pressing) {
        const t = i / steps;
        if (press(now.map((n, k) => from[k] + (n - from[k]) * t), velocity)) touched = awake = true;
      }
    }
    if (awake && !touched && most < 0.002) {
      moved.fill(0);
      speed.fill(0);
      awake = false;
    }
    return true;
  }

  return { rest, moved, panels, step, reset, isAwake: () => awake };
}

// ---- how it looks ----------------------------------------------------------

// One mesh of the net, repeated. Seen from far off its smaller copies average
// the cords out, so the net thins to a veil instead of shimmering.
function createCordTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = Math.min(x, size - x) / size;
      const dy = Math.min(y, size - y) / size;
      const cord = Math.exp(-((Math.min(dx, dy) / 0.09) ** 2));
      const knot = Math.exp(-(dx * dx + dy * dy) / 0.0038);
      const at = (y * size + x) * 4;
      data[at] = data[at + 1] = data[at + 2] = 255;
      data[at + 3] = Math.min(238, Math.round(cord * 202 + knot * 34));
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  return texture;
}

export function createGoalNet() {
  const cloth = createNetCloth();
  const nodeOf = [];
  const uvs = [];
  const alphas = [];
  const indices = [];
  for (const panel of cloth.panels) {
    const first = nodeOf.length;
    const wide = panel.columns + 1;
    panel.nodes.forEach((node, i) => {
      const column = i % wide;
      const row = Math.floor(i / wide);
      nodeOf.push(node);
      uvs.push(column, row);
      alphas.push(panel.keeperAlpha(column / panel.columns, row / panel.rows));
      if (column < panel.columns && row < panel.rows) {
        const a = first + i;
        indices.push(a, a + 1, a + wide + 1, a, a + wide + 1, a + wide);
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(new Float32Array(nodeOf.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const stretch = new THREE.Float32BufferAttribute(new Float32Array(nodeOf.length), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("stretch", stretch);
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("keeperAlpha", new THREE.Float32BufferAttribute(alphas, 1));
  geometry.setIndex(indices);

  function draw() {
    nodeOf.forEach((node, i) => {
      const at = node * 3;
      const [x, y, z] = [cloth.moved[at], cloth.moved[at + 1], cloth.moved[at + 2]];
      position.setXYZ(i, cloth.rest[at] + x, cloth.rest[at + 1] + y, cloth.rest[at + 2] + z);
      stretch.setX(i, Math.hypot(x, y, z));
    });
    position.needsUpdate = stretch.needsUpdate = true;
  }
  draw();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      cords: { value: createCordTexture() },
      tint: { value: new THREE.Color("#eef4f1") },
      // 0: the keeper's own view, through the back of the net. 1: any other camera.
      shown: { value: 0 },
    },
    vertexShader: `
      attribute float stretch;
      attribute float keeperAlpha;
      uniform float shown;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = uv;
        // Cords the ball has pulled out show up, wherever they are.
        vAlpha = mix(keeperAlpha, 0.42, shown) + 0.24 * smoothstep(0.02, 0.3, stretch);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D cords;
      uniform vec3 tint;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float alpha = texture2D(cords, vUv).a * vAlpha;
        if (alpha < 0.0035) discard;
        gl_FragColor = vec4(tint, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  material.toneMapped = false;
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "goal-net";
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;

  return {
    mesh,
    cloth,
    step(dt, balls) {
      if (cloth.step(dt, balls)) draw();
    },
    reset() {
      cloth.reset();
      draw();
    },
    setShown(value) {
      material.uniforms.shown.value = value;
    },
  };
}

// ---- the whole goal --------------------------------------------------------

function tube(name, start, end, radius, material) {
  const from = new THREE.Vector3(start.x, start.y, start.z);
  const along = new THREE.Vector3(end.x, end.y, end.z).sub(from);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, along.length(), radius > 0.02 ? 24 : 6), material);
  mesh.name = name;
  mesh.position.copy(from).addScaledVector(along, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, along.normalize());
  return mesh;
}

export function createGoalAndNet() {
  const group = new THREE.Group();
  group.name = "goal";
  const white = new THREE.MeshPhysicalMaterial({ color: "#dfe3e1", roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.6 });
  for (const { name, start, end } of GOAL_FRAME_SEGMENTS) group.add(tube("goal-frame-" + name.replace("front-", ""), start, end, frameRadius, white));
  for (const side of [-1, 1]) {
    const corner = new THREE.Mesh(new THREE.SphereGeometry(frameRadius, 20, 14), white);
    corner.name = "goal-frame-corner-" + (side < 0 ? "left" : "right");
    corner.position.set(side * halfWidth, height, netPlaneZ);
    group.add(corner);
  }

  // The poles that hold the net up stand well behind it, a rope to each corner.
  const supports = new THREE.Group();
  supports.name = "goal-net-supports";
  const dark = new THREE.MeshStandardMaterial({ color: "#2b3238", roughness: 0.6, metalness: 0.2 });
  const rope = new THREE.MeshStandardMaterial({ color: "#cfd6d3", roughness: 0.9 });
  for (const corner of [GOAL_CAGE_POINTS.rearTopLeft, GOAL_CAGE_POINTS.rearTopRight]) {
    const side = corner.x < 0 ? "left" : "right";
    const foot = { x: corner.x + Math.sign(corner.x) * 0.55, y: 0, z: corner.z + 1.35 };
    const head = { ...foot, y: 2.75 };
    supports.add(tube("goal-net-pole-" + side, foot, head, 0.032, dark), tube("goal-net-rope-" + side, head, corner, 0.008, rope));
  }
  group.add(supports);

  const shade = new THREE.MeshBasicMaterial({ color: "#17242b", transparent: true, opacity: 0.22, depthWrite: false });
  for (const [name, x, z, wide, deep] of [
    ["left-post", -halfWidth, netPlaneZ + 0.02, 0.28, 0.12],
    ["right-post", halfWidth, netPlaneZ + 0.02, 0.28, 0.12],
  ]) {
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 32), shade);
    shadow.name = "goal-contact-shadow-" + name;
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(wide, deep, 1);
    shadow.position.set(x, 0.008, z);
    group.add(shadow);
  }

  const net = createGoalNet();
  group.add(net.mesh);
  return { group, net, supports };
}
