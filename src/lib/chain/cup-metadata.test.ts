import { describe, expect, it } from "vitest";
import { sha256 } from "@noble/hashes/sha2";
import { PublicKey } from "@solana/web3.js";
import {
  buildCupMetadata,
  cupMetadataInstruction,
  decodeCupMetadata,
  decodeParsedCupMetadata,
} from "./cup-metadata";

const cup = new PublicKey("9tRwRAPSRiXBJtWyLaKkvnVHEsuWywDtsJHNS3S8at1X");
const sponsor = new PublicKey("AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ");
const title = "Builder Sprint Cup";
const titleHash = Buffer.from(sha256(new TextEncoder().encode(title))).toString("hex");

function metadata() {
  return buildCupMetadata({
    cup,
    sponsor,
    title,
    sponsorName: "MagicBlock Builders",
    sponsorUrl: "https://example.com/cup",
    tagline: "One course. Verified skill.",
  });
}

describe("sponsor cup metadata", () => {
  it("round-trips a signed memo payload", () => {
    const value = metadata();
    const instruction = cupMetadataInstruction(value);
    expect(instruction.keys[0].pubkey.equals(sponsor)).toBe(true);
    expect(instruction.keys[0].isSigner).toBe(true);
    expect(decodeCupMetadata(instruction.data, { cup: cup.toBase58(), sponsor: sponsor.toBase58(), titleHash })).toEqual(value);
  });

  it("reads the parsed Memo shape returned by MagicBlock RPC", () => {
    const value = metadata();
    expect(decodeParsedCupMetadata(JSON.stringify(value), {
      cup: cup.toBase58(),
      sponsor: sponsor.toBase58(),
      titleHash,
    })).toEqual(value);
  });

  it("rejects metadata bound to another cup or sponsor", () => {
    const value = metadata();
    expect(decodeCupMetadata(Buffer.from(JSON.stringify(value)), {
      cup: new PublicKey("11111111111111111111111111111111").toBase58(),
      sponsor: sponsor.toBase58(),
      titleHash,
    })).toBeNull();
    expect(decodeCupMetadata(Buffer.from(JSON.stringify(value)), {
      cup: cup.toBase58(),
      sponsor: new PublicKey("11111111111111111111111111111111").toBase58(),
      titleHash,
    })).toBeNull();
  });

  it("rejects a readable title that does not match the onchain hash", () => {
    const value = metadata();
    expect(decodeCupMetadata(Buffer.from(JSON.stringify(value)), {
      cup: cup.toBase58(),
      sponsor: sponsor.toBase58(),
      titleHash: "00".repeat(32),
    })).toBeNull();
  });

  it("rejects unsafe campaign URLs", () => {
    expect(() => buildCupMetadata({ cup, sponsor, title, sponsorName: "Sponsor", sponsorUrl: "javascript:alert(1)" })).toThrow();
  });
});
