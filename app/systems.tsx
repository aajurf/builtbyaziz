"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import {
  CAPS,
  AREA_LABEL,
  PROOF_LABEL,
  type Area,
  type Proof,
} from "./work";

/**
 * S01 as a status board.
 *
 * Every capability is one line with a light in the colour of its proof
 * state, standing in the column of its area, and one readout under the
 * board shows whichever line is selected. Twenty tall tiles took most of
 * four screens to scroll past; this is the same content in about one.
 *
 * Left alone, the board steps through its lines by itself. It waits while
 * the pointer is over it and stops for good once the visitor picks a line.
 * It only does this on a wide screen: on a narrow one the readout opens in
 * place under its line, and stepping would move the page under the reader.
 *
 * All twenty readouts are in the page from the server render, so nothing
 * here depends on a script to be read or indexed.
 */

const AREAS = Object.keys(AREA_LABEL) as Area[];
const PROOFS = Object.keys(PROOF_LABEL) as Proof[];

/** How long each line holds the readout while the board runs itself. */
const DWELL = 5600;

/** Which area column each capability stands in, and how far down it. */
const SEAT = CAPS.map((c, i) => ({
  col: AREAS.indexOf(c.area),
  row: CAPS.slice(0, i).filter((o) => o.area === c.area).length,
}));

const ROWS = Math.max(
  ...AREAS.map((a) => CAPS.filter((c) => c.area === a).length)
);

function proofLine(proof: Proof, provenIn?: string) {
  if (proof === "ready" || !provenIn) {
    return {
      label: "Status",
      text: "Built to order. No public example to point at yet.",
    };
  }
  return { label: proof === "building" ? "In build" : "Proven in", text: provenIn };
}

