"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import PipelineCanvas from "./pipeline-canvas";
import { buildShapes, SHAPES } from "./swarm-shapes";

/**
 * Hero background: a swarm of points that assembles into the four things the
 * site sells, one after another.
 *
 * Raw WebGL, no library. All four formations are uploaded once as vertex
 * attributes and the shader blends between two of them by weight, so a morph
 * is two uniforms changing — nothing is re-uploaded and nothing is computed
 * per particle on the CPU after start-up.
 *
 * The canvas is never cleared while it runs. Each frame first fades what is
 * already there and then draws the points on top, so anything moving leaves
 * a short trail and anything standing still builds into a soft glow.
 */

const HOLD = 4.4; // seconds a formation stands
const MORPH = 2.6; // seconds a change takes
const INTRO = 2.8; // seconds for the first gathering out of dust
const TRAIL = 10; // how fast a trail dies: higher is shorter
const GAIN = 2.3; // brightness a standing point settles at

const VERT = `
attribute vec3 aP0;
attribute vec3 aP1;
attribute vec3 aP2;
attribute vec3 aP3;
attribute vec4 aRand;        // seed, second seed, dust flag, size

uniform vec4 uFromW;
uniform vec4 uToW;
uniform float uMix;
uniform float uTime;
uniform float uIntro;
uniform float uAspect;
uniform float uScale;
uniform vec2 uCenter;
uniform vec2 uMouse;
uniform float uMouseOn;
uniform float uDpr;
uniform float uYaw;
uniform float uPitch;
uniform vec4 uSweep;         // direction x, direction y, radial flag, frequency
uniform float uSweepT;
uniform float uDim;
uniform float uGain;

varying float vAlpha;
varying float vHot;
varying float vGlow;

void main() {
  float seed = aRand.x;
  float dust = aRand.z;
  float inShape = 1.0 - dust;

  vec3 from = aP0 * uFromW.x + aP1 * uFromW.y + aP2 * uFromW.z + aP3 * uFromW.w;
  vec3 to   = aP0 * uToW.x   + aP1 * uToW.y   + aP2 * uToW.z   + aP3 * uToW.w;

  // Each particle leaves and lands at its own moment, so a change reads as
  // a swarm in flight rather than a cross-fade.
  float stagger = 0.5;
  float t = clamp(uMix * (1.0 + stagger) - seed * stagger, 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  vec3 p = mix(from, to, t);

  // In flight: a turn about the centre plus turbulence, both zero at each end.
  float fly = sin(3.14159265 * t) * inShape;
  float ang = fly * (aRand.y - 0.5) * 2.4;
  float ca = cos(ang);
  float sa = sin(ang);
  p.xy = mat2(ca, -sa, sa, ca) * p.xy;
  p += fly * 0.24 * vec3(
    sin(seed * 37.0 + uTime * 1.3 + from.y * 4.0),
    cos(seed * 17.0 + uTime * 1.1 + from.x * 4.0),
    sin(seed * 53.0 + uTime * 0.9));

  // First load: everything starts scattered and is drawn in.
  float it = clamp(uIntro * 1.5 - seed * 0.5, 0.0, 1.0);
  it = 1.0 - it;
  it = it * it * it;
  p += it * inShape * 0.95 * vec3(
    sin(seed * 91.0),
    cos(aRand.y * 77.0),
    sin(seed * 29.0 + aRand.y * 13.0) * 0.7);

  // Standing still is never quite still.
  float drift = mix(0.0045, 0.045, dust);
  p += drift * vec3(
    sin(uTime * 0.9 + seed * 90.0),
    cos(uTime * 0.7 + seed * 70.0),
    sin(uTime * 0.5 + seed * 50.0));

  float cy = cos(uYaw);
  float sy = sin(uYaw);
  p.xz = mat2(cy, -sy, sy, cy) * p.xz;
  float cx = cos(uPitch);
  float sx = sin(uPitch);
  p.yz = mat2(cx, -sx, sx, cx) * p.yz;

  float persp = 1.0 / (1.0 - p.z * 0.5);
  vec2 shapeNdc = vec2(p.x * uScale / uAspect, p.y * uScale) * persp + uCenter;
  vec2 dustNdc = p.xy * persp;
  vec2 ndc = mix(shapeNdc, dustNdc, dust);

  // The pointer parts the swarm.
  vec2 d = (ndc - uMouse) * vec2(uAspect, 1.0);
  float push = uMouseOn * 0.11 * exp(-dot(d, d) / 0.03);
  ndc += normalize(d + vec2(0.00001)) * push / vec2(uAspect, 1.0);

  gl_Position = vec4(ndc, 0.0, 1.0);

  // A band of light crossing the formation: left to right for a pipeline,
  // rising for a chart, closing inward for a lens.
  float ph = mix(dot(to.xy, uSweep.xy), length(to.xy), uSweep.z);
  float wave = fract(ph * uSweep.w - uSweepT);
  float glow = smoothstep(0.0, 0.12, wave) * smoothstep(0.46, 0.12, wave);
  glow *= inShape * (1.0 - fly) * (1.0 - it);

  float hot = step(0.98, aRand.y) * inShape;
  float size = aRand.w * (1.0 + glow * 0.5 + hot * 0.45) * persp;
  gl_PointSize = max(size * uDpr, 1.0);

  float depth = clamp(0.82 + p.z * 1.2, 0.28, 1.0);
  float base = mix(0.5, 0.26, dust);
  vAlpha = uDim * uGain * depth * base * (0.66 + glow * 0.5 + fly * 1.1 + hot * 0.4);
  vHot = hot;
  vGlow = glow;
}
`;

