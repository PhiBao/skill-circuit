import * as anchor from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SendTransactionError,
  SYSVAR_CLOCK_PUBKEY,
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
import { expect } from "vitest";
import {
  advanceBatch,
  checkpointHex,
  courseEvent,
  createGameState,
  TICKS_PER_BATCH,
  type GameState,
} from "../../src/lib/game/engine";

export const ROOT = process.cwd();
export const VALIDATOR = new PublicKey(
  process.env.LOCAL_ER_VALIDATOR ??
    "mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev",
);
export const SESSION_PROGRAM_ID = new PublicKey(
  "KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5",
);
export const VRF_QUEUE = new PublicKey(
  process.env.LOCAL_ER_VRF_QUEUE ??
    "GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb",
);
export const VRF_PROGRAM_ID = new PublicKey(
  "Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz",
);
export const LOCAL_VRF_ORACLE_IDENTITY = new PublicKey(
  "paywJiVATrVDLYLmowJqzG6MsaCt77L8WyTnBb2754t",
);
export const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);
export const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
);
export const MINT_SPACE = 82;
export const TOKEN_ACCOUNT_SPACE = 165;
export const RUN_ACCOUNT_DATA_BYTES = 216;
export const DELEGATION_ACCOUNT_LIMIT_BYTES = 10_240;
export const NO_SESSION: any = null;

export const ENDPOINTS = {
  baseRpc:
    process.env.LOCAL_ER_BASE_RPC_URL ?? "http://127.0.0.1:8899",
  baseWs:
    process.env.LOCAL_ER_BASE_WS_URL ?? "ws://127.0.0.1:8900",
  erRpc: process.env.LOCAL_ER_ER_RPC_URL ?? "http://127.0.0.1:7799",
  erWs: process.env.LOCAL_ER_ER_WS_URL ?? "ws://127.0.0.1:7800",
  surfpoolRemote:
    process.env.LOCAL_ER_SURFPOOL_REMOTE_URL ??
    "https://api.devnet.solana.com",
} as const;

export const PROGRAM_ERROR_CODES: Record<string, number> = {
  "Invalid cup state": 6_000,
  "Invalid course state": 6_001,
  "Invalid run state": 6_002,
  Unauthorized: 6_003,
  "Invalid prize split": 6_004,
  "Cup has not opened": 6_005,
  "Cup has ended": 6_006,
  "Attempt limit reached": 6_007,
  "Rating requirement not met": 6_008,
  "Invalid session signer": 6_009,
  "Invalid batch": 6_010,
  "Run is not finalized": 6_011,
  "Run is not settled": 6_012,
  "Already claimed": 6_013,
  "Not a winner": 6_014,
  "Claim window is still open": 6_015,
  "Invalid VRF callback": 6_016,
  "Account too large": 6_017,
  "Invalid cup schedule": 6_018,
  "Insufficient funds": 6_019,
  "Cup has not started": 6_020,
  "Cup has not ended": 6_021,
  "Invalid action": 6_022,
  "Invalid batch length": 6_023,
  "Wrong batch index": 6_024,
  "Run is already finished": 6_025,
  "Run is not finished": 6_026,
  "Claim deadline has passed": 6_027,
  "Arithmetic overflow": 6_028,
};

export interface TemporaryProgram {
  workspace: string;
  deployer: Keypair;
  deployerPath: string;
  programId: PublicKey;
  programKeypairPath: string;
  binaryPath: string;
  idl: anchor.Idl;
}

export interface LocalStack {
  base: ChildProcess;
  er: ChildProcess;
  oracle: ChildProcess;
  baseLog: string;
  erLog: string;
  oracleLog: string;
}

export interface CupPdas {
  cup: PublicKey;
  course: PublicKey;
  leaderboard: PublicKey;
  vault: PublicKey;
}

export interface GumSession {
  sessionSigner: Keypair;
  sessionToken: PublicKey;
  validUntil: number;
  signature: string;
}

