# Product upgrade log

## Cycle 1 — game feel and feedback

Date: 2026-11-26

Deployment: `dpl_8a1XfWE5urtKucSsHHKLD3oBi2G6` → https://magicblock-nu.vercel.app
Scope: presentation only. The deterministic Rust/TypeScript rules, action bytes, batches, checkpoint format, and chain proof are unchanged.

### What changed

- Synthesized Web Audio cues for start lights, GO, lane moves, orb collection, clips, crashes, finish, pause, and UI presses.
- One master compressor chain with separate effects/interface buses.
- Sound and haptics toggles with persisted off values.
- Frame-rate-independent lane interpolation instead of an instant horizontal jump.
- Trauma shake and edge flash on damage; reduced motion removes both and makes the orb ring static.
- Orb pickup ring on the hit frame.
- Terminal crash keeps its impact cue; a clean finish gets the fanfare. Results wait for the terminal cue before unmounting audio.
- Colour plus text for PERFECT LINE / CLEAN / CLIP / CRASH judgements.
- Urgent final-10-second clock colour.
- `A` / `D` aliases and `P` / `Escape` pause/resume.
- Feedback controls keep 48px minimum targets.

### Evidence

**Fact:** Unit tests cover damping at 30/60fps, bounded trauma, reduced-motion shake removal, feedback-setting persistence, and interrupted-audio resume/disable behavior. Lint, typecheck, 27 unit tests, and production build pass.

**Fact:** E2E checks that a real Start press unlocks audio (`data-audio-state=running`) and plays at least one cue, that an orb cue is dispatched on a six-tick event boundary, that sound-off survives reload, and that `P` holds the exact simulation tick while `Escape` resumes with a countdown.

**Fact:** No audio asset was downloaded, generated through a paid service, or added to the repository. All cues are local oscillator/noise synthesis.

### Unverified by a person

**Fact:** No human has listened to this mix. The agent verified context state, cue dispatch, persistence, and timing hooks; it cannot judge loudness, harshness, or taste.

**Judgement:** Founder should play one 60-second run with sound on and answer: too loud, too soft, harsh, delayed, or good? The next audio change should come from that listen, not from agent preference.

### Next gap

Shareable rank/proof card and a stronger player identity moment.

## Cycle 2 — shareable rank and proof cards

Date: 2026-11-26

Deployment: `dpl_7gKDpo9dtJjAPyxbPPsoata7RMDV` → https://magicblock-nu.vercel.app

### What changed

- Rank passports can export or natively share a 1200×630 PNG card.
- Proof pages can export or natively share a 1200×630 PNG card.
- Cards carry the Skill Circuit mark, timing-pylon palette, real profile/run data, and a verifier/proof URL.
- Proof cards are offered only for settled Runs whose replay score and checkpoint match.
- Rank cards distinguish `VERIFIED ONCHAIN` from `PROFILE ONCHAIN` when no run has settled.
- Native Web Share is used when the browser supports file sharing; otherwise the card downloads locally.

### Evidence

**Fact:** Card renderers use fetched `RankView` / `ProofView` data only. No score, rank, checkpoint, or match verdict is invented in the card layer.

**Fact:** Playwright verifies both card types download as 1200×630 PNGs under 1 MB. The full suite passes 12 tests with 2 intentional skips.

**Fact:** Local card previews were inspected at full size. The live deployment will replace `localhost` in the footer with the production origin.

### Unverified by a person

**Fact:** Native share-sheet behavior has not been tested on a physical iPhone or Android device. Automated Chromium verifies the download fallback.

**Judgement:** Ask one player to share a rank card from their phone and confirm the image and link preview read clearly.

### Next gap

Sponsor-facing identity and campaign clarity.

## Cycle 3 — sponsor campaign identity

Date: 2026-11-26

Deployment: `dpl_6speivJmRpLCycxQfsjaoGu2JgWK` → https://magicblock-nu.vercel.app

### What changed

