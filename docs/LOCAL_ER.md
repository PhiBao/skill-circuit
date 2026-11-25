# Local Ephemeral Rollup reproduction

T13 runs the real program against a local Surfpool devnet fork, MagicBlock
Ephemeral Rollup (ER) 1.1.1, the real MagicBlock VRF oracle, and Gum V1 session
keys. ER, VRF, sessions, token transfers, delegation, commitment, and gameplay
are not mocked.

## Pinned local stack

| Item | Value |
| --- | --- |
| Base RPC | `http://127.0.0.1:8899` |
| Base WebSocket | `ws://127.0.0.1:8900` |
| ER RPC | `http://127.0.0.1:7799` |
| ER WebSocket | `ws://127.0.0.1:7800` |
| Surfpool | `1.7.0` |
| MagicBlock ER | `1.1.1` |
| VRF oracle | `0.4.1` |
| ER SDK | `0.18.0` |
| Configured validator / ER identity | `mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev` |
| Base VRF queue | `GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb` |
| Gum session program | `KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5` |
| Delegation program | `DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh` |

Surfpool forks `https://api.devnet.solana.com`, so that host must be reachable.
Ports 8899, 8900, 7799, and 7800 must be free.

## Exact commands

From the repository root:

```bash
export PATH="$HOME/.local/node24/bin:$HOME/.local/anchor/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"

pnpm test:program tests/full-loop.ts tests/security-negative.ts
cargo test -p skill-circuit
pnpm typecheck
```

`scripts/test-program.sh` accepts multiple files. For the self-managed ER tests
it builds the repository program once and runs Vitest with
`--no-file-parallelism`, because both files intentionally use the same fixed
local ports. It does not start a second stock validator.

Individual runs:

```bash
pnpm test:program tests/full-loop.ts
pnpm test:program tests/security-negative.ts
```

Expected Vitest result for the combined command:

```text
Test Files  2 passed (2)
     Tests  2 passed (2)
```

Expected Rust result:

```text
41 passed; 0 failed  # skill-circuit unit tests
 2 passed; 0 failed  # game vector integration tests
```

`pnpm typecheck` exits successfully with no diagnostics. Anchor currently emits
`unexpected cfg` warnings from pinned dependency macros; they are non-fatal.

## What each test proves

### `tests/full-loop.ts`

Creates a fresh temporary program ID and deployer, deploys the current program,
and performs the complete lifecycle:

1. Initialize Config with a custom SPL mint, the real base VRF queue, and the
   configured ER validator.
2. Create a Cup, request a course seed, and wait for the authenticated real VRF
   callback.
3. Fund the exact prize escrow and open the Cup.
4. Create the player Profile and a scoped Gum V1 session token.
5. Start and delegate Run attempt 1 using the Gum session signer as the only
   delegate transaction signer and fee payer.
6. Assert only Run changes owner, the Run account is exactly 216 bytes and below
   the 10,240-byte delegation limit, and the Run decodes on the configured ER.
7. Submit all 60 strict ten-action batches, checking every onchain state against
   the shared TypeScript replay engine.
8. Finalize, wait for the SDK 0.18 commitment, and verify base ownership is
   restored with the finalized score and checkpoint.
9. Settle through an unrelated permissionless payer and verify portable rank.
10. Close the Cup after its onchain schedule, claim first prize into the winner's
    canonical ATA, wait for the claim deadline, and reclaim only the remainder.

The deterministic script collects all 100 orbs without a collision: score
`3100`, tick `600`, shields `3`, orbs `100`. A `1,000,000`-unit prize pays
`500,000` to the winner and returns `500,000` to the sponsor.

### `tests/security-negative.ts`

Covers all requested negatives on the same real stack:

- Sponsor-signed spoofed VRF callback while the real oracle is paused; the
  course stays pending, then the resumed real oracle seeds it.
