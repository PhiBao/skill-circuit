import { beforeAll, describe, expect, it } from "vitest";
import * as anchor from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SendTransactionError,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  DELEGATION_PROGRAM_ID,
  DelegationStatus,
  GetCommitmentSignature,
  MAGIC_CONTEXT_ID,
  MAGIC_PROGRAM_ID,
  getDelegationRecord,
} from "@magicblock-labs/ephemeral-rollups-sdk";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  cpSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";
import {
  advanceBatch,
  checkpointHex,
  courseEvent,
  createGameState,
  TICKS_PER_BATCH,
  type GameState,
} from "../src/lib/game/engine";

const ROOT = process.cwd();
const BASE_RPC = process.env.SETTLE_BASE_RPC_URL ?? "http://127.0.0.1:8899";
const BASE_WS = process.env.SETTLE_BASE_WS_URL ?? "ws://127.0.0.1:8900";
const ER_RPC = process.env.SETTLE_ER_RPC_URL ?? "http://127.0.0.1:7799";
const ER_WS = process.env.SETTLE_ER_WS_URL ?? "ws://127.0.0.1:7800";
const SURFPOOL_REMOTE =
  process.env.SETTLE_SURFPOOL_REMOTE_URL ?? "https://api.devnet.solana.com";
const VALIDATOR = new PublicKey(
  process.env.SETTLE_VALIDATOR ?? "mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev",
);
const SESSION_PROGRAM_ID = new PublicKey(
  "KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5",
);
const VRF_QUEUE = new PublicKey(
  "GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb",
);
const VRF_PROGRAM_ID = new PublicKey(
  "Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz",
);
const LOCAL_VRF_ORACLE_IDENTITY = new PublicKey(
  "paywJiVATrVDLYLmowJqzG6MsaCt77L8WyTnBb2754t",
);
const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);
const MINT_SPACE = 82;
const TOKEN_ACCOUNT_SPACE = 165;
const PRIZE = 1_000_000n;

interface SettlementRecord {
  pass: boolean;
  stage: string;
  error?: string;
  programId?: string;
  courseSeed?: string;
  cup?: string;
  player?: string;
  settler?: string;
  runKeys: string[];
  scores: number[];
  finalizedSlots: string[];
  ratingPoints: number[];
  verifiedRuns: number[];
  cupSettledEntries: number[];
  leaderboardRuns: string[];
  signatures: string[];
  checks: string[];
}

const record: SettlementRecord = {
  pass: false,
  stage: "prepare",
  runKeys: [],
  scores: [],
  finalizedSlots: [],
  ratingPoints: [],
  verifiedRuns: [],
  cupSettledEntries: [],
  leaderboardRuns: [],
  signatures: [],
  checks: [],
};

function formatError(error: unknown) {
  if (error instanceof Error) return error.stack ?? error.message;
  return inspect(error, { depth: 10, colors: false });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function writeKeypair(path: string, keypair: Keypair) {
  writeFileSync(path, JSON.stringify(Array.from(keypair.secretKey)), {
    encoding: "utf8",
    mode: 0o600,
  });
}

function runCli(command: string, args: string[], cwd = ROOT) {
  return execFileSync(command, args, {
    cwd,
    env: { ...process.env, PATH: process.env.PATH ?? "" },
    encoding: "utf8",
    timeout: 900_000,
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function spawnLogged(
  command: string,
  args: string[],
  cwd: string,
  logPath: string,
  extraEnv: Record<string, string> = {},
) {
  const logFd = openSync(logPath, "w");
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, PATH: process.env.PATH ?? "", ...extraEnv },
    detached: true,
    stdio: ["ignore", logFd, logFd],
  });
  closeSync(logFd);
  child.unref();
  return child;
}

function stopProcess(child: ChildProcess | undefined) {
  if (!child?.pid) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    // The process group already exited.
  }
}

function extractSignature(output: string) {
  const jsonSignature = output.match(/"signature"\s*:\s*"([1-9A-HJ-NP-Za-km-z]+)"/);
  if (jsonSignature) return jsonSignature[1];
  const textSignature = output.match(/Signature:\s*([1-9A-HJ-NP-Za-km-z]+)/);
  if (!textSignature) throw new Error(`Could not find signature in CLI output:\n${output}`);
  return textSignature[1];
}

async function waitForRpc(
  url: string,
  method: string,
  timeoutMs: number,
  logPath: string,
) {
  const started = Date.now();
  let lastError: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
        signal: AbortSignal.timeout(2_000),
      });
      const payload = (await response.json()) as any;
      if (!payload.error && payload.result) return payload.result;
      lastError = payload.error ?? payload.result;
    } catch (error) {
      lastError = error;
    }
    await sleep(500);
  }
  const log = readFileSync(logPath, "utf8").slice(-8_000);
  throw new Error(
    `${method} did not become ready at ${url}: ${formatError(lastError)}\n${log}`,
  );
}

