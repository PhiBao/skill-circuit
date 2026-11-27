"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useState } from "react";
import { baseConnection } from "@/lib/chain/connections";

const LOW_BALANCE = 20_000_000;

export function DevnetTopUp() {
  const { publicKey } = useWallet();
  const [balance, setBalance] = useState<number | null>(null);
  const [status, setStatus] = useState<"idle" | "funding" | "funded" | "already">("idle");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!publicKey) {
      setBalance(null);
      return;
    }
    try {
      setBalance(await baseConnection.getBalance(publicKey, "confirmed"));
    } catch {
      setBalance(null);
    }
  }, [publicKey]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const topUp = async () => {
    if (!publicKey) return;
    setStatus("funding");
    setError(null);
    try {
      const response = await fetch("/api/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: publicKey.toBase58() }),
      });
      const result = await response.json() as { error?: string; skipped?: boolean };
      if (!response.ok) throw new Error(result.error ?? "Devnet top-up failed.");
      setStatus(result.skipped ? "already" : "funded");
      await refresh();
    } catch (cause) {
      setStatus("idle");
      setError(cause instanceof Error ? cause.message : "Devnet top-up failed.");
    }
  };

  if (!publicKey || balance === null) return null;
  if (balance >= LOW_BALANCE && status === "idle") return null;

  return (
    <div className="devnet-topup">
      <div>
        <strong>Need devnet SOL for fees?</strong>
        <p>
          {status === "funded"
            ? "Test SOL sent. Balance refreshed."
            : status === "already"
              ? "Wallet already funded. Balance refreshed."
              : "Get 0.05 free devnet SOL from the app faucet, once per wallet and network per day."}
        </p>
      </div>
      <button className="button" type="button" disabled={status === "funding"} onClick={() => void topUp()}>
        {status === "funding" ? "Sending test SOL…" : status === "funded" ? "Sent" : status === "already" ? "Already funded" : "Get test SOL"}
      </button>
      {error ? <p className="status-error" role="alert">{error}</p> : null}
    </div>
  );
}