export default function Systems() {
  const [on, setOn] = useState(0);
  const [lit, setLit] = useState<Proof | null>(null);
  // The visitor has chosen a line: the board stops stepping for good.
  const [held, setHeld] = useState(false);
  // The pointer is over the board: it waits.
  const [hover, setHover] = useState(false);
  // On screen, wide enough to have the readout under the board, motion welcome.
  const [live, setLive] = useState(false);
  const boardRef = useRef<HTMLDivElement | null>(null);

  const run = live && !held && !hover;

  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;

    const wide = window.matchMedia("(min-width: 861px)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let seen = false;
    const judge = () => setLive(seen && wide.matches && !calm.matches);

    const io = new IntersectionObserver(
      (entries) => {
        seen = entries[entries.length - 1].isIntersecting;
        judge();
      },
      { threshold: 0.3 }
    );
    io.observe(el);
    wide.addEventListener("change", judge);
    calm.addEventListener("change", judge);

    return () => {
      io.disconnect();
      wide.removeEventListener("change", judge);
      calm.removeEventListener("change", judge);
    };
  }, []);

  useEffect(() => {
    if (!run) return;
    const t = setTimeout(() => setOn((i) => (i + 1) % CAPS.length), DWELL);
    return () => clearTimeout(t);
  }, [run, on]);

  function pick(i: number) {
    setOn(i);
    setHeld(true);
  }

  function onKey(e: React.KeyboardEvent<HTMLButtonElement>, i: number) {
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % CAPS.length;
    else if (e.key === "ArrowUp") next = (i - 1 + CAPS.length) % CAPS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = CAPS.length - 1;
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      // Across to the neighbouring area, at the same height or its last line.
      const step = e.key === "ArrowRight" ? 1 : -1;
      const col = (SEAT[i].col + step + AREAS.length) % AREAS.length;
      const inCol = SEAT.map((s, k) => (s.col === col ? k : -1)).filter((k) => k >= 0);
      next = inCol[Math.min(SEAT[i].row, inCol.length - 1)];
    }
    if (next < 0) return;
    e.preventDefault();
    pick(next);
    document.getElementById(`cap-${next}`)?.focus();
  }

  const seat = SEAT[on];
  // The conductor from the selected line down to the readout. The bottom
  // line of the board already touches the readout and needs none.
  const wired = seat.row < ROWS - 1;

  return (
    <>
      <div className="board-key">
        <span className="board-key-label">Status</span>
        {PROOFS.map((p) => {
          const n = CAPS.filter((c) => c.proof === p).length;
          if (!n) return null;
          return (
            <button
              key={p}
              type="button"
              className={
                lit === p
                  ? `keybtn tile-state is-${p} is-on`
                  : `keybtn tile-state is-${p}`
              }
              aria-pressed={lit === p}
              onClick={() => setLit(lit === p ? null : p)}
            >
              <span className="led-sm" aria-hidden="true" />
              {PROOF_LABEL[p]}
              <em>{n}</em>
            </button>
          );
        })}
      </div>

      <div
        ref={boardRef}
        className={[
          "board",
          run ? "is-running" : "",
          lit ? `lit-${lit}` : "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={
          { "--end": ROWS + 2, "--dwell": `${DWELL}ms` } as React.CSSProperties
        }
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") setHover(true);
        }}
        onPointerLeave={() => setHover(false)}
      >
        {AREAS.map((area, col) => {
          const members = CAPS.map((c, i) => ({ c, i })).filter(
            ({ c }) => c.area === area
          );
          return (
            <Fragment key={area}>
              <h3
                className="board-area"
                style={{ "--col": col + 1 } as React.CSSProperties}
              >
                {AREA_LABEL[area]}
                <em>{members.length}</em>
              </h3>
              {col > 0 && (
                <i
                  className="board-rule"
                  aria-hidden="true"
                  style={{ "--col": col + 1 } as React.CSSProperties}
                />
              )}

              {/* A column shorter than the tallest still shows its empty
                  places, each with an unlit light, so the board reads as a
                  rack with room in it rather than a ragged edge. */}
              {Array.from({ length: ROWS - members.length }, (_, k) => (
                <i
                  key={k}
                  className="cap-slot"
                  aria-hidden="true"
                  style={
                    {
                      "--col": col + 1,
                      "--row": members.length + k + 2,
                    } as React.CSSProperties
                  }
                />
              ))}

              {members.map(({ c, i }) => {
                const isOn = i === on;
                const proof = proofLine(c.proof, c.provenIn);
                return (
                  <Fragment key={c.title}>
                    <button
                      type="button"
                      id={`cap-${i}`}
                      className={isOn ? `cap is-${c.proof} is-on` : `cap is-${c.proof}`}
                      style={
                        {
                          "--col": col + 1,
                          "--row": SEAT[i].row + 2,
                          "--n": i,
                        } as React.CSSProperties
                      }
                      aria-expanded={isOn}
                      aria-controls={`cap-panel-${i}`}
                      onClick={() => pick(i)}
                      onKeyDown={(e) => onKey(e, i)}
                    >
                      <span className="led-sm" aria-hidden="true" />
                      <span className="cap-title">
                        <span className="sr-only">{PROOF_LABEL[c.proof]}: </span>
                        {c.title}
                      </span>
                      <span className="cap-go" aria-hidden="true">
                        &rsaquo;
                      </span>
                    </button>

                    <div
                      id={`cap-panel-${i}`}
                      role="region"
                      aria-labelledby={`cap-${i}`}
                      className={
                        isOn
                          ? `cap-panel is-${c.proof} is-on`
                          : `cap-panel is-${c.proof}`
                      }
                    >
                      <span className="cap-timer" aria-hidden="true" />
                      <span className="cap-ghost" aria-hidden="true">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <div className="cap-panel-in">
                        <div className="cap-main">
                          <p className="cap-meta">
                            <span className={`tile-state is-${c.proof}`}>
                              <span className="led-sm" aria-hidden="true" />
                              {PROOF_LABEL[c.proof]}
                            </span>
                            <span>{AREA_LABEL[c.area]}</span>
                          </p>
                          <h4 className="cap-name">{c.title}</h4>
                          <p className="cap-outcome">{c.outcome}</p>
                        </div>
                        <div className="cap-gets">
                          <p className="cap-lead">What you get</p>
                          <ul className="cap-list">
                            {c.delivers.map((d) => (
                              <li key={d}>{d}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="cap-proof">
                          <p className="cap-lead">{proof.label}</p>
                          <p>{proof.text}</p>
                        </div>
                      </div>
                    </div>
                  </Fragment>
                );
              })}
            </Fragment>
          );
        })}

        {wired && (
          <span
            key={on}
            className={`cap-wire is-${CAPS[on].proof}`}
            aria-hidden="true"
            style={
              {
                "--col": seat.col + 1,
                "--from": seat.row + 3,
              } as React.CSSProperties
            }
          />
        )}
      </div>
    </>
  );
}
