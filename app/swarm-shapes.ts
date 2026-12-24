/**
 * The four formations the hero swarm assembles into, as point clouds.
 *
 * Each formation is described as primitives — line, curve, ring, filled area —
 * and then sampled into exactly `count` points. Every particle therefore has
 * a seat in all four, which is what lets the shader fly it from one to the
 * next without anything being worked out per frame.
 *
 * Coordinates are a box roughly x -1..1, y -0.75..0.75, with a little z so
 * the slow turn of the whole thing reads as depth.
 */

export const SHAPES = [
  "automation",
  "ai and agents",
  "full-stack product",
  "vision",
] as const;

type V3 = [number, number, number];
type Prim = { w: number; at: (u: number, v: number) => V3 };

const TAU = Math.PI * 2;

/** How much line a filled area is worth, so fills are not starved of points. */
const AREA = 42;

/** Seeded, so the formations are the same on every load. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const seg = (a: V3, b: V3, k = 1): Prim => ({
  w: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * k,
  at: (u) => [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
  ],
});

/** A left-to-right S-curve: leaves flat, arrives flat. */
const curve = (a: V3, b: V3, k = 1): Prim => {
  const cp = (b[0] - a[0]) * 0.5;
  return {
    w: Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.1 * k,
    at: (t) => {
      const m = 1 - t;
      const x =
        m * m * m * a[0] +
        3 * m * m * t * (a[0] + cp) +
        3 * m * t * t * (b[0] - cp) +
        t * t * t * b[0];
      const y =
        m * m * m * a[1] + 3 * m * m * t * a[1] + 3 * m * t * t * b[1] + t * t * t * b[1];
      return [x, y, a[2] + (b[2] - a[2]) * t];
    },
  };
};

const ring = (c: V3, r: number, k = 1, a0 = 0, a1 = TAU): Prim => ({
  w: r * Math.abs(a1 - a0) * k,
  at: (u) => {
    const a = a0 + (a1 - a0) * u;
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), c[2]];
  },
});

const disc = (c: V3, r: number, k = 1): Prim => ({
  w: Math.PI * r * r * AREA * k,
  at: (u, v) => {
    const rr = r * Math.sqrt(u);
    const a = TAU * v;
    return [c[0] + rr * Math.cos(a), c[1] + rr * Math.sin(a), c[2]];
  },
});

const fill = (x0: number, y0: number, x1: number, y1: number, z: number, k = 1): Prim => ({
  w: (x1 - x0) * (y1 - y0) * AREA * k,
  at: (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z],
});

const frame = (x0: number, y0: number, x1: number, y1: number, z: number, k = 1): Prim[] => [
  seg([x0, y0, z], [x1, y0, z], k),
  seg([x1, y0, z], [x1, y1, z], k),
  seg([x1, y1, z], [x0, y1, z], k),
  seg([x0, y1, z], [x0, y0, z], k),
];

/* ---------- 1. automation: a pipeline, left to right ---------- */

function pipeline(rand: () => number): Prim[] {
  const xs = [-0.92, -0.56, -0.19, 0.19, 0.56, 0.92];
  const counts = [2, 3, 4, 4, 3, 2];
  const spans = [0.6, 1.0, 1.26, 1.26, 1.0, 0.6];
  const cols: V3[][] = xs.map((x, c) => {
    const n = counts[c];
    return Array.from({ length: n }, (_, i): V3 => [
      x + (rand() - 0.5) * 0.05,
      (i / (n - 1) - 0.5) * spans[c] + (rand() - 0.5) * 0.07,
      0.13 * Math.sin(c * 1.7 + i * 1.1),
    ]);
  });

  const prims: Prim[] = [];
  for (let c = 0; c < cols.length - 1; c++) {
    const here = cols[c];
    const next = cols[c + 1];
    const fed = new Set<number>();
    here.forEach((a, i) => {
      const j = Math.round((i / (here.length - 1)) * (next.length - 1));
      const targets = [j];
      const alt = j + (rand() < 0.5 ? 1 : -1);
      if (alt >= 0 && alt < next.length && rand() < 0.7) targets.push(alt);
      for (const t of targets) {
        fed.add(t);
        prims.push(curve([a[0] + 0.046, a[1], a[2]], [next[t][0] - 0.046, next[t][1], next[t][2]]));
      }
    });
    // every node in the next column takes at least one line in
    next.forEach((b, t) => {
      if (fed.has(t)) return;
      const a = here[Math.min(here.length - 1, Math.round((t / (next.length - 1)) * (here.length - 1)))];
      prims.push(curve([a[0] + 0.046, a[1], a[2]], [b[0] - 0.046, b[1], b[2]]));
    });
  }

  // nodes are squares, as they were on the first canvas
  for (const col of cols) {
    for (const [x, y, z] of col) {
      prims.push(...frame(x - 0.046, y - 0.046, x + 0.046, y + 0.046, z, 2.8));
      prims.push(disc([x, y, z], 0.017, 1.8));
    }
  }
  return prims;
}

