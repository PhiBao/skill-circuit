import { sha256 } from "@noble/hashes/sha2";
import { BN } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { baseConnection } from "@/lib/chain/connections";
import { decodeBase58 } from "@/lib/chain/base58";
import {
  buildCupMetadata,
  cupMetadataInstruction,
  decodeCupMetadata,
  decodeParsedCupMetadata,
  MEMO_PROGRAM_ID,
  type CupMetadata,
} from "@/lib/chain/cup-metadata";
import { publicConfig } from "@/lib/config";
import {
  cupAccounts,
  cupPda,
  entryPda,
  getProgram,
  profilePda,
  programId,
} from "@/lib/chain/program";

const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);

export interface CupView {
  address: string;
  sponsor: string;
  titleHash: string;
  metadata?: CupMetadata;
  state: string;
  prizeTotal: bigint;
  prizeFirst: bigint;
  prizeSecond: bigint;
  prizeThird: bigint;
  startsAt: number;
  endsAt: number;
  claimDeadline: number;
  minRatingPoints: number;
  courseState: string;
  seed: string;
  vaultBalance: bigint;
  rows: { position: number; player: string; score: number; claimed: boolean; run: string }[];
  player?: {
    attempts: number;
    settledRuns: number;
    bestScore: number;
    ratingPoints: number;
  };
}

const metadataCache = new Map<string, CupMetadata>();
const metadataMisses = new Map<string, number>();
const metadataLookups = new Map<string, Promise<CupMetadata | undefined>>();
const METADATA_MISS_TTL_MS = 5 * 60_000;
const SIGNATURE_PAGE_SIZE = 100;

export function fetchCupMetadata(cup: PublicKey, sponsor: string, titleHash: string) {
  const key = cup.toBase58();
  const cached = metadataCache.get(key);
  if (cached) return Promise.resolve(cached);
  if (Date.now() < (metadataMisses.get(key) ?? 0)) return Promise.resolve(undefined);
  const pending = metadataLookups.get(key);
  if (pending) return pending;

  const lookup = loadCupMetadata(cup, sponsor, titleHash).finally(() => {
    metadataLookups.delete(key);
  });
  metadataLookups.set(key, lookup);
  return lookup;
}

async function loadCupMetadata(cup: PublicKey, sponsor: string, titleHash: string) {
  const key = cup.toBase58();
  const expected = { cup: key, sponsor, titleHash };
  let before: string | undefined;
  let unavailableTransaction = false;

  try {
    while (true) {
      const signatures = await baseConnection.getSignaturesForAddress(cup, {
        limit: SIGNATURE_PAGE_SIZE,
        ...(before ? { before } : {}),
      });
      if (signatures.length === 0) break;
      let cursor = 0;
      const worker = async () => {
        while (cursor < signatures.length) {
          const signature = signatures[cursor].signature;
          cursor += 1;
          try {
            const transaction = await baseConnection.getParsedTransaction(signature, {
              commitment: "confirmed",
              maxSupportedTransactionVersion: 1,
            });
            if (!transaction || transaction.meta?.err !== null) {
              unavailableTransaction = true;
              continue;
            }
            const sponsorSigned = transaction.transaction?.message?.accountKeys?.some((account) => {
              const pubkey = account.pubkey as string | PublicKey;
              const address = typeof pubkey === "string" ? pubkey : pubkey.toBase58();
              return account.signer && address === sponsor;
            });
            if (!sponsorSigned) continue;
            for (const rawInstruction of transaction.transaction?.message?.instructions ?? []) {
              const instruction = rawInstruction as {
                programId?: string | PublicKey;
                parsed?: unknown;
                data?: unknown;
              };
              const programId = typeof instruction.programId === "string"
                ? instruction.programId
                : instruction.programId?.toBase58();
              if (programId !== MEMO_PROGRAM_ID.toBase58()) continue;
              const metadata = typeof instruction.parsed === "string"
                ? decodeParsedCupMetadata(instruction.parsed, expected)
                : typeof instruction.data === "string"
                  ? decodeCupMetadata(decodeBase58(instruction.data), expected)
                  : null;
              if (metadata) {
                metadataCache.set(key, metadata);
                return;
              }
            }
          } catch {
            unavailableTransaction = true;
          }
        }
      };
      await Promise.all(Array.from({ length: 4 }, () => worker()));
      if (metadataCache.has(key)) return metadataCache.get(key);
      if (signatures.length < SIGNATURE_PAGE_SIZE) break;
      before = signatures[signatures.length - 1].signature;
    }
    if (!unavailableTransaction && !metadataCache.has(key)) {
      metadataMisses.set(key, Date.now() + METADATA_MISS_TTL_MS);
    }
  } catch {
    // Retry on the next poll when signature history is unavailable.
  }
  return metadataCache.get(key);
}

