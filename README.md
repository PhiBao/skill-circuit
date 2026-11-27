# Skill Circuit

A no-deposit Solana arcade where projects sponsor the prizes and verified gameplay—not claims—builds your portable rank.

**Devnet only.** Test USDC and test SOL have no monetary value. Nothing here is submitted to the hackathon platform without founder approval.

Submission deadline: **November 27, 2026 at 14:00 UTC**.

## Try it in 60 seconds

1. Open the live app: https://skill-circuit-christmas.vercel.app (production alias).
2. Watch the 87-second demo: https://skill-circuit-christmas.vercel.app/demo.
3. Choose **Practice instead** to play Signal Run without a wallet.
3. No wallet extension? Choose **Try Devnet Burner** on the staging screen, then **Get test SOL**.
4. Tap left/right, swipe, or use ← / →. Survive 60 seconds.
5. Open **Rank** and paste a wallet to read its portable verified profile.
6. Open a run proof URL to see all ER batches and the replay hash match.
7. Read `/fair-play` for devnet, anti-abuse, RPC, sponsor, and mainnet limits.

Local quick start:

```bash
pnpm install --frozen-lockfile
pnpm dev
# open http://localhost:3000
```

## Christmas season

- **Cup:** North Pole Circuit
- **Open through:** December 25, 2026 at 23:59:59 UTC
- **Purse:** 5 devnet USDC, VRF-seeded and funded
- **Cup address:** `DRmw1X3kWaiRwNjqZX1JtAnoFtjRAfLaHKnCReW8UXUw`
- **Source:** https://github.com/PhiBao/skill-circuit

## What it is

Skill Circuit is a three-lane deterministic arcade game. The base layer owns the prize escrow, shared VRF course, rank, and claims. MagicBlock ER executes the 60 gameplay batches without depositing player funds. A finalized Run returns to the base layer before rank or prize state changes.

- **Signature game:** Signal Run v1 — 600 integer ticks, three lanes, three shields, orbs, and a chained checkpoint hash.
- **No deposit:** players never stake or lose principal. Sponsors fund fixed USDC purses.
- **Portable rank:** a public `PlayerProfile` PDA records rating, verified runs, best score, and podiums.
- **Sponsor campaigns:** cups show a readable title, sponsor name, campaign line, and link from a sponsor-signed Solana Memo. The client checks the signer, cup, sponsor, and onchain title hash before displaying it.
- **Public proof:** `/proof/<run>` decodes ER history, replays inputs in-browser, and prints score/hash match or a mismatch hazard. Settled matching runs can export a proof card.

## MagicBlock integration map

| Capability | Where |
| --- | --- |
| VRF course seeding | [`programs/skill-circuit/src/instructions/course.rs`](programs/skill-circuit/src/instructions/course.rs) and [`tests/course-vrf.ts`](tests/course-vrf.ts) |
| Delegation, session-authorized batches, atomic commit | [`programs/skill-circuit/src/instructions/run.rs`](programs/skill-circuit/src/instructions/run.rs) — `validate_session`, `start`, `mark_delegated`, `advance_run_batch`, `finalize_state` |
| Rust deterministic authority | [`programs/skill-circuit/src/game.rs`](programs/skill-circuit/src/game.rs) |
| Sponsor SPL escrow | [`programs/skill-circuit/src/instructions/cup.rs`](programs/skill-circuit/src/instructions/cup.rs) |
| Base settlement and rank | [`programs/skill-circuit/src/instructions/settle.rs`](programs/skill-circuit/src/instructions/settle.rs) |
| Winner claims | [`programs/skill-circuit/src/instructions/claim.rs`](programs/skill-circuit/src/instructions/claim.rs) |
| Browser ER/base connections | [`src/lib/chain/connections.ts`](src/lib/chain/connections.ts) |
| Gum session provider | [`src/lib/chain/session.tsx`](src/lib/chain/session.tsx) |
| Verified-run orchestration | [`src/lib/chain/run-client.ts`](src/lib/chain/run-client.ts) |
| ER transaction decoding and proof model | [`src/lib/chain/proof-client.ts`](src/lib/chain/proof-client.ts) |
| In-browser replay | [`src/components/ReplayPlayer.tsx`](src/components/ReplayPlayer.tsx) |

![Sequence diagram: the sponsor funds the vault, base VRF seeds the course, the player starts a run, MagicBlock ER executes 60 session-signed batches, commit and undelegate return the run to base, settlement posts rank, and the proof page replays it to a matching hash.](docs/VERIFIED_RUN_FLOW.svg)

