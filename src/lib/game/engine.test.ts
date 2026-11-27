import { describe, expect, it } from "vitest";
import fixture from "../../../test-vectors/signal-run-v1.json";
import { checkpointHex, courseEvent, createGameState, advanceBatch, TICKS_PER_BATCH } from "./engine";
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

it("course events always leave a safe lane within two moves", () => {
  for (let seed = 0; seed < 32; seed += 1) {
    for (let index = 0; index < 100; index += 1) {
      const event = courseEvent(BigInt(seed), index);
      const safeLanes = [0, 1, 2].filter((lane) => (event.obstacleMask & (1 << lane)) === 0);
      expect(safeLanes.length).toBeGreaterThan(0);
      expect(safeLanes).toContain(event.orbLane);
      for (const startLane of [0, 1, 2]) {
        expect(Math.min(...safeLanes.map((lane) => Math.abs(lane - startLane)))).toBeLessThanOrEqual(2);
      }
    }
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
