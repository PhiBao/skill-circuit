"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter, SolflareWalletAdapter } from "@solana/wallet-adapter-wallets";
import { useMemo, useState } from "react";
import { WalletShell } from "@/components/WalletShell";
import { CupStatusContext, type CupStatus } from "@/components/CupStatusContext";
import { publicConfig } from "@/lib/config";
import "@solana/wallet-adapter-react-ui/styles.css";

export function Providers({ children }: { children: React.ReactNode }) {
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    [],
  );
  const [cupStatus, setCupStatus] = useState<CupStatus>({ cup: null, error: null });

  return (
    <ConnectionProvider endpoint={publicConfig.solanaRpcUrl}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <CupStatusContext.Provider value={{ ...cupStatus, setCupStatus }}>
            <WalletShell>{children}</WalletShell>
          </CupStatusContext.Provider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
