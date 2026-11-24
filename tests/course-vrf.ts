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

const VRF_PROGRAM_ID = new PublicKey(
  "Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz",
);
const BASE_TEST_QUEUE = new PublicKey(
  "GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb",
);
const MINT_SPACE = 82;
const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);

describe("shared course VRF", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = new anchor.Program(idl as anchor.Idl, provider);
  const sponsor = provider.wallet.publicKey;

  const [config] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    program.programId,
  );
  const usdcMint = Keypair.generate();
  const erValidator = Keypair.generate().publicKey;

  async function createTestMint() {
    const lamports = await provider.connection.getMinimumBalanceForRentExemption(
      MINT_SPACE,
    );
    const initializeMint = new TransactionInstruction({
      programId: TOKEN_PROGRAM_ID,
      keys: [
        { pubkey: usdcMint.publicKey, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      ],
      // InitializeMint: decimals=6, mint authority=sponsor, no freeze authority.
      data: Buffer.concat([
        Buffer.from([0, 6]),
        sponsor.toBuffer(),
        Buffer.from([0]),
      ]),
    });
    const transaction = new Transaction().add(
      SystemProgram.createAccount({
        fromPubkey: sponsor,
        newAccountPubkey: usdcMint.publicKey,
        lamports,
        space: MINT_SPACE,
        programId: TOKEN_PROGRAM_ID,
      }),
      initializeMint,
    );
    await provider.sendAndConfirm(transaction, [usdcMint]);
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

    await program.methods
      .createCup(
        nonceBn,
        Array.from(Buffer.alloc(32, nonce + 1)),
        new anchor.BN(1_000_000),
        new anchor.BN(now + 60),
        new anchor.BN(now + 600),
        new anchor.BN(now + 3_600),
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

  let firstCup: Awaited<ReturnType<typeof createCup>>;
  let secondCup: Awaited<ReturnType<typeof createCup>>;

  beforeAll(async () => {
    await program.methods
      .initializeConfig(usdcMint.publicKey, BASE_TEST_QUEUE, erValidator)
      .accounts({
        authority: sponsor,
        config,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    await createTestMint();
    firstCup = await createCup(0);
    secondCup = await createCup(1);
  });

  it("creates one pending course, leaderboard, and cup-owned vault per cup", async () => {
    const cup = await (program.account as any).cup.fetch(firstCup.cup);
    const course = await (program.account as any).course.fetch(firstCup.course);
    const leaderboard = await (program.account as any).cupLeaderboard.fetch(
      firstCup.leaderboard,
    );
    const vaultInfo = await provider.connection.getAccountInfo(firstCup.vault);

    expect(cup.sponsor.toBase58()).toBe(sponsor.toBase58());
    expect(cup.state).toEqual({ draft: {} });
    expect(cup.prizeTotal.toString()).toBe("1000000");
    expect(cup.prizeFirst.toString()).toBe("500000");
    expect(cup.prizeSecond.toString()).toBe("300000");
    expect(cup.prizeThird.toString()).toBe("200000");
    expect(course.cup.toBase58()).toBe(firstCup.cup.toBase58());
    expect(course.state).toEqual({ pending: {} });
    expect(course.seed.toString()).toBe("0");
    expect(course.seedSlot.toString()).toBe("0");
    expect(course.vrfRequest.equals(PublicKey.default)).toBe(true);
    expect(leaderboard.cup.toBase58()).toBe(firstCup.cup.toBase58());
    expect(leaderboard.entries).toHaveLength(8);
    expect(vaultInfo?.owner.equals(TOKEN_PROGRAM_ID)).toBe(true);
    expect(vaultInfo?.data.subarray(0, 32).equals(usdcMint.publicKey.toBuffer())).toBe(
      true,
    );
    expect(vaultInfo?.data.subarray(32, 64).equals(firstCup.cup.toBuffer())).toBe(
      true,
    );
  });

  it("constructs the real base-layer VRF request and stops at the absent local oracle", async () => {
    // The stock local validator has no VRF oracle. The resolved transaction must
    // name the real VRF program, and execution must stop at that missing local
    // oracle without committing a seed. Rust unit tests assert the exact CPI.
    const transaction = await program.methods
      .requestCourseSeed()
      .accounts({
        payer: sponsor,
        config,
        cup: firstCup.cup,
        course: firstCup.course,
        oracleQueue: BASE_TEST_QUEUE,
      })
      .transaction();

    expect(
      transaction.instructions[0].keys.some((key) =>
        key.pubkey.equals(VRF_PROGRAM_ID),
      ),
    ).toBe(true);

    transaction.feePayer = sponsor;
    transaction.recentBlockhash = (
      await provider.connection.getLatestBlockhash()
    ).blockhash;
    const signedTransaction = await provider.wallet.signTransaction(transaction);
    const simulation = await provider.connection.simulateTransaction(
      signedTransaction,
    );
    expect(simulation.value.err).not.toBeNull();
    expect(simulation.value.logs?.join("\n")).toContain("vrf_program");
    expect(simulation.value.logs?.join("\n")).toContain(
      "InvalidProgramExecutable",
    );

    const course = await (program.account as any).course.fetch(firstCup.course);
    expect(course.state).toEqual({ pending: {} });
    expect(course.seed.toString()).toBe("0");
    expect(course.vrfRequest.equals(PublicKey.default)).toBe(true);
  });

  it("rejects a spoofed VRF callback onchain and leaves the course pending", async () => {
    await expect(
      program.methods
        .vrfCallback(
          Array.from(Buffer.alloc(32, 42)),
          firstCup.cup,
          PublicKey.default,
        )
        .accounts({
          vrfProgramIdentity: sponsor,
          cup: firstCup.cup,
          course: firstCup.course,
        })
        .rpc({ skipPreflight: true }),
    ).rejects.toThrow();

    const course = await (program.account as any).course.fetch(firstCup.course);
    expect(course.state).toEqual({ pending: {} });
    expect(course.seed.toString()).toBe("0");
    expect(course.vrfRequest.equals(PublicKey.default)).toBe(true);
  });

  it("rejects a callback bound to the wrong cup onchain", async () => {
    await expect(
      program.methods
        .vrfCallback(
          Array.from(Buffer.alloc(32, 42)),
          secondCup.cup,
          PublicKey.default,
        )
        .accounts({
          vrfProgramIdentity: sponsor,
          cup: secondCup.cup,
          course: firstCup.course,
        })
        .rpc({ skipPreflight: true }),
    ).rejects.toThrow();

    const course = await (program.account as any).course.fetch(firstCup.course);
    expect(course.state).toEqual({ pending: {} });
    expect(course.seed.toString()).toBe("0");
  });
});
