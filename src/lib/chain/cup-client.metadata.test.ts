import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "@noble/hashes/sha2";
import { Keypair, PublicKey } from "@solana/web3.js";
import { buildCupMetadata, MEMO_PROGRAM_ID } from "./cup-metadata";

const rpc = vi.hoisted(() => ({
  getSignaturesForAddress: vi.fn(),
  getParsedTransaction: vi.fn(),
}));

vi.mock("@/lib/chain/connections", () => ({ baseConnection: rpc }));

import { fetchCupMetadata } from "./cup-client";

const sponsor = new PublicKey("AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ");
const title = "Builder Sprint Cup";
const titleHash = Buffer.from(sha256(new TextEncoder().encode(title))).toString("hex");

function campaign(cup: PublicKey) {
  return buildCupMetadata({
    cup,
    sponsor,
    title,
    sponsorName: "Skill Circuit Demo",
    tagline: "One course. Verified skill.",
  });
}

function transaction(cup: PublicKey, options: { signed?: boolean; failed?: boolean; memo?: boolean } = {}) {
  return {
    meta: { err: options.failed ? { InstructionError: [0, "Failed"] } : null },
    transaction: {
      message: {
        accountKeys: [{ pubkey: sponsor.toBase58(), signer: options.signed !== false }],
        instructions: options.memo === false ? [] : [{
          programId: MEMO_PROGRAM_ID.toBase58(),
          parsed: JSON.stringify(campaign(cup)),
        }],
      },
    },
  };
}

function signatures(count: number, prefix: string) {
  return Array.from({ length: count }, (_, index) => ({ signature: `${prefix}-${index}` }));
}

beforeEach(() => {
  rpc.getSignaturesForAddress.mockReset();
  rpc.getParsedTransaction.mockReset();
});

describe("cup metadata history", () => {
  it("paginates past 100 transactions to find the creation memo", async () => {
    const cup = Keypair.generate().publicKey;
    const recent = signatures(100, "recent");
    rpc.getSignaturesForAddress
      .mockResolvedValueOnce(recent)
      .mockResolvedValueOnce([{ signature: "creation" }]);
    rpc.getParsedTransaction.mockImplementation(async (signature: string) =>
      signature === "creation" ? transaction(cup) : transaction(cup, { memo: false }),
    );

    await expect(fetchCupMetadata(cup, sponsor.toBase58(), titleHash)).resolves.toEqual(campaign(cup));
    expect(rpc.getSignaturesForAddress).toHaveBeenCalledTimes(2);
    expect(rpc.getSignaturesForAddress.mock.calls[1][1]).toEqual({ limit: 100, before: "recent-99" });
  });

  it("coalesces concurrent lookups and keeps validated metadata cached", async () => {
    const cup = Keypair.generate().publicKey;
    rpc.getSignaturesForAddress.mockResolvedValue([{ signature: "creation" }]);
    rpc.getParsedTransaction.mockResolvedValue(transaction(cup));

    const [first, second] = await Promise.all([
      fetchCupMetadata(cup, sponsor.toBase58(), titleHash),
      fetchCupMetadata(cup, sponsor.toBase58(), titleHash),
    ]);
    expect(first).toEqual(campaign(cup));
    expect(second).toEqual(campaign(cup));
    await expect(fetchCupMetadata(cup, sponsor.toBase58(), titleHash)).resolves.toEqual(campaign(cup));
    expect(rpc.getSignaturesForAddress).toHaveBeenCalledTimes(1);
  });

  it("retries after an unavailable transaction instead of caching a permanent miss", async () => {
    const cup = Keypair.generate().publicKey;
    rpc.getSignaturesForAddress.mockResolvedValue([{ signature: "creation" }]);
    rpc.getParsedTransaction.mockRejectedValueOnce(new Error("RPC unavailable"));
    await expect(fetchCupMetadata(cup, sponsor.toBase58(), titleHash)).resolves.toBeUndefined();

    rpc.getParsedTransaction.mockResolvedValue(transaction(cup));
    await expect(fetchCupMetadata(cup, sponsor.toBase58(), titleHash)).resolves.toEqual(campaign(cup));
    expect(rpc.getSignaturesForAddress).toHaveBeenCalledTimes(2);
  });

  it("rejects failed or unsigned sponsor transactions", async () => {
    const failedCup = Keypair.generate().publicKey;
    rpc.getSignaturesForAddress.mockResolvedValue([{ signature: "failed" }]);
    rpc.getParsedTransaction.mockResolvedValue(transaction(failedCup, { failed: true }));
    await expect(fetchCupMetadata(failedCup, sponsor.toBase58(), titleHash)).resolves.toBeUndefined();

    const unsignedCup = Keypair.generate().publicKey;
    rpc.getSignaturesForAddress.mockResolvedValue([{ signature: "unsigned" }]);
    rpc.getParsedTransaction.mockResolvedValue(transaction(unsignedCup, { signed: false }));
    await expect(fetchCupMetadata(unsignedCup, sponsor.toBase58(), titleHash)).resolves.toBeUndefined();
  });
});
