# Technical walkthrough

Target length: **5 minutes**. Audience: technical founder/judge who wants to see where MagicBlock is real.

## 1. Claim (0:00–0:30)

Skill Circuit is a no-deposit skill arcade. The Solana program owns escrow, score validity, rank, and claims. MagicBlock VRF supplies one shared course per cup. MagicBlock ER executes gameplay; only the small `Run` account is delegated. Base settlement makes rank and prizes verifiable.

## 2. Architecture (0:30–1:30)

Show `docs/ARCHITECTURE_DIAGRAM.svg`.

- `Config` pins the USDC mint, VRF queue, and ER validator.
- `Cup` + `Course` + `CupVault` are created together. Vault is an SPL token PDA and is never delegated.
- `PlayerProfile`, `PlayerCupEntry`, `Run`, and `CupLeaderboard` are base PDAs.
- No game backend or player deposit. One rate-limited `/api/faucet` route sends devnet SOL from a dedicated non-authority key; it cannot sign gameplay, rank, escrow, or payout actions.

## 3. VRF and course (1:30–2:00)

`programs/skill-circuit/src/instructions/course.rs`:

- `request_course_seed` binds a scoped VRF request to the cup.
- `vrf_callback` checks the VRF identity, cup relation, pending state, and request reference.
- Seed is immutable once stored. Spoofed, wrong-cup, replayed, and already-seeded callbacks reject in `tests/security-negative.ts`.

## 4. Session and delegation (2:00–2:45)

`programs/skill-circuit/src/instructions/run.rs` and `src/lib/chain/run-client.ts`:

- `start_run` checks profile, open cup, seeded course, rating gate, and attempts, then stores session key/token on the Run.
- `delegate_run` delegates only the Run to the configured validator.
- Gum session validates authority, target program, signer, PDA, and expiry in the program on every batch. Client rotates sessions with less than 120 seconds remaining before a run starts.
- Batches are strictly ordered, 1–10 actions each. Rust re-simulates every tick and updates the checkpoint hash.

## 5. Finalize, commit, settle (2:45–3:30)

- `finalize_run` runs on ER when tick 600 or shields 0 is reached.
- The `#[commit]` path performs one commit-and-undelegate. `docs/CLIENT_PROOF.md` records the base commitment signature.
- `settle_run` is permissionless on base and only accepts an undelegated Finalized Run.
- Rating increases by the best-score delta for that cup, never by summing attempts. Leaderboard is bounded to eight, one row per wallet, with score/slot/run tie-break.
- Prize claims are winner-only, after cup close, to the canonical USDC ATA, and idempotent.

## 6. Proof and replay (3:30–4:30)

`src/lib/chain/proof-client.ts` and `src/components/ReplayPlayer.tsx`:

- Reads base and ER accounts and transaction history for a Run address.
- Decodes `SubmitBatch` instruction data: discriminator, u16 index, u32 length, action bytes.
- Replays with the TypeScript mirror of the Rust engine.
- Prints `RECOMPUTED SCORE = ONCHAIN SCORE · HASH MATCH`, or a hazard mismatch panel. The fixture at `/proof/fixture?fixture=mismatch` demonstrates the mismatch path and is labeled as not chain proof.

Live evidence: `/proof/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX` shows 60 batches and score 2425 with hash match.

## 7. Security and limits (4:30–5:00)

- Vault is program-owned; session keys cannot fund, cancel, claim, or redirect prize money.
- Real local ER security negatives cover spoofed VRF, wrong validator, expired session, duplicate/out-of-order batches, early reclaim, non-canonical claim, session-key claim, and double claim.
- `cargo test -p skill-circuit` passes 43 tests; account sizes assert below 10,240 bytes.
- Residual: devnet only, no Sybil resistance, public RPC trust, abandoned attempts remain recorded, session cannot be swapped after delegation, titles are stored only as hashes.

## Commands

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
cargo test -p skill-circuit
pnpm test:program tests/security-negative.ts
node scripts/record-proof.mjs
```
