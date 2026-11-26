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
