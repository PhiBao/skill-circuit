"use client";

import Link from "next/link";

export type StateKind =
  | "wrong-network"
  | "insufficient-sol"
  | "insufficient-usdc"
  | "vrf-pending"
  | "er-unavailable"
  | "session-expired"
  | "abandoned-run"
  | "cup-closed"
  | "cup-ended"
  | "already-claimed"
  | "no-qualifiers"
  | "verification-pending"
  | "replay-mismatch"
  | "rpc-offline";

const COPY: Record<StateKind, { title: string; body: string; tone: "caution" | "hazard" | "verified" }> = {
  "wrong-network": {
    title: "Wrong wallet network",
    body: "Switch the wallet to Solana devnet, then reconnect. Practice remains available.",
    tone: "hazard",
  },
  "insufficient-sol": {
    title: "Insufficient devnet SOL",
    body: "This wallet cannot pay transaction fees. Fund it from the Solana faucet, then retry.",
    tone: "caution",
  },
  "insufficient-usdc": {
    title: "Insufficient devnet USDC",
    body: "The sponsor wallet cannot cover the posted purse. Use the Circle faucet, then retry.",
    tone: "caution",
  },
  "vrf-pending": {
    title: "Course seed pending",
    body: "The shared course is waiting for the base-layer VRF callback. It cannot open yet.",
    tone: "caution",
  },
  "er-unavailable": {
    title: "MagicBlock ER unavailable",
    body: "Verified play is paused. No rank was posted. Practice uses the same rules and remains available.",
    tone: "hazard",
  },
  "session-expired": {
    title: "Session expired or rejected",
    body: "Post a fresh scoped session before starting. Existing verified rank is unchanged.",
    tone: "caution",
  },
  "abandoned-run": {
    title: "Earlier attempt abandoned",
    body: "An Active or Delegated attempt has no rank credit. Practice remains available; this cup attempt stays recorded.",
    tone: "caution",
  },
  "cup-closed": {
    title: "Cup closed",
    body: "No new verified attempts can start. Existing proofs and portable rank remain readable.",
    tone: "caution",
  },
  "cup-ended": {
    title: "Cup window ended",
    body: "The scheduled Cup window has ended. No new verified attempts can start; existing proofs and portable rank remain readable.",
    tone: "caution",
  },
  "already-claimed": {
    title: "Prize already claimed",
    body: "This placement has been paid once. The claim flag is stored onchain.",
    tone: "verified",
  },
  "no-qualifiers": {
    title: "No verified qualifiers",
    body: "This cup closed without a settled top-three finisher. The sponsor can reclaim after the claim deadline.",
    tone: "caution",
  },
  "verification-pending": {
    title: "Verification pending",
    body: "The Run is finalizing or settling on base. Keep this tab open; no retry is needed.",
    tone: "verified",
  },
  "replay-mismatch": {
    title: "Replay mismatch",
    body: "Recorded inputs do not reproduce the onchain score and checkpoint. This proof is not verified.",
    tone: "hazard",
  },
  "rpc-offline": {
    title: "Solana RPC unavailable",
    body: "Live cup data could not be read. Practice remains available while the RPC recovers.",
    tone: "hazard",
  },
};

export const STATE_KINDS = Object.keys(COPY) as StateKind[];

export function StatePanels({
  kind,
  actionLabel,
  onAction,
  href,
}: {
  kind: StateKind;
  actionLabel?: string;
  onAction?: () => void;
  href?: string;
}) {
  const copy = COPY[kind];
  return (
    <section className={`panel state-panel state-${copy.tone}`} role="status">
      <div className="panel-head">
        <h2 className="panel-title">{copy.title}</h2>
        <span className="network-tag">{copy.tone}</span>
      </div>
      <div className="panel-body">
        <p>{copy.body}</p>
        {href ? (
          <Link className="button" href={href}>{actionLabel ?? "Continue"}</Link>
        ) : onAction && actionLabel ? (
          <button className="button" type="button" onClick={onAction}>{actionLabel}</button>
        ) : null}
      </div>
    </section>
  );
}
