import Link from "next/link";
import { Marquee } from "@/components/Marquee";

export const metadata = {
  title: "Fair play & risk — Skill Circuit",
  description:
    "Devnet-only limits, anti-abuse boundaries, trust assumptions, and mainnet status for Skill Circuit.",
};

const SECTIONS = [
  {
    title: "Devnet only",
    items: [
      "Test SOL and test USDC have no monetary value.",
      "Verified runs and sponsor transactions require devnet SOL for network fees; practice does not require a wallet.",
      "The optional Devnet Burner stores a disposable signing key in this browser's local storage. Do not reuse it for mainnet or valuable assets.",
      "There is no mainnet deployment or real-money payout in this build.",
      "No external security audit, production operations review, or regulatory approval is claimed.",
      "A mainnet launch would require a separate security, legal, and payout review.",
    ],
  },
  {
    title: "What verified means",
    items: [
      "Each wallet can record up to three attempts in a Cup.",
      "The Rust program re-simulates every accepted tick and batch.",
      "MagicBlock ER executes batches; commit-and-undelegate returns the Run to Solana base before settlement.",
      "A proof page re-reads base and ER history, then recomputes the score and checkpoint hash.",
      "Practice shows a next-safe-lane assist; verified play does not. Both use the same deterministic 600-tick rules.",
    ],
  },
  {
    title: "Anti-abuse limits",
    items: [
      "Limits are wallet-based. There is no Sybil resistance, KYC, or personhood check.",
      "The Top 8 leaderboard keeps at most one row per wallet, representing that wallet's best verified Run.",
      "The Course seed is public before play. A motivated bot can compute a perfect route; the program enforces batch order and deterministic replay, not human reaction time or a minimum onchain pace.",
      "The fixed score ceiling is 3,100. Ties are ordered by score, then earliest finalized slot, then Run address.",
      "An abandoned Active or Delegated attempt still consumes one of the three Cup attempts; there is no release instruction.",
      "A session revoked after delegation cannot be replaced for that Run.",
    ],
  },
  {
    title: "Trust boundaries",
    items: [
      "The app trusts configured public RPC endpoints for display state.",
      "Proof pages re-read chain history rather than local storage; the program remains the score and payout authority.",
      "Sponsor names, campaign lines, and URLs are sponsor-signed Memo assertions. The program stores the title hash and Cup terms.",
      "The app validates URL format but does not vet sponsor-linked destination content.",
    ],
  },
  {
    title: "Sponsor responsibilities",
    items: [
      "Sponsors fund a fixed devnet USDC purse and approve the campaign identity before creation.",
      "Cup terms cannot be edited after creation; readable Memo metadata remains sponsor-controlled.",
      "Sponsors must review their campaign message and destination link.",
      "No real-value, mainnet, or regulatory readiness is promised by this build.",
    ],
  },
];

export default function FairPlayPage() {
  return (
    <>
      <Marquee />
      <main className="page policy-page">
        <section className="hero hero-compact">
          <div>
            <p className="eyebrow">Read before verified play</p>
            <h1>Fair play, clear limits.</h1>
            <p className="hero-copy">
              Skill Circuit is a no-deposit Solana devnet build. Verified gameplay is
              executed and settled onchain; Sybil resistance and mainnet readiness are not claimed.
            </p>
          </div>
          <div className="actions">
            <Link className="button" href="/play">Back to play</Link>
          </div>
        </section>

        <aside className="policy-caution" role="note">
          This build uses test assets only. Do not treat a devnet purse, rank, or proof as a real-money guarantee.
        </aside>

        <div className="policy-grid">
          {SECTIONS.map((section) => (
            <section className="panel policy-section" key={section.title} aria-labelledby={`policy-${section.title.toLowerCase().replaceAll(" ", "-")}`}>
              <div className="panel-head">
                <h2 className="panel-title" id={`policy-${section.title.toLowerCase().replaceAll(" ", "-")}`}>{section.title}</h2>
              </div>
              <div className="panel-body">
                <ul>
                  {section.items.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
