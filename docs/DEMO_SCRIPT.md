# Demo script — live founder walkthrough

Target length: **3 minutes 45 seconds**. Format: one person narrating while driving the live app. A separate 87-second `/demo` video uses synthetic narration and live captures; this longer script is for a human walkthrough.

## 0:00–0:10 — Identity

> “Skill Circuit is a no-deposit Solana arcade. Sponsors fund the prize; a shared VRF course sets the challenge; verified gameplay, not claims, builds your portable rank.”

Show the home marquee immediately: `SKILL CIRCUIT`, live funded cup strip, `CUPS / PLAY / RANK`.

## 0:10–0:30 — The live cup

Open https://skill-circuit-christmas.vercel.app.

Point to the sponsor purse, funding state, seeded course, real close countdown, and empty timing tower.

> “This is a real devnet cup with a 5 USDC sponsor purse in a program-owned vault. The course is already seeded by base-layer VRF. The countdown comes from the Cup account, not a client timer.”

## 0:30–1:30 — Play the product

Click **Play free → Practice instead → Start practice**. Play with ← / → for the full 60 seconds.

Narrate only the visible state:

> “Same deterministic engine, same three lanes, same 600 ticks. Practice never writes chain state. The DOM controls mirror every canvas action.”

At 1:30 the timing slip appears.

## 1:30–2:10 — Results

Show score, grade, judgement counts, accuracy, checkpoint, and `Practice — not verified`.

> “The slip is a timing artefact, not a KPI card. A verified run replaces this with the onchain score, a settled stamp, tower position, and rank delta.”

## 2:10–3:10 — Proof

Open:

`https://skill-circuit-christmas.vercel.app/proof/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX`

Wait for `RECOMPUTED SCORE = 2425 · HASH MATCH`. Show the lifecycle links and the 60 recorded ER batches.

> “Every batch is decoded from ER transaction history and replayed in the browser. The score and checkpoint match the finalized Run on base. Nothing is trusted from localStorage.”

## 3:10–3:35 — Portable rank and sponsor loop

Open:

`https://skill-circuit-christmas.vercel.app/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ`

Show National band, 5,525 rating, 2 verified runs, best 3,100, and last cup P1. Then show `/sponsor` briefly.

> “The profile is a public PDA keyed by wallet. A sponsor posts a fixed purse, seeds it with VRF, funds it, and opens it. There is no deposit CTA and no player principal at risk.”

## 3:35–3:45 — Payoff and honest limit

> “Skill Circuit makes MagicBlock the fairness engine: VRF for the shared course, ER for fast verified play, and base settlement for rank and prizes. It is devnet-only and user validation is still pending.”

## Fallback recording shot list

Use a human narrator and screen recording for this longer script. The shorter `/demo` video is a separate generated asset.

| Shot | Exact URL / state | Capture |
| --- | --- | --- |
| 1 | `https://skill-circuit-christmas.vercel.app` with North Pole Circuit Cup `DRmw1X3kWaiRwNjqZX1JtAnoFtjRAfLaHKnCReW8UXUw`, course seeded, vault 5 USDC | Home marquee + purse + tower |
| 2 | `https://skill-circuit-christmas.vercel.app/play` | Staging, gantry lights, controls reminder |
| 3 | Same `/play` after Start practice | In-run clock, lanes, DOM controls, judgement words |
| 4 | Same `/play` after completion | Practice timing slip with grade and checkpoint |
| 5 | `https://skill-circuit-christmas.vercel.app/proof/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX` | HASH MATCH + 60 batch samples + lifecycle links |
| 6 | `https://skill-circuit-christmas.vercel.app/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ` | Public profile, National band, verified run count |
| 7 | `https://skill-circuit-christmas.vercel.app/sponsor` | Sponsor timing sheet with live purse and actions |
| 8 | `https://skill-circuit-christmas.vercel.app/proof/fixture?fixture=mismatch` | Clearly labeled hazard mismatch, only if explaining replay integrity |

## Rehearsal record — 2026-11-25

- Live home, rank, sponsor, and proof pages were opened logged out and passed.
- Practice started on the live deployment and entered "Run in progress" without a wallet.
- Full 60-second practice completion was proven on the same build by `pnpm test:e2e` rather than during the short live smoke.
- An earlier attempt to connect Phantom from the agent browser did not complete the wallet selection; the live demo deliberately avoids wallet popups and uses the recorded proof instead.
- The first Vercel deploy failed because a local test-ledger socket was uploaded; `.vercelignore` fixed it. The second deploy succeeded.

**Judgement:** Rehearse once more with a human at the keyboard before founder review; the agent cannot replace wallet-extension approval.
