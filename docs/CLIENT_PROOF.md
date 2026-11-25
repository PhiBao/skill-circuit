# T19 client orchestration proof

Status: **PASS**

Recorded: 2026-11-25T09:39:48Z

Network: MagicBlock Solana devnet + hosted Ephemeral Rollup
Evidence label: **Fact** unless marked otherwise

## What this proves

The browser run client prepared a real Gum session, started and delegated a Run, submitted 60 strict ER batches at one-second intervals, finalized with the program's atomic commit-and-undelegate path, and settled the Run on Solana base. No wallet signature was requested after the Run reached the ER-ready stage.

The smoke harness used the funded devnet key directly as an `AnchorWallet` and a real Gum session signer. The chain, VRF course, ER, session program, and settlement were not mocked. Browser wallet-extension approval remains a manual check; automated wallet-adapter journeys belong to T24.

## Accounts and course

| Item | Value |
| --- | --- |
| Cup | [ApU7JA9vsXQpc95ix9E5VP85krhMw4SG6AqVRDfwLoNU](https://explorer.solana.com/address/ApU7JA9vsXQpc95ix9E5VP85krhMw4SG6AqVRDfwLoNU?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| Course | [2EENABRH53it2wGnbphPH9F9xhBXQeeWt1JjEDaCv836](https://explorer.solana.com/address/2EENABRH53it2wGnbphPH9F9xhBXQeeWt1JjEDaCv836?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| Course seed | `539816801486443088` |
| Run | [9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX](https://explorer.solana.com/address/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| Attempt | `3` |
| Base owner after commit | `5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA` |
| Delegation status | `Undelegated` |
| Run state | `settled` |

## Replay and rank

| Field | Value |
| --- | --- |
| Score | `2425` |
| Orbs | `73` |
| Collisions | `0` |
| Shields | `3` |
| Tick | `600` |
| Checkpoint | `89e0a62f718dae46ba15114d9f050f1bb4bf9defeddc676b38add0231c30c9ef` |
| Independent replay | **MATCH** |
| Profile rating | `5525` |
| Profile verified runs | `2` |
| Cup entry attempts | `3` |
| Cup entry best | `2425` |
| Leaderboard | Position 1, score `2425`, same Run |

## Exact signatures

| Operation | Network | Signature |
| --- | --- | --- |
| create_cup | base | [3mzTo1HsyR8cayZ7EqksGoXoVzU13moc4BHQma4FZ8tEwcoPsAf8UU9apQrpDoyyjHuAP3zQpbBF4ohZ6xNrT2sL](https://explorer.solana.com/tx/3mzTo1HsyR8cayZ7EqksGoXoVzU13moc4BHQma4FZ8tEwcoPsAf8UU9apQrpDoyyjHuAP3zQpbBF4ohZ6xNrT2sL?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| request_course_seed | base | [61hw6sZt8H43Qg2z8DmrbnC8k1fp2GAPu8bRJA7PZmJo7NYPFS4sqUhnDHdcKG14NigPP1Fb8w1BJdusi6KLZCUj](https://explorer.solana.com/tx/61hw6sZt8H43Qg2z8DmrbnC8k1fp2GAPu8bRJA7PZmJo7NYPFS4sqUhnDHdcKG14NigPP1Fb8w1BJdusi6KLZCUj?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| fund_cup | base | [3LXdX9amyDBN4dpg454HrJRZrfoQN5VaqNfGaRcSvMgrPt7piF3K5zytWfxsPWUrU3ekeMYufjqQBTZ6tUBo5CeZ](https://explorer.solana.com/tx/3LXdX9amyDBN4dpg454HrJRZrfoQN5VaqNfGaRcSvMgrPt7piF3K5zytWfxsPWUrU3ekeMYufjqQBTZ6tUBo5CeZ?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| open_cup | base | [2uMDj53cGrUvrubtGDUJdZAPYvcgTtWi58jZLF7s2kbkwp9Z2zgeXTfXNHHTCMffoEQAt2BXt8vBBNb5chgAHe4v](https://explorer.solana.com/tx/2uMDj53cGrUvrubtGDUJdZAPYvcgTtWi58jZLF7s2kbkwp9Z2zgeXTfXNHHTCMffoEQAt2BXt8vBBNb5chgAHe4v?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| start_run | base | [5sfe2pWqJjJNnub5BKXQL3v1pCMugc8wtpug3HgQM6q4n5SADP9kqKB3UEv5UHx9goii9P3BMJbiebTZxagDNrzP](https://explorer.solana.com/tx/5sfe2pWqJjJNnub5BKXQL3v1pCMugc8wtpug3HgQM6q4n5SADP9kqKB3UEv5UHx9goii9P3BMJbiebTZxagDNrzP?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| delegate_run | base | [5NJAawUKQN7tPYSaq38j9NgTdbsE85oGzgnQqjftJ8PscXhS9dnRr7sw9D6xouSqKHKWjZPKdjqQMeGNHV2ooqae](https://explorer.solana.com/tx/5NJAawUKQN7tPYSaq38j9NgTdbsE85oGzgnQqjftJ8PscXhS9dnRr7sw9D6xouSqKHKWjZPKdjqQMeGNHV2ooqae?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| finalize_run | ER | `5UjhbFt64JG32VF6W3TDK7L4hJovpaAGiD8md5Sp2tWLjieLiVvJRMM1NCKMoCPNxwFfXS1x71pxDyopS6wLFhVu` |
| commitment | base | [5spY89bn4Y8LxSZ4TKnAh6UnTnezVM4N3TAu3PJLDMUKUhvjp9JL3bDbezf7W8EVteaMpWUbDQ5MVMMMV13ZbwgD](https://explorer.solana.com/tx/5spY89bn4Y8LxSZ4TKnAh6UnTnezVM4N3TAu3PJLDMUKUhvjp9JL3bDbezf7W8EVteaMpWUbDQ5MVMMMV13ZbwgD?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| settle_run | base | [3iErhJZ8Duv6Yhfs4165Evz8Rwnvbfa6bH3WVMwRgEGiNJKstxFxx4chPP4ijs8eiLA7HdM7hh9WnP2RoX7Vby9B](https://explorer.solana.com/tx/3iErhJZ8Duv6Yhfs4165Evz8Rwnvbfa6bH3WVMwRgEGiNJKstxFxx4chPP4ijs8eiLA7HdM7hh9WnP2RoX7Vby9B?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |

ER batch samples:

- Batch 0: `2wdwUCnxw2kXST5EyKk26ufERa8U4jMfe8SMPZLYH8eh5T5L9UadyqjhBsJZW3rUwcMRrkQc9Twm46zqpr2NRG34`
- Batch 59: `3SvH3HVoR8UFDWMXScwd74ZoynMypHsvC5bp3zCegMuQXdThNioXxC4G7aLA4Qf8yFrnoR5wUhNYNLuxwr1ep8KJ`
- Count: `60`

## Honest notes

- **Fact:** Attempts 1 and 2 were consumed by smoke-harness confirmation failures before delegation. The transactions landed, but the first client only polled `getSignatureStatus`, which returned null on this RPC even though `getTransaction` showed success. T19 now confirms through either source.
- **Inference:** The completed attempt demonstrates the client orchestration and the real MagicBlock path. It does not prove Phantom or Solflare extension approval; that remains a manual browser check.
- **Judgement:** A fresh demo Cup with unused attempts is required before founder review. The current Cup has all three attempts recorded.
