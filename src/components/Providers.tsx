"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter, SolflareWalletAdapter } from "@solana/wallet-adapter-wallets";
import { useEffect, useMemo, useState } from "react";
import { WalletShell } from "@/components/WalletShell";
import { CupStatusContext, type CupStatus } from "@/components/CupStatusContext";
import { publicConfig } from "@/lib/config";
import { fetchCupView } from "@/lib/chain/cup-client";
import "@solana/wallet-adapter-react-ui/styles.css";

export function Providers({ children }: { children: React.ReactNode }) {
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    [],
  );
  const [cupStatus, setCupStatus] = useState<CupStatus>({ cup: null, error: null });

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const cup = await fetchCupView(publicConfig.demoCupAddress);
        if (active) setCupStatus({ cup, error: null });
      } catch (cause) {
        if (active) {
          setCupStatus({
            cup: null,
            error: cause instanceof Error ? cause.message : "Cup unavailable",
          });
        }
      }
    };
    void load();
    const poll = window.setInterval(() => void load(), 5_000);
    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, []);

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
