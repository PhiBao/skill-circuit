import { describe, expect, it } from "vitest";
import fixture from "../../../test-vectors/signal-run-v1.json";
import { checkpointHex, createGameState, advanceBatch, TICKS_PER_BATCH } from "./engine";
import { replayRun } from "./replay";

describe("Signal Run golden vectors", () => {
  for (const vector of fixture.vectors) {
    it(vector.name, () => {
      const seed = BigInt(vector.seed);
      let state = createGameState(seed);
      for (const [index, batch] of chunk(vector.actions).entries()) {
        state = advanceBatch(state, seed, index, batch);
        if (state.finished) break;
      }
      expect(state.score).toBe(vector.expected.score);
      expect(state.lane).toBe(vector.expected.lane);
      expect(state.shields).toBe(vector.expected.shields);
      expect(state.tick).toBe(vector.expected.tick);
      expect(state.orbs).toBe(vector.expected.orbs);
      expect(state.collisions).toBe(vector.expected.collisions);
      expect(checkpointHex(state)).toBe(vector.expected.checkpoint);
    });
  }
});

it("replay detects a tampered action", () => {
  const vector = fixture.vectors.find((item) => item.name === "clean_600")!;
  const actions = [...vector.actions];
  actions[17] = actions[17] === 0 ? 1 : 0;
  const result = replayRun(BigInt(vector.seed), chunk(actions), {
    score: vector.expected.score,
    checkpoint: vector.expected.checkpoint,
  });
  expect(result.hashMatches).toBe(false);
});

function chunk(actions: number[]): number[][] {
  const output: number[][] = [];
  for (let index = 0; index < actions.length; index += TICKS_PER_BATCH) {
    output.push(actions.slice(index, index + TICKS_PER_BATCH));
  }
  return output;
}
