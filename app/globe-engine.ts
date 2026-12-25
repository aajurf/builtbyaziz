import { LAND, LAND_H, LAND_W, ZONES } from "./globe-data";

/**
 * The globe on the "On your clock" section.
 *
 * Raw WebGL, no library. Land is a field of dots on a sphere, lit on the side
 * the sun is really on at this moment, and turned so the visitor's own time
 * zone faces them. A pin stands on that zone and rings open around it.
 *
 * Everything is one buffer of points and one draw call, plus a single
 * triangle behind them for the body of the planet and the air around it. The
 * vertex shader places every kind of point, so nothing is recomputed on the
 * CPU from frame to frame.
 *
 * This file is loaded on demand, when the section is about to scroll into
 * view, so none of it — nor the map data it imports — is in the first load.
 */

const RAD = Math.PI / 180;
const K = 0.16; // how strong the perspective is
const FILL = 0.39; // globe radius as a share of the stage's shorter side
const RIM = 1 / Math.sqrt(1 - K * K); // where the edge of the sphere falls under that perspective

const GATHER = 1.9; // seconds for the dots to come together
const TURN = 2.5; // radians the globe turns through as it arrives
const TURN_TIME = 3.0; // seconds that turn takes
const LIGHT_AT = 2.5; // seconds in, the pin lights
const LIGHT_TIME = 0.7;
const PULSE = 0.23; // rings per second, per ring
const HOME_AFTER = 2.4; // seconds after a drag before the globe turns back

