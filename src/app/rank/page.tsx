"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Marquee } from "@/components/Marquee";
import { RankPassport } from "@/components/RankPassport";
import { fetchRankView, type RankView } from "@/lib/chain/rank-client";

export default function RankPage() {
  const { publicKey } = useWallet();
  const router = useRouter();
  const [view, setView] = useState<RankView | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [walletInput, setWalletInput] = useState("");

  useEffect(() => {
    if (!publicKey) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      void fetchRankView(publicKey.toBase58())
        .then((next) => {
          if (active) setView(next);
        })
        .catch((cause) => {
          if (active) setError(cause instanceof Error ? cause.message : String(cause));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [publicKey]);

  const connectedView = view?.wallet === publicKey?.toBase58() ? view : null;

  return (
    <>
      <Marquee />
      <main className="page rank-page">
        <section className="hero hero-compact">
          <div>
            <p className="eyebrow">Portable verified rank</p>
            <h1>Your line travels with you.</h1>
            <p className="hero-copy">
              Rating comes only from settled Signal Run attempts. No deposit,
              token balance, or self-reported score enters the formula.
            </p>
          </div>
          <div className="actions">
            <Link className="button button-primary" href="/play">Play free</Link>
          </div>
        </section>

        {loading ? (
          <section className="panel rank-passport" aria-busy="true">
            <div className="panel-head"><h2 className="panel-title">Reading profile</h2></div>
            <div className="panel-body" aria-hidden="true">
              <div className="skeleton skeleton-score" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line" />
            </div>
          </section>
        ) : null}

        {!loading && error ? <p className="status-error" role="alert">{error}</p> : null}

        {!loading && connectedView ? <RankPassport view={connectedView} /> : null}

        {!loading && !connectedView ? (
          <section className="panel rank-verifier" aria-labelledby="verifier-title">
            <div className="panel-head">
              <h2 className="panel-title" id="verifier-title">Public verifier</h2>
              <span className="network-tag">Read-only</span>
            </div>
            <div className="panel-body">
              <p>
                {publicKey
                  ? "This wallet has no verified PlayerProfile yet."
                  : "Paste any Solana wallet to read its portable rank. Practice needs no wallet."}
              </p>
              <form
                className="verifier-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const value = walletInput.trim();
                  if (value) router.push(`/rank/${encodeURIComponent(value)}`);
                }}
              >
                <label htmlFor="wallet-address">Wallet address</label>
                <div className="verifier-input-row">
                  <input
                    id="wallet-address"
                    value={walletInput}
                    onChange={(event) => setWalletInput(event.target.value)}
                    placeholder="Solana public key"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button className="button button-primary" type="submit" disabled={!walletInput.trim()}>
                    Verify rank
                  </button>
                </div>
              </form>
            </div>
          </section>
        ) : null}
      </main>
    </>
  );
}
