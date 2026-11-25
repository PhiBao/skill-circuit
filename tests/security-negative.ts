import { beforeAll, describe, expect, it } from "vitest";
import * as anchor from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  DelegationStatus,
  getDelegationRecord,
} from "@magicblock-labs/ephemeral-rollups-sdk";
import {
  advanceBatch,
  createGameState,
} from "../src/lib/game/engine";
import {
  DELEGATION_PROGRAM_ID,
  ENDPOINTS,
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
  expectRejected,
  finalizeSessionRun,
  formatError,
  fundAndOpenCup,
  mintTo,
  planOrbRun,
  prepareTemporaryProgram,
  purgeExpiredVrfQueue,
  reclaimUnclaimed,
  requestCourseSeed,
  rpcClock,
  rpcIdentity,
  runPda,
  sendBuiltTransaction,
  settleRun,
  sleep,
  startLocalStack,
  startRun,
  startVrfOracle,
  stopLocalStack,
  stopProcess,
  submitSessionBatch,
  submitWalletBatch,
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
  process.env.SECURITY_TEMP_WORKSPACE ??
  join(CACHE_ROOT, "t13-security-workspace");
const WRONG_VALIDATOR_WORKSPACE =
  process.env.SECURITY_WRONG_VALIDATOR_TEMP_WORKSPACE ??
  join(CACHE_ROOT, "t13-wrong-validator-workspace");
const PRIZE = 1_000_000n;

interface SecurityRecord {
  pass: boolean;
  stage: string;
  error?: string;
  wrongValidatorOutcome?: "rejected" | "delegated-but-unreachable";
  signatures: Record<string, string>;
  checks: string[];
}

const record: SecurityRecord = {
  pass: false,
  stage: "prepare",
  signatures: {},
  checks: [],
};

async function fetchRun(program: anchor.Program, run: PublicKey) {
  return (program.account as any).run.fetch(run);
}

describe("T13 real local ER security negatives", () => {
  let stack: LocalStack | undefined;
  let temporary: TemporaryProgram | undefined;
  let wrongValidatorTemporary: TemporaryProgram | undefined;

  beforeAll(async () => {
    try {
      record.stage = "build_and_start_local_stack";
      temporary = prepareTemporaryProgram(WORKSPACE);
      wrongValidatorTemporary = prepareTemporaryProgram(
        WRONG_VALIDATOR_WORKSPACE,
      );
      stack = await startLocalStack(
        temporary.workspace,
        temporary.deployerPath,
        "security",
      );
      const baseConnection = createBaseConnection();
      const erConnection = createErConnection();
      expect(await rpcIdentity(ENDPOINTS.erRpc)).toBe(VALIDATOR.toBase58());
      await ensureDeployerFunded(baseConnection, temporary);
      await ensureDeployerFunded(baseConnection, wrongValidatorTemporary);
      record.signatures.program_deploy = deployTemporaryProgram(temporary);
      record.signatures.wrong_validator_program_deploy =
        deployTemporaryProgram(wrongValidatorTemporary);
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

      record.stage = "main_config_cup_and_vrf";
      const queueInfo = await baseConnection.getAccountInfo(VRF_QUEUE, "confirmed");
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

      const clock = await rpcClock(baseConnection);
      const startsAt = clock.unixTimestamp - 30;
      const endsAt = clock.unixTimestamp + 120;
      const claimDeadline = endsAt + 60;
      const pdas = cupPdas(temporary.programId, temporary.deployer.publicKey, 0n);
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
      // Pause the real oracle so the spoof is exercised while the authenticated
      // request is still pending, then resume the same oracle for the real callback.
      stopProcess(stack.oracle);
      record.signatures.request_course_seed = await requestCourseSeed({
        program,
        payer: temporary.deployer,
        config,
        cup: pdas.cup,
        course: pdas.course,
      });
      const pendingCourse = await (program.account as any).course.fetch(
        pdas.course,
      );
      expect(pendingCourse.state).toEqual({ pending: {} });
      const requestReference = pendingCourse.vrfRequest;
      expect(requestReference.equals(PublicKey.default)).toBe(false);
      await expectRejected(
        "spoofed_vrf_callback",
        "Invalid VRF callback",
        () =>
          program.methods
            .vrfCallback(
              Array.from(Buffer.alloc(32, 42)),
              pdas.cup,
              requestReference,
            )
            .accounts({
              vrfProgramIdentity: temporary!.deployer.publicKey,
              cup: pdas.cup,
              course: pdas.course,
            })
            .signers([temporary!.deployer])
            .rpc(),
      );
      const stillPending = await (program.account as any).course.fetch(
        pdas.course,
      );
      expect(stillPending.state).toEqual({ pending: {} });
      expect(stillPending.seed.toString()).toBe("0");
      expect(stillPending.vrfRequest.equals(requestReference)).toBe(true);
      const restartedOracle = startVrfOracle(temporary.workspace);
      stack.oracle = restartedOracle.oracle;
      stack.oracleLog = restartedOracle.oracleLog;
      await sleep(1_000);
      record.checks.push(
        "A sponsor-signed spoofed VRF callback rejected with InvalidVrfCallback and left the real request pending.",
      );

      const course = await waitForSeededCourse(program, pdas.course);
      const seed = BigInt(course.seed.toString());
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
      const profile = await createProfile(program, temporary.deployer);
      record.signatures.create_profile = profile.signature;
      const session = await createGumSession({
        connection: baseConnection,
        authority: temporary.deployer,
        targetProgram: temporary.programId,
        validUntil: (await rpcClock(baseConnection)).unixTimestamp + 3_600,
      });
      record.signatures.create_gum_session = session.signature;

      record.stage = "main_run_batch_negatives";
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
      const baseRunInfo = await baseConnection.getAccountInfo(run, "confirmed");
      expect(baseRunInfo?.owner.equals(DELEGATION_PROGRAM_ID)).toBe(true);
      assertRunAccountSize(baseRunInfo);
      await waitForDelegatedRun(erProgram, run);
      const batches = chunk(planOrbRun(seed));
      record.signatures.batch_00 = await submitSessionBatch({
        program: erProgram,
        connection: erConnection,
        run,
        session,
        batchIndex: 0,
        actions: batches[0],
      });
      let game = advanceBatch(createGameState(seed), seed, 0, batches[0]);
      assertRunMatches(await fetchRun(erProgram, run), game, 1);
      await expectRejected("duplicate_batch", "Wrong batch index", () =>
        submitSessionBatch({
          program: erProgram,
          connection: erConnection,
          run,
          session,
          batchIndex: 0,
          actions: batches[0],
        }),
      );
      await expectRejected("out_of_order_batch", "Wrong batch index", () =>
        submitSessionBatch({
          program: erProgram,
          connection: erConnection,
          run,
          session,
          batchIndex: 2,
          actions: batches[2],
        }),
      );
      assertRunMatches(await fetchRun(erProgram, run), game, 1);
      for (let batchIndex = 1; batchIndex < batches.length; batchIndex += 1) {
        record.signatures[
          `batch_${String(batchIndex).padStart(2, "0")}`
        ] = await submitSessionBatch({
          program: erProgram,
          connection: erConnection,
          run,
          session,
          batchIndex,
          actions: batches[batchIndex],
        });
        game = advanceBatch(game, seed, batchIndex, batches[batchIndex]);
        assertRunMatches(
          await fetchRun(erProgram, run),
          game,
          batchIndex + 1,
        );
      }
      expect(game.score).toBe(3_100);
      record.checks.push(
        `Duplicate and out-of-order batches rejected with WrongBatchIndex without changing state; the delegated Run account is exactly ${baseRunInfo!.data.length} bytes and below 10,240.`,
      );

      record.stage = "expired_session";
      const shortSession = await createGumSession({
        connection: baseConnection,
        authority: temporary.deployer,
        targetProgram: temporary.programId,
        validUntil: (await rpcClock(baseConnection)).unixTimestamp + 10,
      });
      record.signatures.create_short_gum_session = shortSession.signature;
      const expiredRun = runPda(
        temporary.programId,
        pdas.cup,
        temporary.deployer.publicKey,
        2,
      );
      record.signatures.expired_run_start = await startRun({
        program,
        connection: baseConnection,
        wallet: temporary.deployer,
        profile: profile.profile,
        cup: pdas.cup,
        course: pdas.course,
        entry,
        run: expiredRun,
        attempt: 2,
        session: shortSession,
      });
      record.signatures.expired_run_delegate = await delegateRun({
        program,
        connection: baseConnection,
        config,
        cup: pdas.cup,
        player: temporary.deployer.publicKey,
        run: expiredRun,
        attempt: 2,
        session: shortSession,
      });
      await waitForDelegatedRun(erProgram, expiredRun);
      await waitForClock(baseConnection, shortSession.validUntil);
      await expectRejected(
        "expired_session",
        "Invalid session signer",
        () =>
          submitSessionBatch({
            program: erProgram,
            connection: erConnection,
            run: expiredRun,
            session: shortSession,
            batchIndex: 0,
            actions: [0],
          }),
      );
      record.signatures.expired_run_wallet_batch = await submitWalletBatch({
        program: erProgram,
        connection: erConnection,
        wallet: temporary.deployer,
        run: expiredRun,
        batchIndex: 0,
        actions: [0],
      });
      record.checks.push(
        "An expired Gum session was rejected while the same delegated Run remained playable by its owner wallet.",
      );

      record.stage = "finalize_and_settle_main_run";
      record.signatures.finalize_run = await finalizeSessionRun({
        program: erProgram,
        connection: erConnection,
        run,
        session,
      });
      const commitment = await commitmentSignatureWithRetry(
        erConnection,
        record.signatures.finalize_run,
      );
      record.signatures.commitment = commitment.signature;
      await waitForBaseCommitment(baseConnection, commitment.signature);
      const finalized = await waitForFinalizedBaseRun(program, baseConnection, run);
      assertRunMatches(finalized, game, 60);
      await assertUndelegated(baseConnection, run);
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

      record.stage = "wrong_validator";
      const wrongValidator = Keypair.generate().publicKey;
      expect(wrongValidator.equals(VALIDATOR)).toBe(false);
      const wrongProgram = createProgram(
        wrongValidatorTemporary.idl,
        baseConnection,
        wrongValidatorTemporary.deployer,
      );
      const wrongMint = Keypair.generate();
      record.signatures.wrong_validator_create_mint = await createMint(
        baseConnection,
        wrongValidatorTemporary.deployer,
        wrongMint,
      );
      const wrongConfig = configPda(wrongValidatorTemporary.programId);
      record.signatures.wrong_validator_initialize_config =
        await wrongProgram.methods
          .initializeConfig(wrongMint.publicKey, VRF_QUEUE, wrongValidator)
          .accounts({
            authority: wrongValidatorTemporary.deployer.publicKey,
            config: wrongConfig,
            systemProgram: SystemProgram.programId,
          })
          .rpc();
      const wrongSponsorTokenAccount = await createTokenAccount(
        baseConnection,
        wrongValidatorTemporary.deployer,
        wrongMint.publicKey,
        wrongValidatorTemporary.deployer.publicKey,
      );
      record.signatures.wrong_validator_mint_prize = await mintTo(
        baseConnection,
        wrongValidatorTemporary.deployer,
        wrongMint.publicKey,
        wrongSponsorTokenAccount,
        PRIZE,
      );
      const wrongClock = await rpcClock(baseConnection);
      const wrongPdas = cupPdas(
        wrongValidatorTemporary.programId,
        wrongValidatorTemporary.deployer.publicKey,
        0n,
      );
      record.signatures.wrong_validator_create_cup = (
        await createCup({
          program: wrongProgram,
          sponsor: wrongValidatorTemporary.deployer,
          config: wrongConfig,
          mint: wrongMint.publicKey,
          nonce: 0n,
          prizeTotal: PRIZE,
          startsAt: wrongClock.unixTimestamp - 30,
          endsAt: wrongClock.unixTimestamp + 300,
          claimDeadline: wrongClock.unixTimestamp + 360,
        })
      ).signature;
      record.signatures.wrong_validator_request_seed =
        await requestCourseSeed({
          program: wrongProgram,
          payer: wrongValidatorTemporary.deployer,
          config: wrongConfig,
          cup: wrongPdas.cup,
          course: wrongPdas.course,
        });
      await waitForSeededCourse(wrongProgram, wrongPdas.course);
      await fundAndOpenCup({
        program: wrongProgram,
        sponsor: wrongValidatorTemporary.deployer,
        config: wrongConfig,
        mint: wrongMint.publicKey,
        sponsorTokenAccount: wrongSponsorTokenAccount,
        cup: wrongPdas.cup,
        course: wrongPdas.course,
        vault: wrongPdas.vault,
      });
      const wrongProfile = await createProfile(
        wrongProgram,
        wrongValidatorTemporary.deployer,
      );
      const wrongSession = await createGumSession({
        connection: baseConnection,
        authority: wrongValidatorTemporary.deployer,
        targetProgram: wrongValidatorTemporary.programId,
        validUntil: (await rpcClock(baseConnection)).unixTimestamp + 3_600,
      });
      const wrongEntry = entryPda(
        wrongValidatorTemporary.programId,
        wrongPdas.cup,
        wrongValidatorTemporary.deployer.publicKey,
      );
      const wrongRun = runPda(
        wrongValidatorTemporary.programId,
        wrongPdas.cup,
        wrongValidatorTemporary.deployer.publicKey,
        1,
      );
      await startRun({
        program: wrongProgram,
        connection: baseConnection,
        wallet: wrongValidatorTemporary.deployer,
        profile: wrongProfile.profile,
        cup: wrongPdas.cup,
        course: wrongPdas.course,
        entry: wrongEntry,
        run: wrongRun,
        attempt: 1,
        session: wrongSession,
      });
      let wrongDelegateFailure: unknown;
      try {
        record.signatures.wrong_validator_delegate = await delegateRun({
          program: wrongProgram,
          connection: baseConnection,
          config: wrongConfig,
          cup: wrongPdas.cup,
          player: wrongValidatorTemporary.deployer.publicKey,
          run: wrongRun,
          attempt: 1,
          session: wrongSession,
        });
      } catch (error) {
        wrongDelegateFailure = error;
      }
      if (wrongDelegateFailure === undefined) {
        record.wrongValidatorOutcome = "delegated-but-unreachable";
        const delegation = await getDelegationRecord(baseConnection, wrongRun);
        expect(delegation.status).toBe(DelegationStatus.Delegated);
        if (delegation.status === DelegationStatus.Delegated) {
          expect(delegation.validator.equals(wrongValidator)).toBe(true);
        }
        const wrongErProgram = createProgram(
          wrongValidatorTemporary.idl,
          erConnection,
          wrongValidatorTemporary.deployer,
        );
        await expectRejected(
          "wrong_validator_er_batch",
          undefined,
          () =>
            submitSessionBatch({
              program: wrongErProgram,
              connection: erConnection,
              run: wrongRun,
              session: wrongSession,
              batchIndex: 0,
              actions: [0],
            }),
        );
        record.checks.push(
          "A Config pinned to the wrong validator could not make its Run playable on the intended ER; the delegation record named only the wrong validator.",
        );
      } else {
        record.wrongValidatorOutcome = "rejected";
        expect(
          (await baseConnection.getAccountInfo(wrongRun, "confirmed"))?.owner.equals(
            wrongValidatorTemporary.programId,
          ),
        ).toBe(true);
        expect((await fetchRun(wrongProgram, wrongRun)).state).toEqual({
          active: {},
        });
        expect((await getDelegationRecord(baseConnection, wrongRun)).status).toBe(
          DelegationStatus.Undelegated,
        );
        record.checks.push(
          `Delegation to a validator other than ER identity ${VALIDATOR.toBase58()} rejected and left Run active on base: ${formatError(wrongDelegateFailure)}`,
        );
      }

      record.stage = "close_and_claim_negatives";
      await waitForClock(baseConnection, endsAt);
      record.signatures.close_cup = await closeCup(program, pdas.cup);
      expect((await (program.account as any).cup.fetch(pdas.cup)).state).toEqual({
        closed: {},
      });

      const sponsorBeforeEarlyReclaim = await tokenBalance(
        baseConnection,
        sponsorTokenAccount,
      );
      const vaultBeforeEarlyReclaim = await tokenBalance(
        baseConnection,
        pdas.vault,
      );
      await expectRejected(
        "sponsor_early_withdrawal",
        "Claim window is still open",
        () =>
          reclaimUnclaimed({
            program,
            sponsor: temporary!.deployer,
            config,
            mint: mint.publicKey,
            cup: pdas.cup,
            sponsorTokenAccount,
            vault: pdas.vault,
          }),
      );
      expect(
        await tokenBalance(baseConnection, sponsorTokenAccount),
      ).toBe(sponsorBeforeEarlyReclaim);
      expect(await tokenBalance(baseConnection, pdas.vault)).toBe(
        vaultBeforeEarlyReclaim,
      );

      const winnerAta = await createAta(
        baseConnection,
        temporary.deployer,
        mint.publicKey,
        temporary.deployer.publicKey,
      );
      const outsider = Keypair.generate();
      const outsiderAta = await createAta(
        baseConnection,
        temporary.deployer,
        mint.publicKey,
        outsider.publicKey,
      );
      const winnerBefore = await tokenBalance(baseConnection, winnerAta);
      const outsiderBefore = await tokenBalance(baseConnection, outsiderAta);
      const vaultBeforeClaimNegatives = await tokenBalance(
        baseConnection,
        pdas.vault,
      );
      await expectRejected("unauthorized_claim_destination", undefined, () =>
        claimPrize({
          program,
          wallet: temporary!.deployer,
          profile: profile.profile,
          cup: pdas.cup,
          leaderboard: pdas.leaderboard,
          mint: mint.publicKey,
          vault: pdas.vault,
          winnerTokenAccount: outsiderAta,
        }),
      );
      expect(await tokenBalance(baseConnection, winnerAta)).toBe(winnerBefore);
      expect(await tokenBalance(baseConnection, outsiderAta)).toBe(outsiderBefore);
      expect(await tokenBalance(baseConnection, pdas.vault)).toBe(
        vaultBeforeClaimNegatives,
      );

      const sessionClaimTransaction = await program.methods
        .claimPrize()
        .accounts({
          wallet: temporary.deployer.publicKey,
          profile: profile.profile,
          cup: pdas.cup,
          leaderboard: pdas.leaderboard,
          usdcMint: mint.publicKey,
          vault: pdas.vault,
          winnerTokenAccount: winnerAta,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .transaction();
      await expectRejected("session_key_cannot_claim", undefined, () =>
        sendBuiltTransaction(
          baseConnection,
          sessionClaimTransaction,
          session.sessionSigner.publicKey,
          [session.sessionSigner],
        ),
      );
      expect(await tokenBalance(baseConnection, winnerAta)).toBe(winnerBefore);
      expect(await tokenBalance(baseConnection, pdas.vault)).toBe(
        vaultBeforeClaimNegatives,
      );
      const boardBeforeClaim = await (program.account as any).cupLeaderboard.fetch(
        pdas.leaderboard,
      );
      expect(boardBeforeClaim.entries[0].claimed).toBe(false);
      record.checks.push(
        "Sponsor early reclaim, a non-canonical claim destination, and a session-key-only claim all rejected without moving USDC or marking the winner claimed.",
      );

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
      const winnerAfterClaim = await tokenBalance(baseConnection, winnerAta);
      const vaultAfterClaim = await tokenBalance(baseConnection, pdas.vault);
      const profileAfterClaim = await (program.account as any).playerProfile.fetch(
        profile.profile,
      );
      const boardAfterClaim = await (program.account as any).cupLeaderboard.fetch(
        pdas.leaderboard,
      );
      expect(winnerAfterClaim - winnerBefore).toBe(PRIZE / 2n);
      expect(vaultBeforeClaimNegatives - vaultAfterClaim).toBe(PRIZE / 2n);
      expect(boardAfterClaim.entries[0].claimed).toBe(true);
      await expectRejected("double_claim", "Already claimed", () =>
        claimPrize({
          program,
          wallet: temporary!.deployer,
          profile: profile.profile,
          cup: pdas.cup,
          leaderboard: pdas.leaderboard,
          mint: mint.publicKey,
          vault: pdas.vault,
          winnerTokenAccount: winnerAta,
        }),
      );
      expect(await tokenBalance(baseConnection, winnerAta)).toBe(winnerAfterClaim);
      expect(await tokenBalance(baseConnection, pdas.vault)).toBe(vaultAfterClaim);
      expect(
        (await (program.account as any).playerProfile.fetch(profile.profile))
          .ratingPoints.toString(),
      ).toBe(profileAfterClaim.ratingPoints.toString());
      expect(
        (await (program.account as any).cupLeaderboard.fetch(pdas.leaderboard))
          .entries[0].claimed,
      ).toBe(true);
      record.checks.push(
        "The winner wallet claimed once; a second claim rejected with AlreadyClaimed and changed no balance or rank state.",
      );

      record.stage = "complete";
      record.pass = true;
      console.log(
        `T13 security negatives PASS ${JSON.stringify({
          wrongValidatorOutcome: record.wrongValidatorOutcome,
          signatures: record.signatures,
          checks: record.checks,
        })}`,
      );
    } catch (error) {
      record.error = formatError(error);
      console.error(
        `T13 security negatives FAIL at ${record.stage}\n${record.error}`,
      );
      throw error;
    } finally {
      stopLocalStack(stack);
    }
  }, 900_000);

  it("records every required real local security negative", () => {
    expect(record.pass).toBe(true);
    expect(record.signatures.batch_00).toMatch(
      /^[1-9A-HJ-NP-Za-km-z]{32,}$/,
    );
    expect(record.signatures.batch_59).toMatch(
      /^[1-9A-HJ-NP-Za-km-z]{32,}$/,
    );
    expect(record.signatures.claim_prize).toMatch(
      /^[1-9A-HJ-NP-Za-km-z]{32,}$/,
    );
    expect(record.wrongValidatorOutcome).toMatch(
      /^(rejected|delegated-but-unreachable)$/,
    );
    expect(record.checks.length).toBeGreaterThanOrEqual(5);
  });
});
