"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { baseConnection } from "@/lib/chain/connections";
import { StatePanels } from "@/components/StatePanels";

export function NetworkGuard() {
  const wallet = useWallet();
  const [wrongNetwork, setWrongNetwork] = useState(false);

  useEffect(() => {
    if (!wallet.publicKey) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const adapter = wallet.wallet as any;
      if (typeof adapter?.getGenesisHash !== "function") return;
      void Promise.all([baseConnection.getGenesisHash(), adapter.getGenesisHash()])
        .then(([devnet, connected]) => {
          if (active) setWrongNetwork(devnet !== connected);
        })
        .catch(() => {
          if (active) setWrongNetwork(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [wallet.publicKey, wallet.wallet]);

  if (!wrongNetwork) return null;
  return <StatePanels kind="wrong-network" />;
}
