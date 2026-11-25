"use client";

import { useEffect, useMemo, useState } from "react";
import {
  advanceBatch,
  checkpointHex,
  createGameState,
  type GameState,
} from "@/lib/game/engine";

export interface ReplayProof {
  seed: string;
  score: number;
  checkpoint: string;
  batches: { actions: number[] }[];
}

export function ReplayPlayer({ proof }: { proof: ReplayProof }) {
  const seed = BigInt(proof.seed);
  const batches = useMemo(() => proof.batches.map((batch) => batch.actions), [proof.batches]);
  const trace = useMemo(() => {
    const states: GameState[] = [createGameState(seed)];
    for (const [index, batch] of batches.entries()) {
      states.push(advanceBatch(states[states.length - 1], seed, index, batch));
      if (states[states.length - 1].finished) break;
    }
    return states;
  }, [batches, seed]);
  const final = trace[trace.length - 1];
  const hash = checkpointHex(final);
  const matches = final.score === proof.score && hash === proof.checkpoint;
  const [cursor, setCursor] = useState(trace.length - 1);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setCursor((value) => {
        if (value >= trace.length - 1) {
          setPlaying(false);
          return value;
        }
        return value + 1;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [playing, trace.length]);

  const play = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCursor(trace.length - 1);
      return;
    }
    setCursor(0);
    setPlaying(true);
  };

  const current = trace[cursor];
  return (
    <section className="panel replay-player" aria-labelledby="replay-title">
      <div className="panel-head">
        <h2 className="panel-title" id="replay-title">In-browser replay</h2>
        <span className={matches ? "verified-badge" : "practice-badge"}>
          {matches ? "Deterministic" : "Mismatch"}
        </span>
      </div>
      <div className="panel-body">
        <div className={matches ? "replay-result replay-match" : "replay-result replay-mismatch"} role="status">
          {matches
            ? `RECOMPUTED SCORE = ${final.score} · HASH MATCH`
            : `MISMATCH · expected ${proof.score}/${proof.checkpoint.slice(0, 12)}… · got ${final.score}/${hash.slice(0, 12)}…`}
        </div>
        <div className="replay-telemetry">
          <span>TICK <strong>{current.tick}</strong></span>
          <span>SCORE <strong>{current.score}</strong></span>
          <span>BATCH <strong>{Math.min(cursor, batches.length)} / {batches.length}</strong></span>
        </div>
        <div className="replay-track" aria-hidden="true">
          <div style={{ width: `${(cursor / Math.max(1, trace.length - 1)) * 100}%` }} />
        </div>
        <div className="actions result-actions">
          <button className="button button-primary" type="button" onClick={play} disabled={playing}>
            {playing ? "Replaying…" : "Replay verification"}
          </button>
        </div>
        <p className="overlay-note">Replay uses the same TypeScript rules as the client predictor. The Rust program remains the authority.</p>
      </div>
    </section>
  );
}
