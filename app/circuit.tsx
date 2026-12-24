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

/** Left and right edge of the section's text column, measured from the canvas. */
function textSpan(canvas: HTMLCanvasElement, host: Element | null): [number, number] {
  const col = host?.querySelector(".col");
  if (!col) return [0, 0];
  const c = canvas.getBoundingClientRect();
  const r = col.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(col).paddingLeft) || 0;
  return [r.left + pad - c.left, r.right - pad - c.left];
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
            engine = m.startCircuit(canvas, reduced, () => textSpan(canvas, host));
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