- Sponsor creation accepts a sponsor name, optional campaign URL, and one short campaign line alongside the cup title.
- Cup creation writes the readable identity in a sponsor-signed Solana Memo in the same transaction as `create_cup`.
- The player purse, sponsor sheet, and marquee show the verified campaign title, sponsor, funding state, tagline, and campaign link.
- Metadata is accepted only from a successful transaction signed by the Cup sponsor and only when its cup, sponsor, and readable title hash match the Cup account.
- The reader supports both raw base58 Memo data and the parsed Memo shape returned by MagicBlock RPC.
- Campaign text wraps without breaking the mobile or desktop layout.

### Evidence

**Fact:** The Anchor program, action bytes, VRF request, Gum session, ER batches, commit/undelegate flow, settlement, rank, and escrow instructions are unchanged. The only program-adjacent addition is a standard Solana Memo instruction before `create_cup`.

**Fact:** A fresh devnet Cup `GT6LTD8X8Ron5GUXUim5bfzyWQ8JxSTGuqkcV2Aj7tVY` was created with the signed Builder Sprint Cup Memo, seeded through the real VRF queue, funded with 5 devnet USDC, and opened. The local app resolves its title, sponsor, tagline, link, seeded course, vault balance, and countdown from chain state.

**Fact:** Unit tests cover raw and parsed Memo payloads, sponsor/cup binding, title-hash mismatch, unsafe URL rejection, history pagination beyond 100 transactions, concurrent lookup coalescing, positive caching, retry after RPC failure, and failed/unsigned transaction rejection. Lint, typecheck, 40 unit tests, and production build pass.

**Fact:** Playwright verifies the live campaign identity on mobile and desktop Chromium. The full suite passes 14 tests with 2 intentional skips; the campaign checks also pass on the final reader. A 390px viewport with 64-character title, 32-character sponsor, and 80-character unbroken tagline has no horizontal overflow.

**Fact:** The production deployment resolves Builder Sprint Cup on the home and sponsor pages, exposes all four campaign fields, replays the existing proof as score 2425 with HASH MATCH, and downloads the existing rank card with no browser page errors.

### Unverified by a person

**Fact:** No external sponsor has reviewed the campaign form or funded a real campaign. The current sponsor wallet and Builder Sprint Cup are internal devnet fixtures, not customer validation.

**Judgement:** Founder should ask one sponsor to name a campaign, set its purse and window, and confirm that the signed Memo disclosure and player-facing card are clear enough to approve in a wallet.

### Next gap

Player return, season, and streak signals.

## Cycle 4 — next-run return signal

Date: 2026-11-26

Deployment: `dpl_5HkpVmNq5eZpwAb32CAnvoc7P2xX` → https://magicblock-nu.vercel.app

### What changed

- Rank passports now include a live **Next run** card for the configured demo Cup.
- The card shows campaign identity, sponsor, recorded attempts left, close countdown, current placement or cup best, and an honest score target.
- It distinguishes an open playable Cup from an unsettled earlier attempt, exhausted attempts, a rating gate, a closed/unfunded/unseeded Cup, and unavailable RPC data.
- The action routes to verified play, run review, the latest proof, or practice according to the real Cup state.
- No streak, season, activity date, or score is inferred from local storage or invented data.

### Evidence

**Fact:** The card is derived from the existing `PlayerProfile`, current `Cup`, `PlayerCupEntry`, and leaderboard reads. The Anchor program, action bytes, VRF flow, Gum session, ER batches, commit/undelegate, settlement, and proof format are unchanged.

**Fact:** Unit tests cover ready, unsettled, exhausted, rating-gated, waiting, unavailable, boundary-time, and score-target cases, plus absent-entry versus RPC/decode failure handling and passport survival when the current cup is unreadable. Lint, typecheck, 53 unit tests, and production build pass.

**Fact:** The local mobile and desktop card render without horizontal overflow and expose a direct action. Playwright verifies the live campaign identity, recorded attempts, countdown, action destination, and no horizontal overflow; the full suite passes 16 tests with 2 intentional skips.

