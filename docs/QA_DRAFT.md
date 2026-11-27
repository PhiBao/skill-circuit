# Q&A draft

Evidence labels are kept where a claim could be confused with a measured result.

## What is it?

**Fact:** Skill Circuit is a no-deposit Solana arcade. A sponsor funds a fixed devnet USDC purse, base-layer VRF creates one shared course, and players complete a 60-second three-lane game. MagicBlock ER validates every batch; Solana base settles rank and prizes.

**Judgement:** One sentence: “A no-deposit Solana arcade where projects sponsor the prizes and verified gameplay—not claims—builds your portable rank.”

## Why should anyone care?

**Inference:** Real-prize skill games usually ask players to deposit, trust an opaque score server, or accept a walled-garden rank. This design removes player principal from the game entirely and makes every score replayable from public transaction history.

**Fact:** The player profile is a public PDA keyed by wallet, so rank is readable by any site at `/rank/<wallet>`.

## Why sponsors?

**Judgement:** Sponsors get a fixed, auditable giveaway: a known purse, one shared course, bounded leaderboard, and winner-only claims. There is no odds engine, jackpot counter, or deposit flow to explain.

**Fact:** The program computes the 50/30/remainder split at cup creation and transfers exactly the recorded amount from the program-owned vault.

## Is this just a free game with a leaderboard?

**Fact:** No. Course seed comes from authenticated base VRF; gameplay batches run on MagicBlock ER; the Rust program re-simulates every action; finalization commits and undelegates exactly once; settlement updates rank on base. The proof page independently replays recorded ER inputs.

## Where is MagicBlock actually used?

1. **VRF:** one shared course seed per cup, authenticated callback.
2. **ER:** only the `Run` account is delegated; 60 strict batches execute there.
3. **Sessions:** Gum scoped keys sign repeated batches without wallet popups during play.
4. **Commit:** the ER finalize path commits and undelegates once before base settlement.

## What is the weakest part?

**Judgement:** User validation. No external players or sponsor have been recruited; `docs/VALIDATION.md` is honestly blocked on founder access to the MagicBlock builder community. The engineering proof is real, but activation and retention are unmeasured.

**Fact:** Secondary limits: devnet-only assets, no Sybil resistance, public RPC trust, a session cannot be swapped after delegation, and abandoned attempts stay recorded against a cup.

## Why your team?

**Judgement:** We treated the event brief as a proof problem, not a UI problem. The result is a system where the assertion “this score was earned” can be checked by a stranger from public accounts and transactions. The implementation keeps the custom program as the only authority and refuses to mock the ER, VRF, or escrow core.

## What happens next?

1. Founder-led recruitment: one sponsor, 20 players, three daily courses.
2. Measure completion, next-day return, proof opens, rank shares, renewal intent, and verbatim feedback.
3. Production/mainnet decision with legal and payout review before any real value.
4. Add cup discovery, season history, and a shareable rank card; consider a read cache only if RPC latency demands it.

## Did you generate a video or voiceover?

**Fact:** The 87-second `/demo` video and its synthetic narration were generated for this submission. `docs/DEMO_SCRIPT.md` and `docs/TECHNICAL_WALKTHROUGH.md` remain scripts for a human walkthrough. The on-screen chain evidence in the video is real and linked from the proof pages.

## Are you submitting?

**Fact:** No. The package ends at Gate 3. Nothing was submitted, registered, published, or uploaded to the event platform before founder approval.