export async function fetchCupView(
  cupAddress: string,
  walletAddress?: string,
): Promise<CupView> {
  const program = getProgram();
  const cupKey = new PublicKey(cupAddress);
  const cup = await (program.account as any).cup.fetch(cupKey);
  const sponsor = cup.sponsor as PublicKey;
  const nonce = BigInt(cup.nonce.toString());
  const titleHash = Buffer.from(cup.titleHash).toString("hex");
  const metadataPromise = fetchCupMetadata(cupKey, sponsor.toBase58(), titleHash);
  const { course, leaderboard, vault } = cupAccounts(sponsor, nonce);
  const [courseAccount, board, vaultInfo, metadata] = await Promise.all([
    (program.account as any).course.fetch(course),
    (program.account as any).cupLeaderboard.fetch(leaderboard),
    baseConnection.getAccountInfo(vault),
    metadataPromise,
  ]);
  if (!vaultInfo || !vaultInfo.owner.equals(TOKEN_PROGRAM_ID)) {
    throw new Error("Cup vault is unavailable");
  }
  const vaultBalance = vaultInfo.data.readBigUInt64LE(64);

  const rows = (board.entries as any[])
    .filter((entry) => !entry.player.equals(PublicKey.default))
    .map((entry, index) => ({
      position: index + 1,
      player: entry.player.toBase58(),
      score: Number(entry.score),
      claimed: Boolean(entry.claimed),
      run: entry.run.toBase58(),
    }));

  let player: CupView["player"];
  if (walletAddress) {
    const wallet = new PublicKey(walletAddress);
    const [entryAddress, profileAddress] = [
      entryPda(cupKey, wallet),
      profilePda(wallet),
    ];
    const entryInfo = await baseConnection.getAccountInfo(entryAddress, "confirmed");
    if (!entryInfo) {
      player = { attempts: 0, settledRuns: 0, bestScore: 0, ratingPoints: 0 };
    } else {
      if (!entryInfo.owner.equals(programId)) throw new Error("Cup entry account is invalid");
      const [entry, profile] = await Promise.all([
        (program.account as any).playerCupEntry.fetch(entryAddress),
        (program.account as any).playerProfile.fetch(profileAddress),
      ]);
      player = {
        attempts: Number(entry.attempts),
        settledRuns: Number(entry.settledRuns),
        bestScore: Number(entry.bestScore),
        ratingPoints: Number(profile.ratingPoints),
      };
    }
  }

  return {
    address: cupAddress,
    sponsor: sponsor.toBase58(),
    titleHash,
    metadata,
    state: Object.keys(cup.state)[0],
    prizeTotal: BigInt(cup.prizeTotal.toString()),
    prizeFirst: BigInt(cup.prizeFirst.toString()),
    prizeSecond: BigInt(cup.prizeSecond.toString()),
    prizeThird: BigInt(cup.prizeThird.toString()),
    startsAt: Number(cup.startsAt),
    endsAt: Number(cup.endsAt),
    claimDeadline: Number(cup.claimDeadline),
    minRatingPoints: Number(cup.minRatingPoints),
    courseState: Object.keys(courseAccount.state)[0],
    seed: courseAccount.seed.toString(),
    vaultBalance,
    rows,
    player,
  };
}

const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
);

export function sponsorTokenAccount(wallet: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [wallet.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), new PublicKey(publicConfig.usdcMint).toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID,
  )[0];
}

export function parseUsdcAmount(value: string) {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(value.trim());
  if (!match) throw new Error("Enter a USDC amount with at most six decimal places");
  const fraction = (match[2] ?? "").padEnd(6, "0");
  return BigInt(`${match[1]}${fraction}`);
}

export async function fetchSponsorUsdcBalance(wallet: PublicKey) {
  const account = sponsorTokenAccount(wallet);
  const info = await baseConnection.getAccountInfo(account, "confirmed");
  return info?.owner.equals(TOKEN_PROGRAM_ID) ? info.data.readBigUInt64LE(64) : 0n;
}

async function ensureSponsorTokenAccount(wallet: any) {
  const owner = wallet.publicKey as PublicKey;
  const account = sponsorTokenAccount(owner);
  if (await baseConnection.getAccountInfo(account, "confirmed")) return account;
  const instruction = new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: account, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: new PublicKey(publicConfig.usdcMint), isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]),
  });
  const transaction = new Transaction().add(instruction);
  transaction.feePayer = wallet.publicKey;
  transaction.recentBlockhash = (await baseConnection.getLatestBlockhash("confirmed")).blockhash;
  const signed = await wallet.signTransaction(transaction);
  const signature = await baseConnection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
  await waitForConfirmation(signature);
  return account;
}

async function waitForConfirmation(signature: string) {
  const started = Date.now();
  while (Date.now() - started < 60_000) {
    const [status, transaction] = await Promise.all([
      baseConnection.getSignatureStatus(signature),
      baseConnection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 1 }),
    ]);
    if (status?.value?.err || transaction?.meta?.err) throw new Error("Token account creation failed");
    if (transaction?.meta || status?.value?.confirmationStatus === "confirmed") return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Token account creation was not confirmed");
}

