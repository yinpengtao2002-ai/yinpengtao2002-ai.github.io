import * as THREE from "three";

// Sample closed sections along the piece. Padded faces have continuous
// normals across the crown instead of a flat cap with an extruded rim.
function loft(sections, vertex, sides = 32) {
  const positions = [],
    uvs = [],
    indices = [];
  function emit(x, y, z) {
    positions.push(x, y, z);
    uvs.push((x + 0.4) * 2.4, (y + 0.5) * 2.4);
  }
  for (const row of sections) {
    for (let j = 0; j < sides; j++) {
      const angle = (2 * Math.PI * j) / sides;
      emit(...vertex(row, Math.cos(angle), Math.sin(angle)));
    }
  }
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides);
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  for (const i of [0, sections.length - 1]) {
    const center = positions.length / 3;
    emit(...vertex(sections[i], 0, 0));
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides);
      indices.push(center, i === 0 ? a : b, i === 0 ? b : a);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const PALM = [
  [0, 0.64, 0.45],
  [0.025, 0.77, 0.64],
  [0.1, 0.84, 0.81],
  [0.28, 0.91, 0.96],
  [0.52, 0.99, 1],
  [0.74, 1, 0.98],
  [0.89, 0.98, 0.86],
  [0.97, 0.9, 0.67],
  [1, 0.78, 0.48],
];
const YOKE = [
  [0, 0.12, 0.16],
  [0.06, 0.23, 0.38],
  [0.22, 0.44, 0.65],
  [0.48, 0.72, 0.85],
  [0.68, 0.96, 1],
  [0.8, 1, 0.93],
  [0.91, 0.93, 0.78],
  [0.98, 0.78, 0.45],
  [1, 0.61, 0.25],
];
const BAND = [
  [0, 0.9, 0.86],
  [0.05, 0.97, 0.96],
  [0.14, 1, 1],
  [0.86, 1, 1],
  [0.95, 0.97, 0.96],
  [1, 0.9, 0.86],
];

export function paddedPanel(width, height, depth, kind = "palm", hand = 1) {
  const moulded = kind === "yoke";
  const profile = moulded ? YOKE : kind === "band" ? BAND : PALM;
  const rows = moulded
    ? profile.flatMap((row, i) => {
        const next = profile[i + 1];
        return next
          ? [0, 0.25, 0.5, 0.75].map((f) =>
              row.map((v, j) => v + (next[j] - v) * f),
            )
          : [row];
      })
    : profile;
  const printUV = [];
  const geometry = loft(
    rows,
    ([t, w, d], c, s) => {
      const shift = kind === "yoke" ? hand * (t - 1) * width * 0.28 : 0;
      const u = 0.5 + 0.5 * hand * Math.sign(c) * Math.abs(c) ** 0.8;
      let relief = 0;
      if (moulded) {
        printUV.push(u, t);
        const across = (u - 0.5) * 4.1 + 0.18 * (1 - t);
        const lobes = 0.5 + 0.5 * Math.cos(across * 2 * Math.PI + Math.PI);
        relief =
          0.011 * lobes * Math.exp(-((t - 0.79) ** 2) / 0.035) * Math.max(0, s);
      }
      const knuckleArc = moulded
        ? 0.02 * t ** 2 * (1 - 4 * (u - 0.48) ** 2) - 0.012 * t * (1 - u)
        : 0;
      return [
        width * w * (u - 0.5) * hand + shift,
        (t - 0.5) * height + knuckleArc,
        depth * d * 0.5 * Math.sign(s) * Math.abs(s) ** 0.76 + relief,
      ];
    },
    moulded ? 80 : 32,
  );
  if (moulded)
    geometry.setAttribute("uv1", new THREE.Float32BufferAttribute(printUV, 2));
  return geometry;
}

