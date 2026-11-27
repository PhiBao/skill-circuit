"use client";

import { useState } from "react";
import { shortAddress } from "@/lib/format";

export interface TowerRow {
  position: number;
  player: string;
  score: number;
}

function TowerEntry({ row, pinned = false }: { row: TowerRow; pinned?: boolean }) {
  return (
    <div className={`tower-row${pinned ? " tower-row-pinned" : ""}`}>
      <span>{String(row.position).padStart(2, "0")}</span>
      <span>
        {shortAddress(row.player)}
        {pinned ? <span className="you-label"> YOU</span> : null}
      </span>
      <span>{row.score.toLocaleString()}</span>
    </div>
  );
}

export function TimingTower({
  rows = [],
  playerAddress,
}: {
  rows?: TowerRow[];
  playerAddress?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const playerRow = rows.find((row) => row.player === playerAddress);
  const visibleRows = expanded ? rows : rows.slice(0, 5);
  const pinnedOutsideTop = playerRow && !visibleRows.includes(playerRow) ? playerRow : null;

  return (
    <section className="panel" aria-labelledby="tower-title">
      <div className="panel-head">
        <h2 className="panel-title" id="tower-title">Leaderboard</h2>
        <span className="network-tag">Live standings</span>
      </div>
      <div className="panel-body">
        <div className="tower-head" aria-hidden="true">
          <span>Pos</span><span>Player</span><span>Score</span>
        </div>
        {rows.length === 0 ? (
          <p className="tower-empty">No verified runs posted yet.</p>
        ) : (
          visibleRows.map((row) => (
            <TowerEntry key={row.player} row={row} pinned={row.player === playerAddress} />
          ))
        )}
        {pinnedOutsideTop ? <TowerEntry row={pinnedOutsideTop} pinned /> : null}
        {playerAddress && !playerRow ? (
          <div className="tower-row tower-row-pinned">
            <span>—</span>
            <span>{shortAddress(playerAddress)}<span className="you-label"> YOU</span></span>
            <span>UNRANKED</span>
          </div>
        ) : null}
        {rows.length > 5 ? (
          <button
            className="tower-more"
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? "Show Top 5" : `Expand standings (${rows.length})`}
          </button>
        ) : null}
        {!playerAddress ? (
          <p className="tower-guest">Connect a wallet to pin your row. Practice stays free.</p>
        ) : null}
      </div>
    </section>
  );
}