**Fact:** The countdown updates every second. Cup, attempt, settlement, and funding state are a page-load snapshot and can remain stale until reload; public RPC consistency is still trusted for display.

**Fact:** The production rank page shows Builder Sprint Cup as open, with 3 recorded attempts left, a live countdown, a first-score target, and a `/play` action. Mobile smoke finds no overflow or browser errors, and the existing proof still recomputes score 2425 with HASH MATCH.

### Unverified by a person

**Fact:** No player has been observed returning from a rank passport through the new card. The signal is engineering evidence, not measured retention.

**Judgement:** Founder should watch one player open their rank after a run and record whether the next action is obvious without explanation.

### Next gap

Honest anti-abuse and mainnet-risk messaging.

## Cycle 5 — fair-play and risk disclosure

Date: 2026-11-26

Deployment: `dpl_HH8AxjosmjzPFTzBgsTef4BdbUuc` → https://magicblock-nu.vercel.app

### What changed

- Added a public `/fair-play` page covering devnet-only assets, mainnet non-readiness, verified-play mechanics, wallet attempt limits, abandoned attempts, Sybil/KYC limits, RPC trust, Memo metadata, and sponsor responsibilities.
- Added a global footer link and decision-point links on the verified-play staging sheet and sponsor creation form.
- Changed browser metadata from “Real Prizes” to “Sponsor Purses” and made the devnet scope explicit.
- Kept the Anchor program, session flow, ER batches, settlement, rank, proof replay, and escrow unchanged.

### Evidence

**Fact:** The disclosure matches existing program and client behavior: three attempts per wallet per Cup; the Top 8 leaderboard keeps at most one best row per wallet; abandoned Active/Delegated attempts remain consumed; no Sybil/KYC/personhood control; public RPC display trust; sponsor-signed Memo assertions; and no mainnet deployment.

**Fact:** Lint, typecheck, 53 unit tests, and production build pass. Playwright checks the policy content, mobile overflow, browser title, and links from player, sponsor, and global footer locations; the full suite passes 20 tests with 2 intentional skips, and the final policy checks pass separately after copy refinements.

**Fact:** The live policy page has no 375px overflow or browser errors. Player and sponsor links resolve to `/fair-play`, the root title says `Sponsor Purses`, the fee/mainnet/Sybil disclosures render, and the existing proof still recomputes score 2425 with HASH MATCH.

### Unverified by a person

**Fact:** No player or sponsor has been asked whether the disclosure is understandable or sufficient for a real participation decision.

**Judgement:** Founder should read the page with one prospective sponsor and remove any wording that sounds like a mainnet, regulatory, or anti-Sybil guarantee.

### Next gap

Proof-page horizontal overflow at a 375px mobile viewport. Fix the layout without changing proof decoding or replay.

## Cycle 6 — proof-page mobile containment

Date: 2026-11-26

Deployment: `dpl_G34x1BqvtT2ESpgMmiHgg71rXurh` → https://magicblock-nu.vercel.app

### What changed

- Constrained proof identity tables to shrinkable columns.
- Allowed long course seeds, ER identities, and addresses to wrap instead of widening the page.
- Kept expanded ER batch signatures inside their grid track.
- Added a live-proof regression check at 375px with all 60 batches expanded.

### Evidence

**Fact:** Proof decoding, ER history reads, replay, checkpoint comparison, lifecycle links, and proof-card rendering are unchanged. The fix is scoped CSS plus one browser assertion.

**Fact:** Lint, typecheck, 53 unit tests, and production build pass. Proof E2E passes 2 tests with 2 intentional mobile skips; the desktop live-proof test now also verifies 375px containment after expanding every batch.

**Fact:** Local Chromium reports `scrollWidth = clientWidth` at both 375px and 320px, including after expanding all 60 ER batches.

**Fact:** The production proof page at 375px reports `scrollWidth = clientWidth = 375` with all batches expanded, recomputes score 2425 with HASH MATCH, downloads a 1200×630 proof card, and reports no browser errors.

