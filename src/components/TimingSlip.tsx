"use client";

import Link from "next/link";
import { useState } from "react";
import type { PracticeResult } from "@/components/SignalRunCanvas";
import { checkpointHex } from "@/lib/game/engine";
import { summarizeRun } from "@/lib/game/summary";

export function TimingSlip({
  result,
  verified = false,
  rankDelta,
  towerPosition,
  runAddress,
  onRetry,
}: {
  result?: PracticeResult;
  verified?: boolean;
  rankDelta?: number | null;
  towerPosition?: number | null;
  runAddress?: string;
  onRetry?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!result) {
    return (
      <section className="panel" aria-labelledby="slip-title">
        <div className="panel-head">
          <h2 className="panel-title" id="slip-title">Timing slip</h2>
          <span className="network-tag">Signal Run v1</span>
        </div>
        <div className="panel-body">
          <p className="slip-score">—</p>
          <p className="slip-label">Awaiting verified run</p>
          <dl className="slip-table">
            <dt>Course</dt><dd>Pending</dd>
            <dt>Orbs</dt><dd>—</dd>
            <dt>Checkpoint</dt><dd>—</dd>
            <dt>Rank delta</dt><dd>—</dd>
          </dl>
          <div className="status-line">
            <span className="status-dot" aria-hidden="true" />
            Practice does not post rank
          </div>
        </div>
      </section>
    );
  }

  const summary = summarizeRun(result.seed, result.actions);
  const checkpoint = checkpointHex(result.state);
  const copyProof = async () => {
    if (!runAddress) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/proof/${runAddress}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      className="panel practice-slip timing-slip"
      aria-labelledby="slip-title"
      data-seed={result.seed.toString()}
      data-actions={result.actions.join("")}
      data-mode={verified ? "verified" : "practice"}
    >
      <div className="panel-head">
        <h2 className="panel-title" id="slip-title">
          {verified ? "Verified timing slip" : "Practice timing slip"}
        </h2>
        <span className={verified ? "verified-badge" : "practice-badge"}>
          {verified ? "Verified · settled" : "Not verified"}
        </span>
      </div>
      <div className="panel-body">
        <div className="slip-headline">
          <div>
            <p className="slip-score">{summary.state.score.toLocaleString()}</p>
            <p className="slip-label">
              {verified ? "Onchain score · rank posted" : "Local practice score · no rank posted"}
            </p>
          </div>
          <div className="grade-block">
            <span className="grade-value">{summary.grade}</span>
            <span className="grade-label">GRADE</span>
          </div>
        </div>
        <dl className="slip-table">
          <dt>Course</dt><dd>{result.seed.toString(16).slice(0, 8).toUpperCase()}</dd>
          <dt>Ticks</dt><dd>{summary.state.tick} / 600</dd>
          <dt>Orbs</dt><dd>{summary.state.orbs}</dd>
          <dt>Accuracy</dt><dd>{summary.accuracy}%</dd>
          <dt>Tower position</dt><dd>{towerPosition ? `P${towerPosition}` : "—"}</dd>
          <dt>Rank delta</dt>
          <dd>{verified ? rankDelta === null || rankDelta === undefined ? "—" : `+${rankDelta}` : "NOT POSTED"}</dd>
          <dt>Replay checkpoint</dt>
          <dd title={checkpoint}>{checkpoint.slice(0, 18)}…</dd>
        </dl>
        <div className="judgement-grid" aria-label="Judgement counts">
          <span><strong>{summary.perfect}</strong> PERFECT LINE</span>
          <span><strong>{summary.clean}</strong> CLEAN</span>
          <span><strong>{summary.clip}</strong> CLIP</span>
          <span><strong>{summary.crash}</strong> CRASH</span>
        </div>
        {verified ? <div className="verified-stamp">VERIFIED</div> : null}
        {verified && runAddress ? (
          <div className="proof-links">
            <Link href={`/proof/${runAddress}`}>View proof</Link>
            <button type="button" onClick={() => void copyProof()}>
              {copied ? "Link copied" : "Copy proof link"}
            </button>
          </div>
        ) : null}
        {onRetry ? (
          <div className="actions result-actions">
            <button className="button button-primary" type="button" onClick={onRetry}>
              {verified ? "Another attempt" : "Retry practice"}
            </button>
            <Link className="button" href="/">View cups</Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
