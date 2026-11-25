import Link from "next/link";

export function Marquee() {
  return (
    <header className="marquee">
      <div className="marquee-top">
        <Link className="wordmark" href="/" aria-label="Skill Circuit home">
          SKILL<span className="wordmark-node" aria-hidden="true" />CIRCUIT
        </Link>
        <span className="network-tag">Solana Devnet · No Deposit</span>
      </div>
      <div className="cup-strip">
        <span>Today&apos;s circuit</span>
        <strong>Cup loading</strong>
        <span>Verified play only</span>
      </div>
      <nav className="tabs" aria-label="Main navigation">
        <Link className="tab" href="/">Cups</Link>
        <Link className="tab tab-primary" href="/play">Play</Link>
        <Link className="tab" href="/rank">Rank</Link>
      </nav>
    </header>
  );
}
