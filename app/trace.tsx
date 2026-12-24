"use client";

import { useState } from "react";

type Scenario = {
  id: string;
  /** How the reader recognises their own situation. */
  entry: string;
  /** The state they are in now, in their words. */
  problem: string;
  steps: string[];
  outcome: string;
  /**
   * "proven" must describe the delivered build in `from`, by what it is or
   * does and never by product name. "building" describes a build that exists
   * and is tested but has not launched. "ready" says plainly
   * that there is nothing public to point at — no scenario here implies work
   * that does not exist.
   */
  proof: "proven" | "building" | "ready";
  from?: string;
};

const SCENARIOS: Scenario[] = [
  {
    id: "leads",
    entry: "Leads piling up",
    problem:
      "Enquiries land in an inbox and sit there. Some get answered in hours, some never get logged at all.",
    steps: ["Form submit", "Validate", "Score", "Write to CRM", "Auto-reply", "Team alert"],
    outcome: "Every lead answered in under thirty seconds, scored before anyone opens it.",
    proof: "proven",
    from: "Lead capture and response",
  },
  {
    id: "triage",
    entry: "Leads nobody has read",
    problem:
      "Every enquiry arrives as a paragraph of prose. Somebody has to read all of them to find the three worth calling today.",
    steps: ["Lead lands", "Read the text", "Score", "Summarise", "Route", "Rep opens it"],
    outcome:
      "The three worth calling sit at the top, with the reason written underneath them.",
    proof: "proven",
    from: "Lead triage that reads the free text",
  },
  {
    id: "video",
    entry: "Hours of raw video",
    problem:
      "One long recording should become twenty pieces of content. By hand it costs most of a working day.",
    steps: ["Ingest", "Transcribe", "Find moments", "Reframe 9:16", "Burn captions", "Clips out"],
    outcome: "A day of editing becomes a queue that runs itself, with no per-minute vendor bill.",
    proof: "proven",
    from: "Video processing at scale",
  },
  {
    id: "onboarding",
    entry: "Manual onboarding",
    problem:
      "The same fifteen steps every time a client signs. Copy the details, write the welcome, tell the team, remember to close it out.",
    steps: ["Approve", "Create record", "Carry fields", "Welcome", "Internal brief", "Close out"],
    outcome: "Three hours of manual work per client down to fifteen minutes of review.",
    proof: "proven",
    from: "Onboarding and handoff sequences",
  },
  {
    id: "saas",
    entry: "A SaaS to build",
    problem:
      "You have the product and the customers. What you do not have is the platform underneath — accounts, billing, and the long jobs that must not block the interface.",
    steps: ["Sign up", "Workspace", "Billing", "Job queue", "Usage meter", "Dashboard"],
    outcome:
      "A product your customers log into, metered per use, with the heavy work off the critical path.",
    proof: "proven",
    from: "a publishing platform with queue architecture, credit metering and output to several platforms",
  },
  {
    id: "bookings",
    entry: "Bookings in spreadsheets",
    problem:
      "Listings sit on one site, the calendar on another, guest messages in a third. Nobody sees the whole portfolio at once, and every property gets run one browser tab at a time.",
    steps: ["Browse", "Live availability", "Book", "Confirm", "Portfolio view"],
    outcome:
      "Guests book themselves in while you run every unit in the portfolio from one screen.",
    proof: "proven",
    from: "a short-stay rental platform for the Saudi market, with guest booking and full portfolio administration in one system",
  },
  {
    id: "agents",
    entry: "Agents that must act",
    problem:
      "An agent that only chats is a demo. To be worth anything it has to read your real material and write back into the systems your team already uses.",
    steps: ["Ground", "Retrieve", "Reason", "Act", "Write back", "Escalate"],
    outcome:
      "Agents working from one source of truth, acting in your systems, handing to a person when it matters.",
    proof: "proven",
    from: "a knowledge layer with people and agents on one source of truth",
  },
  {
    id: "payments",
    entry: "Money to move",
    problem:
      "Funds move through your business and you carry the liability for money you never wanted to hold in the first place.",
    steps: ["Payer", "Route", "Payee account", "Ledger", "Reconcile", "Report"],
    outcome: "Money routed and recorded end to end, without your business taking custody of it.",
    proof: "proven",
    from: "A brokerage platform moving rent straight from tenant to owner",
  },
  {
    id: "cameras",
    entry: "Cameras on site",
    problem:
      "The footage cannot leave the premises. Data residency, patchy connectivity and latency all rule out a cloud API.",
    steps: ["Camera", "Edge inference", "Ensemble vote", "Rules layer", "Anchor", "Alert"],
    outcome: "Detection running on your own hardware. Footage never leaves the building.",
    proof: "proven",
    from: "a monitoring platform with detection and spatial anchoring, running on site",
  },
  {
    id: "pipeline",
    entry: "An empty pipeline",
    problem:
      "The work is good and the phone is quiet. The demand exists — in public tenders, registers and announcements — but nobody has the hours to read all of it, every day.",
    steps: ["Public sources", "Read on schedule", "Deduplicate", "Rank", "Draft outreach", "A person sends"],
    outcome:
      "A ranked queue of real demand every morning, with the first message already drafted.",
    proof: "proven",
    from: "an opportunity engine of my own, in production",
  },
  {
    id: "listings",
    entry: "An agency short on listings",
    problem:
      "Every agency in town is chasing the same owners. The ones likely to sell next are visible in public records, and nobody is reading them.",
    steps: ["Public records", "Find the owner", "Why now", "Rank", "Agent calls", "Outcome logged"],
    outcome:
      "A daily list of likely sellers, each with why now, who decides and the evidence behind it.",
    proof: "proven",
    from: "a seller-acquisition platform, in production with its first brokerage",
  },
  {
    id: "kits",
    entry: "A product line to launch",
    problem:
      "Physical products, two languages, a course that goes with each one — and a spreadsheet trying to hold the parts, the stock and the margin together.",
    steps: ["Bill of materials", "Stock check", "Assemble", "Quality gate", "Storefront EN / AR", "Course unlocks"],
    outcome:
      "Nothing goes on sale until it can actually be built, at a margin you have already seen.",
    proof: "building",
    from: "a venture of my own, tested end to end, not launched yet",
  },
  {
    id: "deadlines",
    entry: "Deadlines nobody is watching",
    problem:
      "The programmes, rules and dates that matter to you are published across hundreds of official pages, and every one of them changes on its own schedule.",
    steps: ["Official sources", "Read on schedule", "Spot what changed", "Track the deadline", "Flag for a person"],
    outcome:
      "You hear what opened, what changed and what closes this week, without anyone checking a page by hand.",
    proof: "proven",
    from: "a private system in production; the rest of it stays private",
  },
  {
    id: "documents",
    entry: "Documents to key in",
    problem:
      "PDFs, forms and email attachments arrive, and somebody retypes them into a system by hand every single day.",
    steps: ["Intake", "Extract", "Validate", "Route the unsure", "Write record"],
    outcome:
      "Structured records straight into your systems, with only the uncertain ones sent to a person.",
    proof: "ready",
  },
  {
    id: "releases",
    entry: "Releases breaking things",
    problem:
      "Every deploy is a held breath. Something that worked last week quietly stops working, and a customer finds it before you do.",
    steps: ["Commit", "Build", "Test suite", "Smoke run", "Gate", "Deploy"],
    outcome: "A pipeline that blocks the release, instead of a customer finding the bug for you.",
    proof: "proven",
    from: "a production platform where every release passes the full suite and a staging run first",
  },
];