export async function createSponsorCup(params: {
  wallet: any;
  title: string;
  sponsorName: string;
  sponsorUrl?: string;
  tagline?: string;
  prizeTotal: bigint;
  startsAt: number;
  endsAt: number;
  claimDeadline: number;
  minRatingPoints: number;
}) {
  if (!params.title.trim()) throw new Error("Enter a cup title");
  const program = getProgram(params.wallet);
  const nonce = BigInt(Date.now());
  const pdas = cupAccounts(params.wallet.publicKey, nonce);
  const titleHash = Array.from(sha256(new TextEncoder().encode(params.title.trim())));
  const metadata = buildCupMetadata({
    cup: pdas.cup,
    sponsor: params.wallet.publicKey,
    title: params.title,
    sponsorName: params.sponsorName,
    sponsorUrl: params.sponsorUrl,
    tagline: params.tagline,
  });
  const instruction = await program.methods
    .createCup(
      new BN(nonce.toString()),
      titleHash,
      new BN(params.prizeTotal.toString()),
      new BN(params.startsAt),
      new BN(params.endsAt),
      new BN(params.claimDeadline),
      new BN(params.minRatingPoints),
    )
    .accounts({
      sponsor: params.wallet.publicKey,
      config: PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0],
      usdcMint: new PublicKey(publicConfig.usdcMint),
      cup: pdas.cup,
      course: pdas.course,
      leaderboard: pdas.leaderboard,
      vault: pdas.vault,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  const transaction = new Transaction()
    .add(cupMetadataInstruction(metadata))
    .add(instruction);
  transaction.feePayer = params.wallet.publicKey;
  transaction.recentBlockhash = (await baseConnection.getLatestBlockhash("confirmed")).blockhash;
  const signed = await params.wallet.signTransaction(transaction);
  const signature = await baseConnection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
  await waitForConfirmation(signature);
  return { ...pdas, nonce, signature, metadata };
}

export async function requestCupSeed(params: { wallet: any; cup: PublicKey }) {
  const program = getProgram(params.wallet);
  const cup = await (program.account as any).cup.fetch(params.cup);
  const pdas = cupAccounts(cup.sponsor, BigInt(cup.nonce.toString()));
  const signature = await program.methods
    .requestCourseSeed()
    .accounts({
      payer: params.wallet.publicKey,
      config: PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0],
      cup: params.cup,
      course: pdas.course,
      oracleQueue: new PublicKey(publicConfig.vrfQueue),
    })
    .rpc();
  await waitForSeededCourse(pdas.course);
  return signature;
}

export async function waitForSeededCourse(course: PublicKey, timeoutMs = 90_000) {
  const program = getProgram();
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const account = await (program.account as any).course.fetch(course);
    if (account.state.seeded !== undefined) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("VRF did not seed the course in time");
}

export async function fundSponsorCup(params: { wallet: any; cup: PublicKey }) {
  const program = getProgram(params.wallet);
  const cup = await (program.account as any).cup.fetch(params.cup);
  const pdas = cupAccounts(cup.sponsor, BigInt(cup.nonce.toString()));
  await ensureSponsorTokenAccount(params.wallet);
  const balance = await fetchSponsorUsdcBalance(params.wallet.publicKey);
  if (balance < BigInt(cup.prizeTotal.toString())) throw new Error("Insufficient devnet USDC");
  const signature = await program.methods
    .fundCup()
    .accounts({
      sponsor: params.wallet.publicKey,
      config: PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0],
      usdcMint: new PublicKey(publicConfig.usdcMint),
      cup: params.cup,
      sponsorTokenAccount: sponsorTokenAccount(params.wallet.publicKey),
      vault: pdas.vault,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();
  return signature;
}

export async function sponsorCupAction(params: {
  wallet: any;
  cup: PublicKey;
  action: "open" | "close" | "cancel" | "reclaim";
}) {
  const program = getProgram(params.wallet);
  const cup = await (program.account as any).cup.fetch(params.cup);
  const pdas = cupAccounts(cup.sponsor, BigInt(cup.nonce.toString()));
  const methods = {
    open: () => program.methods.openCup().accounts({ sponsor: params.wallet.publicKey, cup: params.cup, course: pdas.course }),
    close: () => program.methods.closeCup().accounts({ cup: params.cup }),
    cancel: () => program.methods.cancelCup().accounts({
      sponsor: params.wallet.publicKey,
      config: PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0],
      usdcMint: new PublicKey(publicConfig.usdcMint),
      cup: params.cup,
      vault: pdas.vault,
      sponsorTokenAccount: sponsorTokenAccount(params.wallet.publicKey),
      tokenProgram: TOKEN_PROGRAM_ID,
    }),
    reclaim: () => program.methods.reclaimUnclaimed().accounts({
      sponsor: params.wallet.publicKey,
      config: PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0],
      usdcMint: new PublicKey(publicConfig.usdcMint),
      cup: params.cup,
      vault: pdas.vault,
      sponsorTokenAccount: sponsorTokenAccount(params.wallet.publicKey),
      tokenProgram: TOKEN_PROGRAM_ID,
    }),
  };
  return methods[params.action]().rpc();
}