const FRAG = `
precision mediump float;
varying float vAlpha;
varying float vHot;
varying float vGlow;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = dot(c, c) * 4.0;
  float a = smoothstep(1.0, 0.0, r);
  a *= a;
  vec3 live = vec3(0.275, 0.890, 0.690);
  vec3 heat = vec3(1.0, 0.478, 0.361);
  vec3 col = mix(live, heat, vHot);
  col = mix(col, vec3(0.80, 1.0, 0.93), vGlow * 0.34 * (1.0 - vHot));
  float al = a * vAlpha;
  // Colour is premultiplied but the alpha written is lower than it, so
  // overlapping points add up brighter than one and still settle on green
  // instead of clipping to white the way pure additive blending does.
  gl_FragColor = vec4(col * al, al * 0.55);
}
`;

// The fade pass: one triangle over the whole canvas that takes a fraction
// off everything already drawn.
const FADE_VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FADE_FRAG = `
precision mediump float;
uniform float uFade;
void main() {
  gl_FragColor = vec4(0.0, 0.0, 0.0, uFade);
}
`;

// direction x, direction y, radial flag, frequency, speed
const SWEEPS: [number, number, number, number, number][] = [
  [1, 0, 0, 0.5, 0.32], // pipeline: work flowing left to right
  [1, 0, 0, 0.85, 0.62], // network: quicker pulses through the layers
  [0, 1, 0, 0.6, 0.3], // app: rising, like a chart filling
  [0, 0, 1, 1.15, -0.42], // lens: rings closing on the centre
];

/* ---------- whether WebGL is there at all ----------
   Asked once, outside React, and read through useSyncExternalStore so the
   server render and the first client render agree and no effect has to set
   state to find out. A context that fails later flips the same switch. */

let webglOk: boolean | null = null;
const watchers = new Set<() => void>();

function probe() {
  if (webglOk !== null) return webglOk;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl");
    webglOk = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglOk = false;
  }
  return webglOk;
}

function giveUp() {
  webglOk = false;
  watchers.forEach((w) => w());
}

