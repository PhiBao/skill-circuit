import { beforeAll, describe, expect, it } from "vitest";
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
  createCommitAndUndelegateInstruction,
  DELEGATION_PROGRAM_ID,
  DelegationStatus,
  GetCommitmentSignature,
  getDelegationRecord,
  MAGIC_CONTEXT_ID,
  MAGIC_PROGRAM_ID,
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
const NETWORK = process.env.SPIKE_NETWORK ?? "local";
const HOSTED_DEVNET = NETWORK === "devnet";
const BASE_RPC =
  process.env.SPIKE_BASE_RPC_URL ??
  (HOSTED_DEVNET ? "https://rpc.magicblock.app/devnet" : "http://127.0.0.1:8899");
const BASE_WS =
  process.env.SPIKE_BASE_WS_URL ??
  (HOSTED_DEVNET ? "wss://rpc.magicblock.app/devnet" : "ws://127.0.0.1:8900");
const ER_RPC =
  process.env.SPIKE_ER_RPC_URL ??
  (HOSTED_DEVNET ? "https://devnet-as.magicblock.app" : "http://127.0.0.1:7799");
const ER_WS =
  process.env.SPIKE_ER_WS_URL ??
  (HOSTED_DEVNET ? "wss://devnet-as.magicblock.app" : "ws://127.0.0.1:7800");
const SURFPOOL_REMOTE =
  process.env.SPIKE_SURFPOOL_REMOTE_URL ?? "https://api.devnet.solana.com";
const WALLET_PATH =
  process.env.SPIKE_WALLET_PATH ??
  (HOSTED_DEVNET
    ? "/tmp/opencode/skill-circuit-devnet-funded.json"
    : "/tmp/opencode/skill-circuit-t10-workspace/deployer.json");
const EXISTING_PROGRAM_ID = process.env.SPIKE_PROGRAM_ID
  ? new PublicKey(process.env.SPIKE_PROGRAM_ID)
  : undefined;
