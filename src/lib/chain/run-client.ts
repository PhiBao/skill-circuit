import type { SessionWalletInterface } from "@magicblock-labs/gum-react-sdk";
import {
  GetCommitmentSignature,
  MAGIC_CONTEXT_ID,
  MAGIC_PROGRAM_ID,
} from "@magicblock-labs/ephemeral-rollups-sdk";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { baseConnection, erConnection } from "@/lib/chain/connections";
import {
  configPda,
  cupAccounts,
  entryPda,
  getProgram,
  profilePda,
  programId,
  runPda,
} from "@/lib/chain/program";

export type VerifiedRunStage =
  | "checking"
  | "profile"
  | "session"
  | "starting"
  | "delegating"
  | "ready"
  | "batch"
  | "finalizing"
  | "committing"
  | "settling"
  | "settled"
  | "error";

export interface VerifiedRunStatus {
  stage: VerifiedRunStage;
  message: string;
  batchIndex?: number;
  batchCount?: number;
}

export interface VerifiedRunHandle {
  run: PublicKey;
  attempt: number;
  seed: bigint;
  submitBatch: (batchIndex: number, actions: readonly number[]) => Promise<void>;
  finalizeAndSettle: () => Promise<VerifiedRunReceipt>;
}

export interface VerifiedRunReceipt {
  run: string;
  attempt: number;
  seed: string;
  startSignature: string;
  delegateSignature: string;
  batchSignatures: string[];
  finalizeSignature: string;
  commitmentSignature: string;
  settleSignature: string;
}

interface PrepareParams {
  wallet: AnchorWallet;
  session: SessionWalletInterface;
  cupAddress: string;
  onStatus: (status: VerifiedRunStatus) => void;
}

const sleep = (ms: number) => new Promise<void>((resolve) => globalThis.setTimeout(resolve, ms));

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function confirmSignature(connection: typeof baseConnection, signature: string, timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const [status, transaction] = await Promise.all([
      connection.getSignatureStatus(signature),
      connection.getTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 1,
      }),
    ]);
    if (status?.value?.err) throw new Error(`Transaction ${signature} failed`);
    if (transaction?.meta) {
      if (transaction.meta.err) throw new Error(`Transaction ${signature} failed`);
      return;
    }
    if (status?.value?.confirmationStatus === "confirmed") return;
    await sleep(250);
  }
  throw new Error(`Transaction ${signature} was not confirmed`);
}

async function readErRun(run: PublicKey) {
  const program = getProgram(undefined, erConnection);
  return (program.account as any).run.fetch(run);
}

