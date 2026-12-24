/**
 * The board traces behind "Start where you are".
 *
 * Raw WebGL, no library. The traces are routed the way a circuit board is:
 * in bundles that run down from the top edge, turn only at 45 degrees with
 * every trace in a bundle keeping its distance through the turn, and end in
 * a pad or at a component. Pulses of light travel along them, each with a
 * tail behind it; a pad flashes and throws a ring when a pulse lands on it.
 * The board runs from green at the top through blue to violet, so a pulse
 * changes colour on its way down.
 *
 * Every trace is a ribbon of triangles a few pixels wide, and the fragment
 * shader draws the line and its glow from the distance to the ribbon's
 * centre. That is what keeps it sharp: the line is computed per device
 * pixel, not stretched from a small drawing.
 *
 * A pulse is not an object. Each vertex carries how far along its trace it
 * is, and each trace carries a speed, a spacing and a phase, so the shader
 * can tell for any pixel how far behind the pulse it sits. Nothing is
 * updated per frame except the clock.
 *
 * Loaded on demand, when the section is about to scroll into view.
 */

const PITCH = 11; // between neighbouring traces in a bundle, css px
const HALF = 6; // half the width of a trace's ribbon: room for its glow
const PAD = 36; // half the size of a pad's quad: room for its ring to open
const BEND = Math.SQRT2 - 1; // how far a neighbour's bend is offset to stay parallel
const BURST_SPEED = 1150; // css px a second, for the wave a pick sends down
const BURST_SPREAD = 2600; // css px a second, how fast that wave spreads sideways

const VERT = `
attribute vec4 a0;           // x, y, across (or local x), along (or local y)
attribute vec4 a1;           // speed, spacing between pulses, phase, length to the end
attribute vec4 a2;           // kind, gain, the trace's x at the top, half-size

uniform vec2 uRes;
uniform float uTime;
uniform float uBurst;        // seconds since a pick, or far negative
uniform float uBurstX;

varying vec2 vPos;
varying vec2 vLocal;
varying vec4 vWave;
varying vec4 vKind;
varying float vHead;
varying float vFront;

void main() {
  vPos = a0.xy;
  vLocal = a0.zw;
  vWave = a1;
  vKind = a2;
  // Where along the trace the pulse's head is now. Worked out here, in the
  // vertex shader, because this is always full precision and the product
  // of time and speed grows without limit.
  vHead = mod(uTime * a1.x + a1.z * a1.y, a1.y);
  // The same for the wave a pick sends: it starts over the picked button
  // and reaches traces further to the side a little later.
  vFront = (uBurst - abs(a2.z - uBurstX) / ${BURST_SPREAD.toFixed(1)}) * ${BURST_SPEED.toFixed(1)};
  gl_Position = vec4(a0.x / uRes.x * 2.0 - 1.0, 1.0 - a0.y / uRes.y * 2.0, 0.0, 1.0);
}
`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform float uDpr;
uniform float uHeight;
uniform vec2 uMouse;
uniform float uMouseOn;
uniform float uShow;
uniform float uStill;        // 1 when nothing may move
uniform vec4 uCalm[4];       // the blocks of text: left, top, right, bottom

varying vec2 vPos;
varying vec2 vLocal;
varying vec4 vWave;
varying vec4 vKind;
varying float vHead;
varying float vFront;

const vec3 LIVE = vec3(0.275, 0.890, 0.690);
const vec3 BUILD = vec3(0.298, 0.616, 1.0);
const vec3 ORDER = vec3(0.655, 0.545, 0.980);

// How far down the board a point is: 0 at the top edge, 1 from a little
// past half way. Most traces end in the upper half, so the colours have to
// have turned by there or only the longest runs would ever show them.
float depthOf(float y) {
  return clamp(y / (uHeight * 0.6), 0.0, 1.0);
}

// The colour of the board at that depth: green where the traces come in at
// the top, through blue, to violet at the bottom — the three colours the
// page already uses. Every light takes the colour of where it is, so a
// pulse changes colour as it travels down and its tail trails off in the
// colour it has just left.
vec3 hue(float t) {
  vec3 c = mix(LIVE, BUILD, smoothstep(0.1, 0.6, t));
  return mix(c, ORDER, smoothstep(0.55, 1.0, t));
}