const DEVNET_WORKSPACE = "/tmp/opencode/skill-circuit-t10-devnet-workspace";
const REPO_PROGRAM_ID = new PublicKey("5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA");
const VALIDATOR = new PublicKey(
  process.env.SPIKE_VALIDATOR ??
    (HOSTED_DEVNET
      ? "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57"
      : "mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev"),
);
const SESSION_PROGRAM_ID = new PublicKey(
  "KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5",
);
const VRF_QUEUE = new PublicKey(
  HOSTED_DEVNET
    ? "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh"
    : "GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb",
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
const DOC_PATH = join(ROOT, "docs", "RUN_BATCHES.md");
const NO_SESSION: any = null;
const EXPECTED_ERROR_CODES: Record<string, number> = {
  "Invalid run state": 6_002,
  "Invalid session signer": 6_009,
  "Invalid action": 6_022,
  "Invalid batch length": 6_023,
  "Wrong batch index": 6_024,
  "Run is not finished": 6_026,
};

interface RunProofRecord {
  pass: boolean;
  recordedAt: string;
  stage: string;
  network: string;
  error?: string;
  baseRpc: string;
  erRpc: string;
  validator: string;
  erIdentity?: string;
  sdkVersions: { rust: string; typescript: string };
  stackVersions: { magicblock: string; surfpool: string; vrfOracle: string };
  programId?: string;
  deployer?: string;
  mint?: string;
  config?: string;
  cup?: string;
  course?: string;
  vault?: string;
  profile?: string;
  entry?: string;
  run?: string;
  expiredRun?: string;
  mainSessionSigner?: string;
  mainSessionToken?: string;
  wrongSessionSigner?: string;
  wrongSessionToken?: string;
  shortSessionSigner?: string;
  shortSessionToken?: string;
  shortSessionExpiry?: number;
  courseSeed?: string;
  seedSlot?: string;
  actionsSha256?: string;
  expectedScore?: number;
  expectedOrbs?: number;
  expectedCheckpoint?: string;
  baseOwnerAfter?: string;
  finalizedSlot?: string;
  commitmentSignature?: string;
  scheduledCommitSignature?: string;
  timings: Record<string, number>;
  signatures: Record<string, string>;
  checks: string[];
}

const record: RunProofRecord = {
  pass: false,
  recordedAt: new Date().toISOString(),
  stage: "prepare",
  network: NETWORK,
  baseRpc: BASE_RPC,
  erRpc: ER_RPC,
  validator: VALIDATOR.toBase58(),
  sdkVersions: { rust: "0.18.0", typescript: "0.18.0" },
  stackVersions: { magicblock: "1.1.1", surfpool: "1.7.0", vrfOracle: "0.4.1" },
  timings: {},
  signatures: {},
  checks: [],
};

function formatError(error: unknown) {
  if (error instanceof Error) return error.stack ?? error.message;
  return inspect(error, { depth: 10, colors: false });
}

function explorerTxLink(signature: string) {
  return HOSTED_DEVNET
    ? `[${signature}](https://explorer.solana.com/tx/${signature}?cluster=devnet)`
    : `\`${signature}\``;
}

function explorerAddressLink(address: string) {
  return HOSTED_DEVNET
    ? `[${address}](https://explorer.solana.com/address/${address}?cluster=devnet)`
    : `\`${address}\``;
}

function writeProofDoc() {
  const timingRows = Object.entries(record.timings)
    .map(([name, ms]) => `| ${name} | ${ms} ms |`)
    .join("\n");
  const signatureRows = Object.entries(record.signatures)
    .map(([name, signature]) => `| ${name} | ${explorerTxLink(signature)} |`)
    .join("\n");
  const accountRows = [
    ["program", record.programId],
    [HOSTED_DEVNET ? "funded devnet wallet" : "fresh deployer", record.deployer],
    ["custom SPL mint", record.mint],
    ["config", record.config],
    ["cup", record.cup],
    ["course", record.course],
    ["vault", record.vault],
    ["profile", record.profile],
    ["entry", record.entry],
    ["full run", record.run],
    ["expired-session run", record.expiredRun],
    ["main session signer", record.mainSessionSigner],
    ["main Gum session token", record.mainSessionToken],
    ["wrong session signer", record.wrongSessionSigner],
    ["wrong Gum session token", record.wrongSessionToken],
    ["short session signer", record.shortSessionSigner],
    ["short Gum session token", record.shortSessionToken],
  ]
    .filter((row): row is [string, string] => typeof row[1] === "string")
    .map(([name, address]) => `| ${name} | ${explorerAddressLink(address)} |`)
    .join("\n");
  const checks = record.checks.map((check) => `- ${check}`).join("\n");
  const failure = record.error
    ? `\n## Exact failure\n\nStage: \`${record.stage}\`\n\n\`\`\`text\n${record.error}\n\`\`\`\n\nNo wallet-signed or deprecated-SDK fallback was attempted.\n`
    : "";
  const stackDescription = HOSTED_DEVNET
    ? EXISTING_PROGRAM_ID
      ? `This is a real hosted MagicBlock devnet test using existing executable program ${EXISTING_PROGRAM_ID.toBase58()} and its IDL from ${DEVNET_WORKSPACE}/target/idl/skill_circuit.json. Deployment is skipped. Config, cup, Gum sessions, VRF, delegation, all batches, finalization, and commit-and-undelegate run against ${BASE_RPC} and ${ER_RPC}. The funded wallet contents are never printed.`
      : `This is a real hosted MagicBlock devnet test. The repo program ${REPO_PROGRAM_ID.toBase58()} is built by the verify script and deployed or upgraded with \`anchor deploy --provider.cluster devnet --provider.wallet ${WALLET_PATH}\`. Config, cup, Gum sessions, VRF, delegation, all batches, finalization, and commit-and-undelegate run against ${BASE_RPC} and ${ER_RPC}. The funded wallet contents are never printed.`
    : `This is a real local MagicBlock 1.1.1 Ephemeral Rollup test on a Surfpool 1.7.0 devnet fork. No ER, session, VRF, game engine, or commit behavior is mocked. The test copies the current program to a temporary workspace, changes only \`declare_id!\` and \`Anchor.toml\` for a fresh program keypair, builds, deploys, starts \`surfpool start --rpc-url ${SURFPOOL_REMOTE}\` (base 8899/8900), \`ephemeral-validator --remotes http://127.0.0.1:8899 --remotes ws://127.0.0.1:8900 -l 7799 --lifecycle ephemeral\` (ER 7799/7800), and the real local VRF oracle, creates a Gum V1 session, and delegates a Run.`;

  writeFileSync(
    DOC_PATH,
    `# T10 proof — session batches, finalize, commit and undelegate\n\n` +
      `Status: **${record.pass ? "PASS" : "FAIL"}**  \n` +
      `Recorded: ${record.recordedAt}  \n` +
      `Last stage: \`${record.stage}\`  \n` +
      `Network: \`${record.network}\`\n\n` +
      `## What ran\n\n` +
      `${stackDescription}\n\n` +
      `The full Run plays 60 strict ten-action batches. The action script is generated from the real VRF course seed to collect every orb without a collision, then replayed independently by the shared TypeScript engine. Finalization uses the pinned Ephemeral Rollups SDK 0.18 \`#[commit]\` accounts and \`MagicIntentBundleBuilder::commit_and_undelegate\` API. The test waits for the base commitment, verifies the program owner and finalized score/checkpoint, and rejects retries.\n\n` +
      `## Endpoints and pinned identities\n\n` +
      `| Item | Value |\n| --- | --- |\n| Base RPC | \`${record.baseRpc}\` |\n| Base WS | \`${BASE_WS}\` |
| ER RPC | \`${record.erRpc}\` |\n| ER WS | \`${ER_WS}\` |
| Configured validator | \`${record.validator}\` |\n| ER getIdentity | \`${record.erIdentity ?? "not observed"}\` |\n| Base runtime | \`${HOSTED_DEVNET ? "Solana devnet" : record.stackVersions.surfpool}\` |
| MagicBlock ER | \`${HOSTED_DEVNET ? "devnet-as.magicblock.app" : record.stackVersions.magicblock}\` |
| VRF | \`${HOSTED_DEVNET ? "hosted devnet oracle" : record.stackVersions.vrfOracle}\` |
| Rust SDK | \`${record.sdkVersions.rust}\` |\n| TypeScript SDK | \`${record.sdkVersions.typescript}\` |\n| Session program | \`${SESSION_PROGRAM_ID.toBase58()}\` |\n| Delegation program | \`${DELEGATION_PROGRAM_ID.toBase58()}\` |\n| Magic program | \`${MAGIC_PROGRAM_ID.toBase58()}\` |\n| Magic context | \`${MAGIC_CONTEXT_ID.toBase58()}\` |\n| Base VRF queue | \`${VRF_QUEUE.toBase58()}\` |\n\n` +
      `## Accounts and deterministic result\n\n` +
      `| Account | Address |\n| --- | --- |\n${accountRows}\n\n` +
      `Course seed: \`${record.courseSeed ?? "not observed"}\`  \n` +
      `Course seed slot: \`${record.seedSlot ?? "not observed"}\`  \n` +
      `Action bytes SHA-256: \`${record.actionsSha256 ?? "not observed"}\`  \n` +
      `Expected/replayed score: \`${record.expectedScore ?? "not observed"}\`  \n` +
      `Expected/replayed orbs: \`${record.expectedOrbs ?? "not observed"}\`  \n` +
      `Expected/replayed checkpoint: \`${record.expectedCheckpoint ?? "not observed"}\`  \n` +
      `Base owner after undelegation: \`${record.baseOwnerAfter ?? "not observed"}\`  \n` +
      `Finalized slot: \`${record.finalizedSlot ?? "not observed"}\`  \n` +
      `Commitment signature: ${record.commitmentSignature ? explorerTxLink(record.commitmentSignature) : "not observed"}  \n` +
      `Scheduled commit signature: ${record.scheduledCommitSignature ? explorerTxLink(record.scheduledCommitSignature) : "not observed"}\n\n` +
      `## Signatures\n\n` +
      `| Operation | Signature |\n| --- | --- |\n${signatureRows}\n\n` +
      `## Timings\n\n` +
      `| Operation | Wall time |\n| --- | --- |\n${timingRows}\n\n` +
      `## Assertions observed\n\n${checks || "No assertions completed."}${failure}`,
    "utf8",
  );
}

function timedSync<T>(name: string, operation: () => T): T {
  const started = Date.now();
  try {
    return operation();
  } finally {
    record.timings[name] = Date.now() - started;
  }
}

async function timed<T>(name: string, operation: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    return await operation();
  } finally {
    record.timings[name] = Date.now() - started;
  }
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

function extractRejectedSignature(error: unknown) {
  const text = formatError(error);
  const match =
    text.match(/Signature:\s*([1-9A-HJ-NP-Za-km-z]{32,})/) ??
    text.match(/"signature"\s*:\s*"([1-9A-HJ-NP-Za-km-z]{32,})"/) ??
    text.match(/Transaction signature ([1-9A-HJ-NP-Za-km-z]{32,})/);
  return match?.[1];
}

async function rpcIdentity(url: string) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getIdentity", params: [] }),
    signal: AbortSignal.timeout(5_000),
  });
  const payload = (await response.json()) as any;
  if (payload.error || !payload.result) {
    throw new Error(`getIdentity failed at ${url}: ${formatError(payload.error ?? payload)}`);
  }
  return (typeof payload.result === "string" ? payload.result : payload.result.identity) as string;
}