async function startLocalStack(temporaryRoot: string, deployerPath: string) {
  const baseLog = join(temporaryRoot, "surfpool.log");
  const base = spawnLogged(
    "surfpool",
    [
      "start",
      "--rpc-url",
      SURFPOOL_REMOTE,
      "--port",
      new URL(BASE_RPC).port,
      "--ws-port",
      new URL(BASE_WS).port,
      "--no-tui",
      "--no-studio",
      "--no-deploy",
      "--airdrop-keypair-path",
      deployerPath,
      "--airdrop",
      LOCAL_VRF_ORACLE_IDENTITY.toBase58(),
      "--airdrop",
      VALIDATOR.toBase58(),
      "--airdrop-amount",
      "100000000000",
      "--db",
      ":memory:",
      "--surfnet-id",
      "skill-circuit-t11",
      "--log-path",
      join(temporaryRoot, "surfpool-logs"),
    ],
    temporaryRoot,
    baseLog,
  );
  try {
    await waitForRpc(BASE_RPC, "getHealth", 120_000, baseLog);
  } catch (error) {
    stopProcess(base);
    throw error;
  }

  const erLog = join(temporaryRoot, "ephemeral-validator.log");
  const er = spawnLogged(
    "ephemeral-validator",
    [
      "--reset",
      "--remotes",
      BASE_RPC,
      "--remotes",
      BASE_WS,
      "--storage",
      join(temporaryRoot, "er-storage"),
      "-l",
      "7799",
      "--lifecycle",
      "ephemeral",
      "--no-tui",
    ],
    temporaryRoot,
    erLog,
  );
  try {
    await waitForRpc(ER_RPC, "getHealth", 120_000, erLog);
  } catch (error) {
    stopProcess(er);
    stopProcess(base);
    throw error;
  }

  const oracleLog = join(temporaryRoot, "vrf-oracle.log");
  const oracle = spawnLogged("vrf-oracle", [], temporaryRoot, oracleLog, {
    RPC_URL: BASE_RPC,
    WEBSOCKET_URL: BASE_WS,
    VRF_ORACLE_SKIP_PREFLIGHT: "true",
    RUST_LOG: "info",
  });
  await sleep(1_000);
  return { base, er, oracle };
}

function prepareTemporaryProgram() {
  const temporaryRoot =
    process.env.SETTLE_TEMP_WORKSPACE ?? "/tmp/opencode/skill-circuit-t11-workspace";
  mkdirSync(temporaryRoot, { recursive: true });
  const programKeypair = Keypair.generate();
  const deployer = Keypair.generate();
  const programId = programKeypair.publicKey;
  const deployerPath = join(temporaryRoot, "deployer.json");
  const programKeypairPath = join(temporaryRoot, "program-keypair.json");
  writeKeypair(deployerPath, deployer);
  writeKeypair(programKeypairPath, programKeypair);

  rmSync(join(temporaryRoot, "programs"), { recursive: true, force: true });
  cpSync(join(ROOT, "programs"), join(temporaryRoot, "programs"), { recursive: true });
  cpSync(join(ROOT, "test-vectors"), join(temporaryRoot, "test-vectors"), {
    recursive: true,
  });
  cpSync(join(ROOT, "Cargo.toml"), join(temporaryRoot, "Cargo.toml"));
  cpSync(join(ROOT, "Cargo.lock"), join(temporaryRoot, "Cargo.lock"));
  cpSync(join(ROOT, "rust-toolchain.toml"), join(temporaryRoot, "rust-toolchain.toml"));
  mkdirSync(join(temporaryRoot, "target", "deploy"), { recursive: true });
  rmSync(join(temporaryRoot, "target", "deploy", "skill_circuit.so"), { force: true });
  rmSync(join(temporaryRoot, "target", "idl", "skill_circuit.json"), { force: true });
  writeKeypair(
    join(temporaryRoot, "target", "deploy", "skill_circuit-keypair.json"),
    programKeypair,
  );

  const libPath = join(temporaryRoot, "programs", "skill-circuit", "src", "lib.rs");
  const source = readFileSync(libPath, "utf8");
  const patched = source.replace(
    /declare_id!\("[^"]+"\);/,
    `declare_id!("${programId.toBase58()}");`,
  );
  if (patched === source) throw new Error("Could not patch temporary program ID");
  writeFileSync(libPath, patched, "utf8");
  writeFileSync(
    join(temporaryRoot, "Anchor.toml"),
    `[toolchain]\nanchor_version = "1.0.2"\nsolana_version = "3.1.9"\n\n` +
      `[features]\nresolution = true\nskip-lint = false\n\n` +
      `[provider]\ncluster = "devnet"\nwallet = "${deployerPath}"\n\n` +
      `[programs.devnet]\nskill_circuit = "${programId.toBase58()}"\n`,
    "utf8",
  );

  runCli("anchor", ["build"], temporaryRoot);
  const idl = JSON.parse(
    readFileSync(join(temporaryRoot, "target", "idl", "skill_circuit.json"), "utf8"),
  ) as anchor.Idl;
  return {
    temporaryRoot,
    deployer,
    deployerPath,
    programId,
    programKeypairPath,
    binaryPath: join(temporaryRoot, "target", "deploy", "skill_circuit.so"),
    idl,
  };
}

function derivePda(seeds: Array<Buffer | Uint8Array>, programId: PublicKey) {
  return PublicKey.findProgramAddressSync(seeds, programId);
}

async function airdrop(deployerPath: string, address: PublicKey) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      runCli("solana", [
        "airdrop",
        "100",
        address.toBase58(),
        "--url",
        BASE_RPC,
        "--keypair",
        deployerPath,
        "--output",
        "json",
      ]);
      return;
    } catch (error) {
      lastError = error;
      await sleep(3_000);
    }
  }
  throw lastError;
}

