# T22 sponsor client proof

Status: **PASS**

Recorded: 2026-11-25T10:42Z
Evidence label: **Fact** unless marked otherwise

## What this proves

The sponsor client functions used by `/sponsor` created a second devnet Cup, requested a real base-layer VRF seed, funded the exact 5 USDC purse, and opened it. The same client reclaimed the expired T14 Cup remainder after its claim deadline.

The transaction smoke invoked the exact `createSponsorCup`, `requestCupSeed`, `fundSponsorCup`, and `sponsorCupAction` functions with the funded devnet `AnchorWallet`. The browser form and read-only sponsor sheet were also loaded logged-out in Chromium. Wallet-extension click approval remains a manual/T24 check; no chain behavior was mocked.

## Cup created by the client

| Item | Value |
| --- | --- |
| Cup | [GBQ2bhMHnNpqhsbPCM3qpqHk3CANcdCrFxMMBB4Bppgf](https://explorer.solana.com/address/GBQ2bhMHnNpqhsbPCM3qpqHk3CANcdCrFxMMBB4Bppgf?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| Course | [E4pnx8BMniGsfnqqpi46AitjSiSBC4BRTvswLTcxKnf3](https://explorer.solana.com/address/E4pnx8BMniGsfnqqpi46AitjSiSBC4BRTvswLTcxKnf3?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| Vault | [CBUXr34fkJP4RThckpPEmf3pMgWBcfaSLLpK2ApzwEXt](https://explorer.solana.com/address/CBUXr34fkJP4RThckpPEmf3pMgWBcfaSLLpK2ApzwEXt?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| State | `open` |
| Course state | `seeded` |
| Course seed | `15136144494029561286` |
| Prize / vault | 5.000000 USDC / 5.000000 USDC |
| Sponsor balance after funding | 5.000000 USDC |

## Signatures

| Operation | Signature |
| --- | --- |
| reclaim T14 remainder | [vBxGc823jE6mkZr9MuPpxDj4H8o9XrrteGKAJYFXSdfhacC7hQXDfFEHcjDV1EgpTeCSzbgC5zTLMf8VT3vxx8A](https://explorer.solana.com/tx/vBxGc823jE6mkZr9MuPpxDj4H8o9XrrteGKAJYFXSdfhacC7hQXDfFEHcjDV1EgpTeCSzbgC5zTLMf8VT3vxx8A?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| create_cup | [2nUpQATUwG6PPdkWtcSqmwv5qCca67btBiQ6CwtyN538kk1YCh6HRPpWBNgQr4H9FD9ozYeVV53ohv7CWApFZ5ww](https://explorer.solana.com/tx/2nUpQATUwG6PPdkWtcSqmwv5qCca67btBiQ6CwtyN538kk1YCh6HRPpWBNgQr4H9FD9ozYeVV53ohv7CWApFZ5ww?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| request_course_seed | [4MV6PGU8VhtJNyyN6RAdLmMggW2Tque4CnLHMAcBsnLMVPeLRjdPqpyNv2pc5owtupAe17WGT9UogUK1rVr1cjaM](https://explorer.solana.com/tx/4MV6PGU8VhtJNyyN6RAdLmMggW2Tque4CnLHMAcBsnLMVPeLRjdPqpyNv2pc5owtupAe17WGT9UogUK1rVr1cjaM?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| fund_cup | [2azkZepQyfFXhsKHgkez3b9GNMjipgTFWY3mJ5wzQyXgLq3m4HADL64Lr36cxztkTfHwLfHvY1W1WFi4fZiffkPQ](https://explorer.solana.com/tx/2azkZepQyfFXhsKHgkez3b9GNMjipgTFWY3mJ5wzQyXgLq3m4HADL64Lr36cxztkTfHwLfHvY1W1WFi4fZiffkPQ?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |
| open_cup | [4rdMJ53DR7pTno4gkuo2nw3PTY8G8zRGzJW5iQ4qwFHAtpR1j2aRk17QFFBt5qvoLYNoEzWeowyQqNXMoGF2Ci9g](https://explorer.solana.com/tx/4rdMJ53DR7pTno4gkuo2nw3PTY8G8zRGzJW5iQ4qwFHAtpR1j2aRk17QFFBt5qvoLYNoEzWeowyQqNXMoGF2Ci9g?cluster=custom&customUrl=https%3A%2F%2Frpc.magicblock.app%2Fdevnet) |

## Honest limits

- **Fact:** The logged-out sponsor sheet renders the live purse, funding state, course, window, actions, and empty entries state.
- **Inference:** The exact transaction functions are wired to the form and action buttons; the scripted smoke proves their chain behavior.
- **Judgement:** A human should still approve one wallet-connected create/fund/open flow before founder review.