async function rpcClock(connection: Connection) {
  const info = await connection.getAccountInfo(SYSVAR_CLOCK_PUBKEY, "confirmed");
  if (!info) throw new Error("Clock sysvar account was not available");
  return {
    slot: Number(info.data.readBigUInt64LE(0)),
    unixTimestamp: Number(info.data.readBigInt64LE(32)),
  };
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
      "skill-circuit-t10",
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
  return { base, er, oracle, baseLog, erLog, oracleLog };
}

function prepareTemporaryProgram() {
  const temporaryRoot =
    process.env.SPIKE_TEMP_WORKSPACE ??
    (HOSTED_DEVNET
      ? EXISTING_PROGRAM_ID
        ? DEVNET_WORKSPACE
        : ROOT
      : "/tmp/opencode/skill-circuit-t10-workspace");
  mkdirSync(temporaryRoot, { recursive: true });
  let deployer: Keypair;
  let deployerPath: string;
  if (HOSTED_DEVNET) {
    deployerPath = WALLET_PATH;
    const secret = JSON.parse(readFileSync(deployerPath, "utf8")) as number[];
    deployer = Keypair.fromSecretKey(Uint8Array.from(secret));
  } else {
    deployer = Keypair.generate();
    deployerPath = join(temporaryRoot, "deployer.json");
    writeKeypair(deployerPath, deployer);
  }

  if (HOSTED_DEVNET && !EXISTING_PROGRAM_ID) {
    const programKeypairPath = join(ROOT, "target", "deploy", "skill_circuit-keypair.json");
    const programSecret = JSON.parse(readFileSync(programKeypairPath, "utf8")) as number[];
    const programKeypair = Keypair.fromSecretKey(Uint8Array.from(programSecret));
    if (!programKeypair.publicKey.equals(REPO_PROGRAM_ID)) {
      throw new Error(
        `Repo program keypair ${programKeypair.publicKey.toBase58()} does not match ${REPO_PROGRAM_ID.toBase58()}`,
      );
    }
    const idl = JSON.parse(
      readFileSync(join(ROOT, "target", "idl", "skill_circuit.json"), "utf8"),
    ) as anchor.Idl;
    if (idl.address !== REPO_PROGRAM_ID.toBase58()) {
      throw new Error(`Repo IDL address ${idl.address} does not match ${REPO_PROGRAM_ID.toBase58()}`);
    }
    return {
      temporaryRoot: ROOT,
      deployer,
      deployerPath,
      programId: REPO_PROGRAM_ID,
      programKeypairPath,
      binaryPath: join(ROOT, "target", "deploy", "skill_circuit.so"),
      idl,
      skipDeploy: false,
    };
  }

  if (HOSTED_DEVNET && EXISTING_PROGRAM_ID) {
    const idlPath =
      process.env.SPIKE_IDL_PATH ??
      join(temporaryRoot, "target", "idl", "skill_circuit.json");
    const idl = JSON.parse(readFileSync(idlPath, "utf8")) as anchor.Idl;
    if (idl.address !== EXISTING_PROGRAM_ID.toBase58()) {
      throw new Error(
        `IDL address ${idl.address} does not match SPIKE_PROGRAM_ID ${EXISTING_PROGRAM_ID.toBase58()}`,
      );
    }
    return {
      temporaryRoot,
      deployer,
      deployerPath,
      programId: EXISTING_PROGRAM_ID,
      programKeypairPath: join(temporaryRoot, "program-keypair.json"),
      binaryPath: join(temporaryRoot, "target", "deploy", "skill_circuit.so"),
      idl,
      skipDeploy: true,
    };
  }

  const programKeypair = Keypair.generate();
  const programId = programKeypair.publicKey;
  const programKeypairPath = join(temporaryRoot, "program-keypair.json");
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

  timedSync("temporary_program_build", () => runCli("anchor", ["build"], temporaryRoot));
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
    skipDeploy: false,
  };
}

function derivePda(seeds: Array<Buffer | Uint8Array>, programId: PublicKey) {
  return PublicKey.findProgramAddressSync(seeds, programId);
}

async function airdrop(deployerPath: string, address: PublicKey) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const output = timedSync("airdrop", () =>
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
        ]),
      );
      record.signatures.airdrop = extractSignature(output);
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
        // Simulation failures have no landed signature, so some RPCs cannot
        // retrieve logs. Preserve the original RPC error and its program code.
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
  name: string,
) {
  const latest = await connection.getLatestBlockhash("confirmed");
  transaction.feePayer = feePayer;
  transaction.recentBlockhash = latest.blockhash;
  transaction.sign(...signers);
  return timed(name, async () => {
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
  });
}

async function expectRejected(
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
    const code = EXPECTED_ERROR_CODES[expectedMessage];
    expect(code, `missing error-code fixture for ${expectedMessage}`).toBeDefined();
    expect(
      text.includes(expectedMessage) || text.includes(`0x${code!.toString(16)}`),
      `${name} did not reject with ${expectedMessage} (${code}):\n${text}`,
    ).toBe(true);
  }
  const signature = extractRejectedSignature(failure);
  if (signature) record.signatures[`${name}_rejected`] = signature;
  record.checks.push(
    `${name} rejected${expectedMessage ? ` with ${expectedMessage}` : ""}.`,
  );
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
  name: string;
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
  const signature = await timed(params.name, () =>
    sendInstructions(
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
    ),
  );
  record.signatures[params.name] = signature;
  const info = await params.connection.getAccountInfo(sessionToken, "confirmed");
  expect(info).not.toBeNull();
  expect(info!.owner.equals(SESSION_PROGRAM_ID)).toBe(true);
  expect(info!.data.subarray(8, 40).equals(params.authority.publicKey.toBuffer())).toBe(true);
  expect(info!.data.subarray(40, 72).equals(params.targetProgram.toBuffer())).toBe(true);
  expect(info!.data.subarray(72, 104).equals(sessionSigner.publicKey.toBuffer())).toBe(true);
  expect(Number(info!.data.readBigInt64LE(104))).toBe(params.validUntil);
  return { sessionSigner, sessionToken, validUntil: params.validUntil };
}

