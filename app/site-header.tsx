"use client";

import { useEffect, useState } from "react";

const CAL = "https://cal.com/contactlnp/30min";
const NAME = "AZIZ ELJURF";

export default function SiteHeader() {
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={solid ? "topbar is-solid" : "topbar"}>
      <a className="mark" href="#top">
        <span className="sr-only">Aziz Eljurf</span>
        {/* One span a letter, so a light can run through the name. --i is the
            letter's place in line, and the stylesheet delays each by it. */}
        <span className="mark-name" aria-hidden="true">
          {NAME.split("").map((ch, i) => (
            <span key={i} style={{ "--i": i } as React.CSSProperties}>
              {ch === " " ? "\u00a0" : ch}
            </span>
          ))}
        </span>
      </a>
      <nav className="topnav">
        <a href="#work">Work</a>
        <a href="#explore">Exploring</a>
        <a href="#terms">How it works</a>
      </nav>
      <a
        className="topcta"
        href={CAL}
        target="_blank"
        rel="noopener noreferrer"
      >
        Book a call
      </a>
    </header>
  );
}