/* ---------- 2. ai and agents: a layered network ---------- */

function network(): Prim[] {
  const xs = [-0.86, -0.43, 0, 0.43, 0.86];
  const counts = [3, 5, 6, 5, 3];
  const layers: V3[][] = xs.map((x, l) => {
    const n = counts[l];
    return Array.from({ length: n }, (_, i): V3 => [
      x,
      (i - (n - 1) / 2) * 0.262,
      (l - 2) * 0.11,
    ]);
  });

  const prims: Prim[] = [];
  for (let l = 0; l < layers.length - 1; l++) {
    for (const a of layers[l]) {
      for (const b of layers[l + 1]) {
        prims.push(seg([a[0] + 0.052, a[1], a[2]], [b[0] - 0.052, b[1], b[2]], 0.3));
      }
    }
  }
  for (const layer of layers) {
    for (const c of layer) {
      prims.push(ring(c, 0.052, 2.8));
      prims.push(disc(c, 0.02, 1.3));
    }
  }
  return prims;
}

/* ---------- 3. full-stack product: an app in a window ---------- */

function app(): Prim[] {
  const prims: Prim[] = [];

  // the window
  prims.push(...frame(-0.96, -0.68, 0.96, 0.68, 0, 1.25));
  prims.push(seg([-0.96, 0.5, 0], [0.96, 0.5, 0]));
  for (const x of [-0.87, -0.8, -0.73]) prims.push(disc([x, 0.59, 0], 0.02, 2.2));
  prims.push(...frame(-0.42, 0.555, 0.46, 0.625, 0, 0.8));

  // sidebar
  prims.push(seg([-0.5, -0.68, 0], [-0.5, 0.5, 0]));
  for (let i = 0; i < 6; i++) {
    const y = 0.36 - i * 0.14;
    prims.push(seg([-0.88, y, 0.03], [-0.62 - (i % 2) * 0.07, y, 0.03], i === 1 ? 2.4 : 1));
  }

  // a chart: axes, bars, and the trend over them
  prims.push(seg([-0.4, -0.52, 0.05], [0.42, -0.52, 0.05]));
  prims.push(seg([-0.4, -0.52, 0.05], [-0.4, 0.36, 0.05]));
  const heights = [0.16, 0.27, 0.22, 0.4, 0.34, 0.52, 0.68];
  const tops: V3[] = [];
  heights.forEach((h, i) => {
    const x0 = -0.34 + i * 0.105;
    prims.push(fill(x0, -0.52, x0 + 0.062, -0.52 + h, 0.09, 0.5));
    prims.push(...frame(x0, -0.52, x0 + 0.062, -0.52 + h, 0.09, 0.9));
    tops.push([x0 + 0.031, -0.52 + h + 0.08, 0.16]);
  });
  for (let i = 0; i < tops.length - 1; i++) prims.push(seg(tops[i], tops[i + 1], 1.7));
  for (const t of tops) prims.push(disc(t, 0.015, 2));

  // two cards on the right: a dial, and a short list
  prims.push(...frame(0.52, 0.1, 0.88, 0.4, 0.07));
  prims.push(ring([0.7, 0.25, 0.1], 0.085, 1.2));
  prims.push(ring([0.7, 0.25, 0.1], 0.085, 2.6, Math.PI * 0.5, Math.PI * 1.75));
  prims.push(...frame(0.52, -0.5, 0.88, -0.02, 0.07));
  [0.83, 0.78, 0.7].forEach((x1, i) => {
    prims.push(seg([0.57, -0.14 - i * 0.12, 0.1], [x1, -0.14 - i * 0.12, 0.1], 1.2));
  });
  return prims;
}

/* ---------- 4. vision: a lens, and the box it has locked on to ---------- */

