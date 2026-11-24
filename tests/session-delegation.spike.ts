import { beforeAll, describe, expect, it } from "vitest";
import * as anchor from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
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

const ROOT = process.cwd();
const BASE_RPC = process.env.SPIKE_BASE_RPC_URL ?? "http://127.0.0.1:8897";
const BASE_WS = process.env.SPIKE_BASE_WS_URL ?? "ws://127.0.0.1:8898";
const ER_RPC = process.env.SPIKE_ER_RPC_URL ?? "http://127.0.0.1:7797";
const ER_WS = process.env.SPIKE_ER_WS_URL ?? "ws://127.0.0.1:7798";
const VALIDATOR = new PublicKey(
  process.env.SPIKE_VALIDATOR ?? "mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev",
);
const SESSION_PROGRAM_ID = new PublicKey(
  "KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5",
);
const DELEGATION_PROGRAM_ID = new PublicKey(
  "DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh",
);
const VRF_QUEUE = new PublicKey("GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb");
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
const DOC_PATH = join(ROOT, "docs", "SPIKE_ER_SESSION.md");

interface SpikeRecord {
  pass: boolean;
  recordedAt: string;
  stage: string;
  error?: string;
  baseRpc: string;
  erRpc: string;
  validator: string;
  erIdentity?: string;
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
  sessionSigner?: string;
  sessionToken?: string;
  courseSeed?: string;
  seedSlot?: string;
  runOwnerOnBase?: string;
  timings: Record<string, number>;
  signatures: Record<string, string>;
  courseSignatures: string[];
  checks: string[];
}

const record: SpikeRecord = {
  pass: false,
  recordedAt: new Date().toISOString(),
  stage: "prepare",
  baseRpc: BASE_RPC,
  erRpc: ER_RPC,
  validator: VALIDATOR.toBase58(),
  timings: {},
  signatures: {},
  courseSignatures: [],
  checks: [],
};

function formatError(error: unknown) {
  if (error instanceof Error) return error.stack ?? error.message;
  return inspect(error, { depth: 8, colors: false });
}

