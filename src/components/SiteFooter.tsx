import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <p>Devnet only · Test USDC has no monetary value · MagicBlock Ephemeral Rollup</p>
      <Link href="/fair-play">Fair play &amp; risk</Link>
    </footer>
  );
}
