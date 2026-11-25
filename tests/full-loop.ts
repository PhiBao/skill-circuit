import { beforeAll, describe, expect, it } from "vitest";
import * as anchor from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  advanceBatch,
  checkpointHex,
  createGameState,
} from "../src/lib/game/engine";
import {
  DELEGATION_PROGRAM_ID,
  ENDPOINTS,
  SESSION_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  VALIDATOR,
  VRF_QUEUE,
  assertRunAccountSize,
  assertRunMatches,
  assertSingleSigner,
  assertUndelegated,
  chunk,
  claimPrize,
  closeCup,
  commitmentSignatureWithRetry,
  configPda,
  createAta,
  createBaseConnection,
  createCup,
  createErConnection,
  createGumSession,
  createMint,
  createProfile,
  createProgram,
  createTokenAccount,
  cupPdas,
  delegateRun,
  deployTemporaryProgram,
  entryPda,
  ensureDeployerFunded,
  finalizeSessionRun,
  formatError,
  fundAndOpenCup,
  mintTo,
  planOrbRun,
  prepareTemporaryProgram,
  purgeExpiredVrfQueue,
  reclaimUnclaimed,
  replayActions,
  requestCourseSeed,
  rpcClock,
  rpcIdentity,
  runPda,
  settleRun,
  startLocalStack,
  startRun,
  stopLocalStack,
  submitSessionBatch,
  tokenBalance,
  transferLamports,
  waitForClock,
  waitForDelegatedRun,
  waitForFinalizedBaseRun,
  waitForBaseCommitment,
  waitForSeededCourse,
  type LocalStack,
  type TemporaryProgram,
} from "./helpers/local-er";

const CACHE_ROOT =
  process.env.LOCAL_ER_WORKSPACE_ROOT ??
  join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "skill-circuit");
const WORKSPACE =
  process.env.FULL_LOOP_TEMP_WORKSPACE ??
  join(CACHE_ROOT, "t13-full-loop-workspace");
const PRIZE = 1_000_000n;

interface FullLoopRecord {
  pass: boolean;
  stage: string;
  error?: string;
  programId?: string;
  cup?: string;
  run?: string;
  courseSeed?: string;
  score?: number;
  checkpoint?: string;
  commitmentSignature?: string;
  signatures: Record<string, string>;
  checks: string[];
}

const record: FullLoopRecord = {
  pass: false,
  stage: "prepare",
  signatures: {},
  checks: [],
};

async function fetchRun(program: anchor.Program, run: PublicKey) {
  return (program.account as any).run.fetch(run);
}

