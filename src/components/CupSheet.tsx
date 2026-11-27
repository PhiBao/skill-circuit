"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useEffect, useState } from "react";
import { fetchCupView, type CupView } from "@/lib/chain/cup-client";
import { useCupStatus } from "@/components/CupStatusContext";
import { cupWindowStatus, formatCountdown, formatUsdc, shortAddress } from "@/lib/format";
import { TimingTower } from "@/components/TimingTower";
import { StatePanels } from "@/components/StatePanels";
import { publicConfig } from "@/lib/config";

const DEMO_CUP = publicConfig.demoCupAddress;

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
      <StatePanels
        kind="rpc-offline"
        actionLabel="Practice while RPC recovers"
        href="/play"
      />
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
  const campaignTitle = cup.metadata?.title ?? "Signal Run cup";
  const sponsorLabel = cup.metadata?.sponsorName ?? shortAddress(cup.sponsor);
  const windowStatus = cupWindowStatus(cup.state, cup.endsAt, now);
  const windowEnded = windowStatus === "ended";
  const cupUnavailable = windowStatus === "closed" || windowEnded;
  const stateLabel = windowEnded ? "WINDOW ENDED" : cup.state;

  if (cup.courseState === "pending") {
    return <StatePanels kind="vrf-pending" actionLabel="Check again" href="/" />;
  }
  if (cupUnavailable) {
    return (
      <>
        <StatePanels
          kind={windowEnded ? "cup-ended" : cup.rows.length === 0 ? "no-qualifiers" : "cup-closed"}
          actionLabel="View portable rank"
          href="/rank"
        />
        <div className="cup-layout">
          <section className="panel cup-sheet" aria-labelledby="cup-title">
            <div className="panel-head">
              <h2 className="panel-title" id="cup-title">Sponsor purse</h2>
              <span className="network-tag">{stateLabel}</span>
            </div>
            <div className="panel-body">
              <p className="cup-campaign-title">{campaignTitle}</p>
              <p className="slip-score">{formatUsdc(cup.prizeTotal)}</p>
              <p className="slip-label">USDC · {sponsorLabel} · {funded ? "FUNDED" : "AWAITING FUNDING"}</p>
              {cup.metadata?.tagline ? <p className="campaign-line">{cup.metadata.tagline}</p> : null}
              {cup.metadata?.sponsorUrl ? (
                <a className="campaign-link" href={cup.metadata.sponsorUrl} target="_blank" rel="noreferrer">
                  Sponsor campaign
                </a>
              ) : null}
              <dl className="slip-table">
                <dt>Vault balance</dt><dd>{formatUsdc(cup.vaultBalance)} USDC</dd>
                <dt>Course</dt><dd>{cup.courseState}</dd>
                <dt>Window</dt><dd>{windowEnded ? "WINDOW ENDED" : "CLOSED"}</dd>
              </dl>
            </div>
          </section>
          <TimingTower rows={cup.rows} playerAddress={publicKey?.toBase58()} />
        </div>
      </>
    );
  }

  return (
    <div className="cup-layout">
      <section className="panel cup-sheet" aria-labelledby="cup-title">
        <div className="panel-head">
          <h2 className="panel-title" id="cup-title">Sponsor purse</h2>
          <span className="network-tag">{stateLabel}</span>
        </div>
        <div className="panel-body">
          <p className="cup-campaign-title">{campaignTitle}</p>
          <p className="slip-score">{formatUsdc(cup.prizeTotal)}</p>
          <p className="slip-label">
            USDC · {sponsorLabel} · {funded ? "FUNDED" : "AWAITING FUNDING"}
          </p>
          {cup.metadata?.tagline ? <p className="campaign-line">{cup.metadata.tagline}</p> : null}
          {cup.metadata?.sponsorUrl ? (
            <a className="campaign-link" href={cup.metadata.sponsorUrl} target="_blank" rel="noreferrer">
              Sponsor campaign
            </a>
          ) : null}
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
