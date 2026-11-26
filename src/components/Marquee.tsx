"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useCupStatus } from "@/components/CupStatusContext";
import { formatCupWindow, shortAddress } from "@/lib/format";

export function Marquee() {
  const { cup, error } = useCupStatus();
  const pathname = usePathname();
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const current = pathname === "/"
    ? "cups"
    : pathname.startsWith("/play")
      ? "play"
      : pathname.startsWith("/rank")
        ? "rank"
        : null;

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1_000);
    return () => window.clearInterval(clock);
  }, []);

  const funded = cup ? cup.vaultBalance >= cup.prizeTotal : false;

  return (
    <header className="marquee">
      <div className="marquee-top">
        <Link className="wordmark" href="/" aria-label="Skill Circuit home">
          SKILL<span className="wordmark-node" aria-hidden="true" />CIRCUIT
        </Link>
        <span className="network-tag">Solana Devnet · No Deposit</span>
      </div>
      <div className="cup-strip" aria-live="polite">
        <span>Today&apos;s circuit</span>
        <strong>
          {error
            ? "Cup offline"
            : cup
              ? `${cup.metadata?.title ?? "Signal Run cup"} · ${cup.metadata?.sponsorName ?? shortAddress(cup.sponsor)} · ${funded ? "FUNDED" : "AWAITING FUNDING"}`
              : "Cup loading"}
        </strong>
        <span>
          {cup ? `${formatCupWindow(cup.state, cup.endsAt, now)} · No entry fee` : "Verified play only"}
        </span>
      </div>
      <nav className="tabs" aria-label="Main navigation">
        <Link
          className={`tab${current === "cups" ? " tab-current" : ""}`}
          href="/"
          aria-current={current === "cups" ? "page" : undefined}
        >
          Cups
        </Link>
        <Link
          className={`tab tab-primary${current === "play" ? " tab-current" : ""}`}
          href="/play"
          aria-current={current === "play" ? "page" : undefined}
        >
          Play
        </Link>
        <Link
          className={`tab${current === "rank" ? " tab-current" : ""}`}
          href="/rank"
          aria-current={current === "rank" ? "page" : undefined}
        >
          Rank
        </Link>
      </nav>
    </header>
  );
}
