import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import idl from "./idl/skill_circuit.json";
import { decodeBase58 } from "./base58";
import { decodeBatch } from "./proof-client";

describe("proof batch decoder", () => {
  it("decodes a real ER SubmitBatch instruction", () => {
    const transaction = {
      transaction: {
        message: {
          instructions: [{
            programId: idl.address,
            data: "M2WPzKxZWpHB4GdcX7C4NfhmWKJwt2LTR",
          }],
        },
      },
    };
    expect(decodeBatch(transaction)).toEqual({ index: 0, actions: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0] });
  });

  it("decodes browser PublicKey program identifiers", () => {
    const transaction = {
      transaction: {
        message: {
          instructions: [{
            programId: new PublicKey(idl.address),
            data: "M2WPzKxZWpHB4GdcX7C4NfhmWKJwt2LTR",
          }],
        },
      },
    };
    expect(decodeBatch(transaction)?.index).toBe(0);
  });

  it("decodes base58 without a package dependency", () => {
    expect([...decodeBase58("M2WPzKxZWpHB4GdcX7C4NfhmWKJwt2LTR")].slice(0, 8)).toEqual(
      idl.instructions.find((instruction) => instruction.name === "submit_batch")!.discriminator,
    );
  });
});
