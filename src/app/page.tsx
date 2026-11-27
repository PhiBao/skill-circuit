import Link from "next/link";
import { CupLobby } from "@/components/CupSheet";
import { Marquee } from "@/components/Marquee";
import { TimingSlip } from "@/components/TimingSlip";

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
        <CupLobby />
        <div className="section-grid"><TimingSlip /></div>
        <section className="proof-spotlight" aria-labelledby="proof-spotlight-title">
          <div>
            <p className="eyebrow">Public proof</p>
            <h2 id="proof-spotlight-title">Don&apos;t trust the scoreboard. Replay the run.</h2>
            <p>
              This 60-batch devnet run settles on Solana base. The proof page re-reads
              the ER history and recomputes score 2,425 with a matching checkpoint hash.
            </p>
          </div>
          <Link className="button" href="/proof/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX">
            Verify the run
          </Link>
        </section>
      </main>
    </>
  );
}