const VERT = `
attribute vec4 aPos;
attribute vec4 aInfo;        // seed, kind, size in css px, extra

uniform float uAspect;
uniform float uRadius;       // sphere radius in clip units, along y
uniform float uDpr;
uniform float uSize;
uniform float uYaw;
uniform float uPitch;
uniform vec3 uSun;
uniform vec3 uBeacon;
uniform float uTime;
uniform float uIntro;
uniform float uLit;
uniform float uPulse;

varying vec4 vCol;
varying float vSoft;

const float K = ${K.toFixed(2)};
const vec3 LIVE = vec3(0.275, 0.890, 0.690);
const vec3 NIGHT = vec3(0.298, 0.616, 1.0);
const vec3 HEAT = vec3(1.0, 0.478, 0.361);

vec3 spin(vec3 p) {
  float cy = cos(uYaw);
  float sy = sin(uYaw);
  p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  float cx = cos(uPitch);
  float sx = sin(uPitch);
  return vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
}

void main() {
  float seed = aInfo.x;
  float kind = aInfo.y;
  float size = aInfo.z;
  float extra = aInfo.w;

  vec3 p = vec3(0.0);
  vec3 col = LIVE;
  float alpha = 0.0;
  float soft = 0.0;
  float floats = 0.0;        // 1 for things that are off the surface

  if (kind < 1.5) {
    // Land (0) and open sea (1).
    vec3 e = aPos.xyz;
    p = spin(e);

    // Arriving: every dot starts somewhere else and is drawn in.
    float gather = clamp(uIntro * 1.7 - seed * 0.7, 0.0, 1.0);
    float away = 1.0 - gather;
    away = away * away * away;
    p += away * 1.7 * vec3(
      sin(seed * 91.0),
      cos(seed * 57.0 + 1.3),
      sin(seed * 29.0 + 2.1) * 0.6);

    float front = smoothstep(-0.10, 0.14, p.z);
    float day = smoothstep(-0.10, 0.24, dot(e, uSun));
    float sea = step(0.5, kind);

    // Two rings traveling outward over the ground from the pin.
    float d = acos(clamp(dot(e, uBeacon), -1.0, 1.0));
    float wave = 0.0;
    for (int k = 0; k < 2; k++) {
      float ph = fract(uPulse + float(k) * 0.5);
      float w = (d - ph * 1.05) / 0.05;
      wave += exp(-w * w) * (1.0 - ph);
    }
    wave *= uLit;
    float near = exp(-d * d / 0.010) * uLit;

    col = mix(NIGHT, LIVE, day);
    col = mix(col, vec3(0.86, 1.0, 0.95), min(wave, 1.0) * 0.6);
    col = mix(col, HEAT, min(near, 1.0) * 0.85);

    float bright = mix(0.46, 1.0, day) * (1.0 + 0.10 * sin(uTime * 1.3 + seed * 40.0));
    bright = bright * mix(1.0, 0.20, sea) + wave * mix(0.9, 0.35, sea) + near * 0.5;
    // Dots bunch up toward the edge of a sphere; ease them off there.
    float limb = mix(0.6, 1.0, smoothstep(0.0, 0.45, p.z));
    // Still a cloud of dust before it gathers, not nothing at all.
    alpha = bright * mix(0.13, limb, front) * mix(0.34, 1.0, gather) * smoothstep(0.0, 0.12, uIntro);
    size *= (1.0 + wave * 0.5 + near * 0.6) * mix(0.75, 1.0, front);
  } else if (kind < 2.5) {
    // A satellite and the trail behind it. extra runs 0 at the head to 1.
    float rad = aPos.z;
    float ang = aPos.w + uTime * 0.30 / (rad * sqrt(rad)) - extra * 0.62;
    vec3 o = vec3(cos(ang), 0.0, sin(ang)) * rad;
    float ci = cos(aPos.x);
    float si = sin(aPos.x);
    o = vec3(o.x, -o.z * si, o.z * ci);
    float cn = cos(aPos.y);
    float sn = sin(aPos.y);
    o = vec3(o.x * cn + o.z * sn, o.y, -o.x * sn + o.z * cn);
    p = spin(o);
    float fade = 1.0 - extra;
    alpha = fade * fade * 0.9 * smoothstep(0.75, 1.0, uIntro);
    col = mix(LIVE, vec3(0.90, 1.0, 0.96), fade * fade);
    size *= mix(0.5, 1.0, fade);
    soft = step(extra, 0.001);
    floats = 1.0;
  } else if (kind < 3.5) {
    // The pin on the visitor's time zone. extra: 0 stem, 1 head, 2 halo.
    float t = aPos.x;
    p = spin(uBeacon * (1.0 + t * 0.17 * uLit));
    float front = smoothstep(-0.10, 0.14, p.z);
    float beat = 0.5 + 0.5 * sin(uTime * 3.2);
    col = HEAT;
    alpha = uLit * front * mix(0.5, 1.0, t);
    if (extra > 1.5) {
      alpha *= 0.30 + 0.18 * beat;
      size *= 1.0 + 0.25 * beat;
      soft = 1.0;
    } else if (extra > 0.5) {
      col = mix(HEAT, vec3(1.0, 0.90, 0.84), 0.45);
    }
  } else if (kind < 4.5) {
    // The same rings, drawn as lines on the ground close to the pin.
    float ph = fract(uPulse + aPos.y * 0.5);
    float r = ph * 1.05;
    vec3 n = uBeacon;
    vec3 t1 = normalize(cross(vec3(0.0, 1.0, 0.0), n));
    vec3 t2 = cross(n, t1);
    vec3 e = n * cos(r) + (t1 * cos(aPos.x) + t2 * sin(aPos.x)) * sin(r);
    p = spin(e * 1.004);
    float front = smoothstep(-0.05, 0.14, p.z);
    float live = clamp(1.0 - r / 0.46, 0.0, 1.0);
    col = HEAT;
    alpha = uLit * front * live * live * 0.95;
  } else {
    // Dust hanging in the air around it.
    p = aPos.xyz;
    float cy = cos(uYaw * 0.3);
    float sy = sin(uYaw * 0.3);
    p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    p.xy += 0.012 * vec2(sin(uTime * 0.5 + seed * 60.0), cos(uTime * 0.4 + seed * 40.0));
    alpha = (0.24 + 0.16 * sin(uTime * 0.9 + seed * 80.0)) * uIntro;
    col = mix(LIVE, NIGHT, step(0.5, fract(seed * 7.0)));
    soft = 1.0;
    floats = 1.0;
  }

  float persp = 1.0 / (1.0 - p.z * K);
  vec2 q = p.xy * persp;

  // Anything off the surface goes dark while the planet is in front of it.
  float behind = step(p.z, 0.0) * (1.0 - smoothstep(0.99, 1.05, length(q)));
  alpha *= 1.0 - behind * floats;

  gl_Position = vec4(q.x * uRadius / uAspect, q.y * uRadius, 0.0, 1.0);
  gl_PointSize = max(size * uSize * uDpr * persp, 1.0);
  vCol = vec4(col, alpha);
  vSoft = soft;
}
`;