export function formatError(error: unknown) {
  if (error instanceof Error) return error.stack ?? error.message;
  return inspect(error, { depth: 10, colors: false });
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function writeKeypair(path: string, keypair: Keypair) {
  writeFileSync(path, JSON.stringify(Array.from(keypair.secretKey)), {
    encoding: "utf8",
    mode: 0o600,
  });
}

export function runCli(command: string, args: string[], cwd = ROOT) {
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

export function stopProcess(child: ChildProcess | undefined) {
  if (!child?.pid) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    // The process group already exited.
  }
}

export function stopLocalStack(stack: LocalStack | undefined) {
  if (!stack) return;
  stopProcess(stack.oracle);
  stopProcess(stack.er);
  stopProcess(stack.base);
}

export function extractSignature(output: string) {
  const jsonSignature = output.match(
    /"signature"\s*:\s*"([1-9A-HJ-NP-Za-km-z]+)"/,
  );
  if (jsonSignature) return jsonSignature[1];
  const textSignature = output.match(
    /Signature:\s*([1-9A-HJ-NP-Za-km-z]+)/,
  );
  if (!textSignature) {
    throw new Error(`Could not find signature in CLI output:\n${output}`);
  }
  return textSignature[1];
}

export async function rpcIdentity(url: string) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getIdentity",
      params: [],
    }),
    signal: AbortSignal.timeout(5_000),
  });
  const payload = (await response.json()) as any;
  if (payload.error || !payload.result) {
    throw new Error(
      `getIdentity failed at ${url}: ${formatError(payload.error ?? payload)}`,
    );
  }
  return typeof payload.result === "string"
    ? payload.result
    : (payload.result.identity as string);
}

export async function rpcClock(connection: Connection) {
  const info = await connection.getAccountInfo(
    SYSVAR_CLOCK_PUBKEY,
    "confirmed",
  );
  if (!info) throw new Error("Clock sysvar account was not available");
  return {
    slot: Number(info.data.readBigUInt64LE(0)),
    unixTimestamp: Number(info.data.readBigInt64LE(32)),
  };
}

export async function waitForClock(
  connection: Connection,
  targetUnixTimestamp: number,
  timeoutMs = 180_000,
) {
  const started = Date.now();
  let clock = await rpcClock(connection);
  while (clock.unixTimestamp < targetUnixTimestamp) {
    if (Date.now() - started >= timeoutMs) {
      throw new Error(
        `Clock did not reach ${targetUnixTimestamp}; last observed ${clock.unixTimestamp}`,
      );
    }
    await sleep(250);
    clock = await rpcClock(connection);
  }
  return clock;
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
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method,
          params: [],
        }),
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

export function startVrfOracle(workspace: string) {
  const oracleLog = join(workspace, "vrf-oracle.log");
  const oracle = spawnLogged(
    "vrf-oracle",
    [],
    workspace,
    oracleLog,
    {
      RPC_URL: ENDPOINTS.baseRpc,
      WEBSOCKET_URL: ENDPOINTS.baseWs,
      VRF_ORACLE_SKIP_PREFLIGHT: "true",
      RUST_LOG: "info",
    },
  );
  return { oracle, oracleLog };
}

export async function startLocalStack(
  workspace: string,
  deployerPath: string,
  label: string,
): Promise<LocalStack> {
  const baseLog = join(workspace, "surfpool.log");
  const base = spawnLogged(
    "surfpool",
    [
      "start",
      "--rpc-url",
      ENDPOINTS.surfpoolRemote,
      "--port",
      new URL(ENDPOINTS.baseRpc).port,
      "--ws-port",
      new URL(ENDPOINTS.baseWs).port,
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
      `skill-circuit-t13-${label}-${process.pid}`,
      "--log-path",
      join(workspace, "surfpool-logs"),
    ],
    workspace,
    baseLog,
  );
  try {
    await waitForRpc(ENDPOINTS.baseRpc, "getHealth", 120_000, baseLog);
  } catch (error) {
    stopProcess(base);
    throw error;
  }

  const erLog = join(workspace, "ephemeral-validator.log");
  const er = spawnLogged(
    "ephemeral-validator",
    [
      "--reset",
      "--remotes",
      ENDPOINTS.baseRpc,
      "--remotes",
      ENDPOINTS.baseWs,
      "--storage",
      join(workspace, "er-storage"),
      "-l",
      new URL(ENDPOINTS.erRpc).port,
      "--lifecycle",
      "ephemeral",
      "--no-tui",
    ],
    workspace,
    erLog,
  );
  try {
    await waitForRpc(ENDPOINTS.erRpc, "getHealth", 120_000, erLog);
  } catch (error) {
    stopProcess(er);
    stopProcess(base);
    throw error;
  }

  const { oracle, oracleLog } = startVrfOracle(workspace);
  await sleep(1_000);
  return { base, er, oracle, baseLog, erLog, oracleLog };
}

