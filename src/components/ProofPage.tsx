"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Marquee } from "@/components/Marquee";
import { ProofTable } from "@/components/ProofTable";
import { ReplayPlayer } from "@/components/ReplayPlayer";
import { StatePanels } from "@/components/StatePanels";
import { explorerAddress } from "@/lib/chain/connections";
import { fetchProofView, type ProofView } from "@/lib/chain/proof-client";
import { tamperedReplayFixture } from "@/lib/game/replay-fixture";
import { shortAddress } from "@/lib/format";

export function ProofPage({ runAddress, fixtureMode = false }: { runAddress: string; fixtureMode?: boolean }) {
  const [proof, setProof] = useState<ProofView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fixture = useMemo(() => fixtureMode ? tamperedReplayFixture() : null, [fixtureMode]);

  useEffect(() => {
    if (fixtureMode) return;
    let active = true;
    void fetchProofView(runAddress)
      .then((view) => {
        if (active) setProof(view);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      active = false;
    };
  }, [fixtureMode, runAddress]);

  return (
    <>
      <Marquee />
      <main className="page proof-page">
        <section className="hero hero-compact">
          <div>
            <p className="eyebrow">Public proof · Signal Run v1</p>
            <h1>Every batch. One checkpoint.</h1>
            <p className="hero-copy">
              The course came from base-layer VRF. Gameplay ran on MagicBlock ER.
              The finalized Run returned to Solana base before rank settled.
            </p>
          </div>
          <div className="actions">
            <Link className="button" href="/">Back to cups</Link>
          </div>
        </section>

        {fixture ? (
          <>
            <p className="status-error">TEST FIXTURE — NOT A CHAIN PROOF</p>
            <StatePanels kind="replay-mismatch" />
            <ReplayPlayer proof={fixture} />
          </>
        ) : null}

        {error ? <p className="status-error" role="alert">{error}</p> : null}
        {!proof && !error && !fixture ? (
          <section className="panel proof-table" aria-busy="true">
            <div className="panel-head"><h2 className="panel-title">Reading base + ER history</h2></div>
            <div className="panel-body" aria-hidden="true">
              <div className="skeleton skeleton-score" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line" />
            </div>
          </section>
        ) : null}

        {proof ? (
          <>
            <section className="panel proof-slip" aria-labelledby="proof-slip-title">
              <div className="panel-head">
                <h2 className="panel-title" id="proof-slip-title">Run timing slip</h2>
                <span className="verified-badge">{proof.state}</span>
              </div>
              <div className="panel-body">
                <p className="slip-score">{proof.score.toLocaleString()}</p>
                <p className="slip-label">Onchain score · attempt {proof.attempt}</p>
                <dl className="slip-table">
                  <dt>Player</dt><dd>{shortAddress(proof.player)}</dd>
                  <dt>Run</dt><dd>{shortAddress(proof.run)}</dd>
                  <dt>Tick</dt><dd>{proof.tick} / 600</dd>
                  <dt>ER batches</dt><dd>{proof.nextBatch}</dd>
                  <dt>Checkpoint</dt><dd title={proof.checkpoint}>{proof.checkpoint.slice(0, 18)}…</dd>
                </dl>
                <div className="proof-links">
                  <Link href={`/rank/${proof.player}`}>Player rank</Link>
                  <a href={explorerAddress(proof.run)} target="_blank" rel="noreferrer">
                    Run on Explorer
                  </a>
                </div>
              </div>
            </section>
            <ReplayPlayer proof={proof} />
            <ProofTable proof={proof} />
          </>
        ) : null}
      </main>
    </>
  );
}
