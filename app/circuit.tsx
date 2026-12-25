"use client";

import { useEffect, useRef } from "react";

/**
 * The lit circuit board behind "Start where you are".
 *
 * This only adds to the page. The plain drawing of the traces is already
 * there from the server; when the WebGL board starts, the section is marked
 * and the stylesheet swaps one for the other. Without JavaScript or without
 * WebGL the plain drawing simply stays.
 *
 * The board itself is a second file, fetched when the section is close.
 */

type Engine = { destroy: () => void; burst: (x: number) => void };
type Rect = [number, number, number, number];

/**
 * Where the section's content is, measured from the canvas, so the board
 * can be routed around it: long traces in the margins and in the open space
 * to the right of the steps, short ones over the text.
 *
 * Everything measured here keeps its place when another situation is picked
 * (the line of text and the outcome box are measured by their boxes, which
 * have a fixed maximum width, not by their words), so picking never moves
 * the board.
 */
function measure(canvas: HTMLCanvasElement, host: Element | null) {
  const c = canvas.getBoundingClientRect();
  const box = (sel: string): Rect | null => {
    const el = host?.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [r.left - c.left, r.top - c.top, r.right - c.left, r.bottom - c.top];
  };

  const colEl = host?.querySelector(".col");
  const pad = colEl ? parseFloat(getComputedStyle(colEl).paddingLeft) || 0 : 0;
  const colBox = box(".col") ?? [0, 0, c.width, 0];
  const col: [number, number] = [colBox[0] + pad, colBox[2] - pad];

  const head = box(".sec-head");
  const intro = box(".sec-intro");
  const pick = box(".trace-pick");
  const problem = box(".trace-problem");
  const outcome = box(".trace-out");

  // The steps, the line over them and the outcome under them stand at the
  // left of the column. To the right of the widest of them there is nothing
  // under the buttons.
  const openFrom = Math.max(problem?.[2] ?? col[0], outcome?.[2] ?? col[0]) + 36;
  const calm: Rect[] = [];
  if (head) calm.push(head);
  if (intro) calm.push(intro);
  if (pick) calm.push(pick);
  if (problem) calm.push([col[0] - 8, problem[1] - 8, openFrom - 20, c.height + 200]);

  return {
    col,
    openFrom,
    pick: [pick?.[1] ?? 300, pick?.[3] ?? 480] as [number, number],
    calm,
  };
}

export default function Circuit() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const host = canvas.closest(".tracewrap");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let engine: Engine | null = null;
    let gone = false;

    // Picking a situation sends a wave of light down the board from over
    // the button that was pressed. trace.tsx announces the pick.
    const onPick = (e: Event) => {
      if (!engine) return;
      const x = (e as CustomEvent<{ x?: number }>).detail?.x;
      const left = canvas.getBoundingClientRect().left;
      engine.burst(typeof x === "number" ? x - left : canvas.clientWidth / 2);
    };

    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((en) => en.isIntersecting)) return;
        near.disconnect();
        import("./circuit-engine")
          .then((m) => {
            if (gone) return;
            engine = m.startCircuit(canvas, reduced, () => measure(canvas, host));
            if (engine) host?.classList.add("has-circuit");
          })
          .catch(() => {
            // the plain drawing stays
          });
      },
      { rootMargin: "600px 0px" }
    );
    near.observe(canvas);
    window.addEventListener("trace:pick", onPick);

    return () => {
      gone = true;
      near.disconnect();
      window.removeEventListener("trace:pick", onPick);
      engine?.destroy();
      host?.classList.remove("has-circuit");
    };
  }, []);

  return <canvas ref={ref} className="circuit" aria-hidden="true" />;
}
