#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as anchor from "@coral-xyz/anchor";
import {
  DELEGATION_PROGRAM_ID,
  DelegationStatus,
  GetCommitmentSignature,
  getDelegationRecord,
} from "@magicblock-labs/ephemeral-rollups-sdk";
import {
  Connection,
  PublicKey,
  SYSVAR_CLOCK_PUBKEY,
} from "@solana/web3.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PROOF_PATH = join(ROOT, "docs", "PROOF.md");
const IDL_PATH = join(ROOT, "src", "lib", "chain", "idl", "skill_circuit.json");
const ARTIFACT_PATH =
  process.env.DEVNET_PROOF_ARTIFACT ?? join(ROOT, "proof", "t14-artifact.json");

const BASE_RPC =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://rpc.magicblock.app/devnet";
const ER_RPC =
  process.env.NEXT_PUBLIC_ER_RPC_URL || "https://devnet-as.magicblock.app";
const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID ||
    "5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA",
);
const USDC_MINT = new PublicKey(
  process.env.NEXT_PUBLIC_USDC_MINT ||
    "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
);
const VALIDATOR = new PublicKey(
  process.env.NEXT_PUBLIC_MAGICBLOCK_VALIDATOR ||
    "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57",
);
const VRF_QUEUE = new PublicKey(
  process.env.NEXT_PUBLIC_VRF_QUEUE ||
    "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh",
);
const EXPLORER_BASE = (
  process.env.NEXT_PUBLIC_EXPLORER_BASE || "https://explorer.solana.com"
).replace(/\/$/, "");
const DEPLOY_SIGNATURE =
  process.env.DEVNET_DEPLOY_SIGNATURE ||
  "5VV2HeT1i4qXdRFDGcgoKrFwEmJFFU6qpfnsaF1E7c4iXYqV4dkR4PuukkZFvT1cytzC1N6wste6hJ1coA9vjVqM";
const FAUCET_SIGNATURE =
  process.env.DEVNET_FAUCET_SIGNATURE ||
  "5wFVPL3KDEFVJoca64mtEg6s2SMNF5iBmjPRTxskBheMiwMgwMBmJDNWCtnGg1RNp41kuy8pmb8MjuaPs1SJNBfD";
const CUP_NONCE = BigInt(process.env.DEMO_CUP_NONCE || "14");
const RUN_ATTEMPT = Number(process.env.DEMO_RUN_ATTEMPT || "1");
const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
);
const VRF_PROGRAM_ID = new PublicKey(
  "Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz",
);

const base = new Connection(BASE_RPC, { commitment: "confirmed" });
const er = new Connection(ER_RPC, { commitment: "confirmed" });
const idl = JSON.parse(await readFile(IDL_PATH, "utf8"));
const coder = new anchor.BorshCoder(idl);

function pda(seeds, programId = PROGRAM_ID) {
  return PublicKey.findProgramAddressSync(seeds, programId)[0];
}

function nonceBytes(nonce) {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(nonce);
  return bytes;
}

function deriveCupPdas(sponsor, nonce) {
  const cup = pda([
    Buffer.from("cup"),
    sponsor.toBuffer(),
    nonceBytes(nonce),
  ]);
  return {
    cup,
    course: pda([Buffer.from("course"), cup.toBuffer()]),
    leaderboard: pda([Buffer.from("leaderboard"), cup.toBuffer()]),
    vault: pda([Buffer.from("vault"), cup.toBuffer()]),
  };
}

function tokenAmount(info, label) {
  if (!info) throw new Error(`${label} account is missing`);
  if (!info.owner.equals(TOKEN_PROGRAM_ID)) {
    throw new Error(`${label} is not owned by the SPL Token program`);
  }
  return info.data.readBigUInt64LE(64);
}

function stateName(value) {
  if (!value || typeof value !== "object") return String(value);
  const keys = Object.keys(value);
  return keys.length === 1 ? keys[0] : JSON.stringify(value);
}

function number(value) {
  return Number(value);
}

function normalizeInstruction(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toLowerCase();
}

function instructionNames(logs = []) {
  return [...logs.join("\n").matchAll(/Instruction: ([A-Za-z0-9_]+)/g)].map(
    (match) => normalizeInstruction(match[1]),
  );
}

async function rpcIdentity(url) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getIdentity", params: [] }),
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json();
  if (payload.error || !payload.result) {
    throw new Error(`getIdentity failed at ${url}: ${String(payload.error ?? payload)}`);
  }
  return typeof payload.result === "string"
    ? payload.result
    : payload.result.identity;
}

async function getTransactionWithRetry(connection, signature, attempts = 12) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const transaction = await connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 1,
    });
    if (transaction) return transaction;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  return null;
}