export function prepareTemporaryProgram(workspace: string): TemporaryProgram {
  mkdirSync(workspace, { recursive: true });
  const programKeypair = Keypair.generate();
  const deployer = Keypair.generate();
  const programId = programKeypair.publicKey;
  const deployerPath = join(workspace, "deployer.json");
  const programKeypairPath = join(workspace, "program-keypair.json");
  writeKeypair(deployerPath, deployer);
  writeKeypair(programKeypairPath, programKeypair);

  rmSync(join(workspace, "programs"), { recursive: true, force: true });
  cpSync(join(ROOT, "programs"), join(workspace, "programs"), {
    recursive: true,
  });
  cpSync(join(ROOT, "test-vectors"), join(workspace, "test-vectors"), {
    recursive: true,
  });
  cpSync(join(ROOT, "Cargo.toml"), join(workspace, "Cargo.toml"));
  cpSync(join(ROOT, "Cargo.lock"), join(workspace, "Cargo.lock"));
  cpSync(
    join(ROOT, "rust-toolchain.toml"),
    join(workspace, "rust-toolchain.toml"),
  );
  mkdirSync(join(workspace, "target", "deploy"), { recursive: true });
  rmSync(join(workspace, "target", "deploy", "skill_circuit.so"), {
    force: true,
  });
  rmSync(join(workspace, "target", "idl", "skill_circuit.json"), {
    force: true,
  });
  writeKeypair(
    join(workspace, "target", "deploy", "skill_circuit-keypair.json"),
    programKeypair,
  );

  const libPath = join(
    workspace,
    "programs",
    "skill-circuit",
    "src",
    "lib.rs",
  );
  const source = readFileSync(libPath, "utf8");
  const patched = source.replace(
    /declare_id!\("[^"]+"\);/,
    `declare_id!("${programId.toBase58()}");`,
  );
  if (patched === source) throw new Error("Could not patch temporary program ID");
  writeFileSync(libPath, patched, "utf8");
  writeFileSync(
    join(workspace, "Anchor.toml"),
    `[toolchain]\nanchor_version = "1.0.2"\nsolana_version = "3.1.9"\n\n` +
      `[features]\nresolution = true\nskip-lint = false\n\n` +
      `[provider]\ncluster = "devnet"\nwallet = "${deployerPath}"\n\n` +
      `[programs.devnet]\nskill_circuit = "${programId.toBase58()}"\n`,
    "utf8",
  );

  runCli("anchor", ["build"], workspace);
  const idl = JSON.parse(
    readFileSync(
      join(workspace, "target", "idl", "skill_circuit.json"),
      "utf8",
    ),
  ) as anchor.Idl;
  return {
    workspace,
    deployer,
    deployerPath,
    programId,
    programKeypairPath,
    binaryPath: join(workspace, "target", "deploy", "skill_circuit.so"),
    idl,
  };
}

