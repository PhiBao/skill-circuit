import {
  advanceBatch,
  advanceTick,
  checkpointHex,
  courseEvent,
  createGameState,
} from "./engine";
import type { ReplayProof } from "@/components/ReplayPlayer";

export function tamperedReplayFixture(): ReplayProof {
  const seed = 42n;
  let predictor = createGameState(seed);
  const actions: number[] = [];
  for (let tick = 0; tick < 20 && !predictor.finished; tick += 1) {
    const event = courseEvent(seed, Math.floor(tick / 6));
    const blocked = (lane: number) => (event.obstacleMask & (1 << lane)) !== 0;
    let target = predictor.lane;
    if (blocked(target)) {
      const safe = [0, 1, 2].filter((lane) => !blocked(lane));
      safe.sort((left, right) => Math.abs(left - target) - Math.abs(right - target));
      target = safe[0];
    }
    const action = target < predictor.lane ? 1 : target > predictor.lane ? 2 : 0;
    actions.push(action);
    predictor = advanceTick(predictor, seed, action);
  }
  const batches = [actions.slice(0, 10), actions.slice(10)];
  let state = createGameState(seed);
  for (const [index, batch] of batches.entries()) state = advanceBatch(state, seed, index, batch);
  return {
    seed: seed.toString(),
    score: state.score + 1,
    checkpoint: checkpointHex(state),
    batches: batches.map((batch) => ({ actions: batch })),
  };
}
