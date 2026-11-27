# Security review — Skill Circuit

Scope: Anchor program, sponsor escrow, Gum sessions, ER batches, VRF callback, claims, and browser trust boundaries.

Review date: 2026-11-25 (updated 2026-11-26)

Verification: `pnpm test:program tests/security-negative.ts` passed (1 real local-stack test, 359s); `cargo test -p skill-circuit` passed (41 unit tests + 2 golden-vector tests).
Evidence labels: Fact, Inference, Judgement.

## Method

**Fact:** Program behavior was reviewed against `programs/skill-circuit/src`, then exercised by real local Surfpool + MagicBlock ER tests in `tests/security-negative.ts` and by hosted devnet smoke runs in `docs/PROOF.md`, `docs/CLIENT_PROOF.md`, and `docs/SPONSOR_PROOF.md`. No mocked ER, VRF, or token transfer was counted as proof.

**Judgement:** The main threat model is a player trying to fake skill or prize placement, a sponsor trying to recover funds while a cup is live, or a client presenting unverifiable state as proof.

## Surfaces

| Surface | Control | Regression coverage | Result |
| --- | --- | --- | --- |
| Vault authority | CupVault is a PDA owned by the program; fund transfers exact `prize_total`; cancel refunds only before open; reclaim only after claim deadline | `tests/cup-escrow.ts`, `tests/security-negative.ts`, `tests/claims.ts`, T22 reclaim transaction | Pass |
| VRF callback identity | Callback signer must be the scoped VRF identity; request reference and cup are bound; replay and already-seeded states reject | `tests/course-vrf.ts`, `tests/security-negative.ts` spoofed callback | Pass |
| Session scope and expiry | Program validates authority, target program, session signer, PDA derivation, `valid_until`, and 7-day maximum | `tests/security-negative.ts` expired session + wallet fallback; client rotates sessions within 120s of expiry in `run-client.ts` | Pass |
| ER delegation | Only the configured validator can host a delegated Run; wrong validator cannot be used to score | `tests/security-negative.ts` wrong-validator program | Pass |
| Batch replay and ordering | `next_batch` is strict; one to ten actions; Rust re-simulates every tick; post-final and duplicate batches reject | `tests/run-batches.ts`, `tests/security-negative.ts` | Pass |
| Atomic commit | `finalize_run` uses the program `#[commit]` path; exactly one commit-and-undelegate; base owner and finalized slot are verified | `tests/full-loop.ts`, `tests/run-batches.ts`, T19 proof | Pass |
| Claim idempotency and destination | Winner-only, Closed cup, canonical USDC ATA, stored split, one-time placement bonus, double claim rejects | `tests/claims.ts`, `tests/security-negative.ts` | Pass |
| Leaderboard insertion | One row per wallet, only best rank survives, score/slot/run tie-break, bounded top eight | `tests/settle-rank.ts` | Pass |
| Account sizes | All persisted accounts assert below the 10,240-byte delegation limit | `programs/skill-circuit/src/state.rs`, `tests/security-negative.ts` | Pass |
| Devnet SOL top-up | `/api/faucet` validates the wallet, only sends below 0.02 SOL, caps at 0.05 SOL, checks faucet balance, and rate-limits wallet/IP for 24 hours | Local route smoke sent exactly 0.05 SOL; second request returned 429 | Pass for devnet demo |

## Issues found and fixed

**Fact — client confirmation source.** MagicBlock devnet returned `getSignatureStatus = null` for a successful transaction while `getTransaction` showed success. The T19 harness consumed two attempts before this was diagnosed. Fix: `confirmSignature` accepts either confirmed transaction metadata or a confirmed status. Regression: hosted T19 attempt 3 settled and `docs/CLIENT_PROOF.md` records the transaction signatures.

**Fact — ER transaction instruction shape.** Browser `getParsedTransaction` returned `instruction.programId` as a `PublicKey`, while Node returned a string. The proof page initially decoded zero batches. Fix: normalize both shapes. Regression: `src/lib/chain/proof-client.ts.test.ts` decodes both string and `PublicKey` program IDs; the live proof page shows 60 batches and HASH MATCH.

**Fact — proof artifact reproducibility.** `scripts/record-proof.mjs` indexed transaction history across multiple cups and could attribute the wrong `create_cup` signature. Fix: committed `proof/t14-artifact.json` takes precedence over history discovery, and the reclaimed-vault state is accepted after a closed cup. Regression: `node scripts/record-proof.mjs` passes after the T14 cup was closed and its remainder reclaimed.

