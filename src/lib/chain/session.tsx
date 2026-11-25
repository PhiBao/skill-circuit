"use client";

import { createContext, useContext, type ReactNode } from "react";
import {
  useSessionKeyManager,
  type SessionWalletInterface,
} from "@magicblock-labs/gum-react-sdk";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { baseConnection } from "@/lib/chain/connections";
import { programId } from "@/lib/chain/program";

const DISCONNECTED_SESSION: SessionWalletInterface = {
  publicKey: null,
  ownerPublicKey: null,
  isLoading: false,
  error: null,
  sessionToken: null,
  signTransaction: undefined,
  signAllTransactions: undefined,
  signMessage: undefined,
  sendTransaction: undefined,
  signAndSendTransaction: undefined,
  createSession: async () => undefined,
  revokeSession: async () => null,
  getSessionToken: async () => null,
};

const SkillSessionContext = createContext<SessionWalletInterface | null>(null);

export function SkillSessionProvider({
  wallet,
  children,
}: {
  wallet: AnchorWallet | null;
  children: ReactNode;
}) {
  if (!wallet) {
    return (
      <SkillSessionContext.Provider value={DISCONNECTED_SESSION}>
        {children}
      </SkillSessionContext.Provider>
    );
  }
  return (
    <ConnectedSkillSessionProvider wallet={wallet}>
      {children}
    </ConnectedSkillSessionProvider>
  );
}

function ConnectedSkillSessionProvider({
  wallet,
  children,
}: {
  wallet: AnchorWallet;
  children: ReactNode;
}) {
  const session = useSessionKeyManager(wallet, baseConnection, "devnet");
  return (
    <SkillSessionContext.Provider value={session}>
      {children}
    </SkillSessionContext.Provider>
  );
}

export function useSkillSession() {
  const session = useContext(SkillSessionContext);
  if (!session) throw new Error("SkillSessionProvider is missing");
  return session;
}

export const sessionTargetProgram = programId;
