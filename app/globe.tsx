"use client";

import { useEffect, useRef } from "react";
import TypeHead from "./type-head";

/**
 * "On your clock": the visitor's own local time, and a globe that turns to
 * face their time zone.
 *
 * The time and the zone are read from the browser, here, and go nowhere.
 * Nothing in this section can be known on the server, so it renders with the
 * readout hidden and fills it in from an effect by writing to the nodes
 * directly — no state, so the server and the first client render match.
 *
 * The globe itself is a second file that is only fetched when this section
 * is about to come into view.
 */

type Engine = { destroy: () => void };

/** Zones some browsers still report under a name the tz database has retired. */
const RENAMED: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "America/Godthab": "America/Nuuk",
  "Africa/Asmera": "Africa/Asmara",
};

function readClock() {
  const now = new Date();
  // Twelve or twenty-four hours as the visitor's own settings have it, but
  // always in Latin digits and English, to sit in an English page.
  const own = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions();
  const twelve = own.hour12 ?? (own.hourCycle === "h12" || own.hourCycle === "h11");
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: twelve ? "numeric" : "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: twelve ? "h12" : "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";

  let zone: string | null = null;
  try {
    zone = new Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    zone = null;
  }
  if (zone && RENAMED[zone]) zone = RENAMED[zone];

  const offset = -now.getTimezoneOffset();
  const abs = Math.abs(offset);
  const utc =
    offset === 0
      ? "UTC"
      : `UTC${offset < 0 ? "\u2212" : "+"}${Math.floor(abs / 60)}${
          abs % 60 ? `:${String(abs % 60).padStart(2, "0")}` : ""
        }`;

  const long =
    new Intl.DateTimeFormat("en-US", { timeZoneName: "long" })
      .formatToParts(now)
      .find((p) => p.type === "timeZoneName")?.value ?? "";
  // Some zones have no name of their own and come back as "GMT+03:00".
  const name = long && !/^(GMT|UTC)/.test(long) ? long : zone;
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(now);

  return {
    hm: `${get("hour")}:${get("minute")}`,
    sec: `:${get("second")}`,
    period: get("dayPeriod"),
    line: [weekday, name, utc].filter(Boolean).join(" \u00b7 "),
    zone,
    offset,
    utc,
    ms: now.getMilliseconds(),
  };
}

export default function Globe() {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const readRef = useRef<HTMLDivElement | null>(null);
  const hmRef = useRef<HTMLSpanElement | null>(null);
  const secRef = useRef<HTMLSpanElement | null>(null);
  const periodRef = useRef<HTMLSpanElement | null>(null);
  const lineRef = useRef<HTMLParagraphElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tagRef = useRef<HTMLSpanElement | null>(null);
  const tagTextRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const grid = gridRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!grid || !stage || !canvas) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // ---- the readout
    const write = (el: HTMLElement | null, text: string) => {
      if (el && el.textContent !== text) el.textContent = text;
    };
    function tick() {
      const c = readClock();
      write(hmRef.current, c.hm);
      // Seconds ticking is motion; leave them out when motion is unwelcome.
      write(secRef.current, reduced ? "" : c.sec);
      write(periodRef.current, c.period);
      write(lineRef.current, c.line);
      return c;
    }
    const first = tick();
    readRef.current?.classList.add("is-live");

    let interval: ReturnType<typeof setInterval> | undefined;
    // Land the ticks on the second, so the display changes when the second does.
    const lead = setTimeout(() => {
      tick();
      interval = setInterval(tick, 1000);
    }, 1000 - first.ms);

    // ---- the globe, fetched when the section is close
    let engine: Engine | null = null;
    let gone = false;
    const off = () => grid.classList.add("no-globe");

    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((en) => en.isIntersecting)) return;
        near.disconnect();
        import("./globe-engine")
          .then((m) => {
            if (gone) return;
            engine = m.startGlobe({
              canvas,
              tag: tagRef.current,
              tagText: tagTextRef.current,
              label: first.zone ?? first.utc,
              zone: first.zone,
              offsetMin: first.offset,
              reduced,
            });
            if (!engine) off();
          })
          .catch(off);
      },
      { rootMargin: "700px 0px" }
    );
    near.observe(stage);

    return () => {
      gone = true;
      near.disconnect();
      clearTimeout(lead);
      if (interval) clearInterval(interval);
      engine?.destroy();
    };
  }, []);

  return (
    <section className="clock" id="clock">
      <div className="col">
        <TypeHead idx="S05" text="On your clock" meta="Live · your own time zone" />

        <div className="clock-grid" ref={gridRef}>
          <div className="clock-copy">
            <div className="clock-read" ref={readRef}>
              <p className="clock-kicker">Your time, right now</p>
              <p className="clock-time">
                <span ref={hmRef}>00:00</span>
                <span className="clock-sec" ref={secRef} />
                <span className="clock-period" ref={periodRef} />
              </p>
              <p className="clock-zone" ref={lineRef} />
            </div>

            <p className="clock-line">
              Whatever your clock says, that is the one I work to. Your
              afternoon is my afternoon.
            </p>
            <p className="clock-note">
              Read from your own browser. Nothing is sent anywhere.
            </p>
          </div>

          <div className="globe-wrap">
            <div className="globe-stage" ref={stageRef}>
              <canvas ref={canvasRef} className="globe-canvas" aria-hidden="true" />
              <span className="globe-tag" ref={tagRef} aria-hidden="true">
                <span className="globe-tag-box">
                  <span ref={tagTextRef} />
                </span>
              </span>
            </div>
            <ul className="globe-key" aria-hidden="true">
              <li>
                <i className="key-you" />
                Your time zone
              </li>
              <li>
                <i className="key-sun" />
                Lit where the sun is up now
              </li>
              <li>
                <i className="key-drag" />
                Drag to turn
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