### Unverified by a person

**Fact:** The containment fix has not been checked on a physical iPhone or Android browser.

**Judgement:** If no further concrete defect is found, stop the hourly product loop. Founder-led player/sponsor validation and Gate 3 approval are now the dominant gaps.

### Next gap

The hourly product-upgrade loop is complete. Founder-led player/sponsor validation and Gate 3 approval remain the dominant gaps; further feature work without that evidence would be speculative.

## Manual polish — entry navigation

Date: 2026-11-26

Deployment: `dpl_4xQ6FmE7pxfTNtjS5m93RbiyK31k` → https://magicblock-nu.vercel.app

### What changed

- Replaced the full-width white Play tab with a transparent tab and compact verified-green underline.
- Made the marquee cup-window label state-aware so closed cups read `Cup closed` instead of `Closes CLOSED`.
- Preserved funded, cancelled, draft, and other non-open Cup states even after their end timestamp.

### Evidence

**Fact:** The change is presentation-only. Gameplay, Cup lifecycle, proof decoding, replay, and settlement are unchanged.

**Fact:** Unit tests cover open, expired-open, closed, funded, expired-funded, and cancelled labels. Lint, typecheck, 54 unit tests, production build, mobile/desktop navigation E2E, proof regression, and independent review pass.

**Fact:** Live smoke confirms the Play tab has a transparent background and verified-green inset underline, while the marquee reads `CUP CLOSED · NO ENTRY FEE` for the closed demo Cup.

### Unverified by a person

**Fact:** No human designer has reviewed the revised navigation treatment.

**Judgement:** The screenshot fix is complete; further visual changes should wait for direct player or founder feedback.

## Manual polish — header alignment and wallet controls

Date: 2026-11-26

Deployment: `dpl_94oGd3aS478d8Cq8zamEkMGDUvq4` → https://magicblock-nu.vercel.app

### What changed

- Replaced the inaccessible wallet dropdown with a native-button menu supporting focus movement, Escape, arrow keys, click-outside close, copy, change-wallet, and disconnect actions.
- Added the missing wallet-modal layout so **Select wallet** opens a visible dialog instead of appearing to do nothing.
- Kept modal controls above the click-outside overlay and moved focus into the dialog.
- Preserved focus through delayed wallet connection and the disconnected-to-connected session-provider remount.
- Moved the wallet control to the top-right on desktop and the right side of the mobile action row.
- Rebuilt the wallet bar into aligned wallet, session-status, and session-action zones with responsive mobile stacking.
- Turned CUPS/PLAY/RANK into equal centered containers with a Play accent and an explicit current-page state.
- Added `aria-current="page"` for the active Cups, Play, or Rank destination.

### Evidence

**Fact:** The header change is presentation-only. Wallet connection, session creation/revocation, Cup reads, gameplay, and proof logic are unchanged.

**Fact:** Navigation E2E verifies the Select wallet dialog opens, its controls are not covered by the overlay, focus enters and returns to the trigger, Escape closes it, a delayed 500 ms Phantom connection restores focus to the connected trigger after the session-provider remount, the wallet control sits right of the session action, all three tabs are centered with 48px minimum height, current-page semantics work, and 320px layout has no horizontal overflow. The full suite passes 24 tests with 2 intentional skips. Lint, typecheck, 54 unit tests, production build, and independent review pass.

**Fact:** Live desktop and 390px smoke confirms the wallet menu is closed, Cups is current, all three navigation containers are centered, the Play accent is distinct, and the page has no horizontal overflow.

**Fact:** A live fake-Phantom smoke with a 500 ms connection opens the wallet dialog, selects Phantom, waits for the connected trigger, and confirms focus is on that trigger with no browser errors.

### Unverified by a person

**Fact:** Connected-wallet dropdown behavior has not been manually tested with Phantom or Solflare on a physical device.

**Judgement:** The disconnected-header bug from the screenshot is fixed; connected-wallet interaction should be included in the next manual device pass.

## Manual polish — cup window and practice fairness

