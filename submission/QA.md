# Q&A — submission copy

Full draft: `docs/QA_DRAFT.md`.

## What is it?

A no-deposit Solana arcade. Sponsors fund a fixed devnet USDC purse, base-layer VRF creates one shared course, and a 60-second three-lane game is validated by MagicBlock ER. Solana base settles portable rank and winner claims.

## Why does it matter?

Most real-prize skill games require a deposit, a trusted private score server, or a walled-garden leaderboard. This design keeps player principal out of the game and makes every score replayable from public accounts and transactions. The rank profile is a public PDA keyed by wallet.

## Why sponsors?

They get a fixed, auditable purse with a 50/30/remaining split, one shared course, a bounded top-eight leaderboard, and winner-only claims. There is no odds engine, jackpot counter, or deposit flow.

## Where is MagicBlock actually used?

VRF seeds the shared course through an authenticated callback. ER hosts delegation and all 60 gameplay batches of the delegated Run. Gum scoped sessions sign repeated batches without wallet popups during play. The `#[commit]` finalize path undelegates once before base settlement.

## What is the weakest part?

User validation. No external players or sponsor have been recruited; `docs/VALIDATION.md` is honestly blocked on founder-led community access. Secondary limits are devnet-only assets, no Sybil resistance, public RPC trust, and no session swap after delegation.

## Why this team?

We treated the brief as a proof problem, not a UI problem. The result is a system where a stranger can check that a score was earned from public accounts and transactions. The custom program is the only score, escrow, rank, and payout authority; ER and VRF are never mocked in the core proof.

## What next?

Run the founder-led validation loop: one sponsor, 20 players, three daily courses; measure completion, next-day return, proof opens, rank shares, renewal intent, and verbatim feedback. Then make a production/mainnet decision with legal and payout review, and add cup discovery, season history, and a shareable rank card.

## Was any video or voiceover generated?

No. The scripts are human-presented only.

## Are you submitting?

No. The package stops at Gate 3; nothing was submitted, registered, published, or uploaded to the event platform.
