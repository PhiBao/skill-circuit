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
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
);
const BASE_TEST_QUEUE = new PublicKey(
  "GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb",
);
const MINT_SPACE = 82;
const TOKEN_ACCOUNT_SPACE = 165;
const PRIZE = 1_000_000n;

// The stock local validator has no VRF oracle, so it cannot reach Closed from a
// production Cup. Rust tests cover Draft -> Funded -> Open -> Closed and the
// complete claim state transition. These tests use real SPL accounts and CPI:
// claim guards before Closed, winner-only signing/ATA constraints, and the same
// vault transfer helper through a locally reachable cancellation refund.
describe("T12 winner claims and vault CPI", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = new anchor.Program(idl as anchor.Idl, provider);
  const sponsor = provider.wallet.publicKey;
  const winner = Keypair.generate();
  const sessionSigner = Keypair.generate();
  const outsider = Keypair.generate();

  const [config] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    program.programId,
  );
  const [winnerProfile] = PublicKey.findProgramAddressSync(
    [Buffer.from("profile"), winner.publicKey.toBuffer()],
    program.programId,
  );
  const usdcMint = Keypair.generate();
  const winnerAta = PublicKey.findProgramAddressSync(
    [
      winner.publicKey.toBuffer(),
      TOKEN_PROGRAM_ID.toBuffer(),
      usdcMint.publicKey.toBuffer(),
    ],
    ASSOCIATED_TOKEN_PROGRAM_ID,
  )[0];
  const outsiderAta = PublicKey.findProgramAddressSync(
    [
      outsider.publicKey.toBuffer(),
      TOKEN_PROGRAM_ID.toBuffer(),
      usdcMint.publicKey.toBuffer(),
    ],
    ASSOCIATED_TOKEN_PROGRAM_ID,
  )[0];
  let sponsorSource: PublicKey;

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

  async function createAta(owner: PublicKey, associatedToken: PublicKey) {
    const create = new TransactionInstruction({
      programId: ASSOCIATED_TOKEN_PROGRAM_ID,
      keys: [
        { pubkey: sponsor, isSigner: true, isWritable: true },
        { pubkey: associatedToken, isSigner: false, isWritable: true },
        { pubkey: owner, isSigner: false, isWritable: false },
        { pubkey: usdcMint.publicKey, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([1]),
    });
    await send([create]);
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

  async function createCup(nonce: number) {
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
    const startsAt = now - 600;
    const endsAt = now - 300;
    const claimDeadline = now + 3_600;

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

    return { cup, course, leaderboard, vault };
  }

  function escrowAccounts(cup: PublicKey, vault: PublicKey) {
    return {
      sponsor,
      config,
      usdcMint: usdcMint.publicKey,
      cup,
      sponsorTokenAccount: sponsorSource,
      vault,
      tokenProgram: TOKEN_PROGRAM_ID,
    };
  }

  async function fund(cup: PublicKey, vault: PublicKey) {
    await program.methods
      .fundCup()
      .accounts(escrowAccounts(cup, vault))
      .rpc();
  }

  function claimAccounts(
    cup: PublicKey,
    leaderboard: PublicKey,
    vault: PublicKey,
    winnerTokenAccount = winnerAta,
  ) {
    return {
      wallet: winner.publicKey,
      profile: winnerProfile,
      cup,
      leaderboard,
      usdcMint: usdcMint.publicKey,
      vault,
      winnerTokenAccount,
      tokenProgram: TOKEN_PROGRAM_ID,
    };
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
    await mintTo(sponsorSource, PRIZE * 10n);

    await send([
      SystemProgram.transfer({
        fromPubkey: sponsor,
        toPubkey: winner.publicKey,
        lamports: 1_000_000_000,
      }),
    ]);
    await program.methods
      .createProfile()
      .accounts({
        wallet: winner.publicKey,
        profile: winnerProfile,
        systemProgram: SystemProgram.programId,
      })
      .signers([winner])
      .rpc();
    await createAta(winner.publicKey, winnerAta);
    await createAta(outsider.publicKey, outsiderAta);
    await mintTo(winnerAta, 77n);
  });

  it("rejects a claim before Closed without moving USDC or changing claim state", async () => {
    const { cup, leaderboard, vault } = await createCup(0);
    await fund(cup, vault);
    const profileBefore = await (program.account as any).playerProfile.fetch(
      winnerProfile,
    );
    const boardBefore = await (program.account as any).cupLeaderboard.fetch(
      leaderboard,
    );
    const winnerBefore = await tokenBalance(winnerAta);
    const vaultBefore = await tokenBalance(vault);

    await expect(
      program.methods
        .claimPrize()
        .accounts(claimAccounts(cup, leaderboard, vault))
        .signers([winner])
        .rpc(),
    ).rejects.toThrow(/Invalid cup state|6003|0x1773/);

    expect(await tokenBalance(winnerAta)).toBe(winnerBefore);
    expect(await tokenBalance(vault)).toBe(vaultBefore);
    const profileAfter = await (program.account as any).playerProfile.fetch(
      winnerProfile,
    );
    const boardAfter = await (program.account as any).cupLeaderboard.fetch(
      leaderboard,
    );
    expect(profileAfter.ratingPoints.toString()).toBe(
      profileBefore.ratingPoints.toString(),
    );
    expect(Number(profileAfter.podiums)).toBe(Number(profileBefore.podiums));
    expect(
      boardAfter.entries.map((entry: any) => entry.claimed),
    ).toEqual(boardBefore.entries.map((entry: any) => entry.claimed));
    expect((await (program.account as any).cup.fetch(cup)).state).toEqual({
      funded: {},
    });
  });

  it("does not let a session signer substitute for the winner wallet signature", async () => {
    const { cup, leaderboard, vault } = await createCup(1);
    await fund(cup, vault);
    const winnerBefore = await tokenBalance(winnerAta);
    const vaultBefore = await tokenBalance(vault);
    const transaction = await program.methods
      .claimPrize()
      .accounts(claimAccounts(cup, leaderboard, vault))
      .transaction();

    // The fee payer and an unrelated session signer sign, but the winner wallet
    // does not. claim_prize has no session-token authorization path.
    await expect(
      provider.sendAndConfirm(transaction, [sessionSigner]),
    ).rejects.toThrow();

    expect(await tokenBalance(winnerAta)).toBe(winnerBefore);
    expect(await tokenBalance(vault)).toBe(vaultBefore);
    const profile = await (program.account as any).playerProfile.fetch(
      winnerProfile,
    );
    expect(Number(profile.podiums)).toBe(0);
  });

  it("derives the destination from the winner and rejects another wallet's ATA", async () => {
    const { cup, leaderboard, vault } = await createCup(2);
    await fund(cup, vault);
    const winnerBefore = await tokenBalance(winnerAta);
    const outsiderBefore = await tokenBalance(outsiderAta);
    const vaultBefore = await tokenBalance(vault);

    await expect(
      program.methods
        .claimPrize()
        .accounts(claimAccounts(cup, leaderboard, vault, outsiderAta))
        .signers([winner])
        .rpc(),
    ).rejects.toThrow();

    expect(await tokenBalance(winnerAta)).toBe(winnerBefore);
    expect(await tokenBalance(outsiderAta)).toBe(outsiderBefore);
    expect(await tokenBalance(vault)).toBe(vaultBefore);
  });

  it("executes the shared CupVault SPL CPI with exact balances on a real refund", async () => {
    const { cup, vault } = await createCup(3);
    await fund(cup, vault);
    const sponsorBefore = await tokenBalance(sponsorSource);
    expect(await tokenBalance(vault)).toBe(PRIZE);

    await program.methods
      .cancelCup()
      .accounts(escrowAccounts(cup, vault))
      .rpc();

    expect(await tokenBalance(vault)).toBe(0n);
    expect((await tokenBalance(sponsorSource)) - sponsorBefore).toBe(PRIZE);
    const sponsorAfter = await tokenBalance(sponsorSource);
    await expect(
      program.methods
        .cancelCup()
        .accounts(escrowAccounts(cup, vault))
        .rpc(),
    ).rejects.toThrow();
    expect(await tokenBalance(sponsorSource)).toBe(sponsorAfter);
    expect(await tokenBalance(vault)).toBe(0n);
  });
});
