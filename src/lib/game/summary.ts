import {
  advanceTick,
  courseEvent,
  createGameState,
  hasObstacle,
  MAX_TICKS,
  type GameState,
} from "./engine";

export interface RunSummary {
  perfect: number;
  clean: number;
  clip: number;
  crash: number;
  accuracy: number;
  grade: "AAA" | "AA" | "A" | "B" | "C" | "D" | "F";
  state: GameState;
}

export function summarizeRun(seed: bigint, actions: readonly number[]): RunSummary {
  let state = createGameState(seed);
  let perfect = 0;
  let clean = 0;
  let clip = 0;
  let crash = 0;

  for (const action of actions) {
    if (state.finished) break;
    const previous = state;
    state = advanceTick(state, seed, action);
    if ((previous.tick + 1) % 6 !== 0) continue;
    const event = courseEvent(seed, Math.floor(previous.tick / 6));
    if (state.collisions > previous.collisions) {
      crash += 1;
    } else if (previous.tick < previous.invulnerableUntil && hasObstacle(event, state.lane)) {
      clip += 1;
    } else if (state.orbs > previous.orbs) {
      perfect += 1;
    } else {
      clean += 1;
    }
  }

  const judgements = perfect + clean + clip + crash;
  const accuracy = judgements === 0
    ? 0
    : Math.round(((perfect + clean * 0.8 + clip * 0.5) / judgements) * 100);
  const maxScore = MAX_TICKS + 100 * 25;
  const ratio = state.score / maxScore;
  const grade = ratio >= 0.95
    ? "AAA"
    : ratio >= 0.9
      ? "AA"
      : ratio >= 0.85
        ? "A"
        : ratio >= 0.75
          ? "B"
          : ratio >= 0.65
            ? "C"
            : ratio >= 0.5
              ? "D"
              : "F";

  return { perfect, clean, clip, crash, accuracy, grade, state };
}
