"use client";

import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletControl } from "@/components/WalletControl";
import { NetworkGuard } from "@/components/NetworkGuard";
import {
  SkillSessionProvider,
  useSkillSession,
  sessionTargetProgram,
} from "@/lib/chain/session";

export function WalletShell({ children }: { children: React.ReactNode }) {
  const wallet = useWallet();

  return (
    <SkillSessionProvider wallet={wallet.publicKey ? (wallet as AnchorWallet) : null}>
      <WalletShellInner>{children}</WalletShellInner>
    </SkillSessionProvider>
  );
}

function WalletShellInner({ children }: { children: React.ReactNode }) {
  const session = useSkillSession();

  return (
    <>
      <div className="wallet-bar">
        <div className="wallet-connect">
          <WalletControl />
        </div>
        <div className="session-status" aria-live="polite">
          <span className="network-tag">
            {session.sessionToken ? "Session posted · no popups" : "Wallet session required"}
          </span>
          {session.error ? (
            <span className="session-error">{String(session.error)}</span>
          ) : null}
        </div>
        <div className="session-action">
          {session.sessionToken ? (
            <button className="button" type="button" onClick={() => void session.revokeSession()}>
              Revoke session
            </button>
          ) : (
            <button
              className="button"
              type="button"
              disabled={session.isLoading || !session.ownerPublicKey}
              onClick={() =>
                void session.createSession(sessionTargetProgram, 5_000_000, 60)
              }
            >
              {session.isLoading ? "Posting session…" : "Create session"}
            </button>
          )}
        </div>
      </div>
      <NetworkGuard />
      {children}
    </>
  );
}
