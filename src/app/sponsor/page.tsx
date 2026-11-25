"use client";

import Link from "next/link";
import { useWallet, type AnchorWallet } from "@solana/wallet-adapter-react";
import { Marquee } from "@/components/Marquee";
import { SponsorSheet } from "@/components/SponsorSheet";

export default function SponsorPage() {
  const wallet = useWallet();
  return (
    <>
      <Marquee />
      <main className="page sponsor-page">
        <section className="hero hero-compact">
          <div>
            <p className="eyebrow">Sponsor control · devnet only</p>
            <h1>Post a purse. Let skill decide.</h1>
            <p className="hero-copy">
              Fund a fixed USDC prize, request a shared VRF course, and open the cup.
              The vault pays only verified winners.
            </p>
          </div>
          <div className="actions">
            <Link className="button" href="/">Back to cups</Link>
          </div>
        </section>
        <SponsorSheet wallet={wallet.publicKey ? (wallet as AnchorWallet) : null} />
      </main>
    </>
  );
}
