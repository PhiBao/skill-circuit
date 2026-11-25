"use client";

import { explorerTransaction } from "@/lib/chain/connections";
import type {
  VerifiedRunReceipt,
  VerifiedRunStatus,
} from "@/lib/chain/run-client";

const STAGE_LABELS: Record<VerifiedRunStatus["stage"], string> = {
  checking: "Checking cup",
  profile: "Profile",
  session: "Session",
  starting: "Start Run",
  delegating: "ER delegation",
  ready: "Ready",
  batch: "ER batches",
  finalizing: "Finalize",
  committing: "Commit + undelegate",
  settling: "Base settlement",
  settled: "Settled",
  error: "Stopped",
};

export function RunStatus({
  status,
  receipt,
  error,
}: {
  status: VerifiedRunStatus;
  receipt?: VerifiedRunReceipt | null;
  error?: string | null;
}) {
  const settled = status.stage === "settled";
  return (
    <section className="panel run-status" aria-labelledby="run-status-title" aria-live="polite">
      <div className="panel-head">
        <h2 className="panel-title" id="run-status-title">Verification line</h2>
        <span className={settled ? "verified-badge" : "network-tag"}>{STAGE_LABELS[status.stage]}</span>
      </div>
      <div className="panel-body">
        <p className={error ? "status-error" : "status-message"}>{error || status.message}</p>
        <dl className="slip-table run-status-grid">
          <dt>ER status</dt>
          <dd>{status.stage === "ready" || status.stage === "batch" || status.stage === "finalizing" || status.stage === "committing" ? "DELEGATED" : settled ? "COMMITTED" : "PENDING"}</dd>
          <dt>Batch counter</dt>
          <dd>{status.batchCount !== undefined ? `${status.batchCount} accepted` : "—"}</dd>
          <dt>Base state</dt>
          <dd>{settled ? "SETTLED" : status.stage === "settling" ? "SETTLING" : "PENDING"}</dd>
        </dl>
        {receipt ? (
          <div className="proof-links">
            <a href={explorerTransaction(receipt.startSignature)} target="_blank" rel="noreferrer">Start Run</a>
            <a href={explorerTransaction(receipt.delegateSignature)} target="_blank" rel="noreferrer">Delegation</a>
            <a href={explorerTransaction(receipt.finalizeSignature)} target="_blank" rel="noreferrer">Finalize</a>
            <a href={explorerTransaction(receipt.commitmentSignature)} target="_blank" rel="noreferrer">Commit</a>
            <a href={explorerTransaction(receipt.settleSignature)} target="_blank" rel="noreferrer">Settlement</a>
          </div>
        ) : null}
      </div>
    </section>
  );
}