let mouldPrint;
export function dorsalPrint() {
  if (mouldPrint) return mouldPrint;
  const size = 512,
    data = new Uint8Array(size * size * 4);
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const chalk = [227, 231, 225],
    coral = [218, 78, 49],
    charcoal = [71, 82, 84];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1),
        v = y / (size - 1),
        i = (y * size + x) * 4;
      const grain =
        ((Math.imul((i + 3) ^ (i >>> 5), 0x45d9f3b) >>> 17) % 13) - 6;
      const cut = v - (0.21 + 0.49 * u ** 1.55 + 0.018 * Math.sin(5 * u));
      const flash = clamp((0.046 - Math.abs(cut)) * size);
      const piping = clamp((0.01 - Math.abs(cut + 0.082)) * size);
      const edge = Math.min(u, 1 - u);
      const stitch =
        clamp((0.006 - Math.abs(edge - 0.11)) * size) *
        clamp((0.3 - Math.abs(((v * 32) % 1) - 0.5)) * 10) *
        clamp((v - 0.13) * 20);
      const dot = Math.hypot(((u * 29) % 1) - 0.5, ((v * 20) % 1) - 0.5);
      const grip =
        clamp((0.16 - dot) * 20) *
        clamp((cut - 0.08) * 14) *
        clamp((0.92 - v) * 18);
      const shade = 1 - 0.25 * stitch - 0.16 * grip;
      for (let c = 0; c < 3; c++) {
        let base = chalk[c] + grain;
        base += (coral[c] - base) * flash;
        base += (charcoal[c] - base) * piping;
        data[i + c] = base * shade;
      }
      data[i + 3] = 255;
    }
  mouldPrint = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  mouldPrint.channel = 1;
  mouldPrint.colorSpace = THREE.SRGBColorSpace;
  mouldPrint.generateMipmaps = true;
  mouldPrint.minFilter = THREE.LinearMipmapLinearFilter;
  mouldPrint.magFilter = THREE.LinearFilter;
  mouldPrint.anisotropy = 8;
  mouldPrint.needsUpdate = true;
  return mouldPrint;
}

export function rolledFinger(
  bottomWidth,
  topWidth,
  height,
  depth,
  flex = false,
) {
  const radius = Math.min(topWidth * 0.47, height * 0.23);
  const rows = [
    [0, 0.66, 0.4],
    [0.035, 0.83, 0.66],
    [0.12, 0.98, 0.93],
    [0.25, 1, 1],
    [0.39, 0.97, 0.99],
    [0.43, 0.95, flex ? 0.61 : 0.97],
    [0.48, 0.96, 0.99],
    [0.59, 0.96, 1],
    [0.64, 0.94, flex ? 0.7 : 0.98],
    [0.7, 0.95, 1],
  ].map(([t, w, d]) => [
    height * t,
    (bottomWidth + (topWidth - bottomWidth) * t) * w,
    depth * d,
  ]);
  for (let j = 0; j <= 8; j++) {
    const a = (j * Math.PI) / 16;
    const round = Math.max(0.015, Math.cos(a));
    rows.push([
      height - radius + radius * Math.sin(a),
      topWidth * round,
      depth * round,
    ]);
  }
  const colors = [];
  const geometry = loft(rows, ([y, w, d], c, s) => {
    if (flex) {
      const t = y / height;
      const crease = Math.max(
        Math.exp(-((t - 0.43) ** 2) / 0.00039),
        Math.exp(-((t - 0.64) ** 2) / 0.00032),
      );
      const shade = 1 - 0.27 * crease * Math.max(0, s);
      colors.push(shade, shade, shade);
    }
    return [
      w * 0.5 * c,
      y - height * 0.5,
      d * 0.5 * s - 0.014 * (y / height) ** 2,
    ];
  });
  if (flex)
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

export function sweptThumb(layout, width, depth, dorsal = false) {
  const { root, joint, tip } = layout;
  // The quadratic passes through the anatomical joint at its arc fraction.
  const mid =
    layout.proximalLength / (layout.proximalLength + layout.distalLength);
  const k = 2 * mid * (1 - mid);
  const qx = (joint.x - (1 - mid) ** 2 * root.x - mid ** 2 * tip.x) / k;
  const qy = (joint.y - (1 - mid) ** 2 * root.y - mid ** 2 * tip.y) / k;
  const rows = Array.from({ length: 25 }, (_, i) => i / 24);
  return loft(rows, (u, c, s) => {
    const t = dorsal ? 0.07 + u * 0.85 : u,
      v = 1 - t;
    const x = v * v * root.x + 2 * v * t * qx + t * t * tip.x;
    const y = v * v * root.y + 2 * v * t * qy + t * t * tip.y;
    const dx = v * (qx - root.x) + t * (tip.x - qx),
      dy = v * (qy - root.y) + t * (tip.y - qy);
    const len = Math.hypot(dx, dy);
    const cap = Math.sqrt(
      Math.max(0.0003, 1 - Math.max(0, (u - 0.77) / 0.23) ** 2),
    );
    const w = width * 0.5 * (1 - 0.19 * u) * cap;
    return [
      x + (dy / len) * c * w,
      y - (dx / len) * c * w,
      depth * 0.5 * (1 - 0.13 * u) * cap * s +
        0.014 * Math.sin(t * Math.PI) +
        (dorsal ? 0.033 : 0),
    ];
  });
}
