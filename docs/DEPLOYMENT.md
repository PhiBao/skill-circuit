# Deployment

## Web — Vercel production

- Project: `kiters-projects-e9e82f9c/skill-circuit-christmas`
- Production alias: https://skill-circuit-christmas.vercel.app
- Deployment URL: https://skill-circuit-christmas-3pbt6hgv7-kiters-projects-e9e82f9c.vercel.app
- Deployment ID: `dpl_5e3J3SSYLzLpdLDPn6dNhxaAisWj`
- Framework: Next.js 16 App Router, Node 24, `pnpm build`
- No static export: `/proof/[run]` and `/rank/[wallet]` remain dynamic shareable URLs.
- One server route: `/api/faucet` sends a small, rate-limited devnet SOL top-up. Its dedicated faucet key is a Vercel secret and has no program, escrow, rank, or payout authority.

The public variables in `.env.example` have safe defaults in `src/lib/config.ts`, so a fresh Vercel project builds and points at Solana devnet + hosted devnet ER without copying local `.env`. For explicit configuration, set every variable in `.env.example` as a Vercel environment variable.

`.vercelignore` excludes local test ledgers, build output, keys, and test artifacts. The initial deployment attempt failed because a local `test-ledger/admin.rpc` socket was uploaded; excluding it resolved the failure. TypeScript for the web build excludes `tests/`, which use a generated local `target/idl` file not shipped to Vercel.

### Logged-out smoke test — 2026-11-25

| Check | Result |
| --- | --- |
| Home cup renders, funded state, seeded course, real future countdown | Pass — https://skill-circuit-christmas.vercel.app |
| Practice starts and runs without a wallet | Pass — `/play` → Practice instead → Start practice → "Run in progress." |
| Proof page resolves base + ER history and prints `RECOMPUTED SCORE = 2425 · HASH MATCH` | Pass — `/proof/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX` |
| Rank verifier resolves funded wallet profile | Pass — `/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ` (National, 5,525 rating, 2 verified runs) |
| Sponsor sheet loads live purse and actions | Pass — `/sponsor` |
| Full practice completion and accessibility gates | Pass locally on the same build via `pnpm test:e2e` (8 passed, 2 skipped) |

### Product and Tier A smoke — 2026-11-26/27

| Check | Result |
| --- | --- |
| Christmas Cup `DRmw1X3kWaiRwNjqZX1JtAnoFtjRAfLaHKnCReW8UXUw` | Pass — live North Pole Circuit is VRF-seeded, funded with 5 devnet USDC, open through 2026-12-25 23:59:59 UTC, and resolves its signed campaign Memo |
| Public GitHub repo | Pass — https://github.com/PhiBao/skill-circuit |
| Christmas domain | Pass — https://skill-circuit-christmas.vercel.app returns HTTP 200 without Vercel SSO and serves North Pole Circuit |
| Sponsor campaign form | Pass — title, sponsor name, optional URL, and campaign line render on the live sponsor sheet |
| Proof regression | Pass — live proof still recomputes score 2425 with HASH MATCH; rank card still downloads as a 1200×630 PNG |
| Next-run return card | Pass — live rank shows Builder Sprint Cup, 3 recorded attempts left, countdown, score target, and `/play` action with no mobile overflow or browser errors |
| Fair-play & risk | Pass — live `/fair-play` states devnet/mainnet, fee, Sybil/KYC, abandoned-attempt, RPC, sponsor, and audit limits; player/sponsor links and global footer resolve with no policy-page overflow or browser errors |
| Proof mobile containment | Pass — live proof at 375px keeps `scrollWidth = clientWidth = 375` with all 60 batches expanded; HASH MATCH and 1200×630 proof-card download still pass |
| Closed-cup copy | Pass — live marquee reads `CUP CLOSED · NO ENTRY FEE` instead of `CLOSES CLOSED` |
| Header alignment and wallet controls | Pass — live header hides the closed wallet menu, aligns wallet/session/action zones, centers three navigation containers, marks Cups current, and has no 390px overflow |
| Wallet modal and delayed focus | Pass — live Select wallet opens a usable dialog; a fake 500 ms Phantom connection closes the modal and returns focus to the connected trigger with no browser errors |
| Cup state and practice fairness | Pass — North Pole Circuit is open with a real 28-day countdown, no `Closes CLOSED` copy, one Practice action, a 60-second clock, a safe-lane cue, and proof `2425 · HASH MATCH` |
| Judge faucet | Pass — live `/api/faucet` skips a funded wallet and the local route sent exactly 0.05 SOL then rate-limited the second request |
| Devnet Burner | Pass — live burner selection connects without an extension, shows the top-up panel, and a funded burner created a real Gum session; no internal burner run was posted to the live leaderboard |
| Practice audio unlock and cue dispatch | Pass — live `data-audio-state=running`, cues advance after Start |
| Feedback controls | Pass — Sound/Haptics toggles and `P / Esc pauses` render on live build |
| Share cards | Pass — live rank and proof cards download as 1200×630 PNGs with the production URL |

### Final freeze smoke — 2026-11-27

| Check | Result |
| --- | --- |
| Production alias | Pass — `dpl_5e3J3SSYLzLpdLDPn6dNhxaAisWj` serves https://skill-circuit-christmas.vercel.app without SSO |
| Public demo | Pass — `/demo` serves the 87-second MP4, poster, and captions; the live video range-requests with HTTP 206 and playback advances |
| Home proof spotlight | Pass — live home renders "Don't trust the scoreboard" and links to the 60-batch proof Run |
| One-click judge path | Pass — fresh browser with no extension connects **Try Devnet Burner**, shows the devnet top-up panel, and reports no page errors |
| Fair-play disclosure | Pass — live `/fair-play` states the public seed, fixed 3,100 ceiling, tie ordering, practice-only assist, and burner key-storage limit |
| Proof regression | Pass — live proof still recomputes `2425 · HASH MATCH` |
| Leaderboard integrity | Pass — North Pole Circuit remains `open` with 0 settled entries and 0 leaderboard rows; no internal smoke run was posted to it |
| Production-mode burner run | Pass — a local `next build`/`next start` rerun on the hidden smoke Cup settled at 2,550 (P2) with proof Run `5eYbtY46mfQ8sP3775rhMXYMSXYEk5DB7s84Y1DvgnpY`; its proof page recomputed `2550 · HASH MATCH` |

Nothing was submitted, registered, or uploaded to the hackathon platform.

## Program — Solana devnet

1. Install the toolchain pinned by the build package: Rust 1.89.0, Solana CLI 3.1.9, Anchor 1.0.2.
2. Configure Solana CLI for devnet and fund the deployer from the official faucet.
3. Run `anchor build`.
4. Deploy with `anchor deploy --provider.cluster devnet`.
5. Record the program ID and deployment signature in `docs/PROOF.md`.
6. Initialize Config with the verified Circle devnet USDC mint, MagicBlock base VRF queue, and devnet-as validator identity.

Never commit keypairs or deploy to mainnet from this repository.