const FRAG = `
precision mediump float;
varying vec4 vCol;
varying float vSoft;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  float crisp = smoothstep(1.0, 0.6, r);
  float glow = max(1.0 - r, 0.0);
  glow *= glow;
  float a = mix(crisp, glow, vSoft) * vCol.a;
  // Premultiplied, with a little less alpha than color, so dots that
  // overlap add up brighter instead of simply covering each other.
  gl_FragColor = vec4(vCol.rgb * a, a * 0.75);
}
`;

// The body of the planet and the air around it: one triangle over the whole
// canvas, shaded per pixel from its distance to the globe's center.
const BODY_VERT = `
attribute vec2 aXY;
void main() {
  gl_Position = vec4(aXY, 0.0, 1.0);
}
`;

const BODY_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uMid;           // globe center, device pixels
uniform float uRad;          // radius of its edge, device pixels
uniform float uEdge;         // how far out the air may reach, in radii
uniform vec3 uSunV;          // the sun, as seen from here
uniform float uShow;

void main() {
  vec2 q = (gl_FragCoord.xy - uMid) / uRad;
  float r = length(q);
  float inside = clamp((1.0 - r) * uRad, 0.0, 1.0);

  float z = sqrt(max(1.0 - r * r, 0.0));
  float day = smoothstep(-0.30, 0.55, dot(vec3(q, z), uSunV));
  vec3 body = mix(vec3(0.016, 0.028, 0.052), vec3(0.030, 0.078, 0.094), day);
  float rim = pow(min(r, 1.0), 6.0);
  body += rim * mix(vec3(0.03, 0.07, 0.17), vec3(0.09, 0.40, 0.33), day);

  vec2 dir = q / max(r, 0.0001);
  float side = 0.5 + 0.5 * dot(dir, uSunV.xy);
  float halo = exp(-max(r - 1.0, 0.0) * 8.0) * smoothstep(uEdge, 1.0, r);
  vec3 air = mix(vec3(0.10, 0.20, 0.52), vec3(0.16, 0.66, 0.52), side);
  float airA = halo * mix(0.16, 0.50, side);

  vec3 col = mix(air * airA, body * 0.96, inside);
  float a = mix(airA, 0.96, inside);
  gl_FragColor = vec4(col, a) * uShow;
}
`;

export type GlobeOptions = {
  canvas: HTMLCanvasElement;
  /** The label that rides on the pin, and the span inside it that holds the text. */
  tag: HTMLElement | null;
  tagText: HTMLElement | null;
  /** Text for that label. */
  label: string;
  /** IANA zone name from the browser, when it gave one. */
  zone: string | null;
  /** Minutes east of UTC, for when the zone name is no help. */
  offsetMin: number;
  reduced: boolean;
};

export type GlobeHandle = { destroy: () => void };

type Vec3 = [number, number, number];

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function unit(lat: number, lon: number): Vec3 {
  const la = lat * RAD;
  const lo = lon * RAD;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

/** Where on the planet a time zone's reference city is. */
function locate(zone: string | null, offsetMin: number) {
  const cut = zone ? zone.indexOf("/") : -1;
  if (zone && cut > 0) {
    const region = zone.slice(0, cut) + ":";
    const city = zone.slice(cut + 1);
    for (const block of ZONES.split("|")) {
      if (!block.startsWith(region)) continue;
      for (const item of block.slice(region.length).split(";")) {
        const [name, lat, lon] = item.split(",");
        if (name === city) return { lat: Number(lat), lon: Number(lon) };
      }
    }
  }
  // No city to go on (plain UTC, or a name newer than the table): stand on
  // the meridian the clock's offset implies, a quarter of a degree a minute.
  return { lat: 24, lon: clamp(offsetMin / 4, -180, 180) };
}

/** Unit vector from the center of the Earth toward the sun, right now. */
function sunNow(): Vec3 {
  const now = new Date();
  const day = (now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86400000;
  const decl = -23.44 * Math.cos((2 * Math.PI * (day + 10)) / 365);
  const b = (2 * Math.PI * (day - 81)) / 365;
  const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b); // minutes
  const hours =
    now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  return unit(decl, -15 * (hours - 12 + eot / 60));
}

/** Small seeded generator, so the dust and the twinkle are the same every visit. */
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

/** Every point the globe draws, eight floats each: position, then seed, kind, size, extra. */
function buildPoints(radiusPx: number) {
  const bin = atob(LAND);
  const mask = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) mask[i] = bin.charCodeAt(i);
  const isLand = (lat: number, lon: number) => {
    const row = clamp(Math.floor(90 - lat), 0, LAND_H - 1);
    const col = ((Math.floor(lon + 180) % LAND_W) + LAND_W) % LAND_W;
    const bit = row * LAND_W + col;
    return ((mask[bit >> 3] >> (7 - (bit & 7))) & 1) === 1;
  };

  const rand = seeded(20261224);
  const out: number[] = [];
  const push = (
    x: number, y: number, z: number, w: number,
    kind: number, size: number, extra: number
  ) => {
    out.push(x, y, z, w, rand(), kind, size, extra);
  };

  // Dots sit in rings of latitude, about six pixels apart on screen whatever
  // size the globe is drawn at, each ring offset from the last by half a step.
  const step = clamp(6 / radiusPx / RAD, 1.3, 2.6);
  const gap = step * RAD * radiusPx;
  const dot = clamp(gap * 0.42, 1.9, 3.1);
  const rows = Math.round(180 / step);
  for (let r = 0; r < rows; r++) {
    const lat = -90 + ((r + 0.5) * 180) / rows;
    const n = Math.max(1, Math.round((360 * Math.cos(lat * RAD)) / step));
    for (let j = 0; j < n; j++) {
      const lon = -180 + ((j + (r % 2 ? 0.5 : 0)) * 360) / n;
      const land = isLand(lat, lon);
      // Open sea gets a quarter of the dots, enough to show the sphere is there.
      if (!land && (r % 2 || j % 2)) continue;
      const [x, y, z] = unit(lat, lon);
      push(x, y, z, 0, land ? 0 : 1, land ? dot : dot * 0.72, 0);
    }
  }

  // Satellites: inclination, ascending node, orbit radius, starting phase.
  const orbits: [number, number, number, number][] = [
    [0.9, 0.4, 1.19, 0.0],
    [-0.5, 2.2, 1.24, 2.1],
    [1.3, 4.0, 1.14, 4.2],
  ];
  for (const [inc, node, rad, phase] of orbits) {
    for (let i = 0; i < 46; i++) push(inc, node, rad, phase, 2, i === 0 ? 7 : 2.6, i / 45);
  }

  // The pin: a stem, a head, and a soft halo around the head.
  for (let i = 0; i < 12; i++) push(i / 12, 0, 0, 0, 3, 1.7, 0);
  push(1, 0, 0, 0, 3, 6.5, 1);
  push(1, 0, 0, 0, 3, 30, 2);

  // Two rings on the ground, half a cycle apart.
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 90; i++) push((i / 90) * Math.PI * 2, k, 0, 0, 4, 1.8, 0);
  }

  // Dust, kept clear of the disc of the planet.
  for (let i = 0; i < 140; i++) {
    const a = rand() * Math.PI * 2;
    const d = 1.08 + rand() * 0.17;
    push(Math.cos(a) * d, Math.sin(a) * d, (rand() - 0.5) * 0.6, 0, 5, 1.6 + rand() * 2.4, 0);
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

function link(gl: WebGLRenderingContext, vert: string, frag: string, attribs: string[]) {
  const program = gl.createProgram();
  if (!program) throw new Error("no program");
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, frag));
  attribs.forEach((name, i) => gl.bindAttribLocation(program, i, name));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
  }
  return program;
}

function ease(t: number) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Start the globe on a canvas. Returns null when WebGL is not there or will
 * not start, and the caller hides the stage.
 */
export function startGlobe(o: GlobeOptions): GlobeHandle | null {
  const { canvas, tag, tagText, reduced } = o;

  const spot = locate(o.zone, o.offsetMin);
  const beacon = unit(spot.lat, spot.lon);
  // Turned so the zone faces the viewer, and tipped most of the way to its latitude.
  const baseYaw = -spot.lon * RAD;
  const basePitch = clamp(spot.lat, -55, 55) * 0.8 * RAD;

  let gl: WebGLRenderingContext | null = null;
  let points: WebGLProgram | null = null;
  let body: WebGLProgram | null = null;
  let pointBuf: WebGLBuffer | null = null;
  let bodyBuf: WebGLBuffer | null = null;
  const u: Record<string, WebGLUniformLocation | null> = {};
  const ub: Record<string, WebGLUniformLocation | null> = {};
  let count = 0;
  let builtFor = 0;

  let raf = 0;
  let running = false;
  let onScreen = false;
  let W = 1;
  let H = 1;
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  let radius = 100; // css px

  let clock = 0;
  let last = 0;
  let started = reduced;
  let startAt = 0;
  let intro = reduced ? 1 : 0;
  let lit = reduced ? 1 : 0;
  let litAt = -1;
  let yaw = baseYaw;
  let pitch = basePitch;
  let sun = sunNow();
  let sunAt = 0;

  // Dragging: what the visitor has added to the turn, and how fast it is still moving.
  const drag = { on: false, id: -1, x: 0, y: 0, t: 0, yaw: 0, pitch: 0, vy: 0, vp: 0, freeAt: -100 };
  const hover = { x: 0, y: 0, tx: 0, ty: 0 };
  // Half the width of the label, from its length: ten-pixel fixed-width
  // type with a little tracking, plus the box's padding.
  const tagHalf = (o.label.length * 6.8 + 18) / 2 + 4;
  let tagNudge = 0;

  let typeTimer: ReturnType<typeof setTimeout> | undefined;
  function say(text: string) {
    if (!tagText) return;
    if (typeTimer) clearTimeout(typeTimer);
    if (reduced) {
      tagText.textContent = text;
      return;
    }
    let i = 0;
    const step = () => {
      i += 1;
      tagText.textContent = text.slice(0, i);
      if (i < text.length) typeTimer = setTimeout(step, 24 + Math.random() * 34);
    };
    tagText.textContent = "";
    step();
  }

  function spin(v: Vec3): Vec3 {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const x = v[0] * cy + v[2] * sy;
    const z = -v[0] * sy + v[2] * cy;
    const cx = Math.cos(pitch);
    const sx = Math.sin(pitch);
    return [x, v[1] * cx - z * sx, v[1] * sx + z * cx];
  }

  function pointAttributes() {
    if (!gl) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
  }

  function fill() {
    if (!gl) return;
    const data = buildPoints(radius);
    count = data.length / 8;
    builtFor = radius;
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  }

  function layout() {
    if (!gl) return;
    const rect = canvas.getBoundingClientRect();
    cssW = Math.max(1, rect.width);
    cssH = Math.max(1, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.floor(cssW * dpr));
    H = Math.max(1, Math.floor(cssH * dpr));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    gl.viewport(0, 0, W, H);
    radius = Math.min(cssW, cssH) * FILL;
    // The dots were spaced for one size of globe. Past a quarter either way
    // they read as too sparse or too crowded, so lay them out again.
    if (builtFor && (radius > builtFor * 1.25 || radius < builtFor * 0.8)) fill();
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

    body = link(gl, BODY_VERT, BODY_FRAG, ["aXY"]);
    for (const name of ["uMid", "uRad", "uEdge", "uSunV", "uShow"]) {
      ub[name] = gl.getUniformLocation(body, name);
    }
    bodyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bodyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    points = link(gl, VERT, FRAG, ["aPos", "aInfo"]);
    for (const name of [
      "uAspect", "uRadius", "uDpr", "uSize", "uYaw", "uPitch", "uSun",
      "uBeacon", "uTime", "uIntro", "uLit", "uPulse",
    ]) {
      u[name] = gl.getUniformLocation(points, name);
    }
    pointBuf = gl.createBuffer();

    builtFor = 0;
    layout();
    fill();
    // Both attributes need a buffer behind them before either is switched
    // on: the body is drawn first and only re-points the first one.
    pointAttributes();
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);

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

    const sunV = spin(sun);
    gl.useProgram(body);
    gl.bindBuffer(gl.ARRAY_BUFFER, bodyBuf);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(ub.uMid, W / 2, H / 2);
    gl.uniform1f(ub.uRad, radius * dpr * RIM);
    gl.uniform1f(ub.uEdge, (Math.min(cssW, cssH) / 2 / (radius * RIM)) * 0.985);
    gl.uniform3f(ub.uSunV, sunV[0], sunV[1], sunV[2]);
    gl.uniform1f(ub.uShow, intro);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(points);
    pointAttributes();
    gl.uniform1f(u.uAspect, W / H);
    gl.uniform1f(u.uRadius, (radius * 2) / cssH);
    gl.uniform1f(u.uDpr, dpr);
    gl.uniform1f(u.uSize, builtFor ? radius / builtFor : 1);
    gl.uniform1f(u.uYaw, yaw);
    gl.uniform1f(u.uPitch, pitch);
    gl.uniform3f(u.uSun, sun[0], sun[1], sun[2]);
    gl.uniform3f(u.uBeacon, beacon[0], beacon[1], beacon[2]);
    gl.uniform1f(u.uTime, clock);
    gl.uniform1f(u.uIntro, intro);
    gl.uniform1f(u.uLit, lit);
    gl.uniform1f(u.uPulse, litAt < 0 ? 0.2 : (clock - litAt) * PULSE);
    gl.drawArrays(gl.POINTS, 0, count);

    // The label rides on the head of the pin.
    if (tag) {
      const tip = spin([
        beacon[0] * (1 + 0.17 * lit),
        beacon[1] * (1 + 0.17 * lit),
        beacon[2] * (1 + 0.17 * lit),
      ]);
      const persp = 1 / (1 - tip[2] * K);
      const x = cssW / 2 + tip[0] * persp * radius;
      const y = cssH / 2 - tip[1] * persp * radius;
      tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      // The label sits centered over the pin. Near either side of the stage
      // it slides back in rather than running off the edge.
      const nudge =
        cssW > tagHalf * 2 ? clamp(x, tagHalf, cssW - tagHalf) - x : cssW / 2 - x;
      if (Math.abs(nudge - tagNudge) > 0.5) {
        tagNudge = nudge;
        tag.style.setProperty("--nudge", `${nudge.toFixed(1)}px`);
      }
      tag.style.opacity = (lit * ease((tip[2] + 0.1) / 0.3)).toFixed(3);
    }
  }

  function frame(now: number) {
    raf = 0;
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    clock += dt;

    if (clock - sunAt > 20) {
      sun = sunNow();
      sunAt = clock;
    }

    // Arriving: gather, turn to face the visitor, then light the pin.
    const since = clock - startAt;
    intro = ease(since / GATHER);
    const turning = 1 - clamp((since - 0.15) / TURN_TIME, 0, 1);
    const arrive = -TURN * turning * turning * turning;
    if (litAt < 0 && since >= LIGHT_AT) {
      litAt = clock;
      say(o.label);
    }
    lit = litAt < 0 ? 0 : ease((clock - litAt) / LIGHT_TIME);

    // A drag carries on for a moment after release, then the globe goes home.
    if (!drag.on) {
      drag.yaw += drag.vy * dt;
      drag.pitch += drag.vp * dt;
      const slow = Math.exp(-dt * 2.6);
      drag.vy *= slow;
      drag.vp *= slow;
      if (clock - drag.freeAt > HOME_AFTER) {
        const back = Math.min(1, dt * 1.7);
        drag.yaw -= drag.yaw * back;
        drag.pitch -= drag.pitch * back;
      }
    }
    hover.x += (hover.tx - hover.x) * Math.min(1, dt * 4);
    hover.y += (hover.ty - hover.y) * Math.min(1, dt * 4);

    const sway = lit * 0.42 * Math.sin((clock - Math.max(litAt, 0)) * 0.16);
    yaw = baseYaw + arrive + sway + drag.yaw + hover.x * 0.1;
    pitch = clamp(
      basePitch + lit * 0.05 * Math.sin(clock * 0.21) + drag.pitch - hover.y * 0.06,
      -1.45,
      1.45
    );

    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running || reduced || !gl || !started) return;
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

  /** Reduced motion: the finished globe, facing the visitor, drawn once. */
  function still() {
    intro = 1;
    lit = 1;
    yaw = baseYaw;
    pitch = basePitch;
    sun = sunNow();
    draw();
  }

  function onResize() {
    layout();
    if (reduced) still();
    else if (!running && started) draw();
  }

  function place(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  }

  function onDown(e: PointerEvent) {
    if (reduced || !started) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const at = place(e);
    if (Math.hypot(at.x, at.y) > radius * 1.12) return;
    // A mouse drag that starts here must not go on to select text beside it.
    if (e.pointerType === "mouse") e.preventDefault();
    drag.on = true;
    drag.id = e.pointerId;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.t = performance.now();
    drag.vy = 0;
    drag.vp = 0;
    canvas.classList.add("is-dragging");
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // a pointer that has already gone; the drag simply will not start
    }
  }

  function onMove(e: PointerEvent) {
    if (drag.on && e.pointerId === drag.id) {
      const now = performance.now();
      const dt = Math.max((now - drag.t) / 1000, 0.001);
      const dy = (e.clientX - drag.x) / radius;
      const dp = (e.clientY - drag.y) / radius;
      drag.yaw += dy;
      drag.pitch = clamp(drag.pitch + dp, -1.45 - basePitch, 1.45 - basePitch);
      // Blend the speed over a few events so one jumpy sample cannot fling it.
      drag.vy = drag.vy * 0.6 + (dy / dt) * 0.4;
      drag.vp = drag.vp * 0.6 + (dp / dt) * 0.4;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.t = now;
      return;
    }
    if (e.pointerType === "touch") return;
    const at = place(e);
    hover.tx = clamp(at.x / radius, -1.4, 1.4) / 1.4;
    hover.ty = clamp(-at.y / radius, -1.4, 1.4) / 1.4;
  }

  function onUp(e: PointerEvent) {
    if (!drag.on || e.pointerId !== drag.id) return;
    drag.on = false;
    drag.freeAt = clock;
    drag.vy = clamp(drag.vy, -6, 6);
    drag.vp = clamp(drag.vp, -4, 4);
    // Go home the short way around.
    drag.yaw = Math.atan2(Math.sin(drag.yaw), Math.cos(drag.yaw));
    canvas.classList.remove("is-dragging");
  }

  function onLeave() {
    hover.tx = 0;
    hover.ty = 0;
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
      if (reduced) still();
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

  if (reduced) {
    say(o.label);
    still();
  }

  const ro = new ResizeObserver(onResize);
  ro.observe(canvas);

  // Runs only while some of it is on screen, and does not begin at all until
  // a good part of it is: the arrival is the thing worth seeing.
  const io = new IntersectionObserver(
    (entries) => {
      const en = entries[entries.length - 1];
      onScreen = en.isIntersecting;
      if (!started && en.intersectionRatio >= 0.35) {
        started = true;
        startAt = clock;
      }
      if (onScreen) start();
      else stop();
    },
    { threshold: [0, 0.35] }
  );
  io.observe(canvas);

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove, { passive: true });
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  return {
    destroy() {
      stop();
      if (typeTimer) clearTimeout(typeTimer);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (gl) {
        if (pointBuf) gl.deleteBuffer(pointBuf);
        if (bodyBuf) gl.deleteBuffer(bodyBuf);
        if (points) gl.deleteProgram(points);
        if (body) gl.deleteProgram(body);
      }
    },
  };
}
