"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet, type AnchorWallet } from "@solana/wallet-adapter-react";
import { Marquee } from "@/components/Marquee";
import { RunStatus } from "@/components/RunStatus";
import { TimingSlip } from "@/components/TimingSlip";
import {
  SignalRunCanvas,
  type PracticeResult,
} from "@/components/SignalRunCanvas";
import { fetchCupView, type CupView } from "@/lib/chain/cup-client";
import {
  prepareVerifiedRun,
  type VerifiedRunHandle,
  type VerifiedRunReceipt,
  type VerifiedRunStatus,
} from "@/lib/chain/run-client";
import { useSkillSession } from "@/lib/chain/session";
import { publicConfig } from "@/lib/config";
import { formatCountdown, formatUsdc, shortAddress } from "@/lib/format";

const PRACTICE_SEED = 0x5eed_c0de_2026n;

export default function PlayPage() {
  const wallet = useWallet();
  const session = useSkillSession();
  const [mode, setMode] = useState<"select" | "practice" | "verified">("select");
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [receipt, setReceipt] = useState<VerifiedRunReceipt | null>(null);
  const [handle, setHandle] = useState<VerifiedRunHandle | null>(null);
  const [status, setStatus] = useState<VerifiedRunStatus>({
    stage: "checking",
    message: "Ready to verify",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [runNumber, setRunNumber] = useState(1);
  const [cup, setCup] = useState<CupView | null>(null);
  const [now, setNow] = useState(0);
  const [rankDelta, setRankDelta] = useState<number | null>(null);
  const [towerPosition, setTowerPosition] = useState<number | null>(null);
  const rankBaselineRef = useRef(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const view = await fetchCupView(publicConfig.demoCupAddress, wallet.publicKey?.toBase58());
        if (active) setCup(view);
      } catch {
        if (active) setCup(null);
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
  }, [wallet.publicKey]);

  const startPractice = () => {
    setError(null);
    setReceipt(null);
    setResult(null);
    setHandle(null);
    setRankDelta(null);
    setTowerPosition(null);
    setMode("practice");
    setRunNumber((value) => value + 1);
  };

  const startVerified = useCallback(async () => {
    if (!wallet.publicKey) {
      setError("Connect a devnet wallet to certify a run.");
      return;
    }
    setBusy(true);
    setError(null);
    setReceipt(null);
    setResult(null);
    setRankDelta(null);
    setTowerPosition(null);
    rankBaselineRef.current = cup?.player?.bestScore ?? 0;
    try {
      const prepared = await prepareVerifiedRun({
        wallet: wallet as AnchorWallet,
        session,
        cupAddress: publicConfig.demoCupAddress,
        onStatus: setStatus,
      });
      setHandle(prepared);
      setMode("verified");
      setRunNumber((value) => value + 1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(message);
      setStatus({ stage: "error", message });
    } finally {
      setBusy(false);
    }
  }, [cup?.player?.bestScore, session, wallet]);

  const completeVerified = useCallback(async (game: PracticeResult) => {
    if (!handle) throw new Error("Verified run handle is missing");
    const verifiedReceipt = await handle.finalizeAndSettle();
    const view = await fetchCupView(publicConfig.demoCupAddress, wallet.publicKey?.toBase58());
    const row = view.rows.find((entry) => entry.player === wallet.publicKey?.toBase58());
    setReceipt(verifiedReceipt);
    setRankDelta(Math.max(0, game.state.score - rankBaselineRef.current));
    setTowerPosition(row?.position ?? null);
    setResult(game);
  }, [handle, wallet.publicKey]);

  const failRun = useCallback((cause: Error) => {
    setError(cause.message);
    setStatus({ stage: "error", message: cause.message });
  }, []);

  const reset = () => {
    setMode("select");
    setResult(null);
    setReceipt(null);
    setHandle(null);
    setError(null);
    setRankDelta(null);
    setTowerPosition(null);
    setStatus({ stage: "checking", message: "Ready to verify" });
  };

  return (
    <>
      <Marquee />
      <main className="page play-page">
        <section className="hero hero-compact">
          <div>
            <p className="eyebrow">Signal Run v1 · 60 seconds</p>
            <h1>Learn the line. Then prove it.</h1>
            <p className="hero-copy">
              Practice is local. A verified cup run is re-simulated by the Rust
              program, committed from MagicBlock ER, and settled on Solana base.
            </p>
          </div>
          <div className="actions">
            <Link className="button" href="/">Back to cups</Link>
          </div>
        </section>

        {mode === "select" ? (
          <section className="panel staging-sheet" aria-labelledby="staging-title">
            <div className="panel-head">
              <h2 className="panel-title" id="staging-title">Cup staging</h2>
              <span className="network-tag">{busy ? "Preparing" : "Choose run type"}</span>
            </div>
            <div className="panel-body">
              {cup ? (
                <dl className="slip-table">
                  <dt>Sponsor purse</dt><dd>{formatUsdc(cup.prizeTotal)} USDC</dd>
                  <dt>Course</dt><dd>{cup.courseState}</dd>
                  <dt>Closes</dt><dd>{formatCountdown(cup.endsAt - now)}</dd>
                  <dt>Attempts left</dt>
                  <dd>{wallet.publicKey ? `${Math.max(0, 3 - (cup.player?.attempts ?? 0))} / 3` : "Connect wallet"}</dd>
                  <dt>Session</dt>
                  <dd>{session.sessionToken && session.publicKey ? "POSTED · NO POPUPS" : "WALLET APPROVAL NEEDED"}</dd>
                </dl>
              ) : (
                <p className="tower-empty">Reading the live cup…</p>
              )}
              {error ? <p className="status-error" role="alert">{error}</p> : null}
              {busy ? <RunStatus status={status} /> : null}
              <div className="actions result-actions">
                <button
                  className="button button-primary"
                  type="button"
                  disabled={busy || !wallet.publicKey || !cup || cup.state !== "open"}
                  onClick={() => void startVerified()}
                >
                  {busy ? "Preparing verified run…" : "Start verified run"}
                </button>
                <button className="button" type="button" disabled={busy} onClick={startPractice}>
                  Practice instead
                </button>
              </div>
              <p className="overlay-note">
                Verified play may ask for profile, session, and Start Run approvals before the clock starts.
              </p>
            </div>
          </section>
        ) : null}

        {mode === "practice" && !result ? (
          <SignalRunCanvas
            key={`practice-${runNumber}`}
            seed={PRACTICE_SEED}
            onComplete={setResult}
            onError={failRun}
          />
        ) : null}

        {mode === "verified" && handle && !result ? (
          <>
            <SignalRunCanvas
              key={`verified-${runNumber}`}
              seed={handle.seed}
              mode="verified"
              courseLabel={`Cup ${shortAddress(publicConfig.demoCupAddress)}`}
              onBatch={handle.submitBatch}
              onComplete={completeVerified}
              onError={failRun}
            />
            <RunStatus status={status} error={error} />
          </>
        ) : null}

        {result ? (
          <TimingSlip
            result={result}
            verified={Boolean(receipt)}
            rankDelta={rankDelta}
            towerPosition={towerPosition}
            runAddress={receipt?.run ?? undefined}
            onRetry={() => {
              if (receipt) reset();
              else {
                setResult(null);
                setRunNumber((value) => value + 1);
              }
            }}
          />
        ) : null}

        <p className="footer-rule">
          {mode === "verified"
            ? "Verified flow · one batch per second · settlement on Solana base"
            : "Practice does not post rank · Verified cups require a devnet wallet and session"}
        </p>
      </main>
    </>
  );
}
