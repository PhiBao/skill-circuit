import Link from "next/link";
import { Marquee } from "@/components/Marquee";
import { TimingSlip } from "@/components/TimingSlip";
import { TimingTower } from "@/components/TimingTower";

export default function Home() {
  return (
    <>
      <Marquee />
      <main className="page">
        <section className="hero">
          <div>
            <p className="eyebrow">Entertainment Finance · Skill first</p>
            <h1>Play free. Prove your skill. Win the sponsor purse.</h1>
            <p className="hero-copy">
              One 60-second circuit. Every move verified on Solana. Your rank
              travels with you; your principal never enters the game.
            </p>
          </div>
          <div className="actions">
            <Link className="button button-primary" href="/play">Play free</Link>
            <Link className="button" href="/rank">View rank</Link>
          </div>
        </section>
        <div className="section-grid">
          <TimingTower />
          <TimingSlip />
        </div>
        <p className="footer-rule">
          Devnet only · Test USDC has no monetary value · MagicBlock Ephemeral Rollup
        </p>
      </main>
    </>
  );
}