async function sendRawWithLogs(
  connection: Connection,
  serialized: Buffer,
  options: { skipPreflight: boolean; maxRetries: number },
) {
  try {
    return await connection.sendRawTransaction(serialized, options);
  } catch (error) {
    if (error instanceof SendTransactionError) {
      let logs: string[] = [];
      try {
        logs = await error.getLogs(connection);
      } catch {
        // Simulation failures may not have retrievable logs.
      }
      if (logs.length > 0) {
        throw new Error(`${formatError(error)}\nTransaction logs:\n${logs.join("\n")}`);
      }
    }
    throw error;
  }
}

async function sendInstructions(
  connection: Connection,
  feePayer: PublicKey,
  instructions: TransactionInstruction[],
  signers: Keypair[],
) {
  const latest = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction({
    feePayer,
    blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight,
  }).add(...instructions);
  transaction.sign(...signers);
  const signature = await sendRawWithLogs(connection, transaction.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  await connection.confirmTransaction(
    {
      signature,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    },
    "confirmed",
  );
  return signature;
}

async function sendBuiltTransaction(
  connection: Connection,
  transaction: Transaction,
  feePayer: PublicKey,
  signers: Keypair[],
) {
  const latest = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = feePayer;
  transaction.recentBlockhash = latest.blockhash;
  transaction.sign(...signers);
  const signature = await sendRawWithLogs(connection, transaction.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  await connection.confirmTransaction(
    {
      signature,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    },
    "confirmed",
  );
  return signature;
}

async function createMint(connection: Connection, payer: Keypair, mint: Keypair) {
  const lamports = await connection.getMinimumBalanceForRentExemption(MINT_SPACE);
  const initializeMint = new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: mint.publicKey, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([
      Buffer.from([0, 6]),
      payer.publicKey.toBuffer(),
      Buffer.from([0]),
    ]),
  });
  return sendInstructions(
    connection,
    payer.publicKey,
    [
      SystemProgram.createAccount({
        fromPubkey: payer.publicKey,
        newAccountPubkey: mint.publicKey,
        lamports,
        space: MINT_SPACE,
        programId: TOKEN_PROGRAM_ID,
      }),
      initializeMint,
    ],
    [payer, mint],
  );
}

async function createTokenAccount(
  connection: Connection,
  payer: Keypair,
  mint: PublicKey,
  owner: PublicKey,
) {
  const account = Keypair.generate();
  const lamports = await connection.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_SPACE);
  const initializeAccount = new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: account.publicKey, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]),
  });
  await sendInstructions(
    connection,
    payer.publicKey,
    [
      SystemProgram.createAccount({
        fromPubkey: payer.publicKey,
        newAccountPubkey: account.publicKey,
        lamports,
        space: TOKEN_ACCOUNT_SPACE,
        programId: TOKEN_PROGRAM_ID,
      }),
      initializeAccount,
    ],
    [payer, account],
  );
  return account.publicKey;
}

async function mintTo(
  connection: Connection,
  payer: Keypair,
  mint: PublicKey,
  account: PublicKey,
  amount: bigint,
) {
  const data = Buffer.alloc(9);
  data[0] = 7;
  data.writeBigUInt64LE(amount, 1);
  return sendInstructions(
    connection,
    payer.publicKey,
    [
      new TransactionInstruction({
        programId: TOKEN_PROGRAM_ID,
        keys: [
          { pubkey: mint, isSigner: false, isWritable: true },
          { pubkey: account, isSigner: false, isWritable: true },
          { pubkey: payer.publicKey, isSigner: true, isWritable: false },
        ],
        data,
      }),
    ],
    [payer],
  );
}

async function purgeExpiredVrfQueue(connection: Connection, payer: Keypair) {
  return sendInstructions(
    connection,
    payer.publicKey,
    [
      new TransactionInstruction({
        programId: VRF_PROGRAM_ID,
        keys: [
          { pubkey: LOCAL_VRF_ORACLE_IDENTITY, isSigner: false, isWritable: true },
          { pubkey: VRF_QUEUE, isSigner: false, isWritable: true },
        ],
        data: Buffer.from([9, 0, 0, 0, 0, 0, 0, 0, 0]),
      }),
    ],
    [payer],
  );
}