export async function prepareVerifiedRun({
  wallet,
  session,
  cupAddress,
  onStatus,
}: PrepareParams): Promise<VerifiedRunHandle> {
  onStatus({ stage: "checking", message: "Reading cup and profile" });
  const baseProgram = getProgram(wallet);
  const cupKey = new PublicKey(cupAddress);
  const cup = await (baseProgram.account as any).cup.fetch(cupKey);
  const sponsor = cup.sponsor as PublicKey;
  const nonce = BigInt(cup.nonce.toString());
  const { course, leaderboard } = cupAccounts(sponsor, nonce);
  const courseAccount = await (baseProgram.account as any).course.fetch(course);
  if (cup.state.open === undefined) throw new Error("This cup is not open");
  if (courseAccount.state.seeded === undefined) throw new Error("The course seed is still pending");
  if (Math.floor(Date.now() / 1000) >= Number(cup.endsAt)) throw new Error("This cup window has ended");

  const profile = profilePda(wallet.publicKey);
  let profileAccount: any;
  try {
    profileAccount = await (baseProgram.account as any).playerProfile.fetch(profile);
  } catch {
    onStatus({ stage: "profile", message: "Creating player profile" });
    await baseProgram.methods
      .createProfile()
      .accounts({
        wallet: wallet.publicKey,
        profile,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    profileAccount = await (baseProgram.account as any).playerProfile.fetch(profile);
  }
  if (BigInt(profileAccount.ratingPoints.toString()) < BigInt(cup.minRatingPoints.toString())) {
    throw new Error("Your verified rank does not meet this cup's rating gate");
  }

  onStatus({ stage: "session", message: "Preparing scoped session" });
  let activeSession = session;
  let needsSession = !activeSession.sessionToken;
  if (activeSession.sessionToken) {
    try {
      const info = await baseConnection.getAccountInfo(new PublicKey(activeSession.sessionToken), "confirmed");
      const validUntil = info ? Number(info.data.readBigInt64LE(104)) : 0;
      needsSession = validUntil <= Math.floor(Date.now() / 1000) + 120;
    } catch {
      needsSession = true;
    }
  }
  if (needsSession) {
    const created = await activeSession.createSession(programId, 5_000_000, 60);
    if (!created?.sessionToken || !created.publicKey || !created.signTransaction || !created.sendTransaction) {
      throw new Error(created?.error || "Could not create a scoped session");
    }
    activeSession = created;
  }
  if (!activeSession.publicKey || !activeSession.sessionToken || !activeSession.signTransaction || !activeSession.sendTransaction) {
    throw new Error("Session is still loading. Try again in a moment.");
  }
  const sessionKey = activeSession.publicKey;
  const sessionToken = new PublicKey(activeSession.sessionToken);

  const entry = entryPda(cupKey, wallet.publicKey);
  let attempts = 0;
  try {
    const account = await (baseProgram.account as any).playerCupEntry.fetch(entry);
    attempts = Number(account.attempts);
  } catch {
    attempts = 0;
  }
  if (attempts >= 3) throw new Error("All three attempts in this cup are used");
  const attempt = attempts + 1;
  const run = runPda(cupKey, wallet.publicKey, attempt);
  const seed = BigInt(courseAccount.seed.toString());

  onStatus({ stage: "starting", message: `Starting attempt ${attempt} of 3` });
  const startTransaction = await baseProgram.methods
    .startRun(attempt)
    .accounts({
      wallet: wallet.publicKey,
      sessionSigner: sessionKey,
      sessionToken,
      profile,
      cup: cupKey,
      course,
      entry,
      run,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
  startTransaction.feePayer = wallet.publicKey;
  startTransaction.recentBlockhash = (await baseConnection.getLatestBlockhash("confirmed")).blockhash;
  const sessionSigned = await activeSession.signTransaction(startTransaction, baseConnection);
  const startSigned = await wallet.signTransaction(sessionSigned);
  const startSignature = await baseConnection.sendRawTransaction(startSigned.serialize(), {
    skipPreflight: false,
  });
  await confirmSignature(baseConnection, startSignature);

  onStatus({ stage: "delegating", message: "Delegating Run to MagicBlock ER" });
  const sessionBaseProgram = getProgram(activeSession as unknown as AnchorWallet);
  const delegateTransaction = await sessionBaseProgram.methods
    .delegateRun(attempt)
    .accounts({
      payer: sessionKey,
      config: configPda(),
      cup: cupKey,
      player: wallet.publicKey,
      run,
      sessionToken,
    })
    .transaction();
  const delegateSignature = await activeSession.sendTransaction!(delegateTransaction, baseConnection);
  await confirmSignature(baseConnection, delegateSignature);

  const delegationStarted = Date.now();
  while (Date.now() - delegationStarted < 60_000) {
    try {
      const delegated = await readErRun(run);
      if (delegated.state.delegated !== undefined) break;
    } catch {
      // The base delegation and ER projection are asynchronous.
    }
    await sleep(250);
  }
  const delegated = await readErRun(run);
  if (delegated.state.delegated === undefined) throw new Error("Run did not become visible on the ER");

  const batchSignatures: string[] = [];
  let queuedBatch = 0;
  let queue: Promise<void> = Promise.resolve();
  let queueError: unknown = null;
  const erSessionProgram = getProgram(activeSession as unknown as AnchorWallet, erConnection);

  const submitBatch = (batchIndex: number, actions: readonly number[]) => {
    if (batchIndex !== queuedBatch) {
      return Promise.reject(new Error(`Batch ${batchIndex} arrived out of order; expected ${queuedBatch}`));
    }
    queuedBatch += 1;
    const task = (queueError ? Promise.reject(queueError) : queue).then(async () => {
      onStatus({
        stage: "batch",
        message: `Submitting ER batch ${batchIndex + 1}`,
        batchIndex,
        batchCount: batchSignatures.length,
      });
      const signature = await submitBatchWithRetry(
        erSessionProgram,
        activeSession,
        run,
        sessionToken,
        batchIndex,
        actions,
      );
      batchSignatures[batchIndex] = signature;
    });
    queue = task.catch((error) => {
      queueError = error;
      throw error;
    });
    return task;
  };

  const finalizeAndSettle = async (): Promise<VerifiedRunReceipt> => {
    await queue;
    onStatus({ stage: "finalizing", message: "Finalizing the ER run" });
    const finalErRun = await readErRun(run);
    if (finalErRun.state.finalized !== undefined) {
      throw new Error("Run was already finalized before commit");
    }
    const finalizeTransaction = await erSessionProgram.methods
      .finalizeRun()
      .accounts({
        payer: sessionKey,
        run,
        sessionToken,
        magicProgram: MAGIC_PROGRAM_ID,
        magicContext: MAGIC_CONTEXT_ID,
      })
      .transaction();
    const finalizeSignature = await activeSession.sendTransaction!(finalizeTransaction, erConnection);
    await confirmSignature(erConnection, finalizeSignature);

    onStatus({ stage: "committing", message: "Committing and undelegating to base" });
    const commitmentSignature = await GetCommitmentSignature(finalizeSignature, erConnection);
    await confirmSignature(baseConnection, commitmentSignature);
    const restoreStarted = Date.now();
    while (Date.now() - restoreStarted < 60_000) {
      try {
        const info = await baseConnection.getAccountInfo(run, "confirmed");
        if (info?.owner.equals(programId)) {
          const restored = await (baseProgram.account as any).run.fetch(run);
          if (restored.state.finalized !== undefined) break;
        }
      } catch {
        // Ownership and account projection can land in separate observations.
      }
      await sleep(250);
    }
    const restored = await (baseProgram.account as any).run.fetch(run);
    if (restored.state.finalized === undefined) throw new Error("Finalized Run was not restored on base");

    onStatus({ stage: "settling", message: "Settling rank on base" });
    const settleTransaction = await sessionBaseProgram.methods
      .settleRun()
      .accounts({
        payer: sessionKey,
        run,
        cup: cupKey,
        profile,
        entry,
        leaderboard,
      })
      .transaction();
    const settleSignature = await activeSession.sendTransaction!(settleTransaction, baseConnection);
    await confirmSignature(baseConnection, settleSignature);
    const settled = await (baseProgram.account as any).run.fetch(run);
    if (settled.state.settled === undefined) throw new Error("Settlement did not land on base");
    onStatus({ stage: "settled", message: "Run settled and rank posted", batchCount: batchSignatures.length });

    return {
      run: run.toBase58(),
      attempt,
      seed: seed.toString(),
      startSignature,
      delegateSignature,
      batchSignatures: [...batchSignatures],
      finalizeSignature,
      commitmentSignature,
      settleSignature,
    };
  };

  onStatus({ stage: "ready", message: "ER ready · no wallet popups during play", batchCount: 0 });
  return { run, attempt, seed, submitBatch, finalizeAndSettle };
}

export async function fetchUnsettledAttempts(cupAddress: string, player: PublicKey) {
  const cupKey = new PublicKey(cupAddress);
  const program = getProgram();
  const unsettled: number[] = [];
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const run = runPda(cupKey, player, attempt);
    const info = await baseConnection.getAccountInfo(run, "confirmed");
    if (!info || !info.owner.equals(programId)) continue;
    const account = await (program.account as any).run.fetch(run);
    if (account.state.active !== undefined || account.state.delegated !== undefined) unsettled.push(attempt);
  }
  return unsettled;
}

async function submitBatchWithRetry(
  program: ReturnType<typeof getProgram>,
  session: SessionWalletInterface,
  run: PublicKey,
  sessionToken: PublicKey,
  batchIndex: number,
  actions: readonly number[],
) {
  let lastError: unknown;
  let sentSignature: string | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    sentSignature = undefined;
    try {
      const transaction = await program.methods
        .submitBatch(batchIndex, Buffer.from(actions))
        .accounts({ payer: session.publicKey!, run, sessionToken })
        .transaction();
      sentSignature = await session.sendTransaction!(transaction, erConnection);
      await confirmSignature(erConnection, sentSignature);
      return sentSignature;
    } catch (error) {
      lastError = error;
      try {
        const current = await readErRun(run);
        if (Number(current.nextBatch) > batchIndex) {
          if (sentSignature) return sentSignature;
          const recent = await erConnection.getSignaturesForAddress(run, { limit: 10 });
          const landed = recent.find((item) => !item.err);
          if (landed) return landed.signature;
        }
      } catch {
        // The ER read can fail while the transaction is still propagating.
      }
      if (attempt < 2) await sleep(250 * 2 ** attempt);
    }
  }
  throw new Error(`ER batch ${batchIndex} failed: ${errorMessage(lastError)}`);
}