Date: 2026-11-27

Deployment: `dpl_6DuNJWZDmPs8sCwLuPksHLdp2SpZ` → https://magicblock-nu.vercel.app

### What changed

- Distinguished an onchain-open Cup whose scheduled window has expired from a program-closed Cup.
- Shows `WINDOW ENDED` consistently on the purse, marquee, return card, and verified staging; verified start is disabled before a transaction is attempted.
- Added 16px side padding to the full-width wallet bar so controls align with the app frame.
- Added a practice-only **Next safe lane** cue derived from the same deterministic course event.
- Fixed an off-by-one preview bug so the canvas obstacle and cue show the same event the engine resolves at the hit line.
- Kept the Rust program, TypeScript rules, action bytes, rules version, checkpoints, proof replay, and verified difficulty unchanged.

### Evidence

**Fact:** Practice remains 60 seconds: 600 ticks at 100ms per tick. The new cue is presentation-only and never changes actions, score, collisions, or rank. The existing 20-tick invulnerability rule still prevents back-to-back shield loss on consecutive events.

**Fact:** Unit tests cover ended-open versus closed Cup labels and verify that generated course events always leave a safe lane within two moves. Lint, typecheck, 55 unit tests, production build, and targeted cup/practice/header E2E pass. The full suite passes 26 tests with 2 intentional skips.

**Fact:** Live smoke confirms `WINDOW ENDED`, disabled verified start, 16px wallet padding, one Practice action, a 60-second practice clock, the safe-lane cue, and the existing proof score 2425 with HASH MATCH.

### Unverified by a person

**Fact:** No player has compared the assisted practice cue with verified play on a physical device.

**Judgement:** Keep the cue practice-only unless player testing shows a broader readability problem; changing verified rules would require a new program deployment and invalidate the existing proof path.

### Next gap

Founder-led player/sponsor validation and Gate 3 approval remain the dominant gaps.

## Christmas season setup

Date: 2026-11-27

Deployment: `dpl_6odt5rZWHePnVpiCAZuH5ZfUpDDu` → https://skill-circuit-christmas.vercel.app

### What changed

- Renamed the Vercel project to `skill-circuit-christmas` and assigned the public alias `https://skill-circuit-christmas.vercel.app`.
- Disabled Vercel SSO deployment protection so the public alias serves the app without a login redirect.
- Created the public GitHub repository `PhiBao/skill-circuit` and pushed `main`.
- Created **North Pole Circuit**, a 5 devnet USDC Cup with a sponsor-signed campaign Memo, real VRF seed, December 25 end time, and December 26 claim deadline.
- Pointed the demo Cup configuration at `DRmw1X3kWaiRwNjqZX1JtAnoFtjRAfLaHKnCReW8UXUw`.

### Evidence

**Fact:** Christmas Cup transactions: create `46o65Z5W1bnsfqnicqCMieg9qc9nS4LmLvQeHDxDMn78xL21CC1KxSoVmEK3rjYDaKTiGmBx2DAzT5vnVeQFbPr8`, VRF request `5Go63UYbeqQXFg7rqKhht1W376WupSDwBgu4Q8GFq2Zgqm9XLEvWDeqtr9UrcDMvAVHgGc5ynJUDPiLiBSK1SjSN`, fund `51T9E5Mpj7LdhAocRu449Ld2Z7bWVyxqxrGoPsD4x8WRNgfPcHWuemhM3CdoG4vfEqshPN7Cn1V4Ah7MwyZHDAXJ`, open `qf5r5Niqmkq9oDwW7LT13FFu5oAsNRvAh2UzQgPYg5buLgr4mMTJs7KmnTxJyLGF9tWGKsNjQApmrQ7J7K6PgLx`.

**Fact:** The program, rules, proof Run, rank data, and settlement path are unchanged. The new Cup uses the same deployed program and VRF queue.

**Fact:** The public Christmas domain returns HTTP 200 without SSO, renders North Pole Circuit as open and funded with a real countdown, links to the Christmas domain, and preserves the existing proof score 2425 with HASH MATCH.

