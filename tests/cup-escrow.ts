import { beforeAll, describe, expect, it } from "vitest";
import * as anchor from "@coral-xyz/anchor";
import {
  Keypair,
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import idl from "../target/idl/skill_circuit.json";

const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);
const BASE_TEST_QUEUE = new PublicKey(
  "GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb",
);
const MINT_SPACE = 82;
const TOKEN_ACCOUNT_SPACE = 165;
const PRIZE = 1_000_000n;

// The stock local validator has no VRF oracle. These tests use real SPL token
// accounts for every locally reachable lifecycle path. Rust unit tests cover
// successful seeded open -> close -> remainder reclaim; devnet VRF is T14.
describe("program-custodied cup escrow", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = new anchor.Program(idl as anchor.Idl, provider);
  const sponsor = provider.wallet.publicKey;
  const wrongSponsor = Keypair.generate();

  const [config] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    program.programId,
  );
  const usdcMint = Keypair.generate();
  let sponsorSource: PublicKey;
  let underfundedSource: PublicKey;
  let wrongSponsorSource: PublicKey;

  async function send(
    instructions: TransactionInstruction[],
    signers: Keypair[] = [],
  ) {
    await provider.sendAndConfirm(
      new Transaction().add(...instructions),
      signers,
    );
  }

  async function createMint() {
    const lamports = await provider.connection.getMinimumBalanceForRentExemption(
      MINT_SPACE,
    );
    const initializeMint = new TransactionInstruction({
      programId: TOKEN_PROGRAM_ID,
      keys: [
        { pubkey: usdcMint.publicKey, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      ],
      // InitializeMint: 6 decimals, sponsor mint authority, no freeze authority.
      data: Buffer.concat([
        Buffer.from([0, 6]),
        sponsor.toBuffer(),
        Buffer.from([0]),
      ]),
    });
    await send(
      [
        SystemProgram.createAccount({
          fromPubkey: sponsor,
          newAccountPubkey: usdcMint.publicKey,
          lamports,
          space: MINT_SPACE,
          programId: TOKEN_PROGRAM_ID,
        }),
        initializeMint,
      ],
      [usdcMint],
    );
  }

  async function createTokenAccount(owner: PublicKey) {
    const account = Keypair.generate();
    const lamports =
      await provider.connection.getMinimumBalanceForRentExemption(
        TOKEN_ACCOUNT_SPACE,
      );
    const initializeAccount = new TransactionInstruction({
      programId: TOKEN_PROGRAM_ID,
      keys: [
        { pubkey: account.publicKey, isSigner: false, isWritable: true },
        { pubkey: usdcMint.publicKey, isSigner: false, isWritable: false },
        { pubkey: owner, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([1]),
    });
    await send(
      [
        SystemProgram.createAccount({
          fromPubkey: sponsor,
          newAccountPubkey: account.publicKey,
          lamports,
          space: TOKEN_ACCOUNT_SPACE,
          programId: TOKEN_PROGRAM_ID,
        }),
        initializeAccount,
      ],
      [account],
    );
    return account.publicKey;
  }

  async function mintTo(account: PublicKey, amount: bigint) {
    const data = Buffer.alloc(9);
    data[0] = 7; // MintTo
    data.writeBigUInt64LE(amount, 1);
    await send([
      new TransactionInstruction({
        programId: TOKEN_PROGRAM_ID,
        keys: [
          { pubkey: usdcMint.publicKey, isSigner: false, isWritable: true },
          { pubkey: account, isSigner: false, isWritable: true },
          { pubkey: sponsor, isSigner: true, isWritable: false },
        ],
        data,
      }),
    ]);
  }

  async function tokenBalance(account: PublicKey) {
    const info = await provider.connection.getAccountInfo(account);
    if (!info) throw new Error(`missing token account ${account.toBase58()}`);
    return info.data.readBigUInt64LE(64);
  }

  async function createCup(
    nonce: number,
    schedule: "future" | "ended" | "claim-ended" = "future",
  ) {
    const nonceBn = new anchor.BN(nonce);
    const [cup] = PublicKey.findProgramAddressSync(
      [Buffer.from("cup"), sponsor.toBuffer(), nonceBn.toArrayLike(Buffer, "le", 8)],
      program.programId,
    );
    const [course] = PublicKey.findProgramAddressSync(
      [Buffer.from("course"), cup.toBuffer()],
      program.programId,
    );
    const [leaderboard] = PublicKey.findProgramAddressSync(
      [Buffer.from("leaderboard"), cup.toBuffer()],
      program.programId,
    );
    const [vault] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), cup.toBuffer()],
      program.programId,
    );
    const now = Math.floor(Date.now() / 1000);
    const startsAt =
      schedule === "future" ? now + 600 : now - (schedule === "ended" ? 600 : 1_200);
    const endsAt = startsAt + 300;
    const claimDeadline =
      schedule === "claim-ended" ? now - 300 : endsAt + 3_600;

    await program.methods
      .createCup(
        nonceBn,
        Array.from(Buffer.alloc(32, nonce + 1)),
        new anchor.BN(PRIZE.toString()),
        new anchor.BN(startsAt),
        new anchor.BN(endsAt),
        new anchor.BN(claimDeadline),
        new anchor.BN(0),
      )
      .accounts({
        sponsor,
        config,
        usdcMint: usdcMint.publicKey,
        cup,
        course,
        leaderboard,
        vault,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    return { cup, course, vault };
  }

  function tokenAccounts(cup: PublicKey, vault: PublicKey, signer = sponsor) {
    return {
      sponsor: signer,
      config,
      usdcMint: usdcMint.publicKey,
      cup,
      sponsorTokenAccount:
        signer.equals(sponsor) ? sponsorSource : wrongSponsorSource,
      vault,
      tokenProgram: TOKEN_PROGRAM_ID,
    };
  }

  async function fund(cup: PublicKey, vault: PublicKey) {
    await program.methods
      .fundCup()
      .accounts(tokenAccounts(cup, vault))
      .rpc();
  }

  beforeAll(async () => {
    await program.methods
      .initializeConfig(usdcMint.publicKey, BASE_TEST_QUEUE, Keypair.generate().publicKey)
      .accounts({
        authority: sponsor,
        config,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    await createMint();
    sponsorSource = await createTokenAccount(sponsor);
    underfundedSource = await createTokenAccount(sponsor);
    wrongSponsorSource = await createTokenAccount(wrongSponsor.publicKey);
    await mintTo(sponsorSource, PRIZE * 50n);
    await mintTo(underfundedSource, PRIZE - 1n);
    await mintTo(wrongSponsorSource, PRIZE);
  });

  it("rejects underfunding without moving USDC or changing cup state", async () => {
    const { cup, vault } = await createCup(0);
    const sourceBefore = await tokenBalance(underfundedSource);

    await expect(
      program.methods
        .fundCup()
        .accounts({
          ...tokenAccounts(cup, vault),
          sponsorTokenAccount: underfundedSource,
        })
        .rpc(),
    ).rejects.toThrow();

    expect(await tokenBalance(underfundedSource)).toBe(sourceBefore);
    expect(await tokenBalance(vault)).toBe(0n);
    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      draft: {},
    });
  });

  it("funds exactly prize_total USDC into the Cup PDA-owned vault", async () => {
    const { cup, vault } = await createCup(1);
    const sourceBefore = await tokenBalance(sponsorSource);

    await fund(cup, vault);

    expect(sourceBefore - (await tokenBalance(sponsorSource))).toBe(PRIZE);
    expect(await tokenBalance(vault)).toBe(PRIZE);
    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      funded: {},
    });
    const vaultInfo = await provider.connection.getAccountInfo(vault);
    expect(vaultInfo?.data.subarray(32, 64).equals(cup.toBuffer())).toBe(true);
  });

  it("rejects a wrong sponsor for fund, open, and cancel", async () => {
    const { cup, course, vault } = await createCup(2);
    await fund(cup, vault);

    await expect(
      program.methods
        .fundCup()
        .accounts(tokenAccounts(cup, vault, wrongSponsor.publicKey))
        .signers([wrongSponsor])
        .rpc(),
    ).rejects.toThrow();
    await expect(
      program.methods
        .openCup()
        .accounts({ sponsor: wrongSponsor.publicKey, cup, course })
        .signers([wrongSponsor])
        .rpc(),
    ).rejects.toThrow();
    await expect(
      program.methods
        .cancelCup()
        .accounts(tokenAccounts(cup, vault, wrongSponsor.publicKey))
        .signers([wrongSponsor])
        .rpc(),
    ).rejects.toThrow();

    expect(await tokenBalance(vault)).toBe(PRIZE);
    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      funded: {},
    });
  });

  it("rejects early open while the local course is still pending", async () => {
    const { cup, course, vault } = await createCup(3);
    await fund(cup, vault);

    await expect(
      program.methods.openCup().accounts({ sponsor, cup, course }).rpc(),
    ).rejects.toThrow();

    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      funded: {},
    });
    expect((await (program.account as any).course.fetch(course)).state).toEqual({
      pending: {},
    });
  });

  it("refunds a funded cancellation once and rejects the second refund", async () => {
    const { cup, vault } = await createCup(4);
    await fund(cup, vault);
    const sourceBefore = await tokenBalance(sponsorSource);

    await program.methods
      .cancelCup()
      .accounts(tokenAccounts(cup, vault))
      .rpc();

    expect(await tokenBalance(vault)).toBe(0n);
    expect((await tokenBalance(sponsorSource)) - sourceBefore).toBe(PRIZE);
    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      cancelled: {},
    });
    const sourceAfterRefund = await tokenBalance(sponsorSource);

    await expect(
      program.methods
        .cancelCup()
        .accounts(tokenAccounts(cup, vault))
        .rpc(),
    ).rejects.toThrow();
    expect(await tokenBalance(sponsorSource)).toBe(sourceAfterRefund);
    expect(await tokenBalance(vault)).toBe(0n);
  });

  it("cancels an unfunded draft without attempting a token transfer", async () => {
    const { cup, vault } = await createCup(5);

    await program.methods
      .cancelCup()
      .accounts(tokenAccounts(cup, vault))
      .rpc();

    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      cancelled: {},
    });
    expect(await tokenBalance(vault)).toBe(0n);
  });

  it("close_cup rejects after ends_at when the cup never opened", async () => {
    const { cup, vault } = await createCup(6, "ended");
    await fund(cup, vault);

    // Successful close needs Open, which needs a real VRF-seeded course. The
    // stock local validator cannot seed it; that transition is unit-tested.
    await expect(program.methods.closeCup().accounts({ cup }).rpc()).rejects.toThrow();
    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      funded: {},
    });
    expect(await tokenBalance(vault)).toBe(PRIZE);
  });

  it("reclaim_unclaimed rejects a non-closed cup and never moves its remainder", async () => {
    const { cup, vault } = await createCup(7, "claim-ended");
    await fund(cup, vault);

    // Successful remainder reclaim needs Closed and is covered in Rust. This
    // local guard proves an after-deadline call cannot reclaim a funded vault.
    await expect(
      program.methods
        .reclaimUnclaimed()
        .accounts(tokenAccounts(cup, vault))
        .rpc(),
    ).rejects.toThrow();
    expect(await tokenBalance(vault)).toBe(PRIZE);
    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      funded: {},
    });
  });
});