export async function ensureDeployerFunded(
  connection: Connection,
  temporary: TemporaryProgram,
) {
  if ((await connection.getBalance(temporary.deployer.publicKey)) >= 10_000_000_000) {
    return;
  }
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      runCli("solana", [
        "airdrop",
        "100",
        temporary.deployer.publicKey.toBase58(),
        "--url",
        ENDPOINTS.baseRpc,
        "--keypair",
        temporary.deployerPath,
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

export function deployTemporaryProgram(temporary: TemporaryProgram) {
  const output = runCli("solana", [
    "program",
    "deploy",
    temporary.binaryPath,
    "--program-id",
    temporary.programKeypairPath,
    "--upgrade-authority",
    temporary.deployerPath,
    "--url",
    ENDPOINTS.baseRpc,
    "--keypair",
    temporary.deployerPath,
    "--output",
    "json",
  ]);
  return extractSignature(output);
}

export function createBaseConnection() {
  return new Connection(ENDPOINTS.baseRpc, {
    commitment: "confirmed",
    wsEndpoint: ENDPOINTS.baseWs,
  });
}

export function createErConnection() {
  return new Connection(ENDPOINTS.erRpc, {
    commitment: "confirmed",
    wsEndpoint: ENDPOINTS.erWs,
  });
}

export function createProgram(
  idl: anchor.Idl,
  connection: Connection,
  wallet: Keypair,
) {
  const provider = new anchor.AnchorProvider(
    connection,
    new anchor.Wallet(wallet),
    { commitment: "confirmed" },
  );
  anchor.setProvider(provider);
  return new anchor.Program(idl, provider);
}

export function derivePda(
  seeds: Array<Buffer | Uint8Array>,
  programId: PublicKey,
) {
  return PublicKey.findProgramAddressSync(seeds, programId);
}

export function nonceBytes(nonce: bigint) {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(nonce);
  return bytes;
}

export function cupPdas(
  programId: PublicKey,
  sponsor: PublicKey,
  nonce: bigint,
): CupPdas {
  const cup = derivePda(
    [Buffer.from("cup"), sponsor.toBuffer(), nonceBytes(nonce)],
    programId,
  )[0];
  return {
    cup,
    course: derivePda([Buffer.from("course"), cup.toBuffer()], programId)[0],
    leaderboard: derivePda(
      [Buffer.from("leaderboard"), cup.toBuffer()],
      programId,
    )[0],
    vault: derivePda([Buffer.from("vault"), cup.toBuffer()], programId)[0],
  };
}

export function profilePda(programId: PublicKey, wallet: PublicKey) {
  return derivePda(
    [Buffer.from("profile"), wallet.toBuffer()],
    programId,
  )[0];
}

export function entryPda(
  programId: PublicKey,
  cup: PublicKey,
  wallet: PublicKey,
) {
  return derivePda(
    [Buffer.from("entry"), cup.toBuffer(), wallet.toBuffer()],
    programId,
  )[0];
}

export function runPda(
  programId: PublicKey,
  cup: PublicKey,
  wallet: PublicKey,
  attempt: number,
) {
  return derivePda(
    [
      Buffer.from("run"),
      cup.toBuffer(),
      wallet.toBuffer(),
      Buffer.from([attempt]),
    ],
    programId,
  )[0];
}

export function configPda(programId: PublicKey) {
  return derivePda([Buffer.from("config")], programId)[0];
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
        // Simulation failures have no landed signature.
      }
      if (logs.length > 0) {
        throw new Error(
          `${formatError(error)}\nTransaction logs:\n${logs.join("\n")}`,
        );
      }
    }
    throw error;
  }
}

