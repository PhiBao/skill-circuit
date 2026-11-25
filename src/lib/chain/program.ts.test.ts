import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { cupPda } from "./program";

describe("program PDAs", () => {
  it("derives the deployed demo cup without Buffer bigint writers", () => {
    const sponsor = new PublicKey("AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ");
    expect(cupPda(sponsor, 14n).toBase58()).toBe(
      "9SnXYKv7u67qfA1EMVsPterqAAZpjK7anFBq2n2WsAu",
    );
  });

  it("keeps nonce bytes little-endian above the safe integer range", () => {
    const sponsor = new PublicKey("AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ");
    const bytes = Buffer.alloc(8);
    const nonce = (1n << 63n) + 14n;
    for (let index = 0; index < 8; index += 1) {
      bytes[index] = Number((nonce >> BigInt(index * 8)) & 0xffn);
    }
    const expected = PublicKey.findProgramAddressSync(
      [Buffer.from("cup"), sponsor.toBuffer(), bytes],
      new PublicKey("5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA"),
    )[0];
    expect(cupPda(sponsor, nonce).equals(expected)).toBe(true);
  });
});
