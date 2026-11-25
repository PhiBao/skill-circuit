"use client";

import Link from "next/link";
import { useState } from "react";
import { Marquee } from "@/components/Marquee";
import {
  SignalRunCanvas,
  type PracticeResult,
} from "@/components/SignalRunCanvas";
import { checkpointHex } from "@/lib/game/engine";

const PRACTICE_SEED = 0x5eed_c0de_2026n;

export default function PlayPage() {
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [runNumber, setRunNumber] = useState(1);

  return (
    <>
      <Marquee />
      <main className="page play-page">
        <section className="hero hero-compact">
          <div>
            <p className="eyebrow">Free practice · Signal Run v1</p>
            <h1>Learn the line. Then prove it.</h1>
            <p className="hero-copy">
              Practice is local and deterministic. A verified cup run posts only
              after the Rust program re-simulates every batch.
            </p>
          </div>
          <div className="actions">
            <Link className="button" href="/">Back to cups</Link>
          </div>
        </section>
        {result ? (
          <PracticeSlip result={result} onRetry={() => {
            setResult(null);
            setRunNumber((value) => value + 1);
          }} />
        ) : (
          <SignalRunCanvas
            key={runNumber}
            seed={PRACTICE_SEED}
            onComplete={setResult}
          />
        )}
        <p className="footer-rule">
          Practice does not post rank · Verified cups require a devnet wallet and session
        </p>
      </main>
    </>
  );
}

function PracticeSlip({
  result,
  onRetry,
}: {
  result: PracticeResult;
  onRetry: () => void;
}) {
  return (
    <section
      className="panel practice-slip"
      aria-labelledby="practice-result-title"
      data-seed={result.seed.toString()}
      data-actions={result.actions.join("")}
    >
      <div className="panel-head">
        <h2 className="panel-title" id="practice-result-title">Practice timing slip</h2>
        <span className="practice-badge">Not verified</span>
      </div>
      <div className="panel-body">
        <p className="slip-score">{result.state.score.toLocaleString()}</p>
        <p className="slip-label">Local practice score · no rank posted</p>
        <dl className="slip-table">
          <dt>Ticks</dt><dd>{result.state.tick} / 600</dd>
          <dt>Orbs</dt><dd>{result.state.orbs}</dd>
          <dt>Collisions</dt><dd>{result.state.collisions}</dd>
          <dt>Shields left</dt><dd>{result.state.shields}</dd>
          <dt>Replay checkpoint</dt>
          <dd title={checkpointHex(result.state)}>{checkpointHex(result.state).slice(0, 18)}…</dd>
        </dl>
        <div className="actions result-actions">
          <button className="button button-primary" type="button" onClick={onRetry}>
            Retry practice
          </button>
          <Link className="button" href="/">View cups</Link>
        </div>
      </div>
    </section>
  );
}
