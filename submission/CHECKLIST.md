# Gate 3 checklist

Status: **Gate 3 ready with founder-owned items remaining**. Nothing has been submitted, registered, published, or uploaded to the event platform.

## Rule checks

| Check | Status | Evidence |
| --- | --- | --- |
| Program selected: Solana Blitz V10 Entertainment Finance | Drafted | `submission/SUBMISSION.md` |
| Deadline understood: 2026-11-27 14:00 UTC | Fact | `RULES.md`, discovery folder |
| Version control accessible | **NEEDS FOUNDER** | Local git history is intact; no GitHub remote is configured. Repo must be created/pushed and accessible before submission. |
| Wallet connected for submission | **NEEDS FOUNDER** | Internal devnet wallet is for engineering only; prize wallet must be founder-controlled. |
| Personal fields and country | **NEEDS FOUNDER** | First/last name, email, role(s), X account, team Telegram handles |
| Idea-stage checkbox | Pass | Leave unchecked — project is built |
| Description under 5,000 chars and names MagicBlock | Pass | `submission/SUBMISSION.md` |
| Website URL present and logged-out | Pass | https://skill-circuit-christmas.vercel.app opened home, play, rank, sponsor, proof |
| Pitch & Demo URL present | Pass | Live app URL; no video field exists in V10 form |
| Explorer integration proof present | Pass | Explorer status 200, title `Transaction | 5spY89bn4Y8LxSZ4… | Solana` with custom devnet RPC |
| On-chain addresses present | Pass | Program, Config, live Cup, proof Run in submission draft |
| Categories ≤3 | Pass | Games · Payments · Consumer |
| All form fields drafted | Pass | `submission/SUBMISSION.md` |
| No submission performed | Pass | Working tree ends at Gate 3 |

## Artifact checks

| Artifact | Status | Evidence |
| --- | --- | --- |
| Live app | Pass | https://skill-circuit-christmas.vercel.app, Vercel alias `magicblock-nu.vercel.app` |
| Program deployed on devnet | Pass | `docs/PROOF.md` |
| Deployed binary matches local build | Pass | `node scripts/record-proof.mjs` PASS |
| Program binary matches local build | Pass | `node scripts/sync-idl.mjs` |
| Full hosted run proof | Pass | Run `9sYYr58…`, score 2425, 60 batches, commitment + settlement signatures |
| Proof replay in browser | Pass | Live `/proof/9sYYr58…` prints HASH MATCH |
| Tampered replay mismatch | Pass | `/proof/fixture?fixture=mismatch` labeled fixture |
| Rank verifier | Pass | Live `/rank/AMM372…` National, 5,525 rating |
| Sponsor sheet | Pass | Live `/sponsor` reads live Cup 5 USDC and actions |
| E2E suite | Pass | 8 passed, 2 skipped on Chromium mobile + desktop |
| Lint / typecheck / build | Pass | `pnpm lint`, `pnpm typecheck`, `pnpm build` |
| Rust tests | Pass | `cargo test -p skill-circuit`: 43 tests |
| Local real-ER security negatives | Pass | `pnpm test:program tests/security-negative.ts` |
| Security review | Pass | `docs/SECURITY_REVIEW.md` |
| Visual review | Pass | `docs/VISUAL_REVIEW.md`, 360px and 1280px |
| Demo and technical scripts | Pass | `submission/VIDEO_SCRIPTS.md`, `docs/DEMO_SCRIPT.md`, `docs/TECHNICAL_WALKTHROUGH.md` |
| Q&A | Pass | `submission/QA.md`, `docs/QA_DRAFT.md` |
| User validation | **NEEDS FOUNDER** | `docs/VALIDATION.md` records honest blocker and next steps |

## Logged-out link check — 2026-11-25

| Link | Result |
| --- | --- |
| https://skill-circuit-christmas.vercel.app | 200, live cup rendered |
| https://skill-circuit-christmas.vercel.app/play | 200, practice starts |
| https://skill-circuit-christmas.vercel.app/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ | 200, profile rendered |
| https://skill-circuit-christmas.vercel.app/sponsor | 200, live purse rendered |
| https://skill-circuit-christmas.vercel.app/proof/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX | 200, HASH MATCH |
| Explorer commitment signature URL | 200, correct transaction title |
| GitHub repo | **NEEDS FOUNDER** — no remote configured |

## Known issues to disclose

- Devnet only; test USDC/SOL have no monetary value.
- No external users or sponsor recruited; validation is pending.
- No Sybil resistance or personhood checks.
- Public RPC trust; proof re-reads base + ER history rather than localStorage.
- A session cannot be swapped after delegation; abandoned attempts stay recorded.
- Cup titles are stored as hashes, not readable strings.
- Wallet-extension approval was not automated; use recorded proof for the live demo.
