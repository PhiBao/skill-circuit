"use client";

import { useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { explorerAddress } from "@/lib/chain/connections";
import { profilePda } from "@/lib/chain/program";
import type { RankView } from "@/lib/chain/rank-client";
import { shortAddress } from "@/lib/format";
import { renderRankCard, shareOrDownload } from "@/lib/share-card";
import { ReturnCard } from "@/components/ReturnCard";

const BANDS = ["Rookie", "Club", "National", "Pro", "Works", "Legend"];

export function RankPassport({ view }: { view: RankView }) {
  const [copied, setCopied] = useState(false);
  const [cardStatus, setCardStatus] = useState<"idle" | "shared" | "downloaded">("idle");
  const currentBand = BANDS.indexOf(view.band);
  const nextStart = view.nextBand?.points ?? view.ratingPoints;
  const previousStart = currentBand > 0
    ? [0, 1_000, 3_000, 7_500, 15_000, 30_000][currentBand]
    : 0;
  const bandProgress = view.nextBand
    ? Math.min(100, Math.max(0, ((view.ratingPoints - previousStart) / (nextStart - previousStart)) * 100))
    : 100;

  const copyVerifier = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/rank/${view.wallet}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_500);
    } catch {
      setCopied(false);
    }
  };

  const shareRankCard = async () => {
    try {
      const canvas = renderRankCard(view);
      const outcome = await shareOrDownload(
        canvas,
        `skill-circuit-rank-${shortAddress(view.wallet).replaceAll("…", "-")}.png`,
        `Skill Circuit · ${view.band} rank`,
        `${view.ratingPoints.toLocaleString()} verified rating points on Skill Circuit.`,
      );
      if (outcome === "cancelled") {
        setCardStatus("idle");
        return;
      }
      setCardStatus(outcome === "shared" ? "shared" : "downloaded");
      window.setTimeout(() => setCardStatus("idle"), 1_500);
    } catch {
      setCardStatus("idle");
    }
  };

  return (
    <section className="panel rank-passport" aria-labelledby="rank-title">
      <div className="panel-head">
        <h2 className="panel-title" id="rank-title">Rank passport</h2>
        <span className="verified-badge">Portable · onchain</span>
      </div>
      <div className="panel-body">
        <div className="licence-plate">
          <span className="licence-wallet" title={view.wallet}>{shortAddress(view.wallet)}</span>
          <span className="licence-band">{view.band}</span>
        </div>
        <div className="rating-block">
          <p className="slip-score">{view.ratingPoints.toLocaleString()}</p>
          <p className="slip-label">Verified rating points</p>
        </div>
        <div className="band-progress" aria-label={`Band progress ${Math.round(bandProgress)} percent`}>
          <div className="band-progress-fill" style={{ width: `${bandProgress}%` }} />
        </div>
        <p className="band-next">
          {view.nextBand
            ? `${Math.max(0, view.nextBand.points - view.ratingPoints).toLocaleString()} points to ${view.nextBand.name}`
            : "Top band reached"}
        </p>

        <div className="band-ladder" aria-label="Licence bands">
          {BANDS.map((band, index) => (
            <div key={band} className={`band-row${index === currentBand ? " band-row-current" : ""}`}>
              <span>{band}</span>
              <span>{index === currentBand ? "CURRENT" : index < currentBand ? "PASSED" : "LOCKED"}</span>
            </div>
          ))}
        </div>

        <h3 className="passport-subhead">Career milestones</h3>
        <div className="season-lamps">
          <SeasonLamp label="No run" on={view.verifiedRuns === 0} />
          <SeasonLamp label="Posted" on={view.verifiedRuns > 0} />
          <SeasonLamp label="Verified" on={view.lastRun?.state === "settled"} />
          <SeasonLamp label="Podium" on={view.podiums > 0} />
          <span className="sr-only">
            {view.verifiedRuns === 0
              ? "No verified runs"
              : view.podiums > 0
                ? "Verified podium finish"
                : "Verified runs, no podium yet"}
          </span>
        </div>

        <dl className="slip-table passport-stats">
          <dt>Verified runs</dt><dd>{view.verifiedRuns}</dd>
          <dt>Best score</dt><dd>{view.bestScore.toLocaleString()}</dd>
          <dt>Podiums</dt><dd>{view.podiums}</dd>
          <dt>Last settled Run</dt>
          <dd>{view.lastRun ? shortAddress(view.lastRun.address) : "—"}</dd>
          <dt>Last cup best</dt>
          <dd>{view.lastCup ? view.lastCup.bestScore.toLocaleString() : "—"}</dd>
          <dt>Last cup position</dt>
          <dd>{view.lastCup?.position ? `P${view.lastCup.position}` : "—"}</dd>
        </dl>

        <ReturnCard
          cup={view.currentCup}
          ratingPoints={view.ratingPoints}
          portableBest={view.bestScore}
          latestProof={view.lastRun?.address ?? null}
        />

        <div className="proof-links">
          <a
            href={explorerAddress(profilePda(new PublicKey(view.wallet)).toBase58())}
            target="_blank"
            rel="noreferrer"
          >
            Profile on Explorer
          </a>
          <button type="button" onClick={() => void copyVerifier()}>
            {copied ? "Link copied" : "Copy verifier link"}
          </button>
          <button type="button" onClick={() => void shareRankCard()}>
            {cardStatus === "shared" ? "Card shared" : cardStatus === "downloaded" ? "Card downloaded" : "Share rank card"}
          </button>
        </div>
      </div>
    </section>
  );
}

function SeasonLamp({ label, on }: { label: string; on: boolean }) {
  return (
    <div className={`season-lamp${on ? " season-lamp-on" : ""}`}>
      <span className="lamp-dot" aria-hidden="true" />
      <span>{label}</span>
      <span className="lamp-state">{on ? "ON" : "OFF"}</span>
    </div>
  );
}
