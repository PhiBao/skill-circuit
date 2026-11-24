# T09 spike — Gum session + Ephemeral Rollup delegation

Status: **PASS**  
Recorded: 2026-11-24T22:02:40.924Z  
Last stage: `complete`

## What ran

This is a real local Ephemeral Rollup spike, not a mocked ER or session. The test copies the current program sources to a temporary workspace, changes only `declare_id!` and `Anchor.toml` for a freshly generated program keypair, builds, and deploys with a freshly generated local keypair. No founder keypair is read or printed. The temporary keypairs stay outside the repository.

The spike creates a custom SPL mint, creates and funds a cup, requests and waits for a real base-layer MagicBlock VRF callback from the local oracle, opens the cup, creates a profile, creates a Gum V1 session token directly through the session-keys program, starts a Run, delegates only that Run, and reads it through the direct ER RPC. Signatures below are local-ledger artifacts, not public explorer transactions.

## Endpoints and pinned identities

| Item | Value |
| --- | --- |
| Base RPC | `http://127.0.0.1:8897` |
| ER RPC | `http://127.0.0.1:7797` |
| Configured validator | `mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev` |
| ER getIdentity | `mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev` |
| Session program | `KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5` |
| Delegation program | `DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh` |
| Base VRF queue | `GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb` |

## Accounts

| Account | Address |
| --- | --- |
| program | `DHEzwi4UqJ4iohYZ5TtVFkrf2UYdrmAJBUeBjEuds3Nz` |
| fresh deployer | `AWVak8Up1pra4CWmHtdYdbJ48Khdcs8Hdgu2wWhTPw8d` |
| custom SPL mint | `HaMzp119FnLwSUEwPnpjab5pLuNt56FkJ5h26XboHijH` |
| config | `4t6ft9ihuof6CUpUCANPHbT7e4vikego55czd4RdQzRD` |
| cup | `3TBGhcGNNLvd6KXzvRX4b4wa9zqP47kdhnvmqdaFHNgD` |
| course | `FgN2Gb6YLoan3sL7zFHyW9KggfxS72uYSJp4xUwkW9f6` |
| vault | `GK7dugGP6wiA89t541jL5LoK5roNgqL46xkv7KyKkjJN` |
| profile | `H26qAZu4Fyr5RDukhd7xkWMoKzwu3u8jfYXMy26mVFH7` |
| entry | `F8BMp8DvFaLRgkbgzbFKRM6b9zHrTcnXqrjpeK3BpSw1` |
| run | `683HCHgBQiA9SgQP4iVZV1MRkfAi4hhw9hK5pbR47dad` |
| session signer | `AWGwVZT69ModRHuLNEREDhTVZaWTeEWJiYchyKx6PaPz` |
| Gum session token | `8Z51paMmRC6KdW6yx6LmShYcRo7wztera3ST4cqjQVgq` |

Course seed: `3314296023786775031`  
Course seed slot: `32`  
Run owner on base after delegation: `DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh`

## Signatures

