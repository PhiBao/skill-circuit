import { beforeEach, describe, expect, it, vi } from "vitest";
import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { cupAccounts, entryPda, profilePda, programId } from "./program";

const rpc = vi.hoisted(() => ({
  getAccountInfo: vi.fn(),
  getSignaturesForAddress: vi.fn(),
  getParsedTransaction: vi.fn(),
}));

const accounts = vi.hoisted(() => ({
  cup: { fetch: vi.fn() },
  course: { fetch: vi.fn() },
  cupLeaderboard: { fetch: vi.fn() },
  playerCupEntry: { fetch: vi.fn() },
  playerProfile: { fetch: vi.fn() },
}));

vi.mock("@/lib/chain/connections", () => ({ baseConnection: rpc }));
vi.mock("@/lib/chain/program", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./program")>();
  return {
    ...actual,
    getProgram: () => ({ account: accounts }),
  };
});

import { fetchCupView } from "./cup-client";

const sponsor = new PublicKey("AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ");
const wallet = new PublicKey("11111111111111111111111111111111");
const cup = cupAccounts(sponsor, 1n).cup;
const pdas = cupAccounts(sponsor, 1n);
const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const vaultData = Buffer.alloc(88);
vaultData.writeBigUInt64LE(5_000_000n, 64);
const vaultInfo = { owner: tokenProgram, data: vaultData };
const entryInfo = { owner: programId, data: Buffer.alloc(0) };

beforeEach(() => {
  rpc.getAccountInfo.mockReset();
  rpc.getSignaturesForAddress.mockReset().mockResolvedValue([]);
  rpc.getParsedTransaction.mockReset();
  Object.values(accounts).forEach((account) => account.fetch.mockReset());
  accounts.cup.fetch.mockResolvedValue({
    sponsor,
    nonce: new BN(1),
    titleHash: Buffer.alloc(32),
    state: { open: {} },
    prizeTotal: new BN(5_000_000),
    prizeFirst: new BN(2_500_000),
    prizeSecond: new BN(1_500_000),
    prizeThird: new BN(1_000_000),
    startsAt: 1,
    endsAt: 2_000,
    claimDeadline: 3_000,
    minRatingPoints: new BN(0),
  });
  accounts.course.fetch.mockResolvedValue({ state: { seeded: {} }, seed: new BN(7) });
  accounts.cupLeaderboard.fetch.mockResolvedValue({ entries: [] });
});

function mockAccountReads(entry: typeof entryInfo | null) {
  rpc.getAccountInfo.mockImplementation(async (address: PublicKey) => {
    if (address.equals(pdas.vault)) return vaultInfo;
    if (address.equals(entryPda(cup, wallet))) return entry;
    throw new Error(`Unexpected account read ${address.toBase58()}`);
  });
}

describe("cup player reads", () => {
  it("uses zero state only when the cup entry is genuinely absent", async () => {
    mockAccountReads(null);
    const view = await fetchCupView(cup.toBase58(), wallet.toBase58());
    expect(view.player).toEqual({ attempts: 0, settledRuns: 0, bestScore: 0, ratingPoints: 0 });
    expect(accounts.playerCupEntry.fetch).not.toHaveBeenCalled();
  });

  it("propagates an entry account RPC failure instead of inventing attempts", async () => {
    rpc.getAccountInfo.mockImplementation(async (address: PublicKey) => {
      if (address.equals(pdas.vault)) return vaultInfo;
      if (address.equals(entryPda(cup, wallet))) throw new Error("RPC unavailable");
      return null;
    });
    await expect(fetchCupView(cup.toBase58(), wallet.toBase58())).rejects.toThrow("RPC unavailable");
  });

  it("propagates an entry decode failure", async () => {
    mockAccountReads(entryInfo);
    accounts.playerCupEntry.fetch.mockRejectedValue(new Error("Entry decode failed"));
    await expect(fetchCupView(cup.toBase58(), wallet.toBase58())).rejects.toThrow("Entry decode failed");
  });

  it("reads settled runs with the player entry", async () => {
    mockAccountReads(entryInfo);
    accounts.playerCupEntry.fetch.mockResolvedValue({ attempts: 2, settledRuns: 1, bestScore: 2_425 });
    accounts.playerProfile.fetch.mockResolvedValue({ ratingPoints: new BN(5_525) });
    const view = await fetchCupView(cup.toBase58(), wallet.toBase58());
    expect(view.player).toEqual({ attempts: 2, settledRuns: 1, bestScore: 2_425, ratingPoints: 5_525 });
    expect(accounts.playerCupEntry.fetch).toHaveBeenCalledWith(entryPda(cup, wallet));
    expect(accounts.playerProfile.fetch).toHaveBeenCalledWith(profilePda(wallet));
  });
});
