import { beforeEach, describe, expect, it, vi } from "vitest";
import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";

const mocks = vi.hoisted(() => ({
  fetchCupView: vi.fn(),
  fetchProfile: vi.fn(),
}));

vi.mock("./cup-client", () => ({ fetchCupView: mocks.fetchCupView }));
vi.mock("./program", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./program")>();
  return {
    ...actual,
    getProgram: () => ({ account: { playerProfile: { fetch: mocks.fetchProfile } } }),
  };
});

import { fetchRankView } from "./rank-client";

const wallet = new PublicKey("AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ");

beforeEach(() => {
  mocks.fetchCupView.mockReset();
  mocks.fetchProfile.mockReset().mockResolvedValue({
    ratingPoints: new BN(5_525),
    verifiedRuns: new BN(2),
    bestScore: 3_100,
    podiums: 0,
    lastSettledRun: PublicKey.default,
  });
});

describe("rank return signal", () => {
  it("keeps the passport readable when the current cup cannot be read", async () => {
    mocks.fetchCupView.mockRejectedValue(new Error("RPC unavailable"));
    const view = await fetchRankView(wallet.toBase58());
    expect(view?.ratingPoints).toBe(5_525);
    expect(view?.currentCup).toBeNull();
  });

  it("maps only serializable current-cup state into the passport", async () => {
    mocks.fetchCupView.mockResolvedValue({
      address: "GT6LTD8X8Ron5GUXUim5bfzyWQ8JxSTGuqkcV2Aj7tVY",
      sponsor: wallet.toBase58(),
      metadata: { title: "Builder Sprint Cup", sponsorName: "Skill Circuit Demo" },
      state: "open",
      courseState: "seeded",
      endsAt: 2_000,
      prizeTotal: 5_000_000n,
      vaultBalance: 5_000_000n,
      minRatingPoints: 0,
      player: { attempts: 1, settledRuns: 1, bestScore: 2_425, ratingPoints: 5_525 },
      rows: [{ player: wallet.toBase58(), position: 1 }],
    });
    const view = await fetchRankView(wallet.toBase58());
    expect(view?.currentCup).toEqual({
      address: "GT6LTD8X8Ron5GUXUim5bfzyWQ8JxSTGuqkcV2Aj7tVY",
      title: "Builder Sprint Cup",
      sponsor: wallet.toBase58(),
      sponsorName: "Skill Circuit Demo",
      state: "open",
      courseState: "seeded",
      endsAt: 2_000,
      funded: true,
      minRatingPoints: 0,
      attempts: 1,
      settledRuns: 1,
      bestScore: 2_425,
      position: 1,
    });
  });
});