| Operation | Signature |
| --- | --- |
| airdrop | `2ASpf5uZaSyNak4pY3HqF6tZvGM8FHgHxXBEatRQziidX3q1qLyQKgTySXxr8chj4LdPFeSKqt7L9KxszN5fAg3J` |
| program_deploy | `5yNTeCYcMdQ9ba4rKxrTd3JUBSjjMwqpkWtUtA9BZRaKWcFowh7p8YudcDZyfN7tt4579J163DPjJqn9SiHBiiLg` |
| purge_expired_vrf_queue | `3hYSoNw5vDaamcgR1mZCPJHb8rouwz9JeHoqu8YBWqEAU1LrXrd1oqqJWoRUp6ezgbppYJB1s3u4NC12uj449YXM` |
| create_mint | `WnW2m8KknqtePyqojDpDpVeNy8AVfLPMi2GbzQkzQGZ6AzL1abPCYGyKY3u1YKxJhzVKF7kKW2Tyj51s1dyqDSq` |
| initialize_config | `puYUxVkd9Q9NjSjBrX2FtaTxRTnKTrj2X7Dz9oJos2zLNuV5saf11r1AfF3Dhss6X1BQAY7YgMzhCGxJrV7Gr67` |
| mint_prize | `42N95t9qciSJaqPwrFsyRtoBgAs7TaMDF7Zymre3WuGrLFY63oxAT6YiNRJfHAMjUeXSrY3t2kaqdrN6A6MM4k1B` |
| create_cup | `4S2Ch8jd3x2wYZAUtuTYDEQ7vEvYmeXx7hYQumy65Av8ooQ9r4SM8EvheTHx627NfW2uxqQ5hzg52JLa5cd65TAZ` |
| request_course_seed | `2HNQXP26yv6ZimiSiRpB1t6c8BnwggQxP86byB2Tem9cVi6WT1VcPZeJmE8H9b7ifoBuqbDqeZ7BL6GPTGX9bbz9` |
| vrf_callback | `VBwkzJcA49yW9HDayiUMPc3JGdWDBFX5Wqb9docuyHRqwT5cdnSBYQ9EPWHrXW2TW34NNcDkhFSf4ryeeBVx7Sj` |
| fund_cup | `3RyLGHv9XgMEdAJGtjNUD6r6nEdgGMF7NjuGdEm4eLmHEPfsCz3oNNdPRDesrJzrpaxvv2WrH6tiTznhE1aAngHp` |
| open_cup | `2jKpXvYg5zxXDFPPKjkyCqKHMJ1CTJqs8op9kJP5RTeRWcX43HFMLvYLnQvWL6jbHmJGvomgkqaqCy2PAns3yU2c` |
| create_profile | `CQpWRGXdwnaVBT4SYxNuqdmUeWSDfG8aYMbmZWek5nbjhEohqhXtFmaft568EBE1CHskmVXtxV6Z1BpWAzMvaR6` |
| create_gum_session | `iLVjpMkxbLApW5UdPkiep1KUtuAsucALXmzDGTw2ZweFnVd98wwNjwAdV2yCRa9zBT4Azgtx5TcMPLsBknyRReb` |
| start_run | `5yHT81fFmwMvzqNCbRqNKDp55XHEysCtj4MnT1mffc9dL2besobGwhhLCDYneaV1nJcuwMuw3raEGVwkL9hMPPbA` |
| delegate_run | `ZZn57tRzDDMUfdVHoEN4buEzznqbGfaQcZuwzAeTFUnTnE1PsJ7DCNNspvHwbBzAjWkycmCzSmRYpLSNpGHA6QJ` |

### Course request/callback history

- `VBwkzJcA49yW9HDayiUMPc3JGdWDBFX5Wqb9docuyHRqwT5cdnSBYQ9EPWHrXW2TW34NNcDkhFSf4ryeeBVx7Sj`
- `5W8QrJoUa6zxFPhL9jtuKmg2GkfWUgttu4MoRMGhP7Vyr7QKTyFvB6QgtMJ1TbAyMKcF3zrzH3fJ3GdfdAE4i7Ag`
- `2HNQXP26yv6ZimiSiRpB1t6c8BnwggQxP86byB2Tem9cVi6WT1VcPZeJmE8H9b7ifoBuqbDqeZ7BL6GPTGX9bbz9`
- `4S2Ch8jd3x2wYZAUtuTYDEQ7vEvYmeXx7hYQumy65Av8ooQ9r4SM8EvheTHx627NfW2uxqQ5hzg52JLa5cd65TAZ`

## Timings

| Operation | Wall time |
| --- | --- |
| temporary_program_build | 5506 ms |
| local_stack_start | 3043 ms |
| airdrop | 512 ms |
| program_deploy | 7259 ms |
| purge_expired_vrf_queue | 254 ms |
| create_mint | 407 ms |
| initialize_config | 426 ms |
| mint_prize | 419 ms |
| create_cup | 416 ms |
| request_course_seed | 419 ms |
| vrf_wait | 1423 ms |
| fund_cup | 251 ms |
| open_cup | 420 ms |
| create_profile | 419 ms |
| create_gum_session | 408 ms |
| start_run | 429 ms |
| delegate_run | 410 ms |
| er_visibility | 7 ms |

## Assertions observed

- Fresh program keypair deployed to the local base validator.
- Purged stale local test-queue requests through the real VRF program before requesting randomness.
- Real VRF callback observed: seed 3314296023786775031, slot 32.
- Cup funded and opened after the authenticated VRF callback.
- Gum V1 session token created directly through the session-keys program; authority, target program, signer, expiry, and top-up verified.
- start_run accepted the scoped Gum token, created Entry attempt 1, and stored the session signer/token in Run.
- delegate_run succeeded with the Gum session signer as the only transaction signer and fee payer.
- Only Run changed to the delegation program; Config, Cup, Course, Profile, Entry, Vault, and session token kept their base owners.
- Run decoded through http://127.0.0.1:7797 in Delegated state; ER identity matched Config validator mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev.