function createSessionInstruction(params: {
  sessionToken: PublicKey;
  sessionSigner: PublicKey;
  authority: PublicKey;
  targetProgram: PublicKey;
  validUntil: number;
  lamports: number;
}) {
  const discriminator = createHash("sha256")
    .update("global:create_session")
    .digest()
    .subarray(0, 8);
  const data = Buffer.alloc(28);
  discriminator.copy(data, 0);
  data[8] = 1;
  data[9] = 1;
  data[10] = 1;
  data.writeBigInt64LE(BigInt(params.validUntil), 11);
  data[19] = 1;
  data.writeBigUInt64LE(BigInt(params.lamports), 20);

  return new TransactionInstruction({
    programId: SESSION_PROGRAM_ID,
    keys: [
      { pubkey: params.sessionToken, isSigner: false, isWritable: true },
      { pubkey: params.sessionSigner, isSigner: true, isWritable: true },
      { pubkey: params.authority, isSigner: true, isWritable: true },
      { pubkey: params.targetProgram, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

async function createGumSession(params: {
  connection: Connection;
  authority: Keypair;
  targetProgram: PublicKey;
  validUntil: number;
}) {
  const sessionSigner = Keypair.generate();
  const [sessionToken] = derivePda(
    [
      Buffer.from("session_token"),
      params.targetProgram.toBuffer(),
      sessionSigner.publicKey.toBuffer(),
      params.authority.publicKey.toBuffer(),
    ],
    SESSION_PROGRAM_ID,
  );
  const signature = await sendInstructions(
    params.connection,
    params.authority.publicKey,
    [
      createSessionInstruction({
        sessionToken,
        sessionSigner: sessionSigner.publicKey,
        authority: params.authority.publicKey,
        targetProgram: params.targetProgram,
        validUntil: params.validUntil,
        lamports: 20_000_000,
      }),
    ],
    [params.authority, sessionSigner],
  );
  record.signatures.push(signature);
  return { sessionSigner, sessionToken };
}

async function startAndDelegateRun(params: {
  program: anchor.Program;
  connection: Connection;
  wallet: Keypair;
  config: PublicKey;
  cup: PublicKey;
  profile: PublicKey;
  course: PublicKey;
  entry: PublicKey;
  run: PublicKey;
  attempt: number;
  sessionSigner: Keypair;
  sessionToken: PublicKey;
}) {
  const startTransaction = await params.program.methods
    .startRun(params.attempt)
    .accounts({
      wallet: params.wallet.publicKey,
      sessionSigner: params.sessionSigner.publicKey,
      sessionToken: params.sessionToken,
      profile: params.profile,
      cup: params.cup,
      course: params.course,
      entry: params.entry,
      run: params.run,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
  const startSignature = await sendBuiltTransaction(
    params.connection,
    startTransaction,
    params.wallet.publicKey,
    [params.wallet, params.sessionSigner],
  );
  record.signatures.push(startSignature);

  const transaction = await params.program.methods
    .delegateRun(params.attempt)
    .accounts({
      payer: params.sessionSigner.publicKey,
      config: params.config,
      cup: params.cup,
      player: params.wallet.publicKey,
      run: params.run,
      sessionToken: params.sessionToken,
    })
    .transaction();
  const signature = await sendBuiltTransaction(
    params.connection,
    transaction,
    params.sessionSigner.publicKey,
    [params.sessionSigner],
  );
  record.signatures.push(signature);
  expect((await params.connection.getAccountInfo(params.run, "confirmed"))?.owner.equals(
    DELEGATION_PROGRAM_ID,
  )).toBe(true);
}

async function fetchRun(program: anchor.Program, run: PublicKey): Promise<any> {
  return (program.account as any).run.fetch(run);
}

async function waitForDelegatedRun(program: anchor.Program, run: PublicKey) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const account = await fetchRun(program, run);
      if (account.state.delegated !== undefined) return account;
    } catch (error) {
      lastError = error;
    }
    await sleep(500);
  }
  throw new Error(
    `Run ${run.toBase58()} did not become visible as Delegated: ${formatError(lastError)}`,
  );
}

function assertRunMatches(account: any, expected: GameState, nextBatch: number) {
  expect(Number(account.nextTick)).toBe(expected.tick);
  expect(Number(account.nextBatch)).toBe(nextBatch);
  expect(Number(account.score)).toBe(expected.score);
  expect(Number(account.shields)).toBe(expected.shields);
  expect(Number(account.orbs)).toBe(expected.orbs);
  expect(Buffer.from(account.checkpoint).toString("hex")).toBe(checkpointHex(expected));
}

function planOrbRun(seed: bigint): number[] {
  const actions = Array<number>(600).fill(0);
  for (let spawnIndex = 0; spawnIndex < 100; spawnIndex += 1) {
    const eventTick = spawnIndex * 6 + 5;
    const targetLane = courseEvent(seed, spawnIndex).orbLane;
    const previousSpawn = spawnIndex === 0 ? null : spawnIndex - 1;
    let lane = previousSpawn === null ? 1 : courseEvent(seed, previousSpawn).orbLane;
    const distance = Math.abs(targetLane - lane);
    for (let step = 0; step < distance; step += 1) {
      actions[eventTick - step] = targetLane > lane ? 2 : 1;
    }
  }
  return actions;
}

async function commitmentSignatureWithRetry(
  connection: Connection,
  finalizeSignature: string,
) {
  let finalizeTransaction: any;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    finalizeTransaction = await connection.getTransaction(finalizeSignature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 1,
    });
    if (finalizeTransaction?.meta) break;
    await sleep(250);
  }
  if (!finalizeTransaction?.meta) {
    throw new Error(`Finalize transaction ${finalizeSignature} was not available`);
  }

  const scheduledMatch = (finalizeTransaction.meta.logMessages ?? []).join("\n").match(
    /ScheduledCommitSent signature:\s*([1-9A-HJ-NP-Za-km-z]{32,})/,
  );
  if (scheduledMatch) {
    const scheduledSignature = scheduledMatch[1];
    for (let attempt = 0; attempt < 160; attempt += 1) {
      const status = await connection.getSignatureStatus(scheduledSignature);
      if (status?.value) {
        if (status.value.err) {
          const failed = await connection.getTransaction(scheduledSignature, {
            commitment: "confirmed",
            maxSupportedTransactionVersion: 1,
          });
          throw new Error(
            `Scheduled commit ${scheduledSignature} failed: ${formatError(status.value.err)}\n` +
              (failed?.meta?.logMessages ?? ["No base transaction logs available"]).join("\n"),
          );
        }
        break;
      }
      await sleep(250);
    }
    if (!(await connection.getSignatureStatus(scheduledSignature))?.value) {
      throw new Error(`Scheduled commit ${scheduledSignature} was not confirmed within 40 seconds`);
    }
  }

  return GetCommitmentSignature(finalizeSignature, connection);
}

async function waitForBaseCommitment(connection: Connection, signature: string) {
  for (let attempt = 0; attempt < 160; attempt += 1) {
    const status = await connection.getSignatureStatus(signature);
    if (status?.value) {
      if (status.value.err) {
        const failed = await connection.getTransaction(signature, {
          commitment: "confirmed",
          maxSupportedTransactionVersion: 1,
        });
        throw new Error(
          `Base commitment ${signature} failed: ${formatError(status.value.err)}\n` +
            (failed?.meta?.logMessages ?? ["No base transaction logs available"]).join("\n"),
        );
      }
      return;
    }
    await sleep(250);
  }
  throw new Error(`Base commitment ${signature} was not confirmed within 40 seconds`);
}

async function playFinalizeAndUndelegate(params: {
  program: anchor.Program;
  erProgram: anchor.Program;
  baseConnection: Connection;
  erConnection: Connection;
  config: PublicKey;
  cup: PublicKey;
  profile: PublicKey;
  course: PublicKey;
  entry: PublicKey;
  run: PublicKey;
  wallet: Keypair;
  sessionSigner: Keypair;
  sessionToken: PublicKey;
  attempt: number;
  seed: bigint;
  actions: number[];
}) {
  await startAndDelegateRun({
    program: params.program,
    connection: params.baseConnection,
    wallet: params.wallet,
    config: params.config,
    cup: params.cup,
    profile: params.profile,
    course: params.course,
    entry: params.entry,
    run: params.run,
    attempt: params.attempt,
    sessionSigner: params.sessionSigner,
    sessionToken: params.sessionToken,
  });
  await waitForDelegatedRun(params.erProgram, params.run);

  let replay = createGameState(params.seed);
  let batchIndex = 0;
  while (!replay.finished) {
    const start = batchIndex * TICKS_PER_BATCH;
    const batch = params.actions.slice(start, start + TICKS_PER_BATCH);
    if (batch.length === 0) throw new Error("Action script ended before the Run finished");
    const transaction = await params.erProgram.methods
      .submitBatch(batchIndex, Buffer.from(batch))
      .accounts({
        payer: params.sessionSigner.publicKey,
        run: params.run,
        sessionToken: params.sessionToken,
      })
      .transaction();
    const signature = await sendBuiltTransaction(
      params.erConnection,
      transaction,
      params.sessionSigner.publicKey,
      [params.sessionSigner],
    );
    record.signatures.push(signature);
    replay = advanceBatch(replay, params.seed, batchIndex, batch);
    batchIndex += 1;
  }
  assertRunMatches(await fetchRun(params.erProgram, params.run), replay, batchIndex);

  const finalizeTransaction = await params.erProgram.methods
    .finalizeRun()
    .accounts({
      payer: params.sessionSigner.publicKey,
      run: params.run,
      sessionToken: params.sessionToken,
      magicProgram: MAGIC_PROGRAM_ID,
      magicContext: MAGIC_CONTEXT_ID,
    })
    .transaction();
  const finalizeSignature = await sendBuiltTransaction(
    params.erConnection,
    finalizeTransaction,
    params.sessionSigner.publicKey,
    [params.sessionSigner],
  );
  record.signatures.push(finalizeSignature);
  const commitmentSignature = await commitmentSignatureWithRetry(
    params.erConnection,
    finalizeSignature,
  );
  await waitForBaseCommitment(params.baseConnection, commitmentSignature);

  let baseRun: any;
  for (let attempt = 0; attempt < 160; attempt += 1) {
    const info = await params.baseConnection.getAccountInfo(params.run, "confirmed");
    if (info?.owner.equals(params.program.programId)) {
      baseRun = await fetchRun(params.program, params.run);
      if (baseRun.state.finalized !== undefined) break;
    }
    await sleep(250);
  }
  expect(baseRun).toBeDefined();
  expect(baseRun.state.finalized).toBeDefined();
  expect(Number(baseRun.finalizedSlot)).toBeGreaterThan(0);
  assertRunMatches(baseRun, replay, batchIndex);
  expect((await getDelegationRecord(params.baseConnection, params.run)).status).toBe(
    DelegationStatus.Undelegated,
  );
  return { expected: replay, finalizedSlot: Number(baseRun.finalizedSlot) };
}

async function settleRun(params: {
  program: anchor.Program;
  connection: Connection;
  payer: Keypair;
  run: PublicKey;
  cup: PublicKey;
  profile: PublicKey;
  entry: PublicKey;
  leaderboard: PublicKey;
}) {
  const transaction = await params.program.methods
    .settleRun()
    .accounts({
      payer: params.payer.publicKey,
      run: params.run,
      cup: params.cup,
      profile: params.profile,
      entry: params.entry,
      leaderboard: params.leaderboard,
    })
    .transaction();
  const signature = await sendBuiltTransaction(
    params.connection,
    transaction,
    params.payer.publicKey,
    [params.payer],
  );
  record.signatures.push(signature);
  return signature;
}

function assertLeaderboardSorted(board: any) {
  const occupied = board.entries.filter(
    (entry: any) => !entry.player.equals(PublicKey.default),
  );
  expect(occupied.length).toBeLessThanOrEqual(8);
  expect(new Set(occupied.map((entry: any) => entry.player.toBase58())).size).toBe(
    occupied.length,
  );
  for (let index = 1; index < occupied.length; index += 1) {
    const before = occupied[index - 1];
    const after = occupied[index];
    if (Number(before.score) !== Number(after.score)) {
      expect(Number(before.score)).toBeGreaterThan(Number(after.score));
      continue;
    }
    if (Number(before.finalizedSlot) !== Number(after.finalizedSlot)) {
      expect(Number(before.finalizedSlot)).toBeLessThan(Number(after.finalizedSlot));
      continue;
    }
    expect(Buffer.compare(before.run.toBuffer(), after.run.toBuffer())).toBeLessThan(0);
  }
  return occupied;
}

describe("T11 base settlement and portable rank", () => {
  beforeAll(async () => {
    let localStack: Awaited<ReturnType<typeof startLocalStack>> | undefined;
    try {
      record.stage = "temporary_program_deploy";
      const temporary = prepareTemporaryProgram();
      record.programId = temporary.programId.toBase58();
      localStack = await startLocalStack(temporary.temporaryRoot, temporary.deployerPath);
      const baseConnection = new Connection(BASE_RPC, {
        commitment: "confirmed",
        wsEndpoint: BASE_WS,
      });
      if ((await baseConnection.getBalance(temporary.deployer.publicKey)) < 10_000_000_000) {
        await airdrop(temporary.deployerPath, temporary.deployer.publicKey);
      }
      const deployOutput = runCli("solana", [
        "program",
        "deploy",
        temporary.binaryPath,
        "--program-id",
        temporary.programKeypairPath,
        "--upgrade-authority",
        temporary.deployerPath,
        "--url",
        BASE_RPC,
        "--keypair",
        temporary.deployerPath,
        "--output",
        "json",
      ]);
      record.signatures.push(extractSignature(deployOutput));

      const provider = new anchor.AnchorProvider(
        baseConnection,
        new anchor.Wallet(temporary.deployer),
        { commitment: "confirmed" },
      );
      anchor.setProvider(provider);
      const program = new anchor.Program(temporary.idl, provider);
      const erConnection = new Connection(ER_RPC, {
        commitment: "confirmed",
        wsEndpoint: ER_WS,
      });
      const erProvider = new anchor.AnchorProvider(
        erConnection,
        new anchor.Wallet(temporary.deployer),
        { commitment: "confirmed" },
      );
      const erProgram = new anchor.Program(temporary.idl, erProvider);

      record.stage = "purge_expired_vrf_queue";
      const queueInfo = await baseConnection.getAccountInfo(VRF_QUEUE, "confirmed");
      expect(queueInfo).not.toBeNull();
      if (queueInfo!.data.readUInt32LE(8) > 0) {
        try {
          record.signatures.push(
            await purgeExpiredVrfQueue(baseConnection, temporary.deployer),
          );
        } catch {
          record.checks.push("Inherited active VRF requests were left untouched.");
        }
      }

      record.stage = "config_mint_and_cup";
      const mint = Keypair.generate();
      record.signatures.push(await createMint(baseConnection, temporary.deployer, mint));
      const [config] = derivePda([Buffer.from("config")], temporary.programId);
      record.signatures.push(
        await program.methods
          .initializeConfig(mint.publicKey, VRF_QUEUE, VALIDATOR)
          .accounts({
            authority: temporary.deployer.publicKey,
            config,
            systemProgram: SystemProgram.programId,
          })
          .rpc(),
      );
      const sponsorTokenAccount = await createTokenAccount(
        baseConnection,
        temporary.deployer,
        mint.publicKey,
        temporary.deployer.publicKey,
      );
      record.signatures.push(
        await mintTo(
          baseConnection,
          temporary.deployer,
          mint.publicKey,
          sponsorTokenAccount,
          PRIZE,
        ),
      );

      const now = Math.floor(Date.now() / 1000);
      const startsAt = now - 30;
      const endsAt = now + 3_600;
      const [cup] = derivePda(
        [
          Buffer.from("cup"),
          temporary.deployer.publicKey.toBuffer(),
          Buffer.from(new Uint8Array(8)),
        ],
        temporary.programId,
      );
      const [course] = derivePda([Buffer.from("course"), cup.toBuffer()], temporary.programId);
      const [leaderboard] = derivePda(
        [Buffer.from("leaderboard"), cup.toBuffer()],
        temporary.programId,
      );
      const [vault] = derivePda(
        [Buffer.from("vault"), cup.toBuffer()],
        temporary.programId,
      );
      record.cup = cup.toBase58();
      record.signatures.push(
        await program.methods
          .createCup(
            new anchor.BN(0),
            Array.from(Buffer.alloc(32, 9)),
            new anchor.BN(PRIZE.toString()),
            new anchor.BN(startsAt),
            new anchor.BN(endsAt),
            new anchor.BN(endsAt + 3_600),
            new anchor.BN(0),
          )
          .accounts({
            sponsor: temporary.deployer.publicKey,
            config,
            usdcMint: mint.publicKey,
            cup,
            course,
            leaderboard,
            vault,
            tokenProgram: TOKEN_PROGRAM_ID,
            systemProgram: SystemProgram.programId,
          })
          .rpc(),
      );

      record.stage = "real_base_vrf";
      record.signatures.push(
        await program.methods
          .requestCourseSeed()
          .accounts({
            payer: temporary.deployer.publicKey,
            config,
            cup,
            course,
            oracleQueue: VRF_QUEUE,
          })
          .rpc(),
      );
      let seededCourse: any;
      for (let attempt = 0; attempt < 90; attempt += 1) {
        seededCourse = await (program.account as any).course.fetch(course);
        if (seededCourse.state.seeded !== undefined) break;
        await sleep(1_000);
      }
      if (seededCourse?.state.seeded === undefined) {
        throw new Error("Real base VRF did not seed the course within 90 seconds");
      }
      const seed = BigInt(seededCourse.seed.toString());
      record.courseSeed = seed.toString();
      record.signatures.push(
        await program.methods
          .fundCup()
          .accounts({
            sponsor: temporary.deployer.publicKey,
            config,
            usdcMint: mint.publicKey,
            cup,
            sponsorTokenAccount,
            vault,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .rpc(),
      );
      record.signatures.push(
        await program.methods
          .openCup()
          .accounts({ sponsor: temporary.deployer.publicKey, cup, course })
          .rpc(),
      );

      record.stage = "profiles_and_permissionless_settler";
      const player = temporary.deployer;
      const [profile] = derivePda(
        [Buffer.from("profile"), player.publicKey.toBuffer()],
        temporary.programId,
      );
      record.player = player.publicKey.toBase58();
      record.signatures.push(
        await program.methods
          .createProfile()
          .accounts({
            wallet: player.publicKey,
            profile,
            systemProgram: SystemProgram.programId,
          })
          .rpc(),
      );
      const settler = Keypair.generate();
      record.settler = settler.publicKey.toBase58();
      record.signatures.push(
        await sendInstructions(
          baseConnection,
          player.publicKey,
          [
            SystemProgram.transfer({
              fromPubkey: player.publicKey,
              toPubkey: settler.publicKey,
              lamports: 1_000_000_000,
            }),
          ],
          [player],
        ),
      );
      const session = await createGumSession({
        connection: baseConnection,
        authority: player,
        targetProgram: temporary.programId,
        validUntil: now + 7_200,
      });
      const [entry] = derivePda(
        [
          Buffer.from("entry"),
          cup.toBuffer(),
          player.publicKey.toBuffer(),
        ],
        temporary.programId,
      );

      const scripts = [
        Array<number>(600).fill(0),
        planOrbRun(seed),
        Array<number>(600).fill(0),
      ];
      const playerRuns: PublicKey[] = [];
      for (let index = 0; index < scripts.length; index += 1) {
        record.stage = `player_attempt_${index + 1}`;
        const attempt = index + 1;
        const [run] = derivePda(
          [
            Buffer.from("run"),
            cup.toBuffer(),
            player.publicKey.toBuffer(),
            Buffer.from([attempt]),
          ],
          temporary.programId,
        );
        playerRuns.push(run);
        const finished = await playFinalizeAndUndelegate({
          program,
          erProgram,
          baseConnection,
          erConnection,
          config,
          cup,
          profile,
          course,
          entry,
          run,
          wallet: player,
          sessionSigner: session.sessionSigner,
          sessionToken: session.sessionToken,
          attempt,
          seed,
          actions: scripts[index],
        });
        await settleRun({
          program,
          connection: baseConnection,
          payer: settler,
          run,
          cup,
          profile,
          entry,
          leaderboard,
        });
        const settledRun = await fetchRun(program, run);
        const settledEntry = await (program.account as any).playerCupEntry.fetch(entry);
        const settledProfile = await (program.account as any).playerProfile.fetch(profile);
        const settledCup = await (program.account as any).cup.fetch(cup);
        const board = await (program.account as any).cupLeaderboard.fetch(leaderboard);
        expect(settledRun.state.settled).toBeDefined();
        expect(Number(settledEntry.settledRuns)).toBe(attempt);
        expect(Number(settledProfile.verifiedRuns)).toBe(attempt);
        expect(settledProfile.lastSettledRun.equals(run)).toBe(true);
        expect(Number(settledCup.settledEntries)).toBe(1);
        assertLeaderboardSorted(board);
        record.runKeys.push(run.toBase58());
        record.scores.push(finished.expected.score);
        record.finalizedSlots.push(String(finished.finalizedSlot));
        record.ratingPoints.push(Number(settledProfile.ratingPoints));
        record.verifiedRuns.push(Number(settledProfile.verifiedRuns));
        record.cupSettledEntries.push(Number(settledCup.settledEntries));
        record.leaderboardRuns.push(board.entries[0].run.toBase58());
      }

      expect(record.scores[0]).toBeLessThan(record.scores[1]);
      expect(record.scores[2]).toBeLessThan(record.scores[1]);
      expect(record.ratingPoints).toEqual([record.scores[0], record.scores[1], record.scores[1]]);
      expect(record.verifiedRuns).toEqual([1, 2, 3]);
      expect(record.cupSettledEntries).toEqual([1, 1, 1]);
      expect(record.leaderboardRuns).toEqual([
        record.runKeys[0],
        record.runKeys[1],
        record.runKeys[1],
      ]);
      const finalEntry = await (program.account as any).playerCupEntry.fetch(entry);
      const finalProfile = await (program.account as any).playerProfile.fetch(profile);
      expect(Number(finalEntry.bestScore)).toBe(record.scores[1]);
      expect(finalEntry.bestRun.toBase58()).toBe(record.runKeys[1]);
      expect(Number(finalProfile.bestScore)).toBe(record.scores[1]);
      expect(finalProfile.lastSettledRun.toBase58()).toBe(record.runKeys[2]);
      record.checks.push(
        "Three real ER-finalized attempts settled by an unrelated payer: rating followed only the cup best-score delta, verified_runs counted all three, and settled_entries stayed one.",
      );

      record.stage = "second_settle_rejection";
      const beforeRejectedSettle = {
        profile: await (program.account as any).playerProfile.fetch(profile),
        entry: await (program.account as any).playerCupEntry.fetch(entry),
        cup: await (program.account as any).cup.fetch(cup),
        board: await (program.account as any).cupLeaderboard.fetch(leaderboard),
      };
      let rejection: unknown;
      try {
        await settleRun({
          program,
          connection: baseConnection,
          payer: settler,
          run: playerRuns[0],
          cup,
          profile,
          entry,
          leaderboard,
        });
      } catch (error) {
        rejection = error;
      }
      expect(rejection).toBeDefined();
      const rejectionText = formatError(rejection);
      expect(
        rejectionText.includes("Invalid run state") || rejectionText.includes("0x1772"),
      ).toBe(true);
      const afterRejectedSettle = {
        profile: await (program.account as any).playerProfile.fetch(profile),
        entry: await (program.account as any).playerCupEntry.fetch(entry),
        cup: await (program.account as any).cup.fetch(cup),
        board: await (program.account as any).cupLeaderboard.fetch(leaderboard),
      };
      expect(afterRejectedSettle.profile.ratingPoints.toString()).toBe(
        beforeRejectedSettle.profile.ratingPoints.toString(),
      );
      expect(afterRejectedSettle.profile.verifiedRuns.toString()).toBe(
        beforeRejectedSettle.profile.verifiedRuns.toString(),
      );
      expect(Number(afterRejectedSettle.entry.settledRuns)).toBe(
        Number(beforeRejectedSettle.entry.settledRuns),
      );
      expect(Number(afterRejectedSettle.cup.settledEntries)).toBe(
        Number(beforeRejectedSettle.cup.settledEntries),
      );
      expect(afterRejectedSettle.board.entries[0].run.toBase58()).toBe(
        beforeRejectedSettle.board.entries[0].run.toBase58(),
      );
      record.checks.push("A second settle of the same Run rejected with InvalidRunState and changed no rank state.");

      record.stage = "second_wallet_permissionless_settle";
      const challenger = Keypair.generate();
      record.signatures.push(
        await sendInstructions(
          baseConnection,
          player.publicKey,
          [
            SystemProgram.transfer({
              fromPubkey: player.publicKey,
              toPubkey: challenger.publicKey,
              lamports: 1_000_000_000,
            }),
          ],
          [player],
        ),
      );
      const [challengerProfile] = derivePda(
        [Buffer.from("profile"), challenger.publicKey.toBuffer()],
        temporary.programId,
      );
      record.signatures.push(
        await program.methods
          .createProfile()
          .accounts({
            wallet: challenger.publicKey,
            profile: challengerProfile,
            systemProgram: SystemProgram.programId,
          })
          .signers([challenger])
          .rpc(),
      );
      const challengerSession = await createGumSession({
        connection: baseConnection,
        authority: challenger,
        targetProgram: temporary.programId,
        validUntil: now + 7_200,
      });
      const [challengerEntry] = derivePda(
        [
          Buffer.from("entry"),
          cup.toBuffer(),
          challenger.publicKey.toBuffer(),
        ],
        temporary.programId,
      );
      const [challengerRun] = derivePda(
        [
          Buffer.from("run"),
          cup.toBuffer(),
          challenger.publicKey.toBuffer(),
          Buffer.from([1]),
        ],
        temporary.programId,
      );
      const challengerFinished = await playFinalizeAndUndelegate({
        program,
        erProgram,
        baseConnection,
        erConnection,
        config,
        cup,
        profile: challengerProfile,
        course,
        entry: challengerEntry,
        run: challengerRun,
        wallet: challenger,
        sessionSigner: challengerSession.sessionSigner,
        sessionToken: challengerSession.sessionToken,
        attempt: 1,
        seed,
        actions: Array<number>(600).fill(0),
      });
      await settleRun({
        program,
        connection: baseConnection,
        payer: settler,
        run: challengerRun,
        cup,
        profile: challengerProfile,
        entry: challengerEntry,
        leaderboard,
      });
      const finalCup = await (program.account as any).cup.fetch(cup);
      const finalBoard = await (program.account as any).cupLeaderboard.fetch(leaderboard);
      const occupied = assertLeaderboardSorted(finalBoard);
      expect(Number(finalCup.settledEntries)).toBe(2);
      expect(occupied).toHaveLength(2);
      expect(occupied[0].player.toBase58()).toBe(record.player);
      expect(occupied[0].run.toBase58()).toBe(record.runKeys[1]);
      expect(occupied[1].player.equals(challenger.publicKey)).toBe(true);
      expect(Number(occupied[1].score)).toBe(challengerFinished.expected.score);
      record.checks.push(
        "The same unrelated payer settled another wallet's finalized Run; the bounded board sorted both wallets and cup.settled_entries became two.",
      );

      record.stage = "complete";
      record.pass = true;
    } catch (error) {
      record.pass = false;
      record.error = formatError(error);
      throw error;
    } finally {
      if (localStack) {
        stopProcess(localStack.oracle);
        stopProcess(localStack.er);
        stopProcess(localStack.base);
      }
    }
  }, 900_000);

  it("settles real undelegated Finalized Runs exactly once with D15/D16 rank semantics", () => {
    expect(record.pass).toBe(true);
    expect(record.programId).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,}$/);
    expect(record.runKeys).toHaveLength(3);
    expect(record.scores[1]).toBe(3_100);
    expect(record.ratingPoints).toEqual([record.scores[0], 3_100, 3_100]);
    expect(record.verifiedRuns).toEqual([1, 2, 3]);
    expect(record.cupSettledEntries).toEqual([1, 1, 1]);
    expect(record.checks).toHaveLength(3);
  });
});
