import { describe, expect, it } from "vitest";
import { damp, traumaOffset } from "./feel";

describe("game feel math", () => {
  it("damps to the same place at different frame rates", () => {
    let at60 = 0;
    let at30 = 0;
    for (let frame = 0; frame < 60; frame += 1) at60 = damp(at60, 2, 30, 1 / 60);
    for (let frame = 0; frame < 30; frame += 1) at30 = damp(at30, 2, 30, 1 / 30);
    expect(at60).toBeCloseTo(at30, 8);
    expect(at60).toBeGreaterThan(1.99);
  });

  it("removes shake for reduced motion and at rest", () => {
    expect(traumaOffset(1, 0.2, true)).toEqual({ x: 0, y: 0 });
    expect(traumaOffset(0, 0.2, false)).toEqual({ x: 0, y: 0 });
    const moving = traumaOffset(1, 0.2, false);
    expect(Math.abs(moving.x)).toBeLessThanOrEqual(4);
    expect(Math.abs(moving.y)).toBeLessThanOrEqual(3);
  });
});
