import { describe, expect, it } from "vitest";
import fixture from "../../../test-vectors/signal-run-v1.json";
import { courseEvent } from "./engine";
import { summarizeRun } from "./summary";

describe("run summary", () => {
  it("counts an orb pickup as a perfect judgement", () => {
    const seed = 42n;
    const target = courseEvent(seed, 0).orbLane;
    let lane = 1;
    const actions: number[] = [];
    for (let tick = 0; tick < 6; tick += 1) {
      const action = tick === 5 ? 0 : target < lane ? 1 : target > lane ? 2 : 0;
      actions.push(action);
      if (action === 1) lane -= 1;
      if (action === 2) lane += 1;
    }
    const summary = summarizeRun(seed, actions);
    expect(summary.perfect).toBe(1);
    expect(summary.clean).toBe(0);
    expect(summary.state.orbs).toBe(1);
    expect(summary.accuracy).toBe(100);
  });

  it("counts every engine collision as a crash judgement", () => {
    const vector = fixture.vectors.find((item) => item.name === "collision_invulnerability")!;
    const summary = summarizeRun(BigInt(vector.seed), vector.actions);
    expect(summary.crash).toBe(vector.expected.collisions);
    expect(summary.state.score).toBe(vector.expected.score);
  });
});