async function startAndDelegateRun(params: {
  program: anchor.Program;
  connection: Connection;
  wallet: Keypair;
  config: PublicKey;
  cup: PublicKey;
  player: PublicKey;
  profile: PublicKey;
  course: PublicKey;
  entry: PublicKey;
  run: PublicKey;
  attempt: number;
  sessionSigner: Keypair;
  sessionToken: PublicKey;
  name: string;
}) {
  const startSignature = await timed(`${params.name}_start_run`, () =>
    params.program.methods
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
      .signers([params.sessionSigner])
      .rpc(),
  );
  record.signatures[`${params.name}_start_run`] = startSignature;

  const transaction = await params.program.methods
    .delegateRun(params.attempt)
    .accounts({
      payer: params.sessionSigner.publicKey,
      config: params.config,
      cup: params.cup,
      player: params.player,
      run: params.run,
      sessionToken: params.sessionToken,
    })
    .transaction();
  const signature = await sendBuiltTransaction(
    params.connection,
    transaction,
    params.sessionSigner.publicKey,
    [params.sessionSigner],
    `${params.name}_delegate_run`,
  );
  record.signatures[`${params.name}_delegate_run`] = signature;
  const info = await params.connection.getAccountInfo(params.run, "confirmed");
  expect(info?.owner.equals(DELEGATION_PROGRAM_ID)).toBe(true);
  return signature;
}

async function fetchRun(program: anchor.Program, run: PublicKey): Promise<any> {
  return (program.account as any).run.fetch(run);
}

