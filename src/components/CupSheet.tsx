"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useEffect, useState } from "react";
import { fetchCupView, type CupView } from "@/lib/chain/cup-client";
import { useCupStatus } from "@/components/CupStatusContext";
import { formatCountdown, formatUsdc, shortAddress } from "@/lib/format";
import { TimingTower } from "@/components/TimingTower";

const DEMO_CUP =
  process.env.NEXT_PUBLIC_DEMO_CUP_ADDRESS ||
  "9SnXYKv7u67qfA1EMVsPterqAAZpjK7anFBq2n2WsAu";

export function CupLobby() {
  const { publicKey } = useWallet();
  const { setCupStatus } = useCupStatus();
  const [cup, setCup] = useState<CupView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const view = await fetchCupView(DEMO_CUP, publicKey?.toBase58());
        if (active) {
          setCup(view);
          setCupStatus({ cup: view, error: null });
          setError(null);
        }
      } catch (cause) {
        if (active) {
          const message = cause instanceof Error ? cause.message : "Cup unavailable";
          setError(message);
          setCupStatus({ cup: null, error: message });
        }
      }
    };
    void load();
    const poll = window.setInterval(() => void load(), 5_000);
    const clock = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1_000);
    return () => {
      active = false;
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, [publicKey, setCupStatus]);

  if (error) {
    return (
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Cup offline</h2></div>
        <div className="panel-body"><p className="tower-empty">{error}</p></div>
      </section>
    );
  }

  if (!cup) {
    return (
      <section className="panel" aria-busy="true" aria-label="Loading cup">
        <div className="panel-head"><h2 className="panel-title">Reading cup</h2></div>
        <div className="panel-body" aria-hidden="true">
          <div className="skeleton skeleton-score" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line" />
        </div>
      </section>
    );
  }

  const funded = cup.vaultBalance >= cup.prizeTotal;
  const attemptsLeft = Math.max(0, 3 - (cup.player?.attempts ?? 0));

  return (
    <div className="cup-layout">
      <section className="panel cup-sheet" aria-labelledby="cup-title">
        <div className="panel-head">
          <h2 className="panel-title" id="cup-title">Sponsor purse</h2>
          <span className="network-tag">{cup.state}</span>
        </div>
        <div className="panel-body">
          <p className="slip-score">{formatUsdc(cup.prizeTotal)}</p>
          <p className="slip-label">
            USDC · sponsor {shortAddress(cup.sponsor)} · {funded ? "FUNDED" : "AWAITING FUNDING"}
          </p>
          <dl className="slip-table">
            <dt>1st · 50%</dt>
            <dd>{formatUsdc(cup.prizeFirst)}</dd>
            <dt>2nd · 30%</dt>
            <dd>{formatUsdc(cup.prizeSecond)}</dd>
            <dt>3rd · remainder</dt>
            <dd>{formatUsdc(cup.prizeThird)}</dd>
            <dt>Vault balance</dt><dd>{formatUsdc(cup.vaultBalance)} USDC</dd>
            <dt>Course</dt><dd>{cup.courseState}</dd>
            <dt>Closes</dt><dd>{formatCountdown(cup.endsAt - now)}</dd>
            <dt>Your attempts</dt>
            <dd>{publicKey ? `${attemptsLeft} / 3 left` : "Connect wallet"}</dd>
            <dt>Your best</dt>
            <dd>{publicKey ? (cup.player?.bestScore ?? 0) : "—"}</dd>
            <dt>Rating gate</dt><dd>{cup.minRatingPoints}</dd>
          </dl>
          <div className="status-line">
            <span className="status-dot" aria-hidden="true" />
            No entry fee · devnet USDC
          </div>
        </div>
      </section>
      <TimingTower rows={cup.rows} playerAddress={publicKey?.toBase58()} />
    </div>
  );
}
