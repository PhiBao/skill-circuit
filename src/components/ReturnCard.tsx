"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatCupWindow, shortAddress } from "@/lib/format";
import {
  attemptsLeft,
  returnMode,
  returnTarget,
  type ReturnCupView,
  type ReturnMode,
} from "@/lib/return-signal";

const LABELS: Record<ReturnMode, string> = {
  ready: "Cup open",
  unsettled: "Run unsettled",
  exhausted: "Attempts used",
  gated: "Rating gate",
  waiting: "Cup not open",
  unavailable: "Cup offline",
};

function detailFor(mode: ReturnMode, cup: ReturnCupView | null, now: number | null) {
  if (!cup || mode === "unavailable") return "Live cup state could not be read. Practice remains available.";
  if (mode === "unsettled") return "An earlier attempt has not settled. Review it before starting another.";
  if (mode === "exhausted") return "All three attempts are recorded for this cup. Your portable rank is unchanged.";
  if (mode === "gated") return `This cup requires ${cup.minRatingPoints.toLocaleString()} rating points.`;
  if (cup.courseState !== "seeded") return "The shared course is waiting for its VRF seed.";
  if (!cup.funded) return "The sponsor purse is not fully funded yet.";
  if (cup.state !== "open") return "This cup is not open for verified runs.";
  if (mode === "waiting" && now !== null && now >= cup.endsAt) return "This cup window has ended. Existing proofs and rank remain readable.";
  if (mode === "waiting") return "This cup is not accepting verified runs right now.";
  return "The cup is funded, VRF-seeded, and open for verified play.";
}

export function ReturnCard({
  cup,
  ratingPoints,
  portableBest,
  latestProof,
}: {
  cup: ReturnCupView | null;
  ratingPoints: number;
  portableBest: number;
  latestProof: string | null;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const update = () => setNow(Math.floor(Date.now() / 1_000));
    update();
    const clock = window.setInterval(update, 1_000);
    return () => window.clearInterval(clock);
  }, []);

  const mode = now === null ? "waiting" : returnMode(cup, now, ratingPoints);
  const action = mode === "ready"
    ? { href: "/play", label: "Play verified run" }
    : mode === "unsettled"
      ? { href: "/play", label: "Review run status" }
      : mode === "exhausted" && latestProof
        ? { href: `/proof/${latestProof}`, label: "View latest proof" }
        : { href: "/play", label: "Practice instead" };

  return (
    <section className={`return-card return-${mode}`} aria-labelledby="return-title">
      <div className="return-head">
        <div>
          <p className="eyebrow">Next run</p>
          <h3 id="return-title">{cup?.title ?? "Verified cup unavailable"}</h3>
        </div>
        <span className="network-tag" aria-live="polite">{now === null ? "Reading live cup" : LABELS[mode]}</span>
      </div>
      {cup ? (
        <>
          <p className="return-sponsor">Sponsored by {cup.sponsorName ?? shortAddress(cup.sponsor)}</p>
          <dl className="return-stats">
            <div><dt>Attempts</dt><dd>{attemptsLeft(cup)} / 3 left</dd></div>
            <div><dt>Window</dt><dd>{now === null ? "—" : formatCupWindow(cup.state, cup.endsAt, now)}</dd></div>
            <div><dt>Current</dt><dd>{cup.position ? `P${cup.position}` : cup.bestScore > 0 ? cup.bestScore.toLocaleString() : "—"}</dd></div>
          </dl>
          <p className="return-target">{returnTarget(cup, portableBest)}</p>
          <p className="return-detail">{detailFor(mode, cup, now)}</p>
        </>
      ) : (
        <p className="return-detail">{detailFor(mode, cup, now)}</p>
      )}
      <Link className={`button${mode === "ready" ? " button-primary" : ""}`} href={action.href}>
        {action.label}
      </Link>
    </section>
  );
}