function lens(): Prim[] {
  const prims: Prim[] = [];
  const O: V3 = [0, 0, -0.02];

  // barrel
  prims.push(ring(O, 0.68, 1.3));
  prims.push(ring(O, 0.61, 1));
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * TAU;
    prims.push(
      seg(
        [0.625 * Math.cos(a), 0.625 * Math.sin(a), -0.02],
        [0.665 * Math.cos(a), 0.665 * Math.sin(a), -0.02],
        0.9
      )
    );
  }

  // iris: six blades around a hexagonal opening
  const R = 0.3;
  const v = Array.from({ length: 6 }, (_, k): V3 => {
    const a = (15 + 60 * k) * (Math.PI / 180);
    return [R * Math.cos(a), R * Math.sin(a), 0.1];
  });
  for (let k = 0; k < 6; k++) {
    prims.push(seg(v[k], v[(k + 1) % 6], 1.7));
    const a = (15 + 60 * k + 72) * (Math.PI / 180);
    prims.push(seg(v[k], [0.58 * Math.cos(a), 0.58 * Math.sin(a), 0.05], 1));
  }

  // what it is looking through, and the light on the glass
  prims.push(ring([0, 0, 0.14], 0.13, 2.1));
  prims.push(disc([0, 0, 0.18], 0.036, 2.2));
  prims.push(ring([0, 0, 0.12], 0.46, 2.3, (120 * Math.PI) / 180, (158 * Math.PI) / 180));

  // detection box: four corners and the ticks of a reticle
  const bx = 0.93;
  const by = 0.7;
  const L = 0.2;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      prims.push(seg([sx * bx, sy * by, -0.12], [sx * (bx - L), sy * by, -0.12], 2.3));
      prims.push(seg([sx * bx, sy * by, -0.12], [sx * bx, sy * (by - L), -0.12], 2.3));
    }
  }
  for (const s of [-1, 1]) {
    prims.push(seg([s * 0.74, 0, -0.08], [s * 0.87, 0, -0.08], 1.6));
  }
  return prims;
}

/* ---------- sampling ---------- */

/** Roughly normal, from two uniforms. Enough to soften a line into a glow. */
function fuzz(rand: () => number) {
  return rand() + rand() - 1;
}

/**
 * `n` points spread over the primitives in proportion to their weight.
 * Stratified along the total length, so lines come out evenly beaded rather
 * than clumped, then shuffled so a particle's seat in one formation says
 * nothing about its seat in the next — which is what makes a change look
 * like a swarm crossing itself instead of a shape sliding.
 */
function sample(prims: Prim[], n: number, rand: () => number): Float32Array {
  const out = new Float32Array(n * 3);
  let total = 0;
  for (const p of prims) total += p.w;

  let k = 0;
  let start = 0;
  for (let i = 0; i < n; i++) {
    const s = ((i + rand()) / n) * total;
    while (k < prims.length - 1 && s > start + prims[k].w) {
      start += prims[k].w;
      k += 1;
    }
    const u = Math.min(1, Math.max(0, (s - start) / prims[k].w));
    const [x, y, z] = prims[k].at(u, rand());
    out[i * 3] = x + fuzz(rand) * 0.0045;
    out[i * 3 + 1] = y + fuzz(rand) * 0.0045;
    out[i * 3 + 2] = z + fuzz(rand) * 0.012;
  }

  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    for (let c = 0; c < 3; c++) {
      const t = out[i * 3 + c];
      out[i * 3 + c] = out[j * 3 + c];
      out[j * 3 + c] = t;
    }
  }
  return out;
}

/**
 * The vertex buffer: per particle, its seat in each of the four formations
 * and four numbers of its own — two seeds, whether it is dust, and its size.
 * Dust has the same seat in all four, so it hangs in the room while the rest
 * changes around it.
 */
export function buildShapes(count: number): Float32Array {
  const rand = rng(20261224);
  const dustCount = Math.floor(count * 0.14);
  const n = count - dustCount;

  const clouds = [
    sample(pipeline(rand), n, rand),
    sample(network(), n, rand),
    sample(app(), n, rand),
    sample(lens(), n, rand),
  ];

  const STRIDE = 16;
  const data = new Float32Array(count * STRIDE);

  for (let i = 0; i < n; i++) {
    const o = i * STRIDE;
    for (let s = 0; s < 4; s++) {
      data[o + s * 3] = clouds[s][i * 3];
      data[o + s * 3 + 1] = clouds[s][i * 3 + 1];
      data[o + s * 3 + 2] = clouds[s][i * 3 + 2];
    }
    const big = rand();
    data[o + 12] = rand();
    data[o + 13] = rand();
    data[o + 14] = 0;
    data[o + 15] = 2.3 + big * big * 2.5;
  }

  for (let i = n; i < count; i++) {
    const o = i * STRIDE;
    // already in screen space: the whole hero, not just where the shape is
    const x = (rand() * 2 - 1) * 1.2;
    const y = (rand() * 2 - 1) * 1.1;
    const z = rand() * 1.3 - 0.9;
    for (let s = 0; s < 4; s++) {
      data[o + s * 3] = x;
      data[o + s * 3 + 1] = y;
      data[o + s * 3 + 2] = z;
    }
    data[o + 12] = rand();
    data[o + 13] = rand();
    data[o + 14] = 1;
    data[o + 15] = 1.3 + rand() * 1.8;
  }

  return data;
}
