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
