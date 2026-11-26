import { describe, expect, it } from "vitest";
import {
  attemptsLeft,
  returnMode,
  returnTarget,
  type ReturnCupView,
} from "./return-signal";

const cup: ReturnCupView = {
  address: "GT6LTD8X8Ron5GUXUim5bfzyWQ8JxSTGuqkcV2Aj7tVY",
  title: "Builder Sprint Cup",
  sponsor: "AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ",
  sponsorName: "Skill Circuit Demo",
  state: "open",
  courseState: "seeded",
  endsAt: 2_000,
  funded: true,
  minRatingPoints: 0,
  attempts: 0,
  settledRuns: 0,
  bestScore: 0,
  position: null,
};

describe("next-run signal", () => {
  it("offers verified play for an open funded seeded cup", () => {
    expect(returnMode(cup, 1_000, 0)).toBe("ready");
    expect(attemptsLeft(cup)).toBe(3);
  });

  it("warns when an earlier attempt has not settled", () => {
    expect(returnMode({ ...cup, attempts: 2, settledRuns: 1 }, 1_000, 0)).toBe("unsettled");
  });

  it("distinguishes exhausted attempts from an unsettled run", () => {
    expect(returnMode({ ...cup, attempts: 3, settledRuns: 2 }, 1_000, 0)).toBe("unsettled");
    expect(returnMode({ ...cup, attempts: 3, settledRuns: 3 }, 1_000, 0)).toBe("exhausted");
    expect(attemptsLeft({ ...cup, attempts: 5 })).toBe(0);
  });

  it("honors the rating gate before offering a run", () => {
    expect(returnMode({ ...cup, minRatingPoints: 1_000 }, 1_000, 999)).toBe("gated");
    expect(returnMode({ ...cup, minRatingPoints: 1_000 }, 1_000, 1_000)).toBe("ready");
  });

  it("waits for funding, VRF, open state, and time remaining", () => {
    expect(returnMode({ ...cup, funded: false }, 1_000, 0)).toBe("waiting");
    expect(returnMode({ ...cup, courseState: "pending" }, 1_000, 0)).toBe("waiting");
    expect(returnMode({ ...cup, state: "closed" }, 1_000, 0)).toBe("waiting");
    expect(returnMode(cup, cup.endsAt, 0)).toBe("waiting");
  });

  it("degrades to practice when live cup data is unavailable", () => {
    expect(returnMode(null, 1_000, 0)).toBe("unavailable");
  });

  it("sets an honest target from the cup best and portable best", () => {
    expect(returnTarget(null, 3_100)).toBe("Post the first verified score in this cup.");
    expect(returnTarget({ ...cup, bestScore: 2_425 }, 3_100)).toBe(
      "675 points to beat your portable best of 3,100.",
    );
    expect(returnTarget({ ...cup, bestScore: 3_100 }, 3_100)).toBe(
      "You hold the portable best. Set a new one.",
    );
  });
});