describe("T13 real local ER full lifecycle", () => {
  let stack: LocalStack | undefined;
  let temporary: TemporaryProgram | undefined;

  beforeAll(async () => {
    try {
      record.stage = "build_and_start_local_stack";
      temporary = prepareTemporaryProgram(WORKSPACE);
      record.programId = temporary.programId.toBase58();
      stack = await startLocalStack(
        temporary.workspace,
        temporary.deployerPath,
        "full-loop",
      );

      const baseConnection = createBaseConnection();
      const erConnection = createErConnection();
      const erIdentity = await rpcIdentity(ENDPOINTS.erRpc);
      expect(erIdentity).toBe(VALIDATOR.toBase58());
      await ensureDeployerFunded(baseConnection, temporary);
      record.signatures.program_deploy = deployTemporaryProgram(temporary);

      const program = createProgram(
        temporary.idl,
        baseConnection,
        temporary.deployer,
      );
      const erProgram = createProgram(
        temporary.idl,
        erConnection,
        temporary.deployer,
      );

      record.stage = "purge_vrf_queue";
      const queueInfo = await baseConnection.getAccountInfo(
        VRF_QUEUE,
        "confirmed",
      );
      expect(queueInfo).not.toBeNull();
      if (queueInfo!.data.readUInt32LE(8) > 0) {
        try {
          record.signatures.purge_expired_vrf_queue =
            await purgeExpiredVrfQueue(baseConnection, temporary.deployer);
        } catch (error) {
          record.checks.push(
            `Inherited active devnet VRF requests were left untouched: ${formatError(error)}`,
          );
        }
      }

      record.stage = "config_and_mint";
      const mint = Keypair.generate();
      record.signatures.create_mint = await createMint(
        baseConnection,
        temporary.deployer,
        mint,
      );
      const config = configPda(temporary.programId);
      record.signatures.initialize_config = await program.methods
        .initializeConfig(mint.publicKey, VRF_QUEUE, VALIDATOR)
        .accounts({
          authority: temporary.deployer.publicKey,
          config,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      const storedConfig = await (program.account as any).config.fetch(config);
      expect(storedConfig.authority.equals(temporary.deployer.publicKey)).toBe(true);
      expect(storedConfig.usdcMint.equals(mint.publicKey)).toBe(true);
      expect(storedConfig.vrfQueue.equals(VRF_QUEUE)).toBe(true);
      expect(storedConfig.erValidator.equals(VALIDATOR)).toBe(true);

      const sponsorTokenAccount = await createTokenAccount(
        baseConnection,
        temporary.deployer,
        mint.publicKey,
        temporary.deployer.publicKey,
      );
      record.signatures.mint_prize = await mintTo(
        baseConnection,
        temporary.deployer,
        mint.publicKey,
        sponsorTokenAccount,
        PRIZE,
      );

      record.stage = "cup_seed_fund_open";
      const clock = await rpcClock(baseConnection);
      const startsAt = clock.unixTimestamp - 30;
      const endsAt = clock.unixTimestamp + 120;
      const claimDeadline = endsAt + 30;
      const pdas = cupPdas(temporary.programId, temporary.deployer.publicKey, 0n);
      record.cup = pdas.cup.toBase58();
      record.signatures.create_cup = (
        await createCup({
          program,
          sponsor: temporary.deployer,
          config,
          mint: mint.publicKey,
          nonce: 0n,
          prizeTotal: PRIZE,
          startsAt,
          endsAt,
          claimDeadline,
        })
      ).signature;
      record.signatures.request_course_seed = await requestCourseSeed({
        program,
        payer: temporary.deployer,
        config,
        cup: pdas.cup,
        course: pdas.course,
      });
      const course = await waitForSeededCourse(program, pdas.course);
      record.courseSeed = course.seed.toString();
      const courseSignatures = await baseConnection.getSignaturesForAddress(
        pdas.course,
        { limit: 20 },
      );
      const callbackSignature = courseSignatures.find(
        (entry) =>
          entry.signature !== record.signatures.create_cup &&
          entry.signature !== record.signatures.request_course_seed,
      )?.signature;
      if (callbackSignature) record.signatures.vrf_callback = callbackSignature;
      expect(course.state.seeded).toBeDefined();
      expect(Number(course.seedSlot)).toBeGreaterThan(0);

      const funded = await fundAndOpenCup({
        program,
        sponsor: temporary.deployer,
        config,
        mint: mint.publicKey,
        sponsorTokenAccount,
        cup: pdas.cup,
        course: pdas.course,
        vault: pdas.vault,
      });
      record.signatures.fund_cup = funded.fundSignature;
      record.signatures.open_cup = funded.openSignature;
      expect(await tokenBalance(baseConnection, pdas.vault)).toBe(PRIZE);
      expect((await (program.account as any).cup.fetch(pdas.cup)).state).toEqual({
        open: {},
      });
      record.checks.push(
        "Config, custom mint, Cup, real base VRF seed, exact escrow funding, and Open transition completed.",
      );

      record.stage = "profile_session_run_delegate";
      const profile = await createProfile(program, temporary.deployer);
      record.signatures.create_profile = profile.signature;
      const session = await createGumSession({
        connection: baseConnection,
        authority: temporary.deployer,
        targetProgram: temporary.programId,
        validUntil: (await rpcClock(baseConnection)).unixTimestamp + 3_600,
      });
      record.signatures.create_gum_session = session.signature;
      const entry = entryPda(
        temporary.programId,
        pdas.cup,
        temporary.deployer.publicKey,
      );
      const run = runPda(
        temporary.programId,
        pdas.cup,
        temporary.deployer.publicKey,
        1,
      );
      record.run = run.toBase58();
      record.signatures.start_run = await startRun({
        program,
        connection: baseConnection,
        wallet: temporary.deployer,
        profile: profile.profile,
        cup: pdas.cup,
        course: pdas.course,
        entry,
        run,
        attempt: 1,
        session,
      });
      record.signatures.delegate_run = await delegateRun({
        program,
        connection: baseConnection,
        config,
        cup: pdas.cup,
        player: temporary.deployer.publicKey,
        run,
        attempt: 1,
        session,
      });
      await assertSingleSigner(
        baseConnection,
        record.signatures.delegate_run,
        session.sessionSigner.publicKey,
      );
      const delegatedBaseInfo = await baseConnection.getAccountInfo(run, "confirmed");
      expect(delegatedBaseInfo?.owner.equals(DELEGATION_PROGRAM_ID)).toBe(true);
      assertRunAccountSize(delegatedBaseInfo);
      for (const address of [config, pdas.cup, pdas.course, profile.profile, entry]) {
        expect(
          (await baseConnection.getAccountInfo(address, "confirmed"))?.owner.equals(
            temporary.programId,
          ),
        ).toBe(true);
      }
      expect(
        (await baseConnection.getAccountInfo(pdas.vault, "confirmed"))?.owner.equals(
          TOKEN_PROGRAM_ID,
        ),
      ).toBe(true);
      expect(
        (await baseConnection.getAccountInfo(session.sessionToken, "confirmed"))
          ?.owner.equals(SESSION_PROGRAM_ID),
      ).toBe(true);
      await waitForDelegatedRun(erProgram, run);
      record.checks.push(
        `Gum session delegated only Run; its ${delegatedBaseInfo!.data.length}-byte account is below the 10,240-byte delegation limit and decoded on the configured ER.`,
      );

      record.stage = "sixty_batches";
      const seed = BigInt(record.courseSeed!);
      const actions = planOrbRun(seed);
      const batches = chunk(actions);
      expect(batches).toHaveLength(60);
      const expected = replayActions(seed, actions);
      expect(expected.finished).toBe(true);
      expect(expected.score).toBe(3_100);
      expect(expected.orbs).toBe(100);
      let game = createGameState(seed);
      for (const [batchIndex, batch] of batches.entries()) {
        const name = `batch_${String(batchIndex).padStart(2, "0")}`;
        record.signatures[name] = await submitSessionBatch({
          program: erProgram,
          connection: erConnection,
          run,
          session,
          batchIndex,
          actions: batch,
        });
        game = advanceBatch(game, seed, batchIndex, batch);
        assertRunMatches(await fetchRun(erProgram, run), game, batchIndex + 1);
      }
      await assertSingleSigner(
        erConnection,
        record.signatures.batch_00,
        session.sessionSigner.publicKey,
      );
      record.score = game.score;
      record.checkpoint = checkpointHex(game);
      record.checks.push(
        `All 60 ten-action batches matched independent TypeScript replay: score ${game.score}, orbs ${game.orbs}, tick ${game.tick}, checkpoint ${record.checkpoint}.`,
      );

      record.stage = "finalize_commit_undelegate";
      record.signatures.finalize_run = await finalizeSessionRun({
        program: erProgram,
        connection: erConnection,
        run,
        session,
      });
      await assertSingleSigner(
        erConnection,
        record.signatures.finalize_run,
        session.sessionSigner.publicKey,
      );
      const commitment = await commitmentSignatureWithRetry(
        erConnection,
        record.signatures.finalize_run,
      );
      record.commitmentSignature = commitment.signature;
      record.signatures.commitment = commitment.signature;
      if (commitment.scheduledSignature) {
        record.signatures.scheduled_commit = commitment.scheduledSignature;
      }
      await waitForBaseCommitment(baseConnection, commitment.signature);
      const baseRun = await waitForFinalizedBaseRun(program, baseConnection, run);
      expect(Number(baseRun.finalizedSlot)).toBeGreaterThan(0);
      assertRunMatches(baseRun, expected, 60);
      await assertUndelegated(baseConnection, run);
      expect(
        (await baseConnection.getAccountInfo(run, "confirmed"))?.owner.equals(
          temporary.programId,
        ),
      ).toBe(true);
      record.checks.push(
        "Finalization atomically committed and undelegated Run; base ownership, finalized slot, score, and checkpoint match replay.",
      );

      record.stage = "settle_close_claim_reclaim";
      const settler = Keypair.generate();
      record.signatures.fund_settler = await transferLamports(
        baseConnection,
        temporary.deployer,
        settler.publicKey,
        1_000_000_000,
      );
      record.signatures.settle_run = await settleRun({
        program,
        connection: baseConnection,
        payer: settler,
        run,
        cup: pdas.cup,
        profile: profile.profile,
        entry,
        leaderboard: pdas.leaderboard,
      });
      const settledRun = await fetchRun(program, run);
      const settledEntry = await (program.account as any).playerCupEntry.fetch(entry);
      const settledProfile = await (program.account as any).playerProfile.fetch(
        profile.profile,
      );
      const settledBoard = await (program.account as any).cupLeaderboard.fetch(
        pdas.leaderboard,
      );
      expect(settledRun.state.settled).toBeDefined();
      expect(Number(settledEntry.settledRuns)).toBe(1);
      expect(Number(settledProfile.verifiedRuns)).toBe(1);
      expect(Number(settledProfile.ratingPoints)).toBe(3_100);
      expect(settledBoard.entries[0].run.equals(run)).toBe(true);
      expect(settledBoard.entries[0].claimed).toBe(false);
      record.checks.push(
        "An unrelated permissionless settler certified the finalized Run and updated portable rank exactly once.",
      );

      await waitForClock(baseConnection, endsAt);
      record.signatures.close_cup = await closeCup(program, pdas.cup);
      expect((await (program.account as any).cup.fetch(pdas.cup)).state).toEqual({
        closed: {},
      });

      const winnerAta = await createAta(
        baseConnection,
        temporary.deployer,
        mint.publicKey,
        temporary.deployer.publicKey,
      );
      const winnerBefore = await tokenBalance(baseConnection, winnerAta);
      const vaultBeforeClaim = await tokenBalance(baseConnection, pdas.vault);
      record.signatures.claim_prize = await claimPrize({
        program,
        wallet: temporary.deployer,
        profile: profile.profile,
        cup: pdas.cup,
        leaderboard: pdas.leaderboard,
        mint: mint.publicKey,
        vault: pdas.vault,
        winnerTokenAccount: winnerAta,
      });
      expect(vaultBeforeClaim).toBe(PRIZE);
      expect(await tokenBalance(baseConnection, pdas.vault)).toBe(PRIZE / 2n);
      expect(
        (await tokenBalance(baseConnection, winnerAta)) - winnerBefore,
      ).toBe(PRIZE / 2n);
      const claimedBoard = await (program.account as any).cupLeaderboard.fetch(
        pdas.leaderboard,
      );
      const claimedProfile = await (program.account as any).playerProfile.fetch(
        profile.profile,
      );
      expect(claimedBoard.entries[0].claimed).toBe(true);
      expect(Number(claimedProfile.ratingPoints)).toBe(3_200);
      expect(Number(claimedProfile.podiums)).toBe(1);

      await waitForClock(baseConnection, claimDeadline);
      const sponsorBeforeReclaim = await tokenBalance(
        baseConnection,
        sponsorTokenAccount,
      );
      record.signatures.reclaim_unclaimed = await reclaimUnclaimed({
        program,
        sponsor: temporary.deployer,
        config,
        mint: mint.publicKey,
        cup: pdas.cup,
        sponsorTokenAccount,
        vault: pdas.vault,
      });
      expect(await tokenBalance(baseConnection, pdas.vault)).toBe(0n);
      expect(
        (await tokenBalance(baseConnection, sponsorTokenAccount)) -
          sponsorBeforeReclaim,
      ).toBe(PRIZE / 2n);
      expect((await (program.account as any).cup.fetch(pdas.cup)).state).toEqual({
        closed: {},
      });
      record.checks.push(
        "Closed Cup paid the winner's canonical ATA once, then after the claim deadline returned only the 500,000-unit remainder to the sponsor.",
      );

      record.stage = "complete";
      record.pass = true;
      console.log(
        `T13 full-loop PASS ${JSON.stringify({
          programId: record.programId,
          cup: record.cup,
          run: record.run,
          courseSeed: record.courseSeed,
          score: record.score,
          checkpoint: record.checkpoint,
          commitmentSignature: record.commitmentSignature,
          signatures: record.signatures,
        })}`,
      );
    } catch (error) {
      record.error = formatError(error);
      console.error(`T13 full-loop FAIL at ${record.stage}\n${record.error}`);
      throw error;
    } finally {
      stopLocalStack(stack);
    }
  }, 900_000);

  it("records the complete real local lifecycle", () => {
    expect(record.pass).toBe(true);
    expect(record.programId).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,}$/);
    expect(record.signatures.batch_00).toMatch(
      /^[1-9A-HJ-NP-Za-km-z]{32,}$/,
    );
    expect(record.signatures.batch_59).toMatch(
      /^[1-9A-HJ-NP-Za-km-z]{32,}$/,
    );
    expect(record.signatures.finalize_run).toMatch(
      /^[1-9A-HJ-NP-Za-km-z]{32,}$/,
    );
    expect(record.commitmentSignature).toMatch(
      /^[1-9A-HJ-NP-Za-km-z]{32,}$/,
    );
    expect(record.signatures.settle_run).toBeDefined();
    expect(record.signatures.close_cup).toBeDefined();
    expect(record.signatures.claim_prize).toBeDefined();
    expect(record.signatures.reclaim_unclaimed).toBeDefined();
    expect(record.score).toBe(3_100);
    expect(record.checks.length).toBeGreaterThanOrEqual(6);
  });
});
