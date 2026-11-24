import {
  advanceBatch,
  checkpointHex,
  createGameState,
  type GameState,
} from "./engine";

export interface ReplayResult {
  state: GameState;
  scoreMatches: boolean;
  hashMatches: boolean;
}

export function replayRun(
  seed: bigint,
  batches: readonly (readonly number[])[],
  expected?: { score: number; checkpoint: string },
): ReplayResult {
  let state = createGameState(seed);
  for (const [batchIndex, batch] of batches.entries()) {
    state = advanceBatch(state, seed, batchIndex, batch);
    if (state.finished) break;
  }
  const hash = checkpointHex(state);
  return {
    state,
    scoreMatches: expected ? state.score === expected.score : true,
    hashMatches: expected ? hash === expected.checkpoint : true,
  };
}
