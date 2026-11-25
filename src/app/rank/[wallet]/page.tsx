import Link from "next/link";
import { Marquee } from "@/components/Marquee";
import { RankPassport } from "@/components/RankPassport";
import { fetchRankView } from "@/lib/chain/rank-client";
import { shortAddress } from "@/lib/format";

export default async function RankWalletPage({
  params,
}: {
  params: Promise<{ wallet: string }>;
}) {
  const { wallet } = await params;
  let view = null;
  let error: string | null = null;
  try {
    view = await fetchRankView(wallet);
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Invalid wallet address";
  }

  return (
    <>
      <Marquee />
      <main className="page rank-page">
        <section className="hero hero-compact">
          <div>
            <p className="eyebrow">Public verifier · read-only</p>
            <h1>{shortAddress(wallet)}</h1>
            <p className="hero-copy">
              This passport reads the wallet&apos;s PlayerProfile PDA on Solana devnet.
              It does not trust client state or local storage.
            </p>
          </div>
          <div className="actions">
            <Link className="button" href="/rank">Verify another</Link>
          </div>
        </section>
        {error ? <p className="status-error" role="alert">{error}</p> : null}
        {!error && view ? <RankPassport view={view} /> : null}
        {!error && !view ? (
          <section className="panel rank-verifier">
            <div className="panel-head"><h2 className="panel-title">No verified profile</h2></div>
            <div className="panel-body">
              <p className="tower-empty">This wallet has not settled a verified run yet.</p>
              <div className="actions result-actions">
                <Link className="button button-primary" href="/play">Play Signal Run</Link>
              </div>
            </div>
          </section>
        ) : null}
      </main>
    </>
  );
}