- Wrong validator: a second fresh program is configured with a validator other
  than the ER identity. The test verifies the delegation cannot be played on the
  intended ER. Depending on the pinned delegation runtime, base delegation is
  either rejected or recorded for the wrong validator; both outcomes fail
  closed for the intended ER.
- Expired Gum session batch rejection, while the owner wallet can still play the
  same delegated Run.
- Duplicate and out-of-order batch rejection with unchanged Run state.
- Exact delegated Run account-size assertion.
- Sponsor reclaim before the claim deadline.
- Claim to another wallet's ATA.
- Claim signed only by a session key.
- Double claim after a successful winner-wallet claim.

Every rejected operation checks that balances, claim flags, and rank state did
not change.

## Scheduling and time

There is no production time-travel instruction or test backdoor. Both tests use
short schedules derived from the base chain's Clock sysvar:

- `starts_at = now - 30`
- `ends_at = now + 120`
- `claim_deadline = ends_at + 30` (full loop) or `+ 60` (security negatives)

The tests poll the real Clock sysvar until `close_cup` and
`reclaim_unclaimed` become legal. The expired-session case similarly creates a
short Gum session and waits for its real expiry.

## Keys, workspaces, and logs

Each test generates fresh program, deployer, mint, player, and session keypairs.
It never reads or prints a founder or user wallet. Temporary sources and
keypairs stay outside the repository.

Anchor targets are large. By default they live under
`${XDG_CACHE_HOME:-$HOME/.cache}/skill-circuit/` so they do not fill a small
tmpfs:

- `t13-full-loop-workspace/`
- `t13-security-workspace/`
- `t13-wrong-validator-workspace/`

Each workspace contains `surfpool.log`, `ephemeral-validator.log`,
`vrf-oracle.log`, and `surfpool-logs/`. The tests stop all three local processes
in `finally`. To remove generated workspaces after a successful run:

```bash
rm -rf "${XDG_CACHE_HOME:-$HOME/.cache}/skill-circuit/t13-full-loop-workspace" \
       "${XDG_CACHE_HOME:-$HOME/.cache}/skill-circuit/t13-security-workspace" \
       "${XDG_CACHE_HOME:-$HOME/.cache}/skill-circuit/t13-wrong-validator-workspace"
```

Allow roughly 6 GB of free disk for the three cold Anchor targets. A warm run is
faster; the short onchain schedules still make the combined run several minutes.

## Environment overrides

All overrides are optional:

| Variable | Default |
| --- | --- |
| `LOCAL_ER_BASE_RPC_URL` | `http://127.0.0.1:8899` |
| `LOCAL_ER_BASE_WS_URL` | `ws://127.0.0.1:8900` |
| `LOCAL_ER_ER_RPC_URL` | `http://127.0.0.1:7799` |
| `LOCAL_ER_ER_WS_URL` | `ws://127.0.0.1:7800` |
| `LOCAL_ER_SURFPOOL_REMOTE_URL` | `https://api.devnet.solana.com` |
| `LOCAL_ER_VALIDATOR` | `mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev` |
| `LOCAL_ER_VRF_QUEUE` | `GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb` |
| `LOCAL_ER_WORKSPACE_ROOT` | `${XDG_CACHE_HOME:-$HOME/.cache}/skill-circuit` |
| `FULL_LOOP_TEMP_WORKSPACE` | `$LOCAL_ER_WORKSPACE_ROOT/t13-full-loop-workspace` |
| `SECURITY_TEMP_WORKSPACE` | `$LOCAL_ER_WORKSPACE_ROOT/t13-security-workspace` |
| `SECURITY_WRONG_VALIDATOR_TEMP_WORKSPACE` | `$LOCAL_ER_WORKSPACE_ROOT/t13-wrong-validator-workspace` |

If `LOCAL_ER_ER_RPC_URL` is changed, use the same port for
`LOCAL_ER_ER_WS_URL`. The validator override must match the identity reported by
that ER endpoint.