export async function sendInstructions(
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
  const signature = await sendRawWithLogs(
    connection,
    transaction.serialize(),
    { skipPreflight: false, maxRetries: 3 },
  );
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

export async function sendBuiltTransaction(
  connection: Connection,
  transaction: Transaction,
  feePayer: PublicKey,
  signers: Keypair[],
) {
  const latest = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = feePayer;
  transaction.recentBlockhash = latest.blockhash;
  transaction.sign(...signers);
  const signature = await sendRawWithLogs(
    connection,
    transaction.serialize(),
    { skipPreflight: false, maxRetries: 3 },
  );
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

export async function expectRejected(
  name: string,
  expectedMessage: string | undefined,
  operation: () => Promise<unknown>,
) {
  let failure: unknown;
  try {
    await operation();
  } catch (error) {
    failure = error;
  }
  expect(failure, `${name} unexpectedly succeeded`).toBeDefined();
  const text = formatError(failure);
  if (expectedMessage) {
    const code = PROGRAM_ERROR_CODES[expectedMessage];
    expect(code, `missing error-code fixture for ${expectedMessage}`).toBeDefined();
    expect(
      text.includes(expectedMessage) ||
        text.includes(String(code)) ||
        text.includes(`0x${code!.toString(16)}`),
      `${name} did not reject with ${expectedMessage} (${code}):\n${text}`,
    ).toBe(true);
  }
  return text;
}

export async function createMint(
  connection: Connection,
  payer: Keypair,
  mint: Keypair,
) {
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

export async function createTokenAccount(
  connection: Connection,
  payer: Keypair,
  mint: PublicKey,
  owner: PublicKey,
) {
  const account = Keypair.generate();
  const lamports = await connection.getMinimumBalanceForRentExemption(
    TOKEN_ACCOUNT_SPACE,
  );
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

export async function createAta(
  connection: Connection,
  payer: Keypair,
  mint: PublicKey,
  owner: PublicKey,
) {
  const associatedToken = derivePda(
    [
      owner.toBuffer(),
      TOKEN_PROGRAM_ID.toBuffer(),
      mint.toBuffer(),
    ],
    ASSOCIATED_TOKEN_PROGRAM_ID,
  )[0];
  await sendInstructions(
    connection,
    payer.publicKey,
    [
      new TransactionInstruction({
        programId: ASSOCIATED_TOKEN_PROGRAM_ID,
        keys: [
          { pubkey: payer.publicKey, isSigner: true, isWritable: true },
          { pubkey: associatedToken, isSigner: false, isWritable: true },
          { pubkey: owner, isSigner: false, isWritable: false },
          { pubkey: mint, isSigner: false, isWritable: false },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data: Buffer.from([1]),
      }),
    ],
    [payer],
  );
  return associatedToken;
}

export async function mintTo(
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

export async function transferLamports(
  connection: Connection,
  payer: Keypair,
  recipient: PublicKey,
  lamports: number,
) {
  return sendInstructions(
    connection,
    payer.publicKey,
    [
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: recipient,
        lamports,
      }),
    ],
    [payer],
  );
}

export async function tokenBalance(
  connection: Connection,
  account: PublicKey,
) {
  const info = await connection.getAccountInfo(account);
  if (!info) throw new Error(`missing token account ${account.toBase58()}`);
  return info.data.readBigUInt64LE(64);
}

export async function purgeExpiredVrfQueue(
  connection: Connection,
  payer: Keypair,
) {
  return sendInstructions(
    connection,
    payer.publicKey,
    [
      new TransactionInstruction({
        programId: VRF_PROGRAM_ID,
        keys: [
          {
            pubkey: LOCAL_VRF_ORACLE_IDENTITY,
            isSigner: false,
            isWritable: true,
          },
          { pubkey: VRF_QUEUE, isSigner: false, isWritable: true },
        ],
        data: Buffer.from([9, 0, 0, 0, 0, 0, 0, 0, 0]),
      }),
    ],
    [payer],
  );
}

export async function createCup(params: {
  program: anchor.Program;
  sponsor: Keypair;
  config: PublicKey;
  mint: PublicKey;
  nonce: bigint;
  prizeTotal: bigint;
  startsAt: number;
  endsAt: number;
  claimDeadline: number;
  minRatingPoints?: bigint;
}) {
  const pdas = cupPdas(
    params.program.programId,
    params.sponsor.publicKey,
    params.nonce,
  );
  const signature = await params.program.methods
    .createCup(
      new anchor.BN(params.nonce.toString()),
      Array.from(Buffer.alloc(32, 13)),
      new anchor.BN(params.prizeTotal.toString()),
      new anchor.BN(params.startsAt),
      new anchor.BN(params.endsAt),
      new anchor.BN(params.claimDeadline),
      new anchor.BN((params.minRatingPoints ?? 0n).toString()),
    )
    .accounts({
      sponsor: params.sponsor.publicKey,
      config: params.config,
      usdcMint: params.mint,
      cup: pdas.cup,
      course: pdas.course,
      leaderboard: pdas.leaderboard,
      vault: pdas.vault,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .rpc();
  return { ...pdas, signature };
}

export async function requestCourseSeed(params: {
  program: anchor.Program;
  payer: Keypair;
  config: PublicKey;
  cup: PublicKey;
  course: PublicKey;
}) {
  return params.program.methods
    .requestCourseSeed()
    .accounts({
      payer: params.payer.publicKey,
      config: params.config,
      cup: params.cup,
      course: params.course,
      oracleQueue: VRF_QUEUE,
    })
    .rpc();
}

export async function waitForSeededCourse(
  program: anchor.Program,
  course: PublicKey,
  timeoutMs = 90_000,
) {
  const started = Date.now();
  let account: any;
  while (Date.now() - started < timeoutMs) {
    account = await (program.account as any).course.fetch(course);
    if (account.state.seeded !== undefined) return account;
    await sleep(500);
  }
  throw new Error(
    `Real VRF did not seed course ${course.toBase58()} within ${timeoutMs} ms`,
  );
}

export async function fundAndOpenCup(params: {
  program: anchor.Program;
  sponsor: Keypair;
  config: PublicKey;
  mint: PublicKey;
  sponsorTokenAccount: PublicKey;
  cup: PublicKey;
  course: PublicKey;
  vault: PublicKey;
}) {
  const fundSignature = await params.program.methods
    .fundCup()
    .accounts({
      sponsor: params.sponsor.publicKey,
      config: params.config,
      usdcMint: params.mint,
      cup: params.cup,
      sponsorTokenAccount: params.sponsorTokenAccount,
      vault: params.vault,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();
  const openSignature = await params.program.methods
    .openCup()
    .accounts({
      sponsor: params.sponsor.publicKey,
      cup: params.cup,
      course: params.course,
    })
    .rpc();
  return { fundSignature, openSignature };
}

export async function createProfile(
  program: anchor.Program,
  wallet: Keypair,
) {
  const profile = profilePda(program.programId, wallet.publicKey);
  const signature = await program.methods
    .createProfile()
    .accounts({
      wallet: wallet.publicKey,
      profile,
      systemProgram: SystemProgram.programId,
    })
    .signers([wallet])
    .rpc();
  return { profile, signature };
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

export async function createGumSession(params: {
  connection: Connection;
  authority: Keypair;
  targetProgram: PublicKey;
  validUntil: number;
  lamports?: number;
}): Promise<GumSession> {
  const sessionSigner = Keypair.generate();
  const sessionToken = derivePda(
    [
      Buffer.from("session_token"),
      params.targetProgram.toBuffer(),
      sessionSigner.publicKey.toBuffer(),
      params.authority.publicKey.toBuffer(),
    ],
    SESSION_PROGRAM_ID,
  )[0];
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
        lamports: params.lamports ?? 20_000_000,
      }),
    ],
    [params.authority, sessionSigner],
  );
  const info = await params.connection.getAccountInfo(sessionToken, "confirmed");
  expect(info).not.toBeNull();
  expect(info!.owner.equals(SESSION_PROGRAM_ID)).toBe(true);
  expect(
    info!.data.subarray(8, 40).equals(params.authority.publicKey.toBuffer()),
  ).toBe(true);
  expect(
    info!.data.subarray(40, 72).equals(params.targetProgram.toBuffer()),
  ).toBe(true);
  expect(
    info!.data.subarray(72, 104).equals(sessionSigner.publicKey.toBuffer()),
  ).toBe(true);
  expect(Number(info!.data.readBigInt64LE(104))).toBe(params.validUntil);
  return { sessionSigner, sessionToken, validUntil: params.validUntil, signature };
}

export async function startRun(params: {
  program: anchor.Program;
  connection: Connection;
  wallet: Keypair;
  profile: PublicKey;
  cup: PublicKey;
  course: PublicKey;
  entry: PublicKey;
  run: PublicKey;
  attempt: number;
  session: GumSession;
}) {
  const transaction = await params.program.methods
    .startRun(params.attempt)
    .accounts({
      wallet: params.wallet.publicKey,
      sessionSigner: params.session.sessionSigner.publicKey,
      sessionToken: params.session.sessionToken,
      profile: params.profile,
      cup: params.cup,
      course: params.course,
      entry: params.entry,
      run: params.run,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
  return sendBuiltTransaction(
    params.connection,
    transaction,
    params.wallet.publicKey,
    [params.wallet, params.session.sessionSigner],
  );
}

export async function delegateRun(params: {
  program: anchor.Program;
  connection: Connection;
  config: PublicKey;
  cup: PublicKey;
  player: PublicKey;
  run: PublicKey;
  attempt: number;
  session: GumSession;
}) {
  const transaction = await params.program.methods
    .delegateRun(params.attempt)
    .accounts({
      payer: params.session.sessionSigner.publicKey,
      config: params.config,
      cup: params.cup,
      player: params.player,
      run: params.run,
      sessionToken: params.session.sessionToken,
    })
    .transaction();
  return sendBuiltTransaction(
    params.connection,
    transaction,
    params.session.sessionSigner.publicKey,
    [params.session.sessionSigner],
  );
}

export async function waitForDelegatedRun(
  program: anchor.Program,
  run: PublicKey,
  timeoutMs = 60_000,
) {
  const started = Date.now();
  let lastError: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      const account = await (program.account as any).run.fetch(run);
      if (account.state.delegated !== undefined) return account;
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(
    `Run ${run.toBase58()} did not become visible as Delegated: ${formatError(lastError)}`,
  );
}

export async function assertSingleSigner(
  connection: Connection,
  signature: string,
  signer: PublicKey,
) {
  let info: any;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    info = await connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 1,
    });
    if (info) break;
    await sleep(250);
  }
  expect(info).not.toBeNull();
  expect(info.transaction.signatures).toHaveLength(1);
  expect(info.transaction.message.accountKeys[0].equals(signer)).toBe(true);
}

export function assertRunAccountSize(info: { data: Buffer } | null) {
  expect(info).not.toBeNull();
  expect(info!.data.length).toBe(RUN_ACCOUNT_DATA_BYTES);
  expect(info!.data.length).toBeLessThan(DELEGATION_ACCOUNT_LIMIT_BYTES);
}

export async function submitSessionBatch(params: {
  program: anchor.Program;
  connection: Connection;
  run: PublicKey;
  session: GumSession;
  batchIndex: number;
  actions: readonly number[];
}) {
  const transaction = await params.program.methods
    .submitBatch(params.batchIndex, Buffer.from(params.actions))
    .accounts({
      payer: params.session.sessionSigner.publicKey,
      run: params.run,
      sessionToken: params.session.sessionToken,
    })
    .transaction();
  return sendBuiltTransaction(
    params.connection,
    transaction,
    params.session.sessionSigner.publicKey,
    [params.session.sessionSigner],
  );
}

export async function submitWalletBatch(params: {
  program: anchor.Program;
  connection: Connection;
  wallet: Keypair;
  run: PublicKey;
  batchIndex: number;
  actions: readonly number[];
}) {
  const transaction = await params.program.methods
    .submitBatch(params.batchIndex, Buffer.from(params.actions))
    .accounts({
      payer: params.wallet.publicKey,
      run: params.run,
      sessionToken: NO_SESSION,
    })
    .transaction();
  return sendBuiltTransaction(
    params.connection,
    transaction,
    params.wallet.publicKey,
    [params.wallet],
  );
}

export async function finalizeSessionRun(params: {
  program: anchor.Program;
  connection: Connection;
  run: PublicKey;
  session: GumSession;
}) {
  const transaction = await params.program.methods
    .finalizeRun()
    .accounts({
      payer: params.session.sessionSigner.publicKey,
      run: params.run,
      sessionToken: params.session.sessionToken,
      magicProgram: MAGIC_PROGRAM_ID,
      magicContext: MAGIC_CONTEXT_ID,
    })
    .transaction();
  return sendBuiltTransaction(
    params.connection,
    transaction,
    params.session.sessionSigner.publicKey,
    [params.session.sessionSigner],
  );
}

export async function commitmentSignatureWithRetry(
  connection: Connection,
  finalizeSignature: string,
) {
  const started = Date.now();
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

  const scheduledMatch = (finalizeTransaction.meta.logMessages ?? [])
    .join("\n")
    .match(/ScheduledCommitSent signature:\s*([1-9A-HJ-NP-Za-km-z]{32,})/);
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
              (failed?.meta?.logMessages ?? ["No logs available"]).join("\n"),
          );
        }
        break;
      }
      await sleep(250);
    }
    if (!(await connection.getSignatureStatus(scheduledSignature))?.value) {
      throw new Error(
        `Scheduled commit ${scheduledSignature} was not confirmed within 40 seconds`,
      );
    }
  }

  const signature = await GetCommitmentSignature(
    finalizeSignature,
    connection,
  );
  return {
    signature,
    scheduledSignature: scheduledMatch?.[1],
    elapsedMs: Date.now() - started,
  };
}