**Fact — lint configuration.** `FlatCompat` with Next 16 configs threw a circular JSON error before analysis. Fix: import the flat config directly. Regression: `pnpm lint` passes with zero errors and warnings.

**Fact — React state in effects.** The new Next 16 React rules rejected synchronous `setState` inside effects and ref writes during render. Fix: lazy initializers, deferred hydration reads, keyed proof pages, and ref updates in effects. Regression: `pnpm lint` and E2E accessibility gates pass.

**Fact — campaign Memo instruction shape.** MagicBlock RPC returns the Memo program as a parsed instruction whose JSON is in `instruction.parsed`, while other RPC paths expose base58 `instruction.data`. The first metadata reader only handled raw data. Fix: decode both shapes and require a successful transaction signed by the Cup sponsor before accepting metadata. The reader paginates signature history, coalesces concurrent lookups, caches only validated positive results, and retries incomplete scans. Regression: unit tests cover raw/parsed payloads, cup/sponsor/title-hash rejection, pagination, coalescing, positive caching, RPC retry, and failed/unsigned transactions; the live Builder Sprint Cup resolves its signed campaign identity.

**Fact — cup player read fallback.** A failed `PlayerCupEntry` or `PlayerProfile` read was treated like an absent entry, inventing zero attempts and a playable next-run state. Fix: check the entry account first; only a genuinely absent entry becomes zero state, while RPC, owner, decode, and profile failures propagate to the read-only return card, which degrades to `Cup offline`. Regression: unit tests cover absent entry, RPC failure, decode failure, settled-run mapping, and passport survival when the current cup is unreadable.

**Fact — verified start signature order.** Gum's session signer replaced the wallet signature on `start_run`, which could fail signature verification for any wallet. Fix: sign with the session first, then the wallet, preserving both signatures. Regression: a burner adapter unit test proves an existing session signature survives wallet signing, and a hidden devnet smoke Cup completed burner wallet → session → start/delegate → 60 batches → commit/undelegate → settlement with score 2,550 and a proof Run. A production-mode (`next build`/`next start`) rerun settled at 2,550 and its proof page recomputed `HASH MATCH`.

## Residual risks

- **Fact:** Devnet USDC has no monetary value and a funded devnet wallet is used for the demo. No mainnet deployment or real-money payout is present; a mainnet launch would require separate security, legal, and payout review.
- **Fact:** The devnet SOL faucet is a demo convenience. Its wallet/IP rate limits are held in process memory and reset across serverless instances; it is not a production anti-abuse system and its dedicated key has no program or payout authority.
- **Fact:** The optional Devnet Burner stores a disposable keypair in browser local storage. It is labeled as devnet-only; anyone with access to that browser profile can use the key.
- **Fact:** The program does not attempt Sybil resistance, KYC, or personhood checks. Three attempts per cup are enforced per wallet.
- **Fact:** The Course seed is public before play and v1 has a fixed 3,100 ceiling. A bot can compute a perfect route and submit batches faster than a human; the program enforces deterministic replay, batch order, and range checks, not wall-clock human pace. Private per-run courses are the roadmap mitigation.
- **Fact:** The browser trusts configured RPC endpoints for display; proof pages re-read base + ER history rather than localStorage.
- **Inference:** A wallet extension network mismatch is detectable only when the adapter exposes `getGenesisHash`; the designed wrong-network panel appears when it does.
- **Judgement:** A session revoked after delegation cannot be swapped for a different session key without a new Run because the Run stores its session token. Validity is checked before every start so a 60-second run should not begin with a near-expired session.
- **Fact:** An abandoned Active/Delegated attempt still consumes that cup attempt; T23 shows the state but there is no program instruction to release it.
- **Fact:** The program stores the Cup title only as a SHA-256 hash. Readable title and sponsor identity are stored in a sponsor-signed Solana Memo; the client verifies the transaction signer, Cup address, sponsor address, and title hash before display.
- **Fact:** Memo metadata is not immutable program state. The sponsor can publish another matching Memo, and the reader uses the newest valid one it finds. Prize terms and the program-owned title hash remain immutable.
- **Fact:** Campaign links accept only `http://` or `https://` URLs. The app does not vet destination content; sponsors are responsible for their linked campaign.
