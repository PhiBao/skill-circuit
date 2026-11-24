import { describe, expect, it } from "vitest";
import * as anchor from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import idl from "../target/idl/skill_circuit.json";

describe("config and profiles", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = new anchor.Program(idl as anchor.Idl, provider);

  it("initializes config once", async () => {
    const [config] = PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId,
    );
    const usdcMint = Keypair.generate().publicKey;
    const vrfQueue = Keypair.generate().publicKey;
    const erValidator = Keypair.generate().publicKey;

    await program.methods
      .initializeConfig(usdcMint, vrfQueue, erValidator)
      .accounts({
        config,
        authority: provider.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const account = await (program.account as any).config.fetch(config);
    expect(account.authority.toBase58()).toBe(provider.wallet.publicKey.toBase58());
    expect(account.usdcMint.toBase58()).toBe(usdcMint.toBase58());
    expect(account.vrfQueue.toBase58()).toBe(vrfQueue.toBase58());
    expect(account.erValidator.toBase58()).toBe(erValidator.toBase58());

    await expect(
      program.methods
        .initializeConfig(usdcMint, vrfQueue, erValidator)
        .accounts({
          config,
          authority: provider.wallet.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc(),
    ).rejects.toThrow();
  });

  it("creates a profile once", async () => {
    const wallet = provider.wallet.publicKey;
    const [profile] = PublicKey.findProgramAddressSync(
      [Buffer.from("profile"), wallet.toBuffer()],
      program.programId,
    );

    await program.methods
      .createProfile()
      .accounts({
        profile,
        wallet,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const account = await (program.account as any).playerProfile.fetch(profile);
    expect(account.wallet.toBase58()).toBe(wallet.toBase58());
    expect(account.ratingPoints.toNumber()).toBe(0);
    expect(account.verifiedRuns.toNumber()).toBe(0);

    await expect(
      program.methods
        .createProfile()
        .accounts({
          profile,
          wallet,
          systemProgram: SystemProgram.programId,
        })
        .rpc(),
    ).rejects.toThrow();
  });
});
