import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { keeperAnchors, keeperRig } from "../game/penalty-rig.js";
import { createKeeperImpactSkin } from "./keeper-impact-skin.js";

const gold = 0xeaaa24,
  ochre = 0xb4751b,
  lemon = 0xffda5e,
  ink = 0x16323b;
const teal = 0x29545b,
  latex = 0xf5f4df,
  mint = 0x84d7bd,
  leather = 0x223236;
const skin = 0xb77855,
  lip = 0x855142,
  hair = 0x302724;
const yAxis = new T.Vector3(0, 1, 0);
const v = (a) => new T.Vector3(...a);

// Horizontal elliptical sections with a shared seam. The offset of each ring
// gives the jaw, chest, boots and palms a distinct front and side silhouette.
function loft(rings, sides, shade) {
  const pos = [],
    indices = [],
    colors = [];
  for (const [i, [y, rx, rz, cz = 0, cx = 0]] of rings.entries()) {
    for (let j = 0; j < sides; j++) {
      const a = (Math.PI * 2 * j) / sides,
        sx = Math.sin(a),
        front = Math.cos(a);
      pos.push(cx + rx * sx, y, cz - rz * front);
      const c = new T.Color(typeof shade === "function" ? shade(i, sx, front) : shade);
      colors.push(c.r, c.g, c.b);
      if (i) {
        const l = (i - 1) * sides + j,
          n = (i - 1) * sides + ((j + 1) % sides);
        indices.push(l, l + sides, n, n, l + sides, n + sides);
      }
    }
  }
  // Separate cap normals from the cloth and skin so hems don't acquire radial creases.
  for (const i of [0, rings.length - 1]) {
    const [y, , , cz = 0, cx = 0] = rings[i],
      first = pos.length / 3;
    for (let j = 0; j < sides; j++) {
      const k = 3 * (i * sides + j);
      pos.push(...pos.slice(k, k + 3));
      colors.push(...colors.slice(k, k + 3));
    }
    const center = pos.length / 3;
    pos.push(cx, y, cz);
    colors.push(...colors.slice(first * 3, first * 3 + 3));
    for (let j = 0; j < sides; j++) {
      const a = first + j,
        b = first + ((j + 1) % sides);
      indices.push(center, i ? b : a, i ? a : b);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function along(a, b, profile, shade) {
  const start = v(a),
    delta = v(b).sub(start),
    length = delta.length();
  const g = loft(
    profile.map(([t, w, d = w]) => [t * length, w, d]),
    16,
    shade,
  );
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(yAxis, delta.normalize()));
  return g.translate(...a);
}

function oval(x, y, z, w, h, d, color, tilt = 0) {
  const g = new T.SphereGeometry(1, 16, 12);
  g.scale(w, h, d).rotateZ(tilt).translate(x, y, z);
  g.deleteAttribute("uv");
  const rgb = new T.Color(color),
    colors = [];
  for (let i = 0; i < g.attributes.position.count; i++) colors.push(rgb.r, rgb.g, rgb.b);
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return g;
}

function stripe(a, b, r, color) {
  return along(
    a,
    b,
    [
      [0, r],
      [1, r],
    ],
    color,
  );
}

// Flat fabric transfers follow the jersey front instead of floating above it.
function badge(points, color) {
  const g = new T.BufferGeometry(),
    rgb = new T.Color(color);
  const faces = T.ShapeUtils.triangulateShape(
    points.map(([x, y]) => new T.Vector2(x, y)),
    [],
  );
  g.setIndex(faces.flatMap(([a, b, c]) => [c, b, a]));
  g.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute(
    "color",
    new T.Float32BufferAttribute(
      points.flatMap(() => [rgb.r, rgb.g, rgb.b]),
      3,
    ),
  );
  g.computeVertexNormals();
  return g;
}

function trunk() {
  const chest = [
    [0.072, 0.157, 0.1, 0.008],
    [0.102, 0.176, 0.111, 0.006],
    [0.145, 0.167, 0.109, 0],
    [0.245, 0.159, 0.114, -0.007],
    [0.346, 0.185, 0.128, -0.016],
    [0.439, 0.211, 0.139, -0.025],
    [0.505, 0.227, 0.137, -0.03],
    [0.551, 0.218, 0.125, -0.026],
    [0.577, 0.177, 0.106, -0.022],
    [0.611, 0.098, 0.086, -0.024],
    [0.619, 0.073, 0.068, -0.027],
  ];
  const panel = (i, s, f) =>
    i > 8
      ? ink
      : Math.abs(s) > 0.84 && i < 7
        ? ochre
        : i === 7 && Math.abs(s) > 0.54
          ? lemon
          : f < -0.55
            ? 0xd69722
            : gold;
  const g = [
    loft(chest, 40, panel),
    loft(
      [
        [0.59, 0.082, 0.076, -0.026],
        [0.619, 0.083, 0.072, -0.03],
        [0.651, 0.065, 0.063, -0.037],
        [0.725, 0.07, 0.066, -0.046],
      ],
      24,
      skin,
    ),
    loft(
      [
        [0.593, 0.1, 0.091, -0.025],
        [0.613, 0.09, 0.083, -0.027],
        [0.622, 0.084, 0.077, -0.028],
      ],
      32,
      ink,
    ),
    loft(
      [
        [-0.09, 0.146, 0.105, 0.01],
        [-0.038, 0.184, 0.126, 0.01],
        [0.039, 0.183, 0.125, 0.006],
        [0.085, 0.166, 0.109, 0.008],
        [0.094, 0.162, 0.104, 0.008],
      ],
      28,
      (i) => (i > 2 ? teal : ink),
    ),
  ];
  function print(x, y, delta = 0.002) {
    const hi = chest.findIndex((row) => row[0] >= y),
      a = chest[hi - 1],
      b = chest[hi];
    const t = (y - a[0]) / (b[0] - a[0]),
      mix = (a, b) => a + (b - a) * t;
    return [
      x,
      y,
      mix(a[3], b[3]) - mix(a[2], b[2]) * Math.sqrt(Math.max(0, 1 - (x / mix(a[1], b[1])) ** 2)) - delta,
    ];
  }
  const mark = (points, color) =>
    g.push(
      badge(
        points.map(([x, y]) => print(x, y, 0.004)),
        color,
      ),
    );
  // Match number and a small two-colour shield, both readable at penalty distance.
  mark(
    [
      [0.043, 0.425],
      [0.012, 0.451],
      [-0.022, 0.451],
      [-0.022, 0.323],
      [0.007, 0.323],
      [0.007, 0.418],
      [0.03, 0.401],
    ],
    ink,
  );
  mark(
    [
      [-0.122, 0.513],
      [-0.068, 0.513],
      [-0.071, 0.485],
      [-0.094, 0.467],
      [-0.118, 0.485],
    ],
    ink,
  );
  mark(
    [
      [-0.108, 0.501],
      [-0.084, 0.501],
      [-0.095, 0.48],
    ],
    mint,
  );
  mark(
    [
      [0.073, 0.502],
      [0.12, 0.512],
      [0.112, 0.502],
      [0.073, 0.492],
    ],
    ink,
  );
  mark(
    [
      [-0.064, 0.593],
      [0, 0.56],
      [0.064, 0.593],
      [0, 0.58],
    ],
    ink,
  );
  for (const s of [-1, 1]) {
    const pts = [
      [s * 0.088, 0.593],
      [s * 0.144, 0.571],
      [s * 0.198, 0.547],
    ];
    for (let i = 1; i < pts.length; i++)
      g.push(stripe(print(...pts[i - 1]), print(...pts[i]), 0.004, lemon));
  }
  return g;
}

function head() {
  const g = [
    loft(
      [
        [0.674, 0.043, 0.058, -0.063],
        [0.687, 0.067, 0.081, -0.059],
        [0.715, 0.086, 0.093, -0.054],
        [0.751, 0.103, 0.106, -0.05],
        [0.789, 0.108, 0.111, -0.045],
        [0.825, 0.105, 0.113, -0.039],
        [0.855, 0.107, 0.111, -0.033],
        [0.893, 0.098, 0.095, -0.03],
        [0.918, 0.075, 0.08, -0.031],
        [0.927, 0.038, 0.039, -0.034],
      ],
      32,
      skin,
    ),
  ];
  const crop = loft(
    [
      [0.807, 0.105, 0.11, -0.031],
      [0.851, 0.11, 0.115, -0.034],
      [0.888, 0.106, 0.114, -0.034],
      [0.919, 0.092, 0.096, -0.036],
      [0.94, 0.057, 0.067, -0.038],
      [0.946, 0.018, 0.026, -0.038],
    ],
    32,
    (i) => (i === 0 ? 0x4e3c31 : hair),
  );
  const p = crop.attributes.position;
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 32; j++) {
      const angle = (2 * Math.PI * j) / 32,
        f = Math.cos(angle),
        s = Math.sin(angle),
        k = i * 32 + j;
      const wave = Math.cos(7 * angle + i * 0.65);
      if (!i) {
        p.setY(k, 0.792 + 0.051 * f + 0.021 * Math.max(0, f) ** 3 + 0.006 * s + 0.002 * wave);
        p.setY(6 * 32 + j, p.getY(k));
      } else if (i < 5) {
        p.setXYZ(
          k,
          p.getX(k) - 0.002 * i,
          p.getY(k) + 0.003 * wave + 0.004 * s,
          p.getZ(k) - 0.002 * wave * f,
        );
        const tone = new T.Color(wave > 0.36 ? 0x382d27 : hair);
        crop.attributes.color.setXYZ(k, tone.r, tone.g, tone.b);
      }
    }
  crop.computeVertexNormals();
  g.push(crop);
  for (const s of [-1, 1]) {
    g.push(
      oval(0.104 * s, 0.774, -0.038, 0.018, 0.027, 0.015, skin, -s * 0.12),
      oval(0.044 * s, 0.793, -0.146, 0.023, 0.007, 0.006, 0xb8a090, s * 0.05),
      oval(0.042 * s, 0.795, -0.151, 0.008, 0.006, 0.003, 0x332721),
      oval(0.047 * s, 0.811, -0.143, 0.027, 0.0065, 0.007, hair, s * 0.13),
      oval(0.016 * s, 0.757, -0.157, 0.013, 0.008, 0.01, skin),
    );
  }
  g.push(
    oval(0, 0.772, -0.151, 0.014, 0.032, 0.02, skin),
    oval(0, 0.756, -0.167, 0.016, 0.012, 0.013, skin),
    oval(0, 0.729, -0.151, 0.028, 0.0038, 0.004, lip),
    oval(0, 0.718, -0.146, 0.022, 0.005, 0.004, 0xb36f59),
  );
  return g;
}

function limbs(s) {
  const get = (k) => keeperAnchors[k + s],
    upper = get("sleeve"),
    lower = get("arm"),
    thigh = get("thigh"),
    shin = get("sock");
  const shoulder = [
    along(
      upper.a,
      upper.b,
      [
        [-0.2, 0.04],
        [-0.06, 0.083],
        [0.17, 0.092],
        [0.5, 0.08],
        [0.79, 0.068],
        [1.01, 0.061],
      ],
      (i) => (i === 0 ? ochre : gold),
    ),
    along(
      upper.a,
      upper.b,
      [
        [0.77, 0.069],
        [0.82, 0.068],
        [0.85, 0.066],
      ],
      ink,
    ),
  ];
  const forearm = [
    oval(...lower.a, 0.061, 0.06, 0.059, ink),
    along(
      lower.a,
      lower.b,
      [
        [0, 0.059],
        [0.2, 0.065],
        [0.42, 0.062],
        [0.75, 0.046],
        [1, 0.038],
      ],
      (i) => (i > 2 ? teal : ink),
    ),
  ];
  // A separate thumb and four graded finger stalls, palm facing the shooter.
  const palmOrigin = [s * 0.573, 0.424, -0.146],
    tilt = -s * 0.69;
  const glove = [
    loft(
      [
        [-0.041, 0.041, 0.032],
        [-0.033, 0.052, 0.036],
        [0.009, 0.052, 0.034],
      ],
      18,
      ink,
    ),
    loft(
      [
        [-0.024, 0.053, 0.037],
        [-0.01, 0.054, 0.037],
      ],
      18,
      mint,
    ),
    loft(
      [
        [0, 0.043, 0.028],
        [0.027, 0.06, 0.036],
        [0.074, 0.069, 0.037],
        [0.114, 0.063, 0.03],
        [0.126, 0.05, 0.025],
      ],
      24,
      latex,
    ),
  ];
  for (const [j, len] of [0.06, 0.08, 0.085, 0.07].entries()) {
    const x = s * (j - 1.5) * 0.032;
    glove.push(
      along(
        [x, 0.101, 0],
        [x * 1.23, 0.102 + len, -0.012],
        [
          [0, 0.018, 0.023],
          [0.38, 0.018, 0.022],
          [0.84, 0.016, 0.019],
          [1, 0.008, 0.012],
        ],
        latex,
      ),
    );
  }
  glove.push(
    oval(-s * 0.026, 0.055, -0.027, 0.026, 0.034, 0.012, 0xe0debd, s * 0.26),
    oval(s * 0.018, 0.038, -0.029, 0.025, 0.02, 0.01, 0xe6e1c6, -s * 0.25),
    along(
      [-s * 0.04, 0.039, 0],
      [-s * 0.101, 0.088, -0.02],
      [
        [0, 0.027],
        [0.42, 0.027],
        [0.85, 0.019],
        [1, 0.01],
      ],
      latex,
    ),
  );
  for (const shape of glove) shape.rotateZ(tilt).translate(...palmOrigin);
  const hip = [
    along(
      thigh.a,
      thigh.b,
      [
        [0, 0.09],
        [0.23, 0.105],
        [0.55, 0.102],
        [0.79, 0.085],
        [0.98, 0.069],
      ],
      skin,
    ),
    along(
      thigh.a,
      thigh.b,
      [
        [-0.16, 0.083],
        [0.08, 0.111],
        [0.39, 0.119],
        [0.66, 0.106],
        [0.72, 0.103],
      ],
      (i, sx) => (Math.abs(sx) > 0.88 ? teal : ink),
    ),
  ];
  const calf = [
    oval(...shin.a, 0.072, 0.072, 0.066, skin),
    along(
      shin.a,
      shin.b,
      [
        [0.04, 0.067],
        [0.14, 0.069],
        [0.25, 0.076],
        [0.4, 0.076],
        [0.7, 0.052],
        [1.04, 0.044],
      ],
      (i) => (i === 1 ? lemon : teal),
    ),
  ];
  const boot = loft(
    [
      [-0.728, 0.052, 0.117, -0.059],
      [-0.718, 0.064, 0.14, -0.06],
      [-0.697, 0.064, 0.143, -0.059],
      [-0.676, 0.059, 0.128, -0.047],
      [-0.656, 0.054, 0.095, -0.028],
      [-0.63, 0.048, 0.061, 0.001],
      [-0.617, 0.046, 0.05, 0.009],
    ],
    24,
    (i) => (i < 2 ? 0x537778 : leather),
  ).translate(s * 0.3, 0, 0);
  const shoe = [boot];
  for (let i = 0; i < 3; i++) {
    const z = -0.066 - i * 0.025,
      y = -0.636 - i * 0.01;
    shoe.push(stripe([s * 0.3 - 0.029, y, z], [s * 0.3 + 0.029, y - 0.003, z - 0.011], 0.0038, 0xa0bcb2));
  }
  return {
    ["shoulder" + s]: shoulder,
    ["forearm" + s]: forearm,
    ["glove" + s]: glove,
    ["hip" + s]: hip,
    ["shin" + s]: calf,
    ["boot" + s]: shoe,
  };
}

export function createPenaltyAthlete() {
  const root = new T.Group();
  root.name = "penalty-athlete";
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.83 });
  const bones = {};
  for (const [name, pieces] of Object.entries({
    body: trunk(),
    head: head(),
    ...limbs(-1),
    ...limbs(1),
  })) {
    const mesh = new T.Mesh(mergeGeometries(pieces), material);
    pieces.forEach((g) => g.dispose());
    mesh.name = name;
    root.add(mesh);
    bones[name] = mesh;
  }
  const updateSkin = createKeeperImpactSkin(bones);
  return {
    root,
    pose(pose) {
      updateSkin(pose);
      root.position.set(pose.x, pose.y, pose.z);
      root.rotation.z = pose.roll;
      for (const [key, controlled] of Object.entries(pose.solvedRig || keeperRig(pose))) {
        const b = pose.freeLimbs?.[key] || controlled;
        bones[key].position.copy(b.position);
        bones[key].quaternion.copy(b.rotation);
      }
    },
  };
}