async function waitForDelegatedRun(program: anchor.Program, run: PublicKey) {
  const started = Date.now();
  let lastError: unknown;
  for (let attempt = 0; attempt < (HOSTED_DEVNET ? 240 : 120); attempt += 1) {
    try {
      const account = await fetchRun(program, run);
      if (account.state.delegated !== undefined) {
        record.timings.er_visibility = Date.now() - started;
        return account;
      }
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
  expect(Number(account.lane)).toBe(expected.lane);
  expect(Number(account.shields)).toBe(expected.shields);
  expect(Number(account.score)).toBe(expected.score);
  expect(Number(account.orbs)).toBe(expected.orbs);
  expect(Number(account.collisions)).toBe(expected.collisions);
  expect(Number(account.invulnerableUntil)).toBe(expected.invulnerableUntil);
  expect(Buffer.from(account.checkpoint).toString("hex")).toBe(checkpointHex(expected));
}

function chunk(actions: readonly number[], size = TICKS_PER_BATCH): number[][] {
  const output: number[][] = [];
  for (let index = 0; index < actions.length; index += size) {
    output.push(Array.from(actions.slice(index, index + size)));
  }
  return output;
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

async function assertSingleSessionSigner(
  connection: Connection,
  signature: string,
  signer: PublicKey,
  name: string,
) {
  let info: any;
  for (let attempt = 0; attempt < (HOSTED_DEVNET ? 120 : 30); attempt += 1) {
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
  record.checks.push(`${name} had the Gum session signer as its only signer and fee payer.`);
}

async function commitmentSignatureWithRetry(
  connection: Connection,
  finalizeSignature: string,
) {
  const started = Date.now();
  let finalizeTransaction: any;
  for (let attempt = 0; attempt < (HOSTED_DEVNET ? 120 : 60); attempt += 1) {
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
    record.scheduledCommitSignature = scheduledSignature;
    record.signatures.scheduled_commit = scheduledSignature;
    const scheduledAttempts = HOSTED_DEVNET ? 480 : 160;
    const scheduledTimeoutSeconds = scheduledAttempts / 4;
    for (let attempt = 0; attempt < scheduledAttempts; attempt += 1) {
      const status = await connection.getSignatureStatus(scheduledSignature);
      if (status?.value) {
        record.timings.scheduled_commit_observation = Date.now() - started;
        if (status.value.err) {
          const failed = await connection.getTransaction(scheduledSignature, {
            commitment: "confirmed",
            maxSupportedTransactionVersion: 1,
          });
          throw new Error(
            `Scheduled commit ${scheduledSignature} failed: ${formatError(status.value.err)}\n` +
              (failed?.meta?.logMessages ?? []).join("\n"),
          );
        }
        break;
      }
      await sleep(250);
    }
    if (!(await connection.getSignatureStatus(scheduledSignature))?.value) {
      throw new Error(`Scheduled commit ${scheduledSignature} was not confirmed within ${scheduledTimeoutSeconds} seconds`);
    }
  }

  const signature = await GetCommitmentSignature(finalizeSignature, connection);
  record.timings.commitment_observation = Date.now() - started;
  return signature;
}

async function waitForBaseCommitment(connection: Connection, signature: string) {
  const started = Date.now();
  const attempts = HOSTED_DEVNET ? 480 : 160;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const status = await connection.getSignatureStatus(signature);
    if (status?.value) {
      record.timings.base_commitment_confirmation = Date.now() - started;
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
      return connection.getTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 1,
      });
    }
    await sleep(250);
  }
  throw new Error(`Base commitment ${signature} was not confirmed within ${attempts / 4} seconds`);
}

describe("T10 real ER scripted run", () => {
  beforeAll(async () => {
    let localStack: Awaited<ReturnType<typeof startLocalStack>> | undefined;
    try {
      record.stage = "temporary_program_deploy";
      const temporary = prepareTemporaryProgram();
      if (temporary.skipDeploy) record.stage = "existing_devnet_program";
      record.programId = temporary.programId.toBase58();
      record.deployer = temporary.deployer.publicKey.toBase58();
      if (HOSTED_DEVNET) {
        const health = await fetch(BASE_RPC, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth", params: [] }),
        });
        expect((await health.json()).result).toBe("ok");
      } else {
        localStack = await timed("local_stack_start", () =>
          startLocalStack(temporary.temporaryRoot, temporary.deployerPath),
        );
      }
      const baseConnection = new Connection(BASE_RPC, {
        commitment: "confirmed",
        wsEndpoint: BASE_WS,
      });
      const startingBalance = await baseConnection.getBalance(temporary.deployer.publicKey);
      record.checks.push(
        `Starting ${record.network} balance for ${record.deployer}: ${startingBalance / 1_000_000_000} SOL.`,
      );
      if (!HOSTED_DEVNET && startingBalance < 10_000_000_000) {
        await airdrop(temporary.deployerPath, temporary.deployer.publicKey);
      }

      if (temporary.skipDeploy) {
        const programInfo = await baseConnection.getAccountInfo(
          temporary.programId,
          "confirmed",
        );
        expect(programInfo).not.toBeNull();
        expect(programInfo!.executable).toBe(true);
        record.checks.push(
          `Using existing executable devnet program ${record.programId}; deployment skipped.`,
        );
      } else {
        const deployOutput = timedSync("program_deploy", () =>
          HOSTED_DEVNET
            ? runCli(
                "anchor",
                [
                  "deploy",
                  "--provider.cluster",
                  "devnet",
                  "--provider.wallet",
                  temporary.deployerPath,
                ],
                temporary.temporaryRoot,
              )
            : runCli("solana", [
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
              ]),
        );
        record.signatures.program_deploy = extractSignature(deployOutput);
      }

      const wallet = new anchor.Wallet(temporary.deployer);
      const provider = new anchor.AnchorProvider(baseConnection, wallet, {
        commitment: "confirmed",
      });
      const program = new anchor.Program(temporary.idl, provider);

      if (!HOSTED_DEVNET) {
        record.stage = "purge_expired_vrf_queue";
        let queueInfo = await baseConnection.getAccountInfo(VRF_QUEUE, "confirmed");
        expect(queueInfo).not.toBeNull();
        if (queueInfo!.data.readUInt32LE(8) > 0) {
          try {
            record.signatures.purge_expired_vrf_queue = await timed(
              "purge_expired_vrf_queue",
              () => purgeExpiredVrfQueue(baseConnection, temporary.deployer),
            );
          } catch (error) {
            record.checks.push(
              `Surfpool inherited active devnet VRF requests; expired-only purge was rejected: ${formatError(error)}`,
            );
          }
        }
        queueInfo = await baseConnection.getAccountInfo(VRF_QUEUE, "confirmed");
        record.checks.push(
          `Surfpool VRF queue length after optional expired-request purge: ${queueInfo!.data.readUInt32LE(8)}.`,
        );
      }

      const [config] = derivePda([Buffer.from("config")], temporary.programId);
      record.config = config.toBase58();
      let mintPubkey: PublicKey;
      const existingConfigInfo = await baseConnection.getAccountInfo(config, "confirmed");
      if (HOSTED_DEVNET && existingConfigInfo) {
        const existingConfig = await (program.account as any).config.fetch(config);
        expect(existingConfig.authority.equals(temporary.deployer.publicKey)).toBe(true);
        expect(existingConfig.vrfQueue.equals(VRF_QUEUE)).toBe(true);
        expect(existingConfig.erValidator.equals(VALIDATOR)).toBe(true);
        mintPubkey = existingConfig.usdcMint;
        record.mint = mintPubkey.toBase58();
        record.checks.push(
          `Reusing existing devnet Config ${record.config} and mint ${record.mint}.`,
        );
      } else {
        record.stage = "custom_mint";
        const mint = Keypair.generate();
        mintPubkey = mint.publicKey;
        record.mint = mintPubkey.toBase58();
        record.signatures.create_mint = await timed("create_mint", () =>
          createMint(baseConnection, temporary.deployer, mint),
        );
        record.signatures.initialize_config = await timed("initialize_config", () =>
          program.methods
            .initializeConfig(mintPubkey, VRF_QUEUE, VALIDATOR)
            .accounts({
              authority: temporary.deployer.publicKey,
              config,
              systemProgram: SystemProgram.programId,
            })
            .rpc(),
        );
      }

      const sponsorTokenAccount = await createTokenAccount(
        baseConnection,
        temporary.deployer,
        mintPubkey,
        temporary.deployer.publicKey,
      );
      record.signatures.mint_prize = await timed("mint_prize", () =>
        mintTo(
          baseConnection,
          temporary.deployer,
          mintPubkey,
          sponsorTokenAccount,
          PRIZE,
        ),
      );

      const now = Math.floor(Date.now() / 1000);
      const startsAt = now - 30;
      const endsAt = now + 900;
      const cupNonce = HOSTED_DEVNET ? BigInt(Date.now()) : 0n;
      const cupNonceBytes = Buffer.alloc(8);
      cupNonceBytes.writeBigUInt64LE(cupNonce);
      const [cup] = derivePda(
        [
          Buffer.from("cup"),
          temporary.deployer.publicKey.toBuffer(),
          cupNonceBytes,
        ],
        temporary.programId,
      );
      const [course] = derivePda([Buffer.from("course"), cup.toBuffer()], temporary.programId);
      const [vault] = derivePda(
        [Buffer.from("vault"), cup.toBuffer()],
        temporary.programId,
      );
      record.cup = cup.toBase58();
      record.course = course.toBase58();
      record.vault = vault.toBase58();
      record.signatures.create_cup = await timed("create_cup", () =>
        program.methods
          .createCup(
            new anchor.BN(cupNonce.toString()),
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
            usdcMint: mintPubkey,
            cup,
            course,
            leaderboard: derivePda(
              [Buffer.from("leaderboard"), cup.toBuffer()],
              temporary.programId,
            )[0],
            vault,
            tokenProgram: TOKEN_PROGRAM_ID,
            systemProgram: SystemProgram.programId,
          })
          .rpc(),
      );

      record.stage = "real_base_vrf";
      record.signatures.request_course_seed = await timed("request_course_seed", () =>
        program.methods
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
      const vrfWaitStarted = Date.now();
      const vrfWaitAttempts = HOSTED_DEVNET ? 360 : 90;
      for (let attempt = 0; attempt < vrfWaitAttempts; attempt += 1) {
        seededCourse = await (program.account as any).course.fetch(course);
        if (seededCourse.state.seeded !== undefined) break;
        await sleep(1_000);
      }
      record.timings.vrf_wait = Date.now() - vrfWaitStarted;
      if (seededCourse?.state.seeded === undefined) {
        const requestTransaction = await baseConnection.getTransaction(
          record.signatures.request_course_seed,
          { commitment: "confirmed", maxSupportedTransactionVersion: 1 },
        );
        throw new Error(
          `Real base VRF did not seed course ${course.toBase58()} within ${vrfWaitAttempts} seconds; ` +
            `request ${record.signatures.request_course_seed}\n` +
            (requestTransaction?.meta?.logMessages ?? ["No request transaction logs available"]).join("\n"),
        );
      }
      record.courseSeed = seededCourse.seed.toString();
      record.seedSlot = seededCourse.seedSlot.toString();
      const courseSignatures = await baseConnection.getSignaturesForAddress(course, {
        limit: 20,
      });
      const callbackSignature = courseSignatures.find(
        (entry) => entry.signature !== record.signatures.request_course_seed,
      )?.signature;
      if (callbackSignature) record.signatures.vrf_callback = callbackSignature;

      record.signatures.fund_cup = await timed("fund_cup", () =>
        program.methods
          .fundCup()
          .accounts({
            sponsor: temporary.deployer.publicKey,
            config,
            usdcMint: mintPubkey,
            cup,
            sponsorTokenAccount,
            vault,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .rpc(),
      );
      record.signatures.open_cup = await timed("open_cup", () =>
        program.methods
          .openCup()
          .accounts({
            sponsor: temporary.deployer.publicKey,
            cup,
            course,
          })
          .rpc(),
      );

      record.stage = "profile_and_sessions";
      const [profile] = derivePda(
        [Buffer.from("profile"), temporary.deployer.publicKey.toBuffer()],
        temporary.programId,
      );
      record.profile = profile.toBase58();
      const existingProfileInfo = await baseConnection.getAccountInfo(profile, "confirmed");
      if (HOSTED_DEVNET && existingProfileInfo) {
        const existingProfile = await (program.account as any).playerProfile.fetch(profile);
        expect(existingProfile.wallet.equals(temporary.deployer.publicKey)).toBe(true);
        record.checks.push(`Reusing existing devnet Profile ${record.profile}.`);
      } else {
        record.signatures.create_profile = await timed("create_profile", () =>
          program.methods
            .createProfile()
            .accounts({
              wallet: temporary.deployer.publicKey,
              profile,
              systemProgram: SystemProgram.programId,
            })
            .rpc(),
        );
      }

      const mainSession = await createGumSession({
        connection: baseConnection,
        authority: temporary.deployer,
        targetProgram: temporary.programId,
        validUntil: Math.floor(Date.now() / 1000) + 3_600,
        name: "create_main_gum_session",
      });
      record.mainSessionSigner = mainSession.sessionSigner.publicKey.toBase58();
      record.mainSessionToken = mainSession.sessionToken.toBase58();
      const wrongSession = await createGumSession({
        connection: baseConnection,
        authority: temporary.deployer,
        targetProgram: temporary.programId,
        validUntil: Math.floor(Date.now() / 1000) + 3_600,
        name: "create_wrong_gum_session",
      });
      record.wrongSessionSigner = wrongSession.sessionSigner.publicKey.toBase58();
      record.wrongSessionToken = wrongSession.sessionToken.toBase58();

      const [entry] = derivePda(
        [
          Buffer.from("entry"),
          cup.toBuffer(),
          temporary.deployer.publicKey.toBuffer(),
        ],
        temporary.programId,
      );
      const [run] = derivePda(
        [
          Buffer.from("run"),
          cup.toBuffer(),
          temporary.deployer.publicKey.toBuffer(),
          Buffer.from([1]),
        ],
        temporary.programId,
      );
      record.entry = entry.toBase58();
      record.run = run.toBase58();
      record.stage = "start_and_delegate_full_run";
      await startAndDelegateRun({
        program,
        connection: baseConnection,
        wallet: temporary.deployer,
        config,
        cup,
        player: temporary.deployer.publicKey,
        profile,
        course,
        entry,
        run,
        attempt: 1,
        sessionSigner: mainSession.sessionSigner,
        sessionToken: mainSession.sessionToken,
        name: "full_run",
      });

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
      record.erIdentity = await rpcIdentity(ER_RPC);
      expect(record.erIdentity).toBe(record.validator);
      await waitForDelegatedRun(erProgram, run);

      if (!record.courseSeed) throw new Error("Seeded course did not expose its seed");
      const seed = BigInt(record.courseSeed);
      const actions = planOrbRun(seed);
      const batches = chunk(actions);
      expect(batches).toHaveLength(60);
      let replay = createGameState(seed);
      for (const [batchIndex, batch] of batches.entries()) {
        replay = advanceBatch(replay, seed, batchIndex, batch);
      }
      expect(replay.finished).toBe(true);
      expect(replay.tick).toBe(600);
      expect(replay.shields).toBe(3);
      expect(replay.collisions).toBe(0);
      expect(replay.score).toBe(3_100);
      expect(replay.orbs).toBe(100);
      record.actionsSha256 = createHash("sha256").update(Buffer.from(actions)).digest("hex");
      record.expectedScore = replay.score;
      record.expectedOrbs = replay.orbs;
      record.expectedCheckpoint = checkpointHex(replay);

      record.stage = "negative_batches_and_wallet_authority";
      const firstTransaction = await erProgram.methods
        .submitBatch(0, Buffer.from(batches[0]))
        .accounts({
          payer: mainSession.sessionSigner.publicKey,
          run,
          sessionToken: mainSession.sessionToken,
        })
        .transaction();
      record.signatures.batch_00 = await sendBuiltTransaction(
        erConnection,
        firstTransaction,
        mainSession.sessionSigner.publicKey,
        [mainSession.sessionSigner],
        "batch_00",
      );
      await assertSingleSessionSigner(
        erConnection,
        record.signatures.batch_00,
        mainSession.sessionSigner.publicKey,
        "batch_00",
      );
      replay = createGameState(seed);
      replay = advanceBatch(replay, seed, 0, batches[0]);
      assertRunMatches(await fetchRun(erProgram, run), replay, 1);

      await expectRejected("duplicate_batch", "Wrong batch index", async () => {
        const transaction = await erProgram.methods
          .submitBatch(0, Buffer.from(batches[0]))
          .accounts({
            payer: mainSession.sessionSigner.publicKey,
            run,
            sessionToken: mainSession.sessionToken,
          })
          .transaction();
        return sendBuiltTransaction(
          erConnection,
          transaction,
          mainSession.sessionSigner.publicKey,
          [mainSession.sessionSigner],
          "duplicate_batch_rejected",
        );
      });
      await expectRejected("out_of_order_batch", "Wrong batch index", async () => {
        const transaction = await erProgram.methods
          .submitBatch(2, Buffer.from(batches[2]))
          .accounts({
            payer: mainSession.sessionSigner.publicKey,
            run,
            sessionToken: mainSession.sessionToken,
          })
          .transaction();
        return sendBuiltTransaction(
          erConnection,
          transaction,
          mainSession.sessionSigner.publicKey,
          [mainSession.sessionSigner],
          "out_of_order_batch_rejected",
        );
      });
      await expectRejected("invalid_action", "Invalid action", async () => {
        const transaction = await erProgram.methods
          .submitBatch(1, Buffer.from([0, 3, 1]))
          .accounts({
            payer: mainSession.sessionSigner.publicKey,
            run,
            sessionToken: mainSession.sessionToken,
          })
          .transaction();
        return sendBuiltTransaction(
          erConnection,
          transaction,
          mainSession.sessionSigner.publicKey,
          [mainSession.sessionSigner],
          "invalid_action_rejected",
        );
      });
      await expectRejected("empty_batch", "Invalid batch length", async () => {
        const transaction = await erProgram.methods
          .submitBatch(1, Buffer.alloc(0))
          .accounts({
            payer: mainSession.sessionSigner.publicKey,
            run,
            sessionToken: mainSession.sessionToken,
          })
          .transaction();
        return sendBuiltTransaction(
          erConnection,
          transaction,
          mainSession.sessionSigner.publicKey,
          [mainSession.sessionSigner],
          "empty_batch_rejected",
        );
      });
      await expectRejected("oversized_batch", "Invalid batch length", async () => {
        const transaction = await erProgram.methods
          .submitBatch(1, Buffer.alloc(11))
          .accounts({
            payer: mainSession.sessionSigner.publicKey,
            run,
            sessionToken: mainSession.sessionToken,
          })
          .transaction();
        return sendBuiltTransaction(
          erConnection,
          transaction,
          mainSession.sessionSigner.publicKey,
          [mainSession.sessionSigner],
          "oversized_batch_rejected",
        );
      });
      await expectRejected("wrong_session", "Invalid session signer", async () => {
        const transaction = await erProgram.methods
          .submitBatch(1, Buffer.from(batches[1]))
          .accounts({
            payer: wrongSession.sessionSigner.publicKey,
            run,
            sessionToken: wrongSession.sessionToken,
          })
          .transaction();
        return sendBuiltTransaction(
          erConnection,
          transaction,
          wrongSession.sessionSigner.publicKey,
          [wrongSession.sessionSigner],
          "wrong_session_rejected",
        );
      });
      await expectRejected("premature_finalize", "Run is not finished", async () => {
        const transaction = await erProgram.methods
          .finalizeRun()
          .accounts({
            payer: mainSession.sessionSigner.publicKey,
            run,
            sessionToken: mainSession.sessionToken,
            magicProgram: MAGIC_PROGRAM_ID,
            magicContext: MAGIC_CONTEXT_ID,
          })
          .transaction();
        return sendBuiltTransaction(
          erConnection,
          transaction,
          mainSession.sessionSigner.publicKey,
          [mainSession.sessionSigner],
          "premature_finalize_rejected",
        );
      });
      assertRunMatches(await fetchRun(erProgram, run), replay, 1);

      const walletTransaction = await erProgram.methods
        .submitBatch(1, Buffer.from(batches[1]))
        .accounts({ payer: temporary.deployer.publicKey, run, sessionToken: NO_SESSION })
        .transaction();
      record.signatures.batch_01_wallet = await sendBuiltTransaction(
        erConnection,
        walletTransaction,
        temporary.deployer.publicKey,
        [temporary.deployer],
        "batch_01_wallet",
      );
      replay = advanceBatch(replay, seed, 1, batches[1]);
      assertRunMatches(await fetchRun(erProgram, run), replay, 2);
      record.checks.push("The base owner wallet was accepted without a session token.");

      record.stage = "expired_session";
      const shortSession = await createGumSession({
        connection: baseConnection,
        authority: temporary.deployer,
        targetProgram: temporary.programId,
        validUntil: Math.floor(Date.now() / 1000) + 30,
        name: "create_short_gum_session",
      });
      record.shortSessionSigner = shortSession.sessionSigner.publicKey.toBase58();
      record.shortSessionToken = shortSession.sessionToken.toBase58();
      record.shortSessionExpiry = shortSession.validUntil;
      const [expiredRun] = derivePda(
        [
          Buffer.from("run"),
          cup.toBuffer(),
          temporary.deployer.publicKey.toBuffer(),
          Buffer.from([2]),
        ],
        temporary.programId,
      );
      record.expiredRun = expiredRun.toBase58();
      await startAndDelegateRun({
        program,
        connection: baseConnection,
        wallet: temporary.deployer,
        config,
        cup,
        player: temporary.deployer.publicKey,
        profile,
        course,
        entry,
        run: expiredRun,
        attempt: 2,
        sessionSigner: shortSession.sessionSigner,
        sessionToken: shortSession.sessionToken,
        name: "expired_run",
      });
      await waitForDelegatedRun(erProgram, expiredRun);
      const expiryWaitStarted = Date.now();
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const clock = await rpcClock(baseConnection);
        if (clock.unixTimestamp >= shortSession.validUntil) break;
        await sleep(500);
      }
      record.timings.expired_session_wait = Date.now() - expiryWaitStarted;
      expect((await rpcClock(baseConnection)).unixTimestamp).toBeGreaterThanOrEqual(
        shortSession.validUntil,
      );
      await expectRejected("expired_session", "Invalid session signer", async () => {
        const transaction = await erProgram.methods
          .submitBatch(0, Buffer.from([0]))
          .accounts({
            payer: shortSession.sessionSigner.publicKey,
            run: expiredRun,
            sessionToken: shortSession.sessionToken,
          })
          .transaction();
        return sendBuiltTransaction(
          erConnection,
          transaction,
          shortSession.sessionSigner.publicKey,
          [shortSession.sessionSigner],
          "expired_session_rejected",
        );
      });
      const expiredWalletTransaction = await erProgram.methods
        .submitBatch(0, Buffer.from([0]))
        .accounts({ payer: temporary.deployer.publicKey, run: expiredRun, sessionToken: NO_SESSION })
        .transaction();
      record.signatures.expired_run_wallet_batch = await sendBuiltTransaction(
        erConnection,
        expiredWalletTransaction,
        temporary.deployer.publicKey,
        [temporary.deployer],
        "expired_run_wallet_batch",
      );
      record.checks.push(
        "An expired Gum session was rejected while the same delegated Run remained wallet-playable.",
      );

      record.stage = "full_scripted_run";
      const batchTimings: number[] = [];
      for (let batchIndex = 2; batchIndex < batches.length; batchIndex += 1) {
        const transaction = await erProgram.methods
          .submitBatch(batchIndex, Buffer.from(batches[batchIndex]))
          .accounts({
            payer: mainSession.sessionSigner.publicKey,
            run,
            sessionToken: mainSession.sessionToken,
          })
          .transaction();
        const name = `batch_${String(batchIndex).padStart(2, "0")}`;
        const started = Date.now();
        record.signatures[name] = await sendBuiltTransaction(
          erConnection,
          transaction,
          mainSession.sessionSigner.publicKey,
          [mainSession.sessionSigner],
          name,
        );
        batchTimings.push(Date.now() - started);
        replay = advanceBatch(replay, seed, batchIndex, batches[batchIndex]);
        assertRunMatches(await fetchRun(erProgram, run), replay, batchIndex + 1);
      }
      record.timings.all_batches_total = batchTimings.reduce((sum, ms) => sum + ms, 0);
      record.timings.all_batches_min = Math.min(...batchTimings);
      record.timings.all_batches_max = Math.max(...batchTimings);
      record.timings.all_batches_mean = Math.round(
        batchTimings.reduce((sum, ms) => sum + ms, 0) / batchTimings.length,
      );
      const finalErRun = await fetchRun(erProgram, run);
      expect(finalErRun.state.delegated).toBeDefined();
      assertRunMatches(finalErRun, replay, 60);
      record.checks.push(
        `All 60 strict batches matched TypeScript replay: score ${replay.score}, tick ${replay.tick}, shields ${replay.shields}, orbs ${replay.orbs}, checkpoint ${checkpointHex(replay)}.`,
      );

      record.stage = "finalize_commit_and_undelegate";
      const finalizeTransaction = await erProgram.methods
        .finalizeRun()
        .accounts({
          payer: mainSession.sessionSigner.publicKey,
          run,
          sessionToken: mainSession.sessionToken,
          magicProgram: MAGIC_PROGRAM_ID,
          magicContext: MAGIC_CONTEXT_ID,
        })
        .transaction();
      record.signatures.finalize_run = await sendBuiltTransaction(
        erConnection,
        finalizeTransaction,
        mainSession.sessionSigner.publicKey,
        [mainSession.sessionSigner],
        "finalize_run",
      );
      await assertSingleSessionSigner(
        erConnection,
        record.signatures.finalize_run,
        mainSession.sessionSigner.publicKey,
        "finalize_run",
      );
      record.commitmentSignature = await commitmentSignatureWithRetry(
        erConnection,
        record.signatures.finalize_run,
      );
      record.signatures.commitment = record.commitmentSignature;
      await waitForBaseCommitment(baseConnection, record.commitmentSignature);

      const restoreStarted = Date.now();
      let baseRun: any;
      const restoreAttempts = HOSTED_DEVNET ? 480 : 160;
      for (let attempt = 0; attempt < restoreAttempts; attempt += 1) {
        const info = await baseConnection.getAccountInfo(run, "confirmed");
        if (info?.owner.equals(temporary.programId)) {
          baseRun = await fetchRun(program, run);
          if (baseRun.state.finalized !== undefined) break;
        }
        await sleep(250);
      }
      record.timings.base_owner_restore = Date.now() - restoreStarted;
      expect(baseRun).toBeDefined();
      const restoredInfo = await baseConnection.getAccountInfo(run, "confirmed");
      expect(restoredInfo?.owner.equals(temporary.programId)).toBe(true);
      record.baseOwnerAfter = restoredInfo?.owner.toBase58();
      expect(baseRun.state.finalized).toBeDefined();
      assertRunMatches(baseRun, replay, 60);
      record.finalizedSlot = baseRun.finalizedSlot.toString();
      expect(Number(baseRun.finalizedSlot)).toBeGreaterThan(0);
      const delegation = await getDelegationRecord(baseConnection, run);
      expect(delegation.status).toBe(DelegationStatus.Undelegated);
      record.checks.push(
        `SDK 0.18 commit-and-undelegate restored base owner ${record.baseOwnerAfter}; finalized slot ${record.finalizedSlot}; score/checkpoint matched replay.`,
      );

      record.stage = "exactly_once_retries";
      await expectRejected("post_final_batch", "Invalid run state", async () => {
        const transaction = await program.methods
          .submitBatch(60, Buffer.from([0]))
          .accounts({ payer: temporary.deployer.publicKey, run, sessionToken: NO_SESSION })
          .transaction();
        return sendBuiltTransaction(
          baseConnection,
          transaction,
          temporary.deployer.publicKey,
          [temporary.deployer],
          "post_final_batch_rejected",
        );
      });
      await expectRejected("double_finalize", undefined, async () => {
        const transaction = await program.methods
          .finalizeRun()
          .accounts({
            payer: temporary.deployer.publicKey,
            run,
            sessionToken: NO_SESSION,
            magicProgram: MAGIC_PROGRAM_ID,
            magicContext: MAGIC_CONTEXT_ID,
          })
          .transaction();
        return sendBuiltTransaction(
          baseConnection,
          transaction,
          temporary.deployer.publicKey,
          [temporary.deployer],
          "double_finalize_rejected",
        );
      });
      await expectRejected("double_undelegate", undefined, async () => {
        const transaction = await sendInstructions(
          baseConnection,
          temporary.deployer.publicKey,
          [createCommitAndUndelegateInstruction(temporary.deployer.publicKey, [run])],
          [temporary.deployer],
        );
        record.signatures.double_undelegate_rejected = transaction;
        return transaction;
      });
      const afterRetries = await fetchRun(program, run);
      expect(afterRetries.state.finalized).toBeDefined();
      assertRunMatches(afterRetries, replay, 60);
      expect((await baseConnection.getAccountInfo(run, "confirmed"))?.owner.equals(
        temporary.programId,
      )).toBe(true);
      expect((await getDelegationRecord(baseConnection, run)).status).toBe(
        DelegationStatus.Undelegated,
      );
      record.checks.push(
        "Post-final batch, double finalize, and a second direct SDK commit-and-undelegate all failed; base state and ownership stayed finalized and unchanged.",
      );

      record.stage = "complete";
      record.pass = true;
      writeProofDoc();
    } catch (error) {
      record.pass = false;
      record.error = formatError(error);
      writeProofDoc();
      throw error;
    } finally {
      if (localStack) {
        stopProcess(localStack.oracle);
        stopProcess(localStack.er);
        stopProcess(localStack.base);
      }
    }
  }, 900_000);

  it("records a passing full scripted run", () => {
    expect(record.pass).toBe(true);
    expect(record.signatures.batch_00).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,}$/);
    expect(record.signatures.batch_59).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,}$/);
    expect(record.signatures.finalize_run).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,}$/);
    expect(record.commitmentSignature).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,}$/);
    expect(record.expectedScore).toBe(3_100);
    expect(record.baseOwnerAfter).toBe(record.programId);
    expect(record.checks.length).toBeGreaterThanOrEqual(12);
  });
});