Time flows down. The base layer owns the vault, VRF course, and rank; only the Run account is delegated to MagicBlock ER, and one commit returns it before settlement. The full component map is in [`docs/ARCHITECTURE_DIAGRAM.svg`](docs/ARCHITECTURE_DIAGRAM.svg).

## UX

- Marquee: wordmark, live cup strip, `CUPS / PLAY / RANK` tower-header navigation.
- Timing tower: live Top 5, pinned player row, expand, and real countdowns only.
- Timing slip: score, grade, judgements, checkpoint, rank delta, verified stamp, retry.
- Sponsor timing sheet: create, VRF seed, fund, open, close, cancel, reclaim, entries and claims; signed campaign metadata appears in the purse and marquee.
- Rank passport: licence band, season lamps with text labels, bests, podiums, public wallet verifier, a shareable rank card, and a live next-run action with cup status, attempts, countdown, and rating gate.
- Fair play & risk: a linked disclosure covers devnet-only assets, wallet attempt limits, abandoned attempts, Sybil/KYC limits, RPC trust, sponsor responsibilities, and mainnet non-readiness.
- Practice is always labeled **Practice — not verified** and never writes chain state.
- Practice includes a next-safe-lane cue and the same 60-second deterministic clock as verified play.

## Hackathon relevance

Skill Circuit uses MagicBlock for the reason the product exists: a shared VRF course plus fast ER execution make a fair, no-deposit skill game economical, while base-layer settlement keeps money and rank verifiable. The custom program is the authority; the web app never invents a score or payout.

## Verification

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
cargo test -p skill-circuit
pnpm test:program tests/security-negative.ts
node scripts/sync-idl.mjs
node scripts/record-proof.mjs
```

Evidence:

- [`docs/PROOF.md`](docs/PROOF.md) — T14 devnet program, VRF, escrow, 60-batch run, commit, and settlement proof.
- [`docs/CLIENT_PROOF.md`](docs/CLIENT_PROOF.md) — T19 browser-client orchestration proof.
- [`docs/SPONSOR_PROOF.md`](docs/SPONSOR_PROOF.md) — T22 sponsored cup lifecycle proof.
- [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md) — surfaces, fixes, regressions, and residual risks.
- [`docs/UPGRADE_LOG.md`](docs/UPGRADE_LOG.md) — product upgrade cycles and unverified human-validation notes.
- [`docs/VALIDATION.md`](docs/VALIDATION.md) — real-user validation blocker; needs founder.

Real: Rust engine, VRF callback, Gum sessions, ER delegation and batches, commitment, SPL transfers, devnet RPC reads. Mocked or synthetic only where explicitly labeled: wallet-extension click journeys in E2E and the `/proof/fixture?fixture=mismatch` replay-mismatch fixture. The `/demo` walkthrough is a generated 87-second video with synthetic narration; its on-screen chain evidence is real and linked to the proof pages.

## Provenance and AI disclosure

This package was designed and implemented with AI assistance from discovery through build. The deterministic rules, program authority, chain transactions, and proof artifacts are real and independently checkable. Scripted smoke steps are labeled. No user, sponsor, or founder approval has been fabricated.

## Running the full stack

- Node `24.10.0`, pnpm `10.x`.
- Anchor `1.0.2`, Rust `1.89.0`, Solana CLI `3.1.9` for program work.
- Copy `.env.example` to `.env` and fill public values. Never commit `.env`.
- `docs/LOCAL_ER.md` reproduces the local Surfpool + ER + VRF stack.
- `scripts/sync-idl.mjs` validates and copies the deployed IDL.
- The app has one server route: a rate-limited `/api/faucet` for free devnet SOL. Its dedicated key has no authority over gameplay, rank, escrow, or payout.

## Security and limitations

See [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md) and the in-app [fair-play & risk page](https://skill-circuit-christmas.vercel.app/fair-play). Residual limits: devnet-only assets, no mainnet deployment, no Sybil resistance, public RPC trust, no session swap after delegation, abandoned attempts consume cup attempts, readable cup metadata is sponsor-signed Memo data rather than immutable program state, and the public course seed allows offline perfect-route computation because v1 enforces deterministic replay/order rather than a human pace. Private per-run courses remain the roadmap fix.

## Roadmap

1. Founder-led user and sponsor validation from `docs/VALIDATION.md`.
2. Production mainnet decision with legal/payout review before any real value.
3. Richer cup discovery and season history.
4. Optional read cache only if public RPC latency becomes a problem; never a score authority.