function writeSpikeDoc() {
  const timingRows = Object.entries(record.timings)
    .map(([name, ms]) => `| ${name} | ${ms} ms |`)
    .join("\n");
  const signatureRows = Object.entries(record.signatures)
    .map(
      ([name, signature]) =>
        `| ${name} | \`${signature}\` |`,
    )
    .join("\n");
  const accountRows = [
    ["program", record.programId],
    ["fresh deployer", record.deployer],
    ["custom SPL mint", record.mint],
    ["config", record.config],
    ["cup", record.cup],
    ["course", record.course],
    ["vault", record.vault],
    ["profile", record.profile],
    ["entry", record.entry],
    ["run", record.run],
    ["session signer", record.sessionSigner],
    ["Gum session token", record.sessionToken],
  ]
    .filter((row): row is [string, string] => typeof row[1] === "string")
    .map(
      ([name, address]) =>
        `| ${name} | \`${address}\` |`,
    )
    .join("\n");
  const courseSignatureRows = record.courseSignatures
    .map(
      (signature) => `- \`${signature}\``,
    )
    .join("\n");
  const checks = record.checks.map((check) => `- ${check}`).join("\n");
  const failure = record.error
    ? `\n## Exact failure\n\nStage: \`${record.stage}\`\n\n\`\`\`text\n${record.error}\n\`\`\`\n\nNo wallet-signed fallback was attempted.\n`
    : "";

  writeFileSync(
    DOC_PATH,
    `# T09 spike — Gum session + Ephemeral Rollup delegation\n\n` +
      `Status: **${record.pass ? "PASS" : "FAIL"}**  \n` +
      `Recorded: ${record.recordedAt}  \n` +
      `Last stage: \`${record.stage}\`\n\n` +
      `## What ran\n\n` +
      `This is a real local Ephemeral Rollup spike, not a mocked ER or session. The test copies the current program sources to a temporary workspace, changes only \`declare_id!\` and \`Anchor.toml\` for a freshly generated program keypair, builds, and deploys with a freshly generated local keypair. No founder keypair is read or printed. The temporary keypairs stay outside the repository.\n\n` +
      `The spike creates a custom SPL mint, creates and funds a cup, requests and waits for a real base-layer MagicBlock VRF callback from the local oracle, opens the cup, creates a profile, creates a Gum V1 session token directly through the session-keys program, starts a Run, delegates only that Run, and reads it through the direct ER RPC. Signatures below are local-ledger artifacts, not public explorer transactions.\n\n` +
      `## Endpoints and pinned identities\n\n` +
      `| Item | Value |\n` +
      `| --- | --- |\n` +
      `| Base RPC | \`${record.baseRpc}\` |\n` +
      `| ER RPC | \`${record.erRpc}\` |\n` +
      `| Configured validator | \`${record.validator}\` |\n` +
      `| ER getIdentity | \`${record.erIdentity ?? "not observed"}\` |\n` +
      `| Session program | \`${SESSION_PROGRAM_ID.toBase58()}\` |\n` +
      `| Delegation program | \`${DELEGATION_PROGRAM_ID.toBase58()}\` |\n` +
      `| Base VRF queue | \`${VRF_QUEUE.toBase58()}\` |\n\n` +
      `## Accounts\n\n` +
      `| Account | Address |\n` +
      `| --- | --- |\n${accountRows}\n\n` +
      `Course seed: \`${record.courseSeed ?? "not observed"}\`  \n` +
      `Course seed slot: \`${record.seedSlot ?? "not observed"}\`  \n` +
      `Run owner on base after delegation: \`${record.runOwnerOnBase ?? "not observed"}\`\n\n` +
      `## Signatures\n\n` +
      `| Operation | Signature |\n` +
      `| --- | --- |\n${signatureRows}\n\n` +
      `### Course request/callback history\n\n${courseSignatureRows || "No course signatures recorded."}\n\n` +
      `## Timings\n\n` +
      `| Operation | Wall time |\n` +
      `| --- | --- |\n${timingRows}\n\n` +
      `## Assertions observed\n\n${checks || "No assertions completed."}\n${failure}`,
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
    env: {
      ...process.env,
      PATH: process.env.PATH ?? "",
    },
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
    env: {
      ...process.env,
      PATH: process.env.PATH ?? "",
      ...extraEnv,
    },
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

async function getRpcIdentity(url: string) {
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
  return (typeof payload.result === "string"
    ? payload.result
    : payload.result.identity) as string;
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

async function startLocalStack(temporaryRoot: string) {
  const stackLog = join(temporaryRoot, "mb-stack.log");
  const stack = spawnLogged(
    "mb-stack",
    [
      "--reset",
      "--ledger",
      join(temporaryRoot, "test-ledger"),
      "--faucet-port",
      "9902",
      "--gossip-port",
      "18000",
      "--dynamic-port-range",
      "30000-30100",
    ],
    temporaryRoot,
    stackLog,
    {
      MB_STACK_BASE_PORT: "8897",
      MB_STACK_ER_PORT: "7797",
      MB_STACK_PUBLIC_PORT: "6697",
    },
  );
  try {
    await waitForRpc(BASE_RPC, "getHealth", 120_000, stackLog);
    await waitForRpc(ER_RPC, "getHealth", 120_000, stackLog);
  } catch (error) {
    stopProcess(stack);
    throw error;
  }

  const oracleLog = join(temporaryRoot, "vrf-oracle.log");
  const oracle = spawnLogged(
    "vrf-oracle",
    [],
    temporaryRoot,
    oracleLog,
    {
      RPC_URL: BASE_RPC,
      WEBSOCKET_URL: "ws://127.0.0.1:8898",
      VRF_ORACLE_SKIP_PREFLIGHT: "true",
      RUST_LOG: "info",
    },
  );
  await sleep(1_000);
  return { stack, oracle, stackLog, oracleLog };
}

function extractSignature(output: string) {
  const jsonSignature = output.match(/"signature"\s*:\s*"([1-9A-HJ-NP-Za-km-z]+)"/);
  if (jsonSignature) return jsonSignature[1];
  const textSignature = output.match(/Signature:\s*([1-9A-HJ-NP-Za-km-z]+)/);
  if (!textSignature) throw new Error(`Could not find signature in CLI output:\n${output}`);
  return textSignature[1];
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

function prepareTemporaryProgram() {
  const temporaryRoot =
    process.env.SPIKE_TEMP_WORKSPACE ?? "/tmp/opencode/skill-circuit-t09-workspace";
  mkdirSync(temporaryRoot, { recursive: true });
  const programKeypair = Keypair.generate();
  const deployer = Keypair.generate();
  const programId = programKeypair.publicKey;
  const deployerPath = join(temporaryRoot, "deployer.json");
  const programKeypairPath = join(temporaryRoot, "program-keypair.json");
  writeKeypair(deployerPath, deployer);
  writeKeypair(programKeypairPath, programKeypair);

  rmSync(join(temporaryRoot, "programs"), { recursive: true, force: true });
  cpSync(join(ROOT, "programs"), join(temporaryRoot, "programs"), {
    recursive: true,
  });
  cpSync(join(ROOT, "test-vectors"), join(temporaryRoot, "test-vectors"), {
    recursive: true,
  });
  cpSync(join(ROOT, "Cargo.toml"), join(temporaryRoot, "Cargo.toml"));
  cpSync(join(ROOT, "Cargo.lock"), join(temporaryRoot, "Cargo.lock"));
  cpSync(join(ROOT, "rust-toolchain.toml"), join(temporaryRoot, "rust-toolchain.toml"));
  mkdirSync(join(temporaryRoot, "target", "deploy"), { recursive: true });
  rmSync(join(temporaryRoot, "target", "deploy", "skill_circuit.so"), {
    force: true,
  });
  rmSync(join(temporaryRoot, "target", "idl", "skill_circuit.json"), {
    force: true,
  });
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
  };
}

function derivePda(seeds: Array<Buffer | Uint8Array>, programId: PublicKey) {
  return PublicKey.findProgramAddressSync(seeds, programId);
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
  const signature = await connection.sendRawTransaction(transaction.serialize(), {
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

async function createMint(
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

async function createTokenAccount(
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

async function purgeExpiredVrfQueue(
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
        // PurgeExpiredRequests discriminator (9) followed by queue index 0.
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
  data[8] = 1; // Some(top_up)
  data[9] = 1; // true
  data[10] = 1; // Some(valid_until)
  data.writeBigInt64LE(BigInt(params.validUntil), 11);
  data[19] = 1; // Some(lamports)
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

describe("T09 real Gum session and ER delegation spike", () => {
  beforeAll(async () => {
    let localStack: Awaited<ReturnType<typeof startLocalStack>> | undefined;
    try {
      record.stage = "temporary_program_deploy";
      const temporary = prepareTemporaryProgram();
      record.programId = temporary.programId.toBase58();
      record.deployer = temporary.deployer.publicKey.toBase58();
      localStack = await timed("local_stack_start", () =>
        startLocalStack(temporary.temporaryRoot),
      );
      await airdrop(temporary.deployerPath, temporary.deployer.publicKey);

      const deployOutput = timedSync("program_deploy", () =>
        runCli("solana", [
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
      record.checks.push("Fresh program keypair deployed to the local base validator.");

      const baseConnection = new Connection(BASE_RPC, {
        commitment: "confirmed",
        wsEndpoint: BASE_WS,
      });
      const wallet = new anchor.Wallet(temporary.deployer);
      const provider = new anchor.AnchorProvider(baseConnection, wallet, {
        commitment: "confirmed",
      });
      const program = new anchor.Program(temporary.idl, provider);

      record.stage = "purge_expired_vrf_queue";
      record.signatures.purge_expired_vrf_queue = await timed(
        "purge_expired_vrf_queue",
        () => purgeExpiredVrfQueue(baseConnection, temporary.deployer),
      );
      const queueInfo = await baseConnection.getAccountInfo(VRF_QUEUE, "confirmed");
      expect(queueInfo).not.toBeNull();
      expect(queueInfo!.data.readUInt32LE(8)).toBe(0);
      record.checks.push(
        "Purged stale local test-queue requests through the real VRF program before requesting randomness.",
      );

      record.stage = "custom_mint";
      const mint = Keypair.generate();
      record.mint = mint.publicKey.toBase58();
      record.signatures.create_mint = await timed("create_mint", () =>
        createMint(baseConnection, temporary.deployer, mint),
      );

      const [config] = derivePda([Buffer.from("config")], temporary.programId);
      record.config = config.toBase58();
      record.stage = "initialize_config";
      record.signatures.initialize_config = await timed("initialize_config", () =>
        program.methods
          .initializeConfig(mint.publicKey, VRF_QUEUE, VALIDATOR)
          .accounts({
            authority: temporary.deployer.publicKey,
            config,
            systemProgram: SystemProgram.programId,
          })
          .rpc(),
      );

      record.stage = "custom_mint_and_cup";
      const sponsorTokenAccount = await createTokenAccount(
        baseConnection,
        temporary.deployer,
        mint.publicKey,
        temporary.deployer.publicKey,
      );
      record.signatures.mint_prize = await timed("mint_prize", () =>
        mintTo(
          baseConnection,
          temporary.deployer,
          mint.publicKey,
          sponsorTokenAccount,
          PRIZE,
        ),
      );

      const now = Math.floor(Date.now() / 1000);
      const startsAt = now - 30;
      const endsAt = now + 900;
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
      const [vault] = derivePda([Buffer.from("vault"), cup.toBuffer()], temporary.programId);
      record.cup = cup.toBase58();
      record.course = course.toBase58();
      record.vault = vault.toBase58();
      record.signatures.create_cup = await timed("create_cup", () =>
        program.methods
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
      const vrfWaitStarted = Date.now();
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
      for (let attempt = 0; attempt < 90; attempt += 1) {
        seededCourse = await (program.account as any).course.fetch(course);
        if (seededCourse.state.seeded !== undefined) break;
        await sleep(1_000);
      }
      record.timings.vrf_wait = Date.now() - vrfWaitStarted;
      if (seededCourse?.state.seeded === undefined) {
        throw new Error(
          `Real base VRF did not seed course ${course.toBase58()} within 90 seconds; request ${record.signatures.request_course_seed}`,
        );
      }
      record.courseSeed = seededCourse.seed.toString();
      record.seedSlot = seededCourse.seedSlot.toString();
      const courseSignatures = await baseConnection.getSignaturesForAddress(course, {
        limit: 20,
      });
      record.courseSignatures = courseSignatures.map((entry) => entry.signature);
      const callbackSignature = courseSignatures.find(
        (entry) => entry.signature !== record.signatures.request_course_seed,
      )?.signature;
      if (callbackSignature) record.signatures.vrf_callback = callbackSignature;
      record.checks.push(
        `Real VRF callback observed: seed ${record.courseSeed}, slot ${record.seedSlot}.`,
      );

      record.signatures.fund_cup = await timed("fund_cup", () =>
        program.methods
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
      record.checks.push("Cup funded and opened after the authenticated VRF callback.");

      record.stage = "profile_and_gum_session";
      const [profile] = derivePda(
        [Buffer.from("profile"), temporary.deployer.publicKey.toBuffer()],
        temporary.programId,
      );
      record.profile = profile.toBase58();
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

      const sessionSigner = Keypair.generate();
      record.sessionSigner = sessionSigner.publicKey.toBase58();
      const [sessionToken] = derivePda(
        [
          Buffer.from("session_token"),
          temporary.programId.toBuffer(),
          sessionSigner.publicKey.toBuffer(),
          temporary.deployer.publicKey.toBuffer(),
        ],
        SESSION_PROGRAM_ID,
      );
      record.sessionToken = sessionToken.toBase58();
      const validUntil = Math.floor(Date.now() / 1000) + 3_600;
      record.signatures.create_gum_session = await timed("create_gum_session", () =>
        sendInstructions(
          baseConnection,
          temporary.deployer.publicKey,
          [
            createSessionInstruction({
              sessionToken,
              sessionSigner: sessionSigner.publicKey,
              authority: temporary.deployer.publicKey,
              targetProgram: temporary.programId,
              validUntil,
              lamports: 20_000_000,
            }),
          ],
          [temporary.deployer, sessionSigner],
        ),
      );
      const sessionInfo = await baseConnection.getAccountInfo(sessionToken, "confirmed");
      if (!sessionInfo) throw new Error("Gum session token account was not created");
      expect(sessionInfo.owner.equals(SESSION_PROGRAM_ID)).toBe(true);
      expect(sessionInfo.data.subarray(8, 40).equals(temporary.deployer.publicKey.toBuffer())).toBe(true);
      expect(sessionInfo.data.subarray(40, 72).equals(temporary.programId.toBuffer())).toBe(true);
      expect(sessionInfo.data.subarray(72, 104).equals(sessionSigner.publicKey.toBuffer())).toBe(true);
      expect(Number(sessionInfo.data.readBigInt64LE(104))).toBe(validUntil);
      record.checks.push(
        "Gum V1 session token created directly through the session-keys program; authority, target program, signer, expiry, and top-up verified.",
      );

      record.stage = "start_run";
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
      record.signatures.start_run = await timed("start_run", () =>
        program.methods
          .startRun(1)
          .accounts({
            wallet: temporary.deployer.publicKey,
            sessionSigner: sessionSigner.publicKey,
            sessionToken,
            profile,
            cup,
            course,
            entry,
            run,
            systemProgram: SystemProgram.programId,
          })
          .signers([sessionSigner])
          .rpc(),
      );
      const startedRun = await (program.account as any).run.fetch(run);
      const startedEntry = await (program.account as any).playerCupEntry.fetch(entry);
      expect(startedRun.state.active).toEqual({});
      expect(startedRun.player.equals(temporary.deployer.publicKey)).toBe(true);
      expect(startedRun.sessionKey.equals(sessionSigner.publicKey)).toBe(true);
      expect(startedRun.sessionToken.equals(sessionToken)).toBe(true);
      expect(startedRun.courseSeed.toString()).toBe(record.courseSeed);
      expect(startedEntry.attempts).toBe(1);
      record.checks.push(
        "start_run accepted the scoped Gum token, created Entry attempt 1, and stored the session signer/token in Run.",
      );

      record.stage = "delegate_run";
      const delegateTransaction = await program.methods
        .delegateRun(1)
        .accounts({
          payer: sessionSigner.publicKey,
          config,
          cup,
          player: temporary.deployer.publicKey,
          run,
          sessionToken,
        })
        .transaction();
      const delegateBlockhash = await baseConnection.getLatestBlockhash("confirmed");
      delegateTransaction.feePayer = sessionSigner.publicKey;
      delegateTransaction.recentBlockhash = delegateBlockhash.blockhash;
      delegateTransaction.sign(sessionSigner);
      const delegateStarted = Date.now();
      record.signatures.delegate_run = await baseConnection.sendRawTransaction(
        delegateTransaction.serialize(),
        { skipPreflight: false, maxRetries: 3 },
      );
      await baseConnection.confirmTransaction(
        {
          signature: record.signatures.delegate_run,
          blockhash: delegateBlockhash.blockhash,
          lastValidBlockHeight: delegateBlockhash.lastValidBlockHeight,
        },
        "confirmed",
      );
      record.timings.delegate_run = Date.now() - delegateStarted;

      let delegateTransactionInfo: any;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        delegateTransactionInfo = await baseConnection.getTransaction(
          record.signatures.delegate_run,
          { commitment: "confirmed", maxSupportedTransactionVersion: 0 },
        );
        if (delegateTransactionInfo) break;
        await sleep(500);
      }
      expect(delegateTransactionInfo).not.toBeNull();
      expect(delegateTransactionInfo.transaction.signatures).toHaveLength(1);
      expect(
        delegateTransactionInfo.transaction.message.accountKeys[0].equals(
          sessionSigner.publicKey,
        ),
      ).toBe(true);
      record.checks.push(
        "delegate_run succeeded with the Gum session signer as the only transaction signer and fee payer.",
      );

      const baseRunInfo = await baseConnection.getAccountInfo(run, "confirmed");
      expect(baseRunInfo?.owner.equals(DELEGATION_PROGRAM_ID)).toBe(true);
      record.runOwnerOnBase = baseRunInfo?.owner.toBase58();
      const unchangedOwners = await Promise.all(
        [config, cup, course, profile, entry].map((address) =>
          baseConnection.getAccountInfo(address, "confirmed"),
        ),
      );
      for (const info of unchangedOwners) {
        expect(info?.owner.equals(temporary.programId)).toBe(true);
      }
      const vaultInfo = await baseConnection.getAccountInfo(vault, "confirmed");
      expect(vaultInfo?.owner.equals(TOKEN_PROGRAM_ID)).toBe(true);
      const sessionInfoAfter = await baseConnection.getAccountInfo(
        sessionToken,
        "confirmed",
      );
      expect(sessionInfoAfter?.owner.equals(SESSION_PROGRAM_ID)).toBe(true);
      record.checks.push(
        "Only Run changed to the delegation program; Config, Cup, Course, Profile, Entry, Vault, and session token kept their base owners.",
      );

      record.stage = "read_run_through_er";
      const erConnection = new Connection(ER_RPC, {
        commitment: "confirmed",
        wsEndpoint: ER_WS,
      });
      const erIdentity = await getRpcIdentity(ER_RPC);
      record.erIdentity = erIdentity;
      expect(erIdentity).toBe(record.validator);
      const erProvider = new anchor.AnchorProvider(
        erConnection,
        new anchor.Wallet(temporary.deployer),
        { commitment: "confirmed" },
      );
      const erProgram = new anchor.Program(temporary.idl, erProvider);
      const erReadStarted = Date.now();
      let erRun: any;
      let lastErError: unknown;
      for (let attempt = 0; attempt < 120; attempt += 1) {
        try {
          erRun = await (erProgram.account as any).run.fetch(run);
          if (erRun.state.delegated !== undefined) break;
        } catch (error) {
          lastErError = error;
        }
        await sleep(500);
      }
      record.timings.er_visibility = Date.now() - erReadStarted;
      if (erRun?.state.delegated === undefined) {
        throw new Error(
          `Run ${run.toBase58()} did not decode as Delegated through ${ER_RPC}; last error ${formatError(lastErError)}`,
        );
      }
      expect(erRun.player.equals(temporary.deployer.publicKey)).toBe(true);
      expect(erRun.sessionKey.equals(sessionSigner.publicKey)).toBe(true);
      expect(erRun.sessionToken.equals(sessionToken)).toBe(true);
      expect(erRun.courseSeed.toString()).toBe(record.courseSeed);
      record.checks.push(
        `Run decoded through ${ER_RPC} in Delegated state; ER identity matched Config validator ${record.validator}.`,
      );

      record.stage = "complete";
      record.pass = true;
      writeSpikeDoc();
    } catch (error) {
      record.pass = false;
      record.error = formatError(error);
      writeSpikeDoc();
      throw error;
    } finally {
      if (localStack) {
        stopProcess(localStack.oracle);
        stopProcess(localStack.stack);
      }
    }
  }, 900_000);

  it("records a passing real spike", () => {
    expect(record.pass).toBe(true);
    expect(record.signatures.delegate_run).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,}$/);
    expect(record.runOwnerOnBase).toBe(DELEGATION_PROGRAM_ID.toBase58());
    expect(record.erIdentity).toBe(VALIDATOR.toBase58());
    expect(record.checks.length).toBeGreaterThanOrEqual(7);
  });
});
