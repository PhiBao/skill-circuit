"use client";

import { useSessionKeyManager } from "@magicblock-labs/gum-react-sdk";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { baseConnection } from "@/lib/chain/connections";
import { programId } from "@/lib/chain/program";

export function useSkillSession(wallet: AnchorWallet | null) {
  return useSessionKeyManager(
    wallet ?? ({} as AnchorWallet),
    baseConnection,
    "devnet",
  );
}

export const sessionTargetProgram = programId;
