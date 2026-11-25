"use client";

import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useSkillSession, sessionTargetProgram } from "@/lib/chain/session";

export function WalletShell({ children }: { children: React.ReactNode }) {
  const wallet = useWallet();

  return (
    <>
      <div className="wallet-bar">
        <WalletMultiButton />
        {wallet.publicKey ? <SessionControls wallet={wallet as AnchorWallet} /> : null}
      </div>
      {children}
    </>
  );
}

function SessionControls({ wallet }: { wallet: AnchorWallet }) {
  const session = useSkillSession(wallet);

  return (
    <div className="session-controls" aria-live="polite">
      <span className="network-tag">
        {session.sessionToken ? "Session posted · no popups" : "Wallet session required"}
      </span>
      {session.sessionToken ? (
        <button className="button" type="button" onClick={() => void session.revokeSession()}>
          Revoke session
        </button>
      ) : (
        <button
          className="button"
          type="button"
          disabled={session.isLoading}
          onClick={() =>
            void session.createSession(sessionTargetProgram, 5_000_000)
          }
        >
          {session.isLoading ? "Posting session…" : "Create session"}
        </button>
      )}
      {session.error ? <span className="session-error">{session.error}</span> : null}
    </div>
  );
}
