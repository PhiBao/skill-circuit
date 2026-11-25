"use client";

import { explorerAddress, explorerTransaction } from "@/lib/chain/connections";
import type { ProofView } from "@/lib/chain/proof-client";
import { publicConfig } from "@/lib/config";
import { shortAddress } from "@/lib/format";

export function ProofTable({ proof }: { proof: ProofView }) {
  const samples = proof.batches.filter((_, index) => index < 3 || index >= proof.batches.length - 2);
  return (
    <section className="panel proof-table" aria-labelledby="proof-table-title">
      <div className="panel-head">
        <h2 className="panel-title" id="proof-table-title">Verification table</h2>
        <span className="verified-badge">{proof.state}</span>
      </div>
      <div className="panel-body">
        <dl className="slip-table">
          <dt>Player</dt>
          <dd><a href={explorerAddress(proof.player)} target="_blank" rel="noreferrer">{shortAddress(proof.player)}</a></dd>
          <dt>Run</dt>
          <dd><a href={explorerAddress(proof.run)} target="_blank" rel="noreferrer">{shortAddress(proof.run)}</a></dd>
          <dt>Cup</dt>
          <dd><a href={explorerAddress(proof.cup)} target="_blank" rel="noreferrer">{shortAddress(proof.cup)}</a></dd>
          <dt>Course</dt>
          <dd><a href={explorerAddress(proof.course)} target="_blank" rel="noreferrer">{shortAddress(proof.course)}</a></dd>
          <dt>Profile</dt>
          <dd><a href={explorerAddress(proof.profile)} target="_blank" rel="noreferrer">{shortAddress(proof.profile)}</a></dd>
          <dt>Course seed</dt><dd>{proof.seed}</dd>
          <dt>ER identity</dt><dd>{proof.erValidator}</dd>
          <dt>Session signer</dt><dd>{shortAddress(proof.sessionKey)}</dd>
          <dt>Session token</dt><dd>{shortAddress(proof.sessionToken)}</dd>
        </dl>

        <h3 className="passport-subhead">Lifecycle signatures</h3>
        <div className="lifecycle-links">
          <ProofLink label="VRF callback" signature={proof.vrfSignature} />
          <ProofLink label="Start Run" signature={proof.startSignature} />
          <ProofLink label="Delegation" signature={proof.delegateSignature} />
          <ProofLink label="Finalize" signature={proof.finalizeSignature} er />
          <ProofLink label="Commit + undelegate" signature={proof.commitmentSignature} />
          <ProofLink label="Settlement" signature={proof.settleSignature} />
        </div>

        <h3 className="passport-subhead">ER batch signatures · {proof.batches.length} recorded</h3>
        <div className="batch-samples">
          {samples.map((batch) => (
            <div className="batch-row" key={batch.signature}>
              <span>B{String(batch.index).padStart(2, "0")}</span>
              <span>{batch.actions.join("")}</span>
              <a
                href={explorerTransaction(batch.signature, publicConfig.erRpcUrl)}
                target="_blank"
                rel="noreferrer"
              >
                {shortAddress(batch.signature)}
              </a>
            </div>
          ))}
        </div>
        <details className="batch-details">
          <summary>Show all {proof.batches.length} ER batches</summary>
          <div className="batch-all">
            {proof.batches.map((batch) => (
              <div className="batch-row" key={batch.signature}>
                <span>B{String(batch.index).padStart(2, "0")}</span>
                <span>{batch.actions.join("")}</span>
                <a
                  href={explorerTransaction(batch.signature, publicConfig.erRpcUrl)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {batch.signature}
                </a>
              </div>
            ))}
          </div>
        </details>
      </div>
    </section>
  );
}

function ProofLink({
  label,
  signature,
  er = false,
}: {
  label: string;
  signature?: string;
  er?: boolean;
}) {
  if (!signature) return <span className="proof-missing">{label}: not observed</span>;
  return (
    <a
      href={explorerTransaction(signature, er ? publicConfig.erRpcUrl : undefined)}
      target="_blank"
      rel="noreferrer"
    >
      {label}{er ? " · ER" : ""}
    </a>
  );
}