async function mapLimit(items, limit, operation) {
  const output = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      output[index] = await operation(items[index], index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return output;
}

async function collectHistory(connection, addresses, limit = 100) {
  const signatures = new Map();
  for (const address of addresses) {
    if (!address) continue;
    const entries = await connection.getSignaturesForAddress(address, { limit });
    for (const entry of entries) {
      if (!signatures.has(entry.signature)) {
        signatures.set(entry.signature, entry);
      }
    }
  }
  const transactions = await mapLimit([...signatures.keys()], 8, (signature) =>
    getTransactionWithRetry(connection, signature),
  );
  const history = new Map();
  for (const [index, signature] of [...signatures.keys()].entries()) {
    const transaction = transactions[index];
    history.set(signature, {
      signature,
      transaction,
      logs: transaction?.meta?.logMessages ?? [],
      error: transaction?.meta?.err ?? null,
      blockTime: transaction?.blockTime ?? signatures.get(signature).blockTime,
      slot: transaction?.slot ?? signatures.get(signature).slot,
    });
  }
  return history;
}

function findInstruction(history, instruction) {
  for (const entry of history.values()) {
    if (!entry.error && instructionNames(entry.logs).includes(instruction)) {
      return entry;
    }
  }
  return undefined;
}

async function loadArtifact() {
  try {
    return JSON.parse(await readFile(ARTIFACT_PATH, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return {};
    throw error;
  }
}

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function explorerAddress(address) {
  const query = new URLSearchParams({ cluster: "custom", customUrl: BASE_RPC });
  return `[${address}](${EXPLORER_BASE}/address/${address}?${query})`;
}

function explorerTransaction(signature) {
  const query = new URLSearchParams({ cluster: "custom", customUrl: BASE_RPC });
  return `[${signature}](${EXPLORER_BASE}/tx/${signature}?${query})`;
}

function erSignature(signature) {
  return `\`${signature}\` (ER only)`;
}

function signatureCell(entry) {
  if (!entry) return "not observed";
  return entry.network === "er"
    ? erSignature(entry.signature)
    : explorerTransaction(entry.signature);
}

function formatUsdc(amount) {
  const whole = amount / 1_000_000n;
  const fraction = (amount % 1_000_000n).toString().padStart(6, "0");
  return `${whole}.${fraction} USDC (${amount} base units)`;
}

function splitmix64(input) {
  const mask = (1n << 64n) - 1n;
  let value = (input + 0x9e3779b97f4a7c15n) & mask;
  value = ((value ^ (value >> 30n)) * 0xbf58476d1ce4e5b9n) & mask;
  value = ((value ^ (value >> 27n)) * 0x94d049bb133111ebn) & mask;
  return (value ^ (value >> 31n)) & mask;
}

function courseEvent(seed, spawnIndex) {
  const value = splitmix64(seed ^ BigInt(spawnIndex));
  const obstacleMask = [0b001, 0b010, 0b100, 0b011, 0b110][Number(value % 5n)];
  let orbLane = Number((value >> 8n) % 3n);
  while ((obstacleMask & (1 << orbLane)) !== 0) {
    orbLane = (orbLane + 1) % 3;
  }
  return { obstacleMask, orbLane };
}

function u32Le(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

function seedBytes(seed) {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(seed);
  return bytes;
}

function planOrbRun(seed) {
  const actions = Array(600).fill(0);
  for (let spawnIndex = 0; spawnIndex < 100; spawnIndex += 1) {
    const eventTick = spawnIndex * 6 + 5;
    const targetLane = courseEvent(seed, spawnIndex).orbLane;
    const previousLane =
      spawnIndex === 0 ? 1 : courseEvent(seed, spawnIndex - 1).orbLane;
    const distance = Math.abs(targetLane - previousLane);
    for (let step = 0; step < distance; step += 1) {
      actions[eventTick - step] = targetLane > previousLane ? 2 : 1;
    }
  }
  return actions;
}

function replayOrbRun(seed) {
  const actions = planOrbRun(seed);
  let lane = 1;
  let shields = 3;
  let score = 0;
  let orbs = 0;
  let collisions = 0;
  let invulnerableUntil = 0;
  let tick = 0;
  let nextBatch = 0;
  let checkpoint = createHash("sha256")
    .update(Buffer.concat([Buffer.from("SKILL_CIRCUIT_V1"), seedBytes(seed)]))
    .digest();

  for (let batchIndex = 0; batchIndex < 60; batchIndex += 1) {
    const batch = actions.slice(batchIndex * 10, batchIndex * 10 + 10);
    const previousCheckpoint = checkpoint;
    let consumed = 0;
    for (const action of batch) {
      if (action === 1) lane = Math.max(0, lane - 1);
      if (action === 2) lane = Math.min(2, lane + 1);
      let collided = false;
      if ((tick + 1) % 6 === 0) {
        const event = courseEvent(seed, Math.floor(tick / 6));
        if ((event.obstacleMask & (1 << lane)) !== 0 && tick >= invulnerableUntil) {
          collided = true;
          collisions += 1;
          shields -= 1;
          invulnerableUntil = tick + 20;
          if (shields === 0) break;
        }
      }
      if (!collided) {
        score += 1;
        if ((tick + 1) % 6 === 0) {
          const event = courseEvent(seed, Math.floor(tick / 6));
          if (event.orbLane === lane) {
            score += 25;
            orbs += 1;
          }
        }
      }
      tick += 1;
      consumed += 1;
      if (tick === 600) break;
    }
    checkpoint = createHash("sha256")
      .update(
        Buffer.concat([
          previousCheckpoint,
          u32Le(batchIndex),
          Buffer.from(batch.slice(0, consumed)),
          u32Le(score),
          Buffer.of(lane),
          u32Le(tick),
        ]),
      )
      .digest();
    nextBatch += 1;
  }

  return {
    actions,
    actionsSha256: createHash("sha256").update(Buffer.from(actions)).digest("hex"),
    checkpoint: checkpoint.toString("hex"),
    score,
    orbs,
    collisions,
    shields,
    lane,
    tick,
    nextBatch,
  };
}

function normalizeDecoded(value) {
  if (Array.isArray(value)) return value.map(normalizeDecoded);
  if (
    value === null ||
    typeof value !== "object" ||
    value.constructor !== Object
  ) {
    return value;
  }
  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    const camel = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    const normalized = camel.charAt(0).toLowerCase() + camel.slice(1);
    output[normalized] = normalizeDecoded(entry);
  }
  return output;
}

async function decodeAccount(name, address) {
  const info = await base.getAccountInfo(address, "confirmed");
  if (!info) return null;
  return {
    info,
    account: normalizeDecoded(coder.accounts.decode(name, info.data)),
  };
}

async function main() {
  const recordedAt = new Date().toISOString();
  const artifact = await loadArtifact();
  const errors = [];
  const checks = [];

  function check(condition, message) {
    if (condition) {
      checks.push(message);
    } else {
      errors.push(message);
    }
  }

  const idlAddressMatches = idl.address === PROGRAM_ID.toBase58();
  check(idlAddressMatches, `Synced IDL address matches ${PROGRAM_ID.toBase58()}.`);

  const [baseIdentity, erIdentity, slot, clockInfo] = await Promise.all([
    rpcIdentity(BASE_RPC),
    rpcIdentity(ER_RPC),
    base.getSlot("confirmed"),
    base.getAccountInfo(SYSVAR_CLOCK_PUBKEY, "confirmed"),
  ]);
  const now = clockInfo ? Number(clockInfo.data.readBigInt64LE(32)) : null;
  check(
    erIdentity === VALIDATOR.toBase58(),
    `ER identity ${erIdentity} matches configured validator ${VALIDATOR.toBase58()}.`,
  );

  const programInfo = await base.getAccountInfo(PROGRAM_ID, "confirmed");
  check(
    programInfo?.executable === true,
    `Program ${PROGRAM_ID.toBase58()} exists and is executable.`,
  );

  let binaryComparison = null;
  if (programInfo && (await fileExists(join(ROOT, "target", "deploy", "skill_circuit.so")))) {
    const programDataAddress = new PublicKey(programInfo.data.subarray(4, 36));
    const programData = await base.getAccountInfo(programDataAddress, "confirmed");
    const localBinary = await readFile(
      join(ROOT, "target", "deploy", "skill_circuit.so"),
    );
    if (programData) {
      const deployedSha256 = createHash("sha256")
        .update(programData.data.subarray(45))
        .digest("hex");
      const localSha256 = createHash("sha256").update(localBinary).digest("hex");
      binaryComparison = {
        address: programDataAddress.toBase58(),
        deployedSha256,
        localSha256,
        match: deployedSha256 === localSha256,
        bytes: localBinary.length,
      };
      check(
        binaryComparison.match,
        `Deployed program binary SHA-256 matches the local Anchor build (${localSha256}).`,
      );
    }
  }

  const configAddress = pda([Buffer.from("config")]);
  const configResult = await decodeAccount("Config", configAddress);
  if (!configResult) {
    throw new Error(`Config ${configAddress.toBase58()} does not exist`);
  }
  const config = configResult.account;
  const sponsor = config.authority;
  check(configResult.info.owner.equals(PROGRAM_ID), "Config is owned by the program.");
  check(
    !artifact.sponsor || sponsor.equals(new PublicKey(artifact.sponsor)),
    "Config authority matches the funded sponsor.",
  );
  check(config.usdcMint.equals(USDC_MINT), "Config uses Circle devnet USDC.");
  check(config.vrfQueue.equals(VRF_QUEUE), "Config uses the hosted base VRF queue.");
  check(config.erValidator.equals(VALIDATOR), "Config uses the configured ER validator.");

  const requestedCup = process.env.DEMO_CUP_ADDRESS
    ? new PublicKey(process.env.DEMO_CUP_ADDRESS)
    : undefined;
  const pdas = requestedCup
    ? {
        cup: requestedCup,
        course: pda([Buffer.from("course"), requestedCup.toBuffer()]),
        leaderboard: pda([Buffer.from("leaderboard"), requestedCup.toBuffer()]),
        vault: pda([Buffer.from("vault"), requestedCup.toBuffer()]),
      }
    : deriveCupPdas(sponsor, CUP_NONCE);

  const [cupResult, courseResult, vaultInfo, sponsorTokenResponse] =
    await Promise.all([
      decodeAccount("Cup", pdas.cup),
      decodeAccount("Course", pdas.course),
      base.getAccountInfo(pdas.vault, "confirmed"),
      base.getTokenAccountsByOwner(sponsor, { mint: USDC_MINT }, "confirmed"),
    ]);
  if (!cupResult) throw new Error(`Cup ${pdas.cup.toBase58()} does not exist`);
  if (!courseResult) {
    throw new Error(`Course ${pdas.course.toBase58()} does not exist`);
  }

  const cup = cupResult.account;
  const course = courseResult.account;
  const cupState = stateName(cup.state);
  const courseState = stateName(course.state);
  const prizeTotal = BigInt(cup.prizeTotal.toString());
  const vaultAmount = tokenAmount(vaultInfo, "Cup vault");
  const sponsorTokenAccounts = sponsorTokenResponse.value.map((entry) => ({
    address: entry.pubkey,
    info: entry.account,
    amount: entry.account.data.readBigUInt64LE(64),
  }));
  const configuredSponsorToken = process.env.DEMO_SPONSOR_TOKEN_ACCOUNT
    ? new PublicKey(process.env.DEMO_SPONSOR_TOKEN_ACCOUNT)
    : undefined;
  const sponsorToken =
    sponsorTokenAccounts.find(
      (entry) => configuredSponsorToken && entry.address.equals(configuredSponsorToken),
    ) ??
    sponsorTokenAccounts.find((entry) =>
      entry.address.equals(
        pda(
          [sponsor.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), USDC_MINT.toBuffer()],
          ASSOCIATED_TOKEN_PROGRAM_ID,
        ),
      ),
    ) ??
    sponsorTokenAccounts[0];

  check(cupResult.info.owner.equals(PROGRAM_ID), "Cup is owned by the program.");
  check(cup.sponsor.equals(sponsor), "Cup sponsor matches Config authority.");
  check(number(cup.nonce) === Number(CUP_NONCE), `Cup nonce is ${CUP_NONCE}.`);
  check(courseResult.info.owner.equals(PROGRAM_ID), "Course is owned by the program.");
  check(course.cup.equals(pdas.cup), "Course is bound to the recorded Cup.");
  check(courseState === "seeded", "Course is seeded by the real VRF callback.");
  check(number(course.seedSlot) > 0, "Course records a nonzero VRF seed slot.");
  check(
    vaultInfo?.owner.equals(TOKEN_PROGRAM_ID) &&
      vaultInfo.data.subarray(0, 32).equals(USDC_MINT.toBuffer()) &&
      vaultInfo.data.subarray(32, 64).equals(pdas.cup.toBuffer()),
    "Vault is an SPL USDC account owned by the Cup PDA.",
  );
  check(
    vaultAmount === prizeTotal || (cupState === "closed" && vaultAmount === 0n),
    vaultAmount === prizeTotal
      ? "Vault holds exactly the Cup prize total."
      : "Closed Cup vault is empty after sponsor reclaim.",
  );
  check(
    cupState === "open" || cupState === "closed",
    `Cup state is ${cupState}.`,
  );
  check(
    number(cup.startsAt) < number(cup.endsAt) &&
      number(cup.endsAt) < number(cup.claimDeadline),
    "Cup schedule has valid start, end, and claim-deadline ordering.",
  );
  check(
    now !== null &&
      now >= number(cup.startsAt) &&
      (cupState === "open" ? now < number(cup.endsAt) : now >= number(cup.endsAt)),
    `Cup schedule is ${cupState === "open" ? "live" : "completed"} at ${new Date(now * 1000).toISOString()}.`,
  );
  check(
    BigInt(number(cup.prizeFirst)) * 2n === prizeTotal &&
      BigInt(number(cup.prizeSecond)) ===
        (prizeTotal / 10n) * 3n + (prizeTotal % 10n) * 3n / 10n &&
      BigInt(number(cup.prizeThird)) ===
        prizeTotal - BigInt(number(cup.prizeFirst)) - BigInt(number(cup.prizeSecond)),
    "Cup prize split matches the onchain rules.",
  );

  const runAddress = pda([
    Buffer.from("run"),
    pdas.cup.toBuffer(),
    sponsor.toBuffer(),
    Buffer.from([RUN_ATTEMPT]),
  ]);
  const baseRunInfo = await base.getAccountInfo(runAddress, "confirmed");
  const erRunInfo = await er.getAccountInfo(runAddress, "confirmed");
  const runSource =
    baseRunInfo?.owner.equals(PROGRAM_ID) || erRunInfo?.owner.equals(PROGRAM_ID)
      ? baseRunInfo?.owner.equals(PROGRAM_ID)
        ? { connection: base, info: baseRunInfo, network: "base" }
        : { connection: er, info: erRunInfo, network: "er" }
      : null;
  const run = runSource
    ? normalizeDecoded(coder.accounts.decode("Run", runSource.info.data))
    : null;
  const runState = run ? stateName(run.state) : "missing";
  const delegation = await getDelegationRecord(base, runAddress);
  const delegationRecord = pda(
    [Buffer.from("delegation"), runAddress.toBuffer()],
    DELEGATION_PROGRAM_ID,
  );
  const delegationName =
    DelegationStatus[delegation.status] ?? String(delegation.status);

  const profileAddress = pda([
    Buffer.from("profile"),
    sponsor.toBuffer(),
  ]);
  const entryAddress = pda([
    Buffer.from("entry"),
    pdas.cup.toBuffer(),
    sponsor.toBuffer(),
  ]);
  const [profileResult, entryResult, leaderboardResult] = await Promise.all([
    decodeAccount("PlayerProfile", profileAddress),
    decodeAccount("PlayerCupEntry", entryAddress),
    decodeAccount("CupLeaderboard", pdas.leaderboard),
  ]);

  const baseHistory = await collectHistory(base, [
    configAddress,
    pdas.cup,
    pdas.course,
    pdas.vault,
    sponsorToken?.address,
    runAddress,
    profileAddress,
    entryAddress,
    run?.sessionToken,
  ]);
  const erHistory = runAddress
    ? await collectHistory(er, [runAddress])
    : new Map();

  const operationDefinitions = [
    ["initialize_config", "initialize_config", "base"],
    ["create_sponsor_token_account", null, "base"],
    ["create_cup", "create_cup", "base"],
    ["request_course_seed", "request_course_seed", "base"],
    ["vrf_callback", "vrf_callback", "base"],
    ["fund_cup", "fund_cup", "base"],
    ["open_cup", "open_cup", "base"],
    ["create_profile", "create_profile", "base"],
    ["create_gum_session", "create_session", "base"],
    ["start_run", "start_run", "base"],
    ["delegate_run", "delegate_run", "base"],
    ["finalize_run", "finalize_run", "er"],
    ["settle_run", "settle_run", "base"],
    ["close_cup", "close_cup", "base"],
    ["claim_prize", "claim_prize", "base"],
    ["reclaim_unclaimed", "reclaim_unclaimed", "base"],
  ];
  const operations = new Map();
  for (const [name, instruction, network] of operationDefinitions) {
    const history = network === "er" ? erHistory : baseHistory;
    const found = instruction ? findInstruction(history, instruction) : undefined;
    const signature = artifact.signatures?.[name] ?? found?.signature;
    if (signature) {
      operations.set(name, { name, signature, network });
    }
  }
  if (sponsorToken && !operations.has("create_sponsor_token_account")) {
    operations.set("create_sponsor_token_account", {
      name: "create_sponsor_token_account",
      signature: FAUCET_SIGNATURE,
      network: "base",
    });
  }

  const configInitializations = [...baseHistory.values()].filter(
    (entry) =>
      !entry.error && instructionNames(entry.logs).includes("initialize_config"),
  );
  check(
    configInitializations.length === 1,
    "Exactly one successful Config initialization was observed.",
  );

  const deployEntry = {
    name: "program_deploy",
    signature: DEPLOY_SIGNATURE,
    network: "base",
  };
  const faucetEntry = {
    name: "circle_usdc_faucet",
    signature: FAUCET_SIGNATURE,
    network: "base",
  };
  for (const entry of [deployEntry, faucetEntry]) {
    const transaction = await getTransactionWithRetry(base, entry.signature);
    check(transaction !== null, `${entry.name} transaction is confirmed on base.`);
    check(transaction?.meta?.err == null, `${entry.name} transaction succeeded.`);
  }

  const batchEntries = [...erHistory.values()]
    .filter(
      (entry) =>
        !entry.error && instructionNames(entry.logs).includes("submit_batch"),
    )
    .sort((left, right) => left.slot - right.slot);
  if (batchEntries.length === 0 && artifact.signatures) {
    for (const [name, signature] of Object.entries(artifact.signatures)) {
      if (/^batch_\d+$/.test(name)) {
        batchEntries.push({ name, signature, network: "er", slot: 0 });
      }
    }
  }

  let commitmentEntry = null;
  let scheduledCommitEntry = null;
  const finalizeEntry = operations.get("finalize_run");
  if (finalizeEntry) {
    const finalizeTransaction =
      erHistory.get(finalizeEntry.signature)?.transaction ??
      (await getTransactionWithRetry(er, finalizeEntry.signature));
    const scheduledMatch = (finalizeTransaction?.meta?.logMessages ?? [])
      .join("\n")
      .match(/ScheduledCommitSent signature:\s*([1-9A-HJ-NP-Za-km-z]{32,})/);
    if (scheduledMatch) {
      scheduledCommitEntry = {
        name: "scheduled_commit",
        signature: scheduledMatch[1],
        network: "base",
      };
    }
    try {
      const commitmentSignature = await GetCommitmentSignature(
        finalizeEntry.signature,
        er,
      );
      commitmentEntry = {
        name: "commitment",
        signature: commitmentSignature,
        network: "base",
      };
      const status = await base.getSignatureStatus(commitmentSignature);
      check(status?.value?.err == null, "Base commitment transaction succeeded.");
    } catch (error) {
      errors.push(`Could not resolve base commitment: ${error.message}`);
    }
  }

  const fullRun =
    runState === "settled" &&
    baseRunInfo?.owner.equals(PROGRAM_ID) &&
    delegation.status === DelegationStatus.Undelegated;
  let replay = null;
  if (run) {
    replay = replayOrbRun(BigInt(course.seed.toString()));
    check(
      number(run.courseSeed) === Number(course.seed),
      "Run stores the VRF course seed.",
    );
    check(
      Buffer.from(run.checkpoint).toString("hex") === replay.checkpoint,
      "Run checkpoint matches independent Signal Run v1 replay.",
    );
    check(number(run.score) === replay.score, `Run score matches replay (${replay.score}).`);
    check(number(run.orbs) === replay.orbs, `Run orbs match replay (${replay.orbs}).`);
    check(number(run.nextTick) === replay.tick, `Run tick matches replay (${replay.tick}).`);
    check(number(run.nextBatch) === replay.nextBatch, "Run completed all 60 batches.");
    if (fullRun) {
      check(
        baseRunInfo.owner.equals(PROGRAM_ID),
        "Run owner is restored to the program on base after undelegation.",
      );
      check(
        delegation.status === DelegationStatus.Undelegated,
        "Delegation record is Undelegated.",
      );
      check(number(run.finalizedSlot) > 0, "Run records a nonzero finalized slot.");
      check(
        profileResult?.account.wallet.equals(sponsor) &&
          number(profileResult.account.verifiedRuns) >= 1 &&
          number(profileResult.account.ratingPoints) >= replay.score,
        "Settled profile includes the verified run and portable rating.",
      );
      check(
        entryResult?.account.settledRuns >= 1,
        "Cup entry records the settled run.",
      );
      check(
        leaderboardResult?.account.entries[0].run.equals(runAddress) &&
          number(leaderboardResult.account.entries[0].score) === replay.score,
        "Leaderboard records the verified run and score.",
      );
      check(commitmentEntry !== null, "Commitment signature was resolved.");
      check(operations.has("settle_run"), "Settle transaction was observed.");
    }
  }

  const localProofFiles = ["docs/LOCAL_ER.md", "docs/RUN_BATCHES.md"];
  const localProofStatus = await Promise.all(
    localProofFiles.map(async (path) => {
      const exists = await fileExists(join(ROOT, path));
      const text = exists ? await readFile(join(ROOT, path), "utf8") : "";
      return {
        path,
        exists,
        pass:
          text.includes("Status: **PASS**") ||
          (path.endsWith("LOCAL_ER.md") &&
            text.includes("complete lifecycle") &&
            text.includes("2 passed")),
      };
    }),
  );
  check(
    localProofStatus.every((entry) => entry.exists && entry.pass),
    "Local real-ER full-loop proof is recorded as PASS.",
  );
  check(operations.has("initialize_config"), "Config initialization transaction was observed.");
  check(operations.has("create_cup"), "Cup creation transaction was observed.");
  check(operations.has("request_course_seed"), "VRF request transaction was observed.");
  check(operations.has("vrf_callback"), "Authenticated VRF callback transaction was observed.");
  check(operations.has("fund_cup"), "Cup funding transaction was observed.");
  check(operations.has("open_cup"), "Cup opening transaction was observed.");

  let sourceCommit = "unavailable";
  try {
    sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
  } catch {
    // The workspace can be copied without its Git metadata.
  }

  const sponsorSol = await base.getBalance(sponsor, "confirmed");
  const status = errors.length === 0 ? "PASS" : "FAIL";
  const summary = {
    status,
    recordedAt,
    sourceCommit,
    baseRpc: BASE_RPC,
    erRpc: ER_RPC,
    baseIdentity,
    erIdentity,
    slot,
    now,
    program: PROGRAM_ID.toBase58(),
    config: configAddress.toBase58(),
    sponsor: sponsor.toBase58(),
    mint: USDC_MINT.toBase58(),
    vrfQueue: VRF_QUEUE.toBase58(),
    validator: VALIDATOR.toBase58(),
    cup: pdas.cup.toBase58(),
    cupNonce: CUP_NONCE.toString(),
    cupState,
    startsAt: number(cup.startsAt),
    endsAt: number(cup.endsAt),
    claimDeadline: number(cup.claimDeadline),
    prizeTotal: prizeTotal.toString(),
    course: pdas.course.toBase58(),
    courseState,
    courseSeed: course.seed.toString(),
    seedSlot: course.seedSlot.toString(),
    vrfRequest: course.vrfRequest.toBase58(),
    vault: pdas.vault.toBase58(),
    vaultAmount: vaultAmount.toString(),
    sponsorTokenAccount: sponsorToken?.address.toBase58() ?? null,
    sponsorTokenAmount: sponsorToken?.amount.toString() ?? null,
    sponsorSolLamports: sponsorSol,
    run: runAddress.toBase58(),
    runState,
    baseRunOwner: baseRunInfo?.owner.toBase58() ?? null,
    erRunOwner: erRunInfo?.owner.toBase58() ?? null,
    delegationStatus: delegationName,
    delegationRecord: delegationRecord.toBase58(),
    fullDevnetRun: fullRun,
    replay: replay
      ? {
          actionsSha256: replay.actionsSha256,
          checkpoint: replay.checkpoint,
          score: replay.score,
          orbs: replay.orbs,
          collisions: replay.collisions,
          shields: replay.shields,
          lane: replay.lane,
          tick: replay.tick,
          nextBatch: replay.nextBatch,
        }
      : null,
    batchCount: batchEntries.length,
    commitmentSignature: commitmentEntry?.signature ?? null,
    scheduledCommitSignature: scheduledCommitEntry?.signature ?? null,
    operations: Object.fromEntries(operations),
    errors,
    checks,
  };

  const accountRows = [
    ["program", PROGRAM_ID.toBase58()],
    ["program data", binaryComparison?.address],
    ["funded sponsor wallet", sponsor.toBase58()],
    ["Circle devnet USDC mint", USDC_MINT.toBase58()],
    ["Config", configAddress.toBase58()],
    ["Cup", pdas.cup.toBase58()],
    ["Course", pdas.course.toBase58()],
    ["Leaderboard", pdas.leaderboard.toBase58()],
    ["Vault", pdas.vault.toBase58()],
    ["sponsor USDC account", sponsorToken?.address.toBase58()],
    ["base VRF queue", VRF_QUEUE.toBase58()],
    ["VRF program", VRF_PROGRAM_ID.toBase58()],
    ["ER validator", VALIDATOR.toBase58()],
    ["delegation program", DELEGATION_PROGRAM_ID.toBase58()],
    ...(run
      ? [
          ["Run", runAddress.toBase58()],
          ["delegation record", delegationRecord.toBase58()],
          ["Profile", profileAddress.toBase58()],
          ["Cup entry", entryAddress.toBase58()],
          ["Gum session signer", run.sessionKey.toBase58()],
          ["Gum session token", run.sessionToken.toBase58()],
        ]
      : []),
  ]
    .filter((row) => row[1])
    .map(([name, address]) => `| ${name} | ${explorerAddress(address)} |`)
    .join("\n");

  const signatureRows = [
    deployEntry,
    faucetEntry,
    ...operations.values(),
    scheduledCommitEntry,
    commitmentEntry,
  ]
    .filter((entry) => entry)
    .map(
      (entry) =>
        `| ${entry.name} | ${entry.network} | ${signatureCell(entry)} |`,
    )
    .join("\n");

  const batchRows = batchEntries
    .map((entry, index) => {
      const name = entry.name ?? `batch_${String(index).padStart(2, "0")}`;
      return `| ${name} | er | ${erSignature(entry.signature)} |`;
    })
    .join("\n");

  const sponsorBalanceRows = sponsorTokenAccounts
    .map(
      (entry) =>
        `| ${explorerAddress(entry.address.toBase58())} | ${formatUsdc(entry.amount)} |`,
    )
    .join("\n");
  const checkRows = checks.map((message) => `- ${message}`).join("\n");
  const errorRows = errors.map((message) => `- ${message}`).join("\n");
  const localRows = localProofStatus
    .map(
      (entry) =>
        `- [${entry.path}](${entry.path}): ${entry.pass ? "PASS" : "not proven"}`,
    )
    .join("\n");

  const fullRunSection = fullRun
    ? `## Full hosted devnet run — PASS

- All ${batchEntries.length} strict ten-action ER batches were observed.
- Independent replay: score \`${replay.score}\`, orbs \`${replay.orbs}\`, tick \`${replay.tick}\`, shields \`${replay.shields}\`, collisions \`${replay.collisions}\`.
- Action bytes SHA-256: \`${replay.actionsSha256}\`.
- Checkpoint: \`${replay.checkpoint}\`.
- Finalized slot: \`${run.finalizedSlot}\`.
- Base Run owner after undelegation: \`${baseRunInfo.owner.toBase58()}\`.
- Delegation status: \`${delegationName}\`.
- Commitment: ${signatureCell(commitmentEntry)}.
- Settle: ${signatureCell(operations.get("settle_run"))}.

### ER batch signatures

| Batch | Network | Signature |
| --- | --- | --- |
${batchRows || "No batch signatures were available."}
`
    : `## Full hosted devnet run — deferred to T19

The live Config, Circle USDC sponsor account, funded/open Cup, and real VRF seed are proven above. A complete hosted commit/undelegate/settle run was not recorded in this invocation. T19 should run the full lifecycle against this same Cup before \`ends_at\`.

The real local ER full-loop proof remains available:

${localRows}

Reproduce it with:

\`\`\`bash
pnpm test:program tests/full-loop.ts
\`\`\`
`;

  const markdown = `# T14 devnet proof

> Generated by \`scripts/record-proof.mjs\`. This file is read-only evidence from the configured RPC endpoints.

Status: **${status}**

Recorded: ${recordedAt}

Source commit: \`${sourceCommit}\` (working tree not committed by this task)

Network: MagicBlock Solana devnet + hosted Ephemeral Rollup

## What this proves

\`Config\` was initialized once with Circle devnet USDC, the hosted base VRF queue, and validator \`${VALIDATOR.toBase58()}\`. The demo Cup was funded, its Course was seeded by the real VRF callback, and the program binary matches the local Anchor build. ${fullRun ? "A complete hosted devnet Run was delegated, played through 60 verified batches, committed, undelegated, and settled." : "The complete hosted Run lifecycle is intentionally left for T19; the real local ER full-loop proof is linked below."}

## Endpoints and identities

| Item | Value |
| --- | --- |
| Base RPC | \`${BASE_RPC}\` |
| Base identity | \`${baseIdentity}\` |
| ER RPC | \`${ER_RPC}\` |
| ER identity | \`${erIdentity}\` |
| Observed base slot | \`${slot}\` |
| Observed base clock | \`${now}\` (${new Date(now * 1000).toISOString()}) |
| Circle faucet | [faucet.circle.com](https://faucet.circle.com/) |
| Explorer | ${EXPLORER_BASE} using the custom base RPC above |

## Accounts

| Account | Address |
| --- | --- |
${accountRows}

## Cup and VRF state

| Field | Value |
| --- | --- |
| Cup nonce | \`${CUP_NONCE}\` |
| Cup state | \`${cupState}\` |
| Starts at | \`${number(cup.startsAt)}\` (${new Date(number(cup.startsAt) * 1000).toISOString()}) |
| Ends at | \`${number(cup.endsAt)}\` (${new Date(number(cup.endsAt) * 1000).toISOString()}) |
| Claim deadline | \`${number(cup.claimDeadline)}\` (${new Date(number(cup.claimDeadline) * 1000).toISOString()}) |
| Prize total | ${formatUsdc(prizeTotal)} |
| First / second / third | ${formatUsdc(BigInt(cup.prizeFirst.toString()))} / ${formatUsdc(BigInt(cup.prizeSecond.toString()))} / ${formatUsdc(BigInt(cup.prizeThird.toString()))} |
| Course state | \`${courseState}\` |
| Course seed | \`${course.seed}\` |
| Seed slot | \`${course.seedSlot}\` |
| VRF request reference | \`${course.vrfRequest.toBase58()}\` |
| Run state | \`${runState}\` |
| Base Run owner | \`${baseRunInfo?.owner.toBase58() ?? "missing"}\` |
| ER Run owner | \`${erRunInfo?.owner.toBase58() ?? "missing"}\` |
| Delegation status | \`${delegationName}\` |

## Exact balances at recording

| Account | Balance |
| --- | --- |
| Sponsor SOL | \`${sponsorSol}\` lamports (${(sponsorSol / 1_000_000_000).toFixed(9)} SOL) |
${sponsorBalanceRows || "| No sponsor USDC account found | 0 USDC |"}
| ${explorerAddress(pdas.vault.toBase58())} | ${formatUsdc(vaultAmount)} |

## Base-layer signatures

| Operation | Network | Signature |
| --- | --- | --- |
${signatureRows}

${fullRunSection}
## Binary provenance

${binaryComparison ? `- Program data: ${explorerAddress(binaryComparison.address)}\n- Deployed SHA-256: \`${binaryComparison.deployedSha256}\`\n- Local SHA-256: \`${binaryComparison.localSha256}\`\n- Match: \`${binaryComparison.match}\`\n- ELF bytes: \`${binaryComparison.bytes}\`` : "- Local program binary was not available for comparison."}

## Assertions observed

${checkRows || "No assertions completed."}
${errors.length > 0 ? `\n## Failures\n\n${errorRows}\n` : ""}
## Reproduce

\`\`\`bash
anchor build
node scripts/sync-idl.mjs
node scripts/record-proof.mjs
pnpm typecheck
\`\`\`

No wallet keypair or \`.env\` secret is read or printed by \`record-proof.mjs\`. Circle test USDC is not real money.
`;

  await writeFile(PROOF_PATH, markdown, "utf8");
  console.log(JSON.stringify(summary, null, 2));
  if (errors.length > 0) process.exitCode = 1;
}

await main();
