import { beforeEach, describe, expect, it, vi } from "vitest";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import { DevnetBurnerWalletAdapter } from "./burner-wallet";

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
  });
});

describe("Devnet Burner wallet", () => {
  it("preserves an existing session signature when the wallet signs", async () => {
    const adapter = new DevnetBurnerWalletAdapter();
    await adapter.connect();
    expect(adapter.publicKey).not.toBeNull();

    const session = Keypair.generate();
    const transaction = new Transaction()
      .add(
        SystemProgram.transfer({
          fromPubkey: adapter.publicKey!,
          toPubkey: session.publicKey,
          lamports: 1,
        }),
      )
      .add(
        SystemProgram.transfer({
          fromPubkey: session.publicKey,
          toPubkey: adapter.publicKey!,
          lamports: 1,
        }),
      );
    transaction.feePayer = adapter.publicKey!;
    transaction.recentBlockhash = "11111111111111111111111111111111";
    transaction.partialSign(session);
    expect(transaction.signatures.find((entry) => entry.publicKey.equals(session.publicKey))?.signature).not.toBeNull();

    const signed = await adapter.signTransaction(transaction);
    const signatures = new Map(signed.signatures.map((entry) => [entry.publicKey.toBase58(), entry.signature]));
    expect(signatures.get(adapter.publicKey!.toBase58())).not.toBeNull();
    expect(signatures.get(session.publicKey.toBase58())).not.toBeNull();
  });
});