### Unverified by a person

**Fact:** No external sponsor or player has joined North Pole Circuit yet.

**Judgement:** The Christmas cup is live engineering evidence, not customer validation; founder-led recruitment is still required.

## Final-day Tier A — judge onboarding and skill integrity

Date: 2026-11-27

Deployment: `dpl_5e3J3SSYLzLpdLDPn6dNhxaAisWj` → https://skill-circuit-christmas.vercel.app

### What changed

- Added a one-tap devnet SOL top-up in verified staging. `/api/faucet` sends 0.05 SOL only when the wallet is below 0.02 SOL, with wallet/IP 24-hour limits and a dedicated non-authority key.
- Added an onboarding strip for Profile → Session → Start.
- Removed pause from verified runs and kept practice pause unchanged. Hidden verified tabs catch up the run clock instead of freezing it.
- Moved the long devnet/anti-abuse warning below the CTA and replaced it with one Fair play link.
- Renamed player-facing `Cup tower` to `Leaderboard`, `Season lamps` to `Career milestones`, and removed batch jargon from the play footer.
- Added `DEVNET_FAUCET_SECRET` as a Vercel production secret.
- Added an optional **Devnet Burner** wallet that creates and stores a disposable browser keypair, so a judge without Phantom or Solflare can still connect, top up SOL, create a session, and finish a verified run.
- Added a one-click **Try Devnet Burner** action on the staging screen.
- Added a home proof spotlight linking directly to a real 60-batch, HASH MATCH run.
- Disclosed the public-seed perfect-play/bot risk, fixed 3,100 ceiling, tie ordering, and the practice-only assist on `/fair-play`.
- Published `/demo`, an 87-second narrated walkthrough of the cup, free practice, the settled 597 run, the replay hash, lifecycle signatures, and all 15 ER batches.

### Evidence

**Fact:** The local route smoke sent exactly 50,000,000 lamports to a fresh wallet and returned HTTP 429 on the second request. The faucet key has no program, escrow, rank, or payout authority.

**Fact:** A pre-funded injectable Devnet Burner connected with no browser wallet and created a real Gum session (`SESSION POSTED · NO POPUPS`). The app faucet and burner were also exercised separately. No internal burner run was settled into the live Christmas leaderboard, avoiding a fake-player signal.

**Fact:** A hidden internal smoke Cup `5w1CLmuWR6jQBVXGN8Vmif4b5ExgBgSye2eYhojWkznH` completed the full burner path twice: once under `next dev` (score 2,550, P1, proof Run `D1UTg1baPH1pdgPzWGhk4uSvs3xPWf4C2GxHXXsqv8z6`) and once under a production `next build`/`next start` (score 2,550, P2, proof Run `5eYbtY46mfQ8sP3775rhMXYMSXYEk5DB7s84Y1DvgnpY`). The production-mode proof page recomputed `RECOMPUTED SCORE = 2550 · HASH MATCH`. Neither run touched North Pole Circuit.

**Fact:** After all smokes, North Pole Circuit still reports 0 settled entries and 0 leaderboard rows.

**Fact:** The public demo is a 1920&times;1080 H.264 MP4 with a poster and captions. The live page serves it, range requests return HTTP 206, and playback advances in Chromium. The video QA pass reports no issues.

**Fact:** Lint, typecheck, 56 unit tests, production build, and the full 32-test Playwright suite pass with 2 intentional skips (30 passed).

**Fact:** The Rust program, v1 rules, action bytes, checkpoints, proof Run, settlement, and rank logic were not changed.

### Unverified by a person

**Fact:** No fresh human judge has completed the burner-wallet path on a physical device. Automated coverage now proves wallet creation, session creation, start/delegation, 60 batches, settlement, and a proof link on a hidden smoke Cup. A person still needs to verify device-level wallet approvals and physical touch play.

**Judgement:** The top-up removes the devnet-SOL dead end for wallet users, but wallet installation and device approval remain the main onboarding risk.