function subscribe(cb: () => void) {
  watchers.add(cb);
  return () => {
    watchers.delete(cb);
  };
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

export default function Swarm() {
  const supported = useSyncExternalStore(subscribe, probe, () => true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!supported) return;
    const canvas = canvasRef.current;
    const label = labelRef.current;
    if (!canvas) return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let fadeProgram: WebGLProgram | null = null;
    let fadeBuffer: WebGLBuffer | null = null;
    let uFade: WebGLUniformLocation | null = null;
    const u: Record<string, WebGLUniformLocation | null> = {};
    let count = 0;

    let raf = 0;
    let running = false;
    let onScreen = true;
    let W = 1;
    let H = 1;
    let dpr = 1;
    let scale = 0.66;
    let center: [number, number] = [0.47, 0.06];
    let dim = 1;

    // sequence
    let from = 0;
    let to = 0;
    let mix = 1;
    let phase: "intro" | "hold" | "morph" = "intro";
    let phaseAt = 0;
    let clock = 0;
    let last = 0;
    let sweepT = 0;

    // pointer, eased so the swarm follows rather than snaps
    const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0 };

    let typeTimer: ReturnType<typeof setTimeout> | undefined;
    function say(text: string) {
      if (!label) return;
      if (typeTimer) clearTimeout(typeTimer);
      if (reduced) {
        label.textContent = text;
        return;
      }
      let i = 0;
      const step = () => {
        i += 1;
        label.textContent = text.slice(0, i);
        if (i < text.length) typeTimer = setTimeout(step, 26 + Math.random() * 38);
      };
      label.textContent = "";
      step();
    }

    function layout() {
      if (!gl || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const narrow = rect.width < 700;
      dpr = Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 2);
      W = Math.max(1, Math.floor(rect.width * dpr));
      H = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      gl.viewport(0, 0, W, H);

      // Wide: the formation stands to the right of the name. Narrower than
      // that there is no room beside the type, and behind it the two fight,
      // so the formation takes a band of its own above the headline. The
      // stylesheet opens that band with padding at the same 900px.
      const aspect = W / H;
      dim = 1;
      if (rect.width >= 900) {
        if (aspect >= 1.5) {
          scale = 0.66;
          center = [0.47, 0.06];
        } else {
          scale = 0.54;
          center = [0.54, 0.06];
        }
      } else {
        const bandTop = 70;
        const bandH = rect.width < 640 ? 210 : 300;
        const half = rect.height / 2;
        center = [0, 1 - (bandTop + bandH / 2) / half];
        // the tallest formation is 0.74 units either side of its centre,
        // the widest 0.98: fit both
        scale = Math.min(
          (bandH * 0.46) / 0.74 / half,
          (rect.width / 2 - 20) / 0.98 / half
        );
      }

      // The caption follows the formation: under its middle when it stands
      // beside the name, and wherever the stylesheet puts it in the band.
      const box = label?.parentElement;
      if (box) {
        if (rect.width >= 900) {
          box.style.left = `${(center[0] + 1) * 50}%`;
          box.style.top = `${(1 - (center[1] - 0.86 * scale)) * 50}%`;
          box.style.bottom = "auto";
        } else {
          box.style.left = "";
          box.style.top = "";
          box.style.bottom = "";
        }
      }
    }

    /** Four formation seats of three floats, then the particle's own four. */
    function pointAttributes() {
      if (!gl) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const stride = 16 * 4;
      for (let i = 0; i < 4; i++) {
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, stride, i * 12);
      }
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 48);
    }

    function setup() {
      if (!canvas) return false;
      gl = canvas.getContext("webgl", {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        // the trails are whatever the last frame left behind
        preserveDrawingBuffer: true,
      });
      if (!gl) return false;

      fadeProgram = gl.createProgram();
      if (!fadeProgram) return false;
      gl.attachShader(fadeProgram, compile(gl, gl.VERTEX_SHADER, FADE_VERT));
      gl.attachShader(fadeProgram, compile(gl, gl.FRAGMENT_SHADER, FADE_FRAG));
      gl.bindAttribLocation(fadeProgram, 0, "aPos");
      gl.linkProgram(fadeProgram);
      if (!gl.getProgramParameter(fadeProgram, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(fadeProgram) ?? "link failed");
      }
      uFade = gl.getUniformLocation(fadeProgram, "uFade");
      fadeBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, fadeBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW
      );

      const vs = compile(gl, gl.VERTEX_SHADER, VERT);
      const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
      program = gl.createProgram();
      if (!program) return false;
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      ["aP0", "aP1", "aP2", "aP3", "aRand"].forEach((n, i) =>
        gl!.bindAttribLocation(program!, i, n)
      );
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
      }
      gl.useProgram(program);

      for (const name of [
        "uFromW", "uToW", "uMix", "uTime", "uIntro", "uAspect", "uScale",
        "uCenter", "uMouse", "uMouseOn", "uDpr", "uYaw", "uPitch", "uSweep",
        "uSweepT", "uDim", "uGain",
      ]) {
        u[name] = gl.getUniformLocation(program, name);
      }

      // Fewer points on a small screen: the shapes are smaller there, and
      // the device behind them usually is too.
      const cssW = canvas.getBoundingClientRect().width;
      count = cssW >= 1100 ? 16000 : cssW >= 700 ? 10500 : 6500;
      const data = buildShapes(count);

      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      // Point every attribute at this buffer now. The fade pass runs first
      // each frame and only re-points attribute 0, so the other four must
      // already have something bound or the very first draw is refused.
      pointAttributes();
      for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);

      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      layout();
      gl.clear(gl.COLOR_BUFFER_BIT);
      return true;
    }

    function weights(i: number): [number, number, number, number] {
      return [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0, i === 3 ? 1 : 0];
    }

    /**
     * `keep` is the share of the last frame that survives into this one;
     * null draws a single clean frame with nothing carried over.
     */
    function draw(intro: number, keep: number | null) {
      if (!gl) return;

      if (keep === null) {
        gl.clear(gl.COLOR_BUFFER_BIT);
      } else {
        gl.useProgram(fadeProgram);
        gl.bindBuffer(gl.ARRAY_BUFFER, fadeBuffer);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(uFade, 1 - keep);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      gl.useProgram(program);
      pointAttributes();
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // What each frame lays down is scaled by how much the last one lost,
      // so a standing point settles at the same brightness at any frame rate.
      gl.uniform1f(u.uGain, keep === null ? 1 : (1 - keep) * GAIN);

      const sw = SWEEPS[to];
      gl.uniform4fv(u.uFromW, weights(from));
      gl.uniform4fv(u.uToW, weights(to));
      gl.uniform1f(u.uMix, mix);
      gl.uniform1f(u.uTime, clock);
      gl.uniform1f(u.uIntro, intro);
      gl.uniform1f(u.uAspect, W / H);
      gl.uniform1f(u.uScale, scale);
      gl.uniform2f(u.uCenter, center[0], center[1]);
      gl.uniform2f(u.uMouse, mouse.x, mouse.y);
      gl.uniform1f(u.uMouseOn, mouse.on);
      gl.uniform1f(u.uDpr, dpr);
      gl.uniform1f(u.uYaw, 0.2 * Math.sin(clock * 0.23) + mouse.x * 0.1 * mouse.on);
      gl.uniform1f(u.uPitch, 0.07 * Math.sin(clock * 0.31) - mouse.y * 0.05 * mouse.on);
      gl.uniform4f(u.uSweep, sw[0], sw[1], sw[2], sw[3]);
      gl.uniform1f(u.uSweepT, sweepT);
      gl.uniform1f(u.uDim, dim);
      gl.drawArrays(gl.POINTS, 0, count);
    }

    function frame(now: number) {
      raf = 0;
      if (!running) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      clock += dt;
      sweepT += dt * SWEEPS[to][4];

      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 7);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 7);
      mouse.on += (mouse.ton - mouse.on) * Math.min(1, dt * 5);

      const since = clock - phaseAt;
      let intro = 1;
      if (phase === "intro") {
        intro = Math.min(1, since / INTRO);
        if (intro >= 1) {
          phase = "hold";
          phaseAt = clock;
        }
      } else if (phase === "hold") {
        if (since >= HOLD) {
          from = to;
          to = (to + 1) % SHAPES.length;
          mix = 0;
          phase = "morph";
          phaseAt = clock;
          say(`assembling: ${SHAPES[to]}`);
        }
      } else {
        mix = Math.min(1, since / MORPH);
        if (mix >= 1) {
          from = to;
          phase = "hold";
          phaseAt = clock;
        }
      }

      draw(intro, Math.exp(-dt * TRAIL));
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

    function still() {
      // Reduced motion: one formation, fully formed, drawn once.
      from = 0;
      to = 0;
      mix = 1;
      clock = 0;
      draw(1, null);
    }

    function onResize() {
      layout();
      if (reduced) still();
    }

    function onMove(e: PointerEvent) {
      if (!canvas) return;
      const r = canvas.getBoundingClientRect();
      const inside =
        e.clientX >= r.left && e.clientX <= r.right &&
        e.clientY >= r.top && e.clientY <= r.bottom;
      mouse.ton = inside && e.pointerType !== "touch" ? 1 : 0;
      mouse.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      mouse.ty = -(((e.clientY - r.top) / r.height) * 2 - 1);
    }

    function onLeave() {
      mouse.ton = 0;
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
        if (setup()) {
          if (reduced) still();
          else start();
        }
      } catch {
        giveUp();
      }
    }

    try {
      if (!setup()) {
        giveUp();
        return;
      }
    } catch {
      giveUp();
      return;
    }

    say(reduced ? SHAPES[0] : `assembling: ${SHAPES[0]}`);

    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);
    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((en) => en.isIntersecting);
      if (onScreen) start();
      else stop();
    });
    io.observe(canvas);

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    if (reduced) still();
    else start();

    return () => {
      stop();
      if (typeTimer) clearTimeout(typeTimer);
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
        if (fadeBuffer) gl.deleteBuffer(fadeBuffer);
        if (fadeProgram) gl.deleteProgram(fadeProgram);
      }
    };
  }, [supported]);

  // No WebGL: the earlier canvas, which needs only 2D.
  if (!supported) return <PipelineCanvas />;

  return (
    <>
      <canvas ref={canvasRef} className="canvas" aria-hidden="true" />
      <p className="swarm-label" aria-hidden="true">
        <span className="swarm-prompt">&gt;</span>
        <span ref={labelRef} />
        <i className="caret" />
      </p>
    </>
  );
}