export default function Trace() {
  const [active, setActive] = useState(SCENARIOS[0].id);
  const scenario = SCENARIOS.find((s) => s.id === active) ?? SCENARIOS[0];

  return (
    <div className="trace">
      <div className="trace-pick">
        <span className="trace-pick-label">Start where you are</span>
        <div className="trace-pick-row">
          {SCENARIOS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={s.id === active ? "tracebtn is-on" : "tracebtn"}
              onClick={(e) => {
                setActive(s.id);
                // The board behind the section sends a wave of light down
                // from over whichever button was pressed. See circuit.tsx.
                const r = e.currentTarget.getBoundingClientRect();
                window.dispatchEvent(
                  new CustomEvent("trace:pick", {
                    detail: { x: r.left + r.width / 2 },
                  })
                );
              }}
              aria-pressed={s.id === active}
            >
              {s.entry}
            </button>
          ))}
        </div>
      </div>

      {/* Keyed on the scenario so switching remounts the list and the draw
          animation replays from the top instead of sitting finished. */}
      <div className="trace-run" key={scenario.id}>
        <p className="trace-problem">{scenario.problem}</p>

        <ol className="trace-steps">
          {scenario.steps.map((step, i) => (
            <li
              className="trace-step"
              key={step}
              style={{ "--i": i } as React.CSSProperties}
            >
              {i > 0 && <span className="trace-link" aria-hidden="true" />}
              <span className="trace-node">
                <span className="trace-dot" aria-hidden="true" />
                <span className="trace-label">{step}</span>
                <span className="trace-num" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
              </span>
            </li>
          ))}
        </ol>

        {/* The conductor carries on out of the last step and into the
            outcome, so the result reads as where the pipeline ends. */}
        <span
          className="trace-link trace-link-out"
          aria-hidden="true"
          style={{ "--i": scenario.steps.length } as React.CSSProperties}
        />

        <div
          className="trace-out"
          style={{ "--i": scenario.steps.length } as React.CSSProperties}
        >
          <span className="trace-out-tag">Outcome</span>
          <p className="trace-out-text">{scenario.outcome}</p>
          <p className="trace-out-from">
            {scenario.proof === "proven"
              ? `Drawn from a build that shipped — ${scenario.from}.`
              : scenario.proof === "building"
                ? `Drawn from a build in progress — ${scenario.from}.`
                : "Built to order. No public example to point at yet."}
          </p>
        </div>
      </div>
    </div>
  );
}
