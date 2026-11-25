import { GetCommitmentSignature } from "@magicblock-labs/ephemeral-rollups-sdk";
import { PublicKey } from "@solana/web3.js";
import idl from "./idl/skill_circuit.json";
import { baseConnection, erConnection } from "@/lib/chain/connections";
import { getProgram } from "@/lib/chain/program";

export interface ProofBatch {
  index: number;
  signature: string;
  slot: number;
  actions: number[];
}

export interface ProofView {
  run: string;
  cup: string;
  course: string;
  profile: string;
  player: string;
  attempt: number;
  state: string;
  seed: string;
  score: number;
  checkpoint: string;
  tick: number;
  nextBatch: number;
  sessionKey: string;
  sessionToken: string;
  erValidator: string;
  vrfRequest: string;
  startSignature?: string;
  delegateSignature?: string;
  vrfSignature?: string;
  finalizeSignature?: string;
  commitmentSignature?: string;
  settleSignature?: string;
  batches: ProofBatch[];
}

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const SUBMIT_BATCH_DISCRIMINATOR = Buffer.from(
  (idl.instructions as any[]).find((instruction) => instruction.name === "submit_batch").discriminator,
);

export function decodeBase58(value: string) {
  let bytes: number[] = [];
  for (const character of value) {
    const digit = BASE58_ALPHABET.indexOf(character);
    if (digit < 0) throw new Error("Invalid base58 transaction data");
    let carry = digit;
    for (let index = 0; index < bytes.length; index += 1) {
      carry += bytes[index] * 58;
      bytes[index] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const character of value) {
    if (character !== "1") break;
    bytes.push(0);
  }
  return Buffer.from(bytes.reverse());
}

function normalizeInstruction(name: string) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toLowerCase();
}

function instructionNames(logs: string[] | null | undefined = []) {
  return [...(logs?.join("\n") ?? "").matchAll(/Instruction: ([A-Za-z0-9_]+)/g)].map((match) =>
    normalizeInstruction(match[1]),
  );
}

async function collectHistory(addresses: PublicKey[]) {
  const signatures = new Map<string, number>();
  for (const address of addresses) {
    const entries = await baseConnection.getSignaturesForAddress(address, { limit: 100 });
    for (const entry of entries) signatures.set(entry.signature, entry.slot ?? 0);
  }
  const output = new Map<string, { signature: string; slot: number; logs: string[] }>();
  let cursor = 0;
  const worker = async () => {
    while (cursor < signatures.size) {
      const [signature, slot] = [...signatures.entries()][cursor];
      cursor += 1;
      const transaction = await baseConnection.getParsedTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 1,
      });
      output.set(signature, {
        signature,
        slot: transaction?.slot ?? slot,
        logs: transaction?.meta?.logMessages ?? [],
      });
    }
  };
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  return output;
}

function findOperation(history: Map<string, { signature: string; slot: number; logs: string[] }>, name: string) {
  for (const entry of history.values()) {
    if (instructionNames(entry.logs).includes(name)) return entry.signature;
  }
  return undefined;
}

export function decodeBatch(transaction: any): { index: number; actions: number[] } | null {
  const instructions = transaction?.transaction?.message?.instructions ?? [];
  for (const instruction of instructions) {
    const instructionProgram = typeof instruction.programId === "string"
      ? instruction.programId
      : instruction.programId?.toBase58();
    if (instructionProgram !== idl.address || typeof instruction.data !== "string") continue;
    const data = decodeBase58(instruction.data);
    if (!data.subarray(0, 8).equals(SUBMIT_BATCH_DISCRIMINATOR)) continue;
    const index = data.readUInt16LE(8);
    const length = data.readUInt32LE(10);
    return { index, actions: [...data.subarray(14, 14 + length)] };
  }
  return null;
}

export async function fetchProofView(runAddress: string): Promise<ProofView> {
  const runKey = new PublicKey(runAddress);
  const program = getProgram();
  const run = await (program.account as any).run.fetch(runKey);
  const cupKey = run.cup as PublicKey;
  const courseKey = PublicKey.findProgramAddressSync(
    [Buffer.from("course"), cupKey.toBuffer()],
    program.programId,
  )[0];
  const profileKey = PublicKey.findProgramAddressSync(
    [Buffer.from("profile"), run.player.toBuffer()],
    program.programId,
  )[0];
  const [course] = await Promise.all([
    (program.account as any).course.fetch(courseKey),
  ]);

  const baseHistory = await collectHistory([runKey, courseKey, course.vrfRequest]);
  const erSignatures = await erConnection.getSignaturesForAddress(runKey, { limit: 100 });
  const batches: ProofBatch[] = [];
  let finalizeSignature: string | undefined;
  let cursor = 0;
  const worker = async () => {
    while (cursor < erSignatures.length) {
      const entry = erSignatures[cursor];
      cursor += 1;
      const transaction = await erConnection.getParsedTransaction(entry.signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 1,
      });
      const decoded = decodeBatch(transaction);
      if (decoded) {
        batches.push({
          index: decoded.index,
          signature: entry.signature,
          slot: transaction?.slot ?? entry.slot ?? 0,
          actions: decoded.actions,
        });
      }
      if (instructionNames(transaction?.meta?.logMessages).includes("finalize_run")) {
        finalizeSignature = entry.signature;
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  batches.sort((left, right) => left.index - right.index);

  const expectedBatches = Number(run.nextBatch);
  if (batches.length !== expectedBatches || batches.some((batch, index) => batch.index !== index)) {
    throw new Error(`ER history has ${batches.length} ordered batches; Run expects ${expectedBatches}.`);
  }

  let commitmentSignature: string | undefined;
  if (finalizeSignature) {
    commitmentSignature = await GetCommitmentSignature(finalizeSignature, erConnection);
  }

  return {
    run: runKey.toBase58(),
    cup: cupKey.toBase58(),
    course: courseKey.toBase58(),
    profile: profileKey.toBase58(),
    player: (run.player as PublicKey).toBase58(),
    attempt: Number(run.attempt),
    state: Object.keys(run.state)[0],
    seed: run.courseSeed.toString(),
    score: Number(run.score),
    checkpoint: Buffer.from(run.checkpoint).toString("hex"),
    tick: Number(run.nextTick),
    nextBatch: expectedBatches,
    sessionKey: (run.sessionKey as PublicKey).toBase58(),
    sessionToken: (run.sessionToken as PublicKey).toBase58(),
    erValidator: await loadConfigValidator(program),
    vrfRequest: (course.vrfRequest as PublicKey).toBase58(),
    startSignature: findOperation(baseHistory, "start_run"),
    delegateSignature: findOperation(baseHistory, "delegate_run"),
    vrfSignature: findOperation(baseHistory, "vrf_callback"),
    finalizeSignature,
    commitmentSignature,
    settleSignature: findOperation(baseHistory, "settle_run"),
    batches,
  };
}

async function loadConfigValidator(program: ReturnType<typeof getProgram>) {
  const config = PublicKey.findProgramAddressSync([Buffer.from("config")], program.programId)[0];
  const account = await (program.account as any).config.fetch(config);
  return (account.erValidator as PublicKey).toBase58();
}