// Brightness at a point x pixels behind a pulse's head: a tail that dies
// away behind it and a soft edge of a pixel or two in front.
float comet(float x, float tail) {
  return x >= 0.0 ? exp(-x / tail) : exp(x / 1.6);
}

// One for the first moments after something lands, fading to nothing.
float flash(float since) {
  return since >= 0.0 ? exp(-since / 0.5) : 0.0;
}

// A ring that opens from a pad and thins out as it goes.
float ping(float r, float since, float aa) {
  if (since < 0.0 || since > 1.1) return 0.0;
  float at = 3.2 + since * 30.0;
  return (1.0 - smoothstep(0.6 - aa, 0.6 + aa, abs(r - at))) * (1.0 - since / 1.1);
}

void main() {
  float kind = vKind.x;
  float reach = vKind.w;
  float aa = 0.75 / uDpr;
  float live = 1.0 - uStill;

  vec2 dm = vPos - uMouse;
  float near = uMouseOn * exp(-dot(dm, dm) / 24000.0);

  // Traces come up out of the top edge and the whole field dies away
  // toward the bottom, so nothing is ever cut off square.
  float fade = smoothstep(0.0, 34.0, vPos.y) * (1.0 - smoothstep(uHeight - 170.0, uHeight - 12.0, vPos.y));

  // How far inside a block of text this pixel is, feathered at the edges.
  // The board runs at full strength in open space and drops back behind
  // words, pixel by pixel, so one trace can do both along its length.
  float hush = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 lo = smoothstep(uCalm[i].xy - 28.0, uCalm[i].xy, vPos);
    vec2 hi = 1.0 - smoothstep(uCalm[i].zw, uCalm[i].zw + 28.0, vPos);
    hush = max(hush, lo.x * lo.y * hi.x * hi.y);
  }

  float depth = depthOf(vPos.y);
  vec3 base = hue(depth);
  vec3 hot = mix(base, vec3(1.0), 0.8);
  vec3 col = base;
  float a = 0.0;

  if (kind < 0.5) {
    // A trace: a one-pixel line, and a glow that only shows where it is lit.
    float d = abs(vLocal.x) * reach;
    float core = 1.0 - smoothstep(0.5 - aa, 0.5 + aa, d);
    float glow = exp(-d * d / 7.5);
    float s = vLocal.y;
    float tail = vWave.x * 0.30;
    float pulse = comet(vHead - s, tail);
    float tip = comet(vHead - s, 9.0);
    float wave = comet(vFront - s, 150.0);
    float lit = (pulse + wave * 1.15) * live;
    a = core * (0.19 + 0.34 * near + lit) + glow * (lit * 0.55 + near * 0.05);
    col = mix(base, hot, clamp(tip + wave * 0.55, 0.0, 1.0) * live);
  } else if (kind < 1.5 || kind > 2.5) {
    // A pad: a small ring at the end of a trace. A quiet one (kind 3, used
    // behind the text) lights when a pulse lands but throws no ring.
    float loud = 1.0 - step(2.5, kind);
    float r = length(vLocal) * reach;
    float since = (vHead - vWave.w) / vWave.x;
    float sinceWave = (vFront - vWave.w) / ${BURST_SPEED.toFixed(1)};
    float f = max(flash(since), flash(sinceWave)) * live;
    float ring = 1.0 - smoothstep(0.7 - aa, 0.7 + aa, abs(r - 3.2));
    float heart = 1.0 - smoothstep(1.1, 2.1, r);
    float rings = (ping(r, since, aa) + ping(r, sinceWave, aa)) * live * loud * (1.0 - hush);
    a = ring * (0.48 + 0.30 * near + f * 0.9) + heart * f + rings * 0.7 + exp(-r * r / 42.0) * f * 0.55 * loud;
    col = mix(base, hot, f * 0.7);
  } else {
    // The outline of a component a bundle runs into. It lights when the
    // bundle's pulses arrive.
    float d = abs(vLocal.x) * reach;
    float core = 1.0 - smoothstep(0.5 - aa, 0.5 + aa, d);
    float glow = exp(-d * d / 7.5);
    float since = (vHead - vWave.w) / vWave.x;
    float sinceWave = (vFront - vWave.w) / ${BURST_SPEED.toFixed(1)};
    float f = max(flash(since), flash(sinceWave)) * live;
    a = core * (0.36 + 0.30 * near + f * 0.85) + glow * f * 0.5;
    col = mix(base, hot, f * 0.6);
  }

  // Blue and violet read darker than green at the same strength, so the
  // lower part of the board is lifted a little to match the top.
  a *= vKind.y * fade * uShow * (1.0 + 0.5 * smoothstep(0.2, 0.9, depth)) * mix(1.0, 0.5, hush);
  // Premultiplied, a little less alpha than colour, so where glows overlap
  // they add up instead of covering one another.
  gl_FragColor = vec4(col * a, a * 0.85);
}
`;

export type CircuitHandle = {
  destroy: () => void;
  /** Send a wave of light down the board, starting at this x in the canvas. */
  burst: (x: number) => void;
};

/**
 * Where the section's content is, in canvas pixels, so the board can be
 * routed round it. None of it moves when a different situation is picked,
 * so the board never has to be routed again for that.
 */
export type Zones = {
  /** Left and right edge of the text column. */
  col: [number, number];
  /** From this x to the column's right edge, nothing stands under the buttons. */
  openFrom: number;
  /** Top and bottom of the block of situation buttons. */
  pick: [number, number];
  /** Blocks of text, as left, top, right, bottom: at most four. */
  calm: [number, number, number, number][];
};

type Pt = [number, number];
type Wave = [number, number, number, number];

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Route a board for a canvas of this size and return it as triangles.
 *
 * A bundle is one of three kinds, by where it comes down:
 * - in a margin, beside the text column: it may run the whole height;
 * - in the open part of the column, to the right of the steps and the
 *   outcome, where nothing stands under the buttons: it runs down into
 *   that space and ends there;
 * - over the text itself: it stops short, above the buttons.
 */
function route(W: number, H: number, z: Zones) {
  // The same board every visit at a given width; a new one only when the
  // width changes enough to need different routing.
  const rand = seeded(90210 + Math.round(W / 60));
  const out: number[] = [];

  const put = (
    x: number, y: number, lx: number, ly: number,
    wave: Wave, kind: number, gain: number, origin: number, half: number
  ) => {
    out.push(x, y, lx, ly, wave[0], wave[1], wave[2], wave[3], kind, gain, origin, half);
  };

  /**
   * A line as a ribbon. Corners are mitred, so the ribbon is one continuous
   * strip and its glow does not double up where two segments meet. `s0` is
   * the distance already travelled when the line starts, which is how a
   * branch carries on the pulse of the trace it left.
   */
  const ribbon = (
    pts: Pt[], s0: number, wave: Wave, kind: number, gain: number,
    origin: number, closed = false
  ) => {
    const m = pts.length - 1;
    const unit = (a: Pt, b: Pt): Pt => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    const left: Pt[] = [];
    const right: Pt[] = [];
    const along: number[] = [];
    let s = s0;
    for (let k = 0; k <= m; k++) {
      if (k > 0) s += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      along.push(s);
      const before = k > 0 ? pts[k - 1] : closed ? pts[m - 1] : null;
      const after = k < m ? pts[k + 1] : closed ? pts[1] : null;
      let nx: number;
      let ny: number;
      if (before && after) {
        const d1 = unit(before, pts[k]);
        const d2 = unit(pts[k], after);
        let mx = -d1[1] - d2[1];
        let my = d1[0] + d2[0];
        const ml = Math.hypot(mx, my) || 1;
        mx /= ml;
        my /= ml;
        const reach = 1 / Math.max(0.35, mx * -d1[1] + my * d1[0]);
        nx = mx * reach;
        ny = my * reach;
      } else {
        const d = before ? unit(before, pts[k]) : unit(pts[k], after as Pt);
        nx = -d[1];
        ny = d[0];
      }
      left.push([pts[k][0] + nx * HALF, pts[k][1] + ny * HALF]);
      right.push([pts[k][0] - nx * HALF, pts[k][1] - ny * HALF]);
    }
    for (let k = 0; k < m; k++) {
      const quad: [Pt, number, number][] = [
        [left[k], 1, along[k]], [right[k], -1, along[k]], [left[k + 1], 1, along[k + 1]],
        [right[k], -1, along[k]], [right[k + 1], -1, along[k + 1]], [left[k + 1], 1, along[k + 1]],
      ];
      for (const [p, side, d] of quad) put(p[0], p[1], side, d, wave, kind, gain, origin, HALF);
    }
    return s;
  };

  const pad = (
    x: number, y: number, wave: Wave, gain: number, origin: number, quiet: boolean
  ) => {
    const corners: Pt[] = [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]];
    for (const [cx, cy] of corners) {
      put(x + cx * PAD, y + cy * PAD, cx, cy, wave, quiet ? 3 : 1, gain, origin, PAD);
    }
  };

  const sizes = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5];
  let x = 20 + rand() * 34;
  let gapBefore = 60;

  // The stretch of the column with nothing under the buttons. It is the
  // emptiest part of the section, so the board is packed closer there.
  const inOpen = (at: number) =>
    at > z.openFrom && at < z.col[1] + 40 && z.openFrom < z.col[1] - 60;

  while (x < W - 24) {
    const packed = inOpen(x);
    const n = packed
      ? 1 + Math.floor(rand() * 4)
      : sizes[Math.floor(rand() * sizes.length)];
    const width = (n - 1) * PITCH;
    if (x + width > W - 16) break;
    const gapAfter = packed ? 40 + rand() * 52 : 46 + rand() * 88;

    const margin = x + width < z.col[0] - 40 || x > z.col[1] + 40;
    const open = !margin && packed;
    const quiet = !margin && !open;

    // How far the bundle runs.
    const floor = H * 0.93;
    const depth = margin
      ? H * (0.3 + 0.63 * Math.pow(rand(), 1.1))
      : open
        ? z.pick[1] + 70 + Math.max(0, floor - z.pick[1] - 70) * Math.pow(rand(), 0.8)
        : 58 + Math.max(0, z.pick[0] - 78) * Math.pow(rand(), 1.2);
    const speed = 150 + rand() * 230;
    const tail = speed * 0.3;
    // seconds between one pulse and the next
    const every = open ? 3.4 + rand() * 4.6 : 3 + rand() * 6;
    const spacing = Math.max(speed * every, depth + tail * 6 + 120);
    const phase = rand();
    const lag = (rand() < 0.5 ? -1 : 1) * (18 + rand() * 18); // px each neighbour runs behind
    // some bundles sit further back, though none of those in the open space
    const gain = (!open && rand() < 0.28 ? 0.5 : 1) * (quiet ? 0.8 : 1);

    // Up to two sideways moves, each kept inside half the free space to
    // that side so two bundles can never meet.
    const jogs: { y: number; dx: number }[] = [];
    let y = 56 + rand() * 130;
    let moved = 0;
    while (jogs.length < 2 && y < depth - 90 && rand() < 0.72) {
      const dir = rand() < 0.5 ? -1 : 1;
      let room = (dir < 0 ? gapBefore : gapAfter) / 2 - 10 + dir * -moved;
      // a bundle in the open part of the column must not wander back over the steps
      if (open && dir < 0) room = Math.min(room, x + moved - z.openFrom - 8);
      const steps = Math.min(1 + Math.floor(rand() * 3), Math.floor(room / PITCH));
      if (steps < 1) break;
      const dx = dir * steps * PITCH;
      jogs.push({ y, dx });
      moved += dx;
      y += Math.abs(dx) + n * PITCH * BEND + 44 + rand() * 170;
    }
    const lastTurn = jogs.length
      ? jogs[jogs.length - 1].y + Math.abs(jogs[jogs.length - 1].dx) + n * PITCH * BEND
      : 40;

    // A bundle of three or more may run into a component; otherwise its
    // traces end one after another on a stair of pads.
    const chip = !quiet && n >= 3 && rand() < (open ? 0.62 : 0.5) && depth < H - 190;
    // A pad that lands behind a block of text stays quiet whatever its bundle.
    const hushed = (px: number, py: number) =>
      quiet ||
      z.calm.some((r) => px > r[0] - 16 && px < r[2] + 16 && py > r[1] - 16 && py < r[3] + 16);
    const stair = (rand() < 0.5 ? -1 : 1) * (9 + rand() * 13);
    const bottom = Math.max(depth, lastTurn + 30 + Math.abs(stair) * (n - 1));

    const ends: { x: number; y: number; len: number; wave: Wave }[] = [];
    for (let i = 0; i < n; i++) {
      const x0 = x + i * PITCH;
      const wave: Wave = [speed, spacing, phase + (i * lag) / spacing, 0];
      const pts: Pt[] = [[x0, 0]];
      let cx = x0;
      for (const j of jogs) {
        const at = j.y + (j.dx > 0 ? -1 : 1) * BEND * PITCH * i + (j.dx > 0 ? n - 1 : 0) * BEND * PITCH;
        pts.push([cx, at]);
        cx += j.dx;
        pts.push([cx, at + Math.abs(j.dx)]);
      }
      const end = chip ? bottom : bottom - (stair > 0 ? i : n - 1 - i) * Math.abs(stair);
      pts.push([cx, end]);
      const len = ribbon(pts, 0, wave, 0, gain, x0);
      wave[3] = len;
      ends.push({ x: cx, y: end, len, wave });
      if (!chip) pad(cx, end, [wave[0], wave[1], wave[2], len], gain, x0, hushed(cx, end));

      // Now and then the outermost trace throws a branch to a pad of its own.
      const outer = i === 0 || i === n - 1;
      const side = i === 0 ? -1 : 1;
      let room = (side < 0 ? gapBefore : gapAfter) / 2 - 12 + side * -moved;
      if (open && side < 0) room = Math.min(room, cx - z.openFrom - 8);
      if (outer && !chip && room > 16 && end - lastTurn > 90 && rand() < 0.3) {
        const reach = Math.min(room, 14 + rand() * 26);
        const from = lastTurn + 14 + rand() * (end - lastTurn - 80);
        const run = 18 + rand() * 46;
        // distance travelled along the trunk by the time the branch leaves it
        const s0 = len - (end - from);
        const twig: Pt[] = [[cx, from], [cx + side * reach, from + reach], [cx + side * reach, from + reach + run]];
        const twigLen = ribbon(twig, s0, wave, 0, gain, x0);
        pad(
          cx + side * reach, from + reach + run,
          [wave[0], wave[1], wave[2], twigLen], gain, x0,
          hushed(cx + side * reach, from + reach + run)
        );
      }
    }

    if (chip) {
      const mid = ends[Math.floor(n / 2)];
      const wave: Wave = [mid.wave[0], mid.wave[1], mid.wave[2], mid.len];
      const x1 = ends[0].x - 10;
      const x2 = ends[n - 1].x + 10;
      const y1 = bottom + 2;
      const y2 = y1 + 24 + rand() * 16;
      ribbon([[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]], 0, wave, 2, gain, mid.x, true);
      // legs out of the far side, every other trace
      for (let i = 0; i < n; i += 2) {
        ribbon([[ends[i].x, y2 + 1], [ends[i].x, y2 + 9]], 0, wave, 2, gain * 0.8, mid.x);
      }
    }

    x += width + gapAfter;
    gapBefore = gapAfter;
  }

  return new Float32Array(out);
}

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("no shader");
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) ?? "";
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

/**
 * Start the board on a canvas. Returns null when WebGL is not there or will
 * not start; the caller then leaves the plain drawing that was there before.
 */
export function startCircuit(
  canvas: HTMLCanvasElement,
  reduced: boolean,
  /** Measures where the section's content is. Asked again on every resize. */
  measure: () => Zones
): CircuitHandle | null {
  let gl: WebGLRenderingContext | null = null;
  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;
  const u: Record<string, WebGLUniformLocation | null> = {};
  let count = 0;
  let routedW = 0;
  let routedH = 0;

  let raf = 0;
  let running = false;
  let onScreen = false;
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  let clock = 0;
  let last = 0;
  let show = reduced ? 1 : 0;
  let burstAt = -1000;
  let burstX = 0;
  const calm = new Float32Array(16);
  const mouse = { x: -9999, y: -9999, on: 0, want: 0 };

  function layout() {
    if (!gl) return;
    const rect = canvas.getBoundingClientRect();
    cssW = Math.max(1, Math.round(rect.width));
    cssH = Math.max(1, Math.round(rect.height));
    // Full sharpness up to about five million pixels, then ease off: the
    // board is wide and a very large canvas costs more than it shows.
    dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5.2e6 / (cssW * cssH)));
    dpr = Math.max(dpr, 1);
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    // Route again only when the size has really changed; a scrollbar coming
    // and going should not redraw the board.
    if (Math.abs(cssW - routedW) > 12 || Math.abs(cssH - routedH) > 40) {
      const zones = measure();
      calm.fill(-9999);
      zones.calm.slice(0, 4).forEach((r, i) => calm.set(r, i * 4));
      const data = route(cssW, cssH, zones);
      count = data.length / 12;
      routedW = cssW;
      routedH = cssH;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    }
  }

  function setup() {
    gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
    });
    if (!gl) return false;

    program = gl.createProgram();
    if (!program) return false;
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    ["a0", "a1", "a2"].forEach((name, i) => gl!.bindAttribLocation(program!, i, name));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
    }
    gl.useProgram(program);
    for (const name of [
      "uRes", "uTime", "uBurst", "uBurstX", "uDpr", "uHeight", "uMouse",
      "uMouseOn", "uShow", "uStill",
    ]) {
      u[name] = gl.getUniformLocation(program, name);
    }
    u.uCalm = gl.getUniformLocation(program, "uCalm[0]");

    buffer = gl.createBuffer();
    routedW = 0;
    routedH = 0;
    layout();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 3; i++) {
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
      gl.enableVertexAttribArray(i);
    }

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return true;
  }

  function draw() {
    if (!gl) return;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.uRes, cssW, cssH);
    gl.uniform1f(u.uTime, clock);
    gl.uniform1f(u.uBurst, clock - burstAt > 6 ? -1000 : clock - burstAt);
    gl.uniform1f(u.uBurstX, burstX);
    gl.uniform1f(u.uDpr, dpr);
    gl.uniform1f(u.uHeight, cssH);
    gl.uniform2f(u.uMouse, mouse.x, mouse.y);
    gl.uniform1f(u.uMouseOn, mouse.on);
    gl.uniform1f(u.uShow, show);
    gl.uniform1f(u.uStill, reduced ? 1 : 0);
    gl.uniform4fv(u.uCalm, calm);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  function frame(now: number) {
    raf = 0;
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    clock += dt;
    show = Math.min(1, show + dt / 0.9);
    mouse.on += (mouse.want - mouse.on) * Math.min(1, dt * 6);
    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running || reduced || !gl) return;
    if (document.hidden || !onScreen) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function onResize() {
    layout();
    if (reduced || !running) draw();
  }

  function onMove(e: PointerEvent) {
    if (e.pointerType === "touch") return;
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
    mouse.want =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
        ? 1
        : 0;
  }

  function onLeave() {
    mouse.want = 0;
  }

  function onVisibility() {
    if (document.hidden) stop();
    else start();
  }

  function onLost(e: Event) {
    e.preventDefault();
    stop();
  }

  function onRestored() {
    try {
      if (!setup()) return;
      if (reduced) draw();
      else start();
    } catch {
      stop();
    }
  }

  try {
    if (!setup()) return null;
  } catch {
    return null;
  }

  if (reduced) draw();

  const ro = new ResizeObserver(onResize);
  ro.observe(canvas);
  const io = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    if (onScreen) start();
    else stop();
  });
  io.observe(canvas);

  window.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  return {
    burst(x: number) {
      if (reduced) return;
      burstAt = clock;
      burstX = x;
    },
    destroy() {
      stop();
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (gl) {
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
      }
    },
  };
}