export async function waitForBaseCommitment(
  connection: Connection,
  signature: string,
) {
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
            (failed?.meta?.logMessages ?? ["No logs available"]).join("\n"),
        );
      }
      return;
    }
    await sleep(250);
  }
  throw new Error(
    `Base commitment ${signature} was not confirmed within 40 seconds`,
  );
}

export async function waitForFinalizedBaseRun(
  program: anchor.Program,
  connection: Connection,
  run: PublicKey,
) {
  for (let attempt = 0; attempt < 160; attempt += 1) {
    const info = await connection.getAccountInfo(run, "confirmed");
    if (info?.owner.equals(program.programId)) {
      const account = await (program.account as any).run.fetch(run);
      if (account.state.finalized !== undefined) return account;
    }
    await sleep(250);
  }
  throw new Error(`Run ${run.toBase58()} was not restored as Finalized on base`);
}

export async function settleRun(params: {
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
  return sendBuiltTransaction(
    params.connection,
    transaction,
    params.payer.publicKey,
    [params.payer],
  );
}

export async function closeCup(program: anchor.Program, cup: PublicKey) {
  return program.methods.closeCup().accounts({ cup }).rpc();
}

export async function claimPrize(params: {
  program: anchor.Program;
  wallet: Keypair;
  profile: PublicKey;
  cup: PublicKey;
  leaderboard: PublicKey;
  mint: PublicKey;
  vault: PublicKey;
  winnerTokenAccount: PublicKey;
}) {
  const transaction = await params.program.methods
    .claimPrize()
    .accounts({
      wallet: params.wallet.publicKey,
      profile: params.profile,
      cup: params.cup,
      leaderboard: params.leaderboard,
      usdcMint: params.mint,
      vault: params.vault,
      winnerTokenAccount: params.winnerTokenAccount,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .transaction();
  return sendBuiltTransaction(
    params.program.provider.connection,
    transaction,
    params.wallet.publicKey,
    [params.wallet],
  );
}

export async function reclaimUnclaimed(params: {
  program: anchor.Program;
  sponsor: Keypair;
  config: PublicKey;
  mint: PublicKey;
  cup: PublicKey;
  sponsorTokenAccount: PublicKey;
  vault: PublicKey;
}) {
  const transaction = await params.program.methods
    .reclaimUnclaimed()
    .accounts({
      sponsor: params.sponsor.publicKey,
      config: params.config,
      usdcMint: params.mint,
      cup: params.cup,
      sponsorTokenAccount: params.sponsorTokenAccount,
      vault: params.vault,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .transaction();
  return sendBuiltTransaction(
    params.program.provider.connection,
    transaction,
    params.sponsor.publicKey,
    [params.sponsor],
  );
}

export function planOrbRun(seed: bigint): number[] {
  const actions = Array<number>(600).fill(0);
  for (let spawnIndex = 0; spawnIndex < 100; spawnIndex += 1) {
    const eventTick = spawnIndex * 6 + 5;
    const targetLane = courseEvent(seed, spawnIndex).orbLane;
    const previousSpawn = spawnIndex === 0 ? null : spawnIndex - 1;
    const lane =
      previousSpawn === null
        ? 1
        : courseEvent(seed, previousSpawn).orbLane;
    const distance = Math.abs(targetLane - lane);
    for (let step = 0; step < distance; step += 1) {
      actions[eventTick - step] = targetLane > lane ? 2 : 1;
    }
  }
  return actions;
}

export function chunk(actions: readonly number[], size = TICKS_PER_BATCH) {
  const output: number[][] = [];
  for (let index = 0; index < actions.length; index += size) {
    output.push(Array.from(actions.slice(index, index + size)));
  }
  return output;
}

export function replayActions(seed: bigint, actions: readonly number[]) {
  let replay = createGameState(seed);
  for (const [batchIndex, batch] of chunk(actions).entries()) {
    replay = advanceBatch(replay, seed, batchIndex, batch);
  }
  return replay;
}

export function assertRunMatches(
  account: any,
  expected: GameState,
  nextBatch: number,
) {
  expect(Number(account.nextTick)).toBe(expected.tick);
  expect(Number(account.nextBatch)).toBe(nextBatch);
  expect(Number(account.lane)).toBe(expected.lane);
  expect(Number(account.shields)).toBe(expected.shields);
  expect(Number(account.score)).toBe(expected.score);
  expect(Number(account.orbs)).toBe(expected.orbs);
  expect(Number(account.collisions)).toBe(expected.collisions);
  expect(Number(account.invulnerableUntil)).toBe(expected.invulnerableUntil);
  expect(Buffer.from(account.checkpoint).toString("hex")).toBe(
    checkpointHex(expected),
  );
}

export async function assertUndelegated(
  connection: Connection,
  run: PublicKey,
) {
  expect((await getDelegationRecord(connection, run)).status).toBe(
    DelegationStatus.Undelegated,
  );
}

export { DELEGATION_PROGRAM_ID, DelegationStatus };
