# T10 proof — session batches, finalize, commit and undelegate

Status: **PASS**  
Recorded: 2026-11-25T06:04:30.909Z  
Last stage: `complete`  
Network: `local`

## What ran

This is a real local MagicBlock 1.1.1 Ephemeral Rollup test on a Surfpool 1.7.0 devnet fork. No ER, session, VRF, game engine, or commit behavior is mocked. The test copies the current program to a temporary workspace, changes only `declare_id!` and `Anchor.toml` for a fresh program keypair, builds, deploys, starts `surfpool start --rpc-url https://api.devnet.solana.com` (base 8899/8900), `ephemeral-validator --remotes http://127.0.0.1:8899 --remotes ws://127.0.0.1:8900 -l 7799 --lifecycle ephemeral` (ER 7799/7800), and the real local VRF oracle, creates a Gum V1 session, and delegates a Run.

The full Run plays 60 strict ten-action batches. The action script is generated from the real VRF course seed to collect every orb without a collision, then replayed independently by the shared TypeScript engine. Finalization uses the pinned Ephemeral Rollups SDK 0.18 `#[commit]` accounts and `MagicIntentBundleBuilder::commit_and_undelegate` API. The test waits for the base commitment, verifies the program owner and finalized score/checkpoint, and rejects retries.

## Endpoints and pinned identities

| Item | Value |
| --- | --- |
| Base RPC | `http://127.0.0.1:8899` |
| Base WS | `ws://127.0.0.1:8900` |
| ER RPC | `http://127.0.0.1:7799` |
| ER WS | `ws://127.0.0.1:7800` |
| Configured validator | `mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev` |
| ER getIdentity | `mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev` |
| Base runtime | `1.7.0` |
| MagicBlock ER | `1.1.1` |
| VRF | `0.4.1` |
| Rust SDK | `0.18.0` |
| TypeScript SDK | `0.18.0` |
| Session program | `KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5` |
| Delegation program | `DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh` |
| Magic program | `Magic11111111111111111111111111111111111111` |
| Magic context | `MagicContext1111111111111111111111111111111` |
| Base VRF queue | `GKE6d7iv8kCBrsxr78W3xVdjGLLLJnxsGiuzrsZCGEvb` |

## Accounts and deterministic result

| Account | Address |
| --- | --- |
| program | `7vjbvkYoyTi6nZUgoTqcpRRg6dc3p7rXwxx5ZnZU2JiE` |
| fresh deployer | `4dYjFP9NvfcDCXqPe2CZQVGfMhxvqEUkEWxUpQcH7vMH` |
| custom SPL mint | `C4uuzmuf5neRNgct4R66uAAt3Az38Pq7zZY3JY5Db9mw` |
| config | `DZ8JSwqKA5vbs8AJYcisJxJqG2NTDvVXqLMfW8sYqVcF` |
| cup | `7rFCwckPi99jGd6DiveKQbnUMtj2wGV5yDHx88Rvqq2E` |
| course | `6sxdeBwZYQRMEtQZ5WmJk7T5fof1EoZ345wnTFRjburf` |
| vault | `A7T4eX599Tzkw9HTfRJyrBrJcvoJRTPq56zMjBnaLyad` |
| profile | `WTMmjFXfTAcak9amuAjuafbcq1pQV4PGnE9ijKRiqNG` |
| entry | `Gxrs7yTjWCJVcTrFfyFottnCFQtjsHf8Aq4bTnXYLd43` |
| full run | `5XrqPmsAQPFq2Zu15VBFAXPqzPzLGCAQ9LataBE7U93H` |
| expired-session run | `2RKPJtM9X5mtuw1QNKZUwZa9rddp9wPV775yLTCrCMSG` |
| main session signer | `BssymmjSZwmtzc7yQz19Un1DExGDsdWSH1kUHDvSqS8W` |
| main Gum session token | `292VPrYN5XqGL3EWHPs1Xa1FhvkwkaLA4NatxKho1NKe` |
| wrong session signer | `GMSca7VmxeuWfSt3ZTQaL9GgsUesukffaxKZ1eB8Esad` |
| wrong Gum session token | `7MKFsquodj6wUxxKzXU8qEo9fTVMXeNAGpb7sKucFZoy` |
| short session signer | `CMX9ZdMYao2z7TArmG8gEXcgwzcfMci8yvTNnfNmUjjE` |
| short Gum session token | `EAhwsCWvoY331CeJ5rS31HheU1Rj9xYkReKcfhbQbq28` |

Course seed: `2717503020863941222`  
Course seed slot: `526053867`  
Action bytes SHA-256: `5d5668dcaaae1ccd846adeb95eafcf06e846d64cd2e799b79939e39ad37f2009`  
Expected/replayed score: `3100`  
Expected/replayed orbs: `100`  
Expected/replayed checkpoint: `917edb773e45327d283e72dd92215d76cc51c0bbad41a924ad46d7ec61b74ac4`  
Base owner after undelegation: `7vjbvkYoyTi6nZUgoTqcpRRg6dc3p7rXwxx5ZnZU2JiE`  
Finalized slot: `6452`  
Commitment signature: `5uaKsf6rVvLfsDotQUB8CDM3f7T3GGnTk6QsVWsNyb82YRcfJXtkQigttibyMQsZ9Xm6Jex46p9viXqBdcsdyfjk`  
Scheduled commit signature: `4B6a8fgwUEJV6KfAm7CWHR9MrNPa9BzkEjroAzxQZR187p5wL6ch5mEysWzB4aqvRCfLymg8FKHQNoBDpzgYTefU`

## Signatures

| Operation | Signature |
| --- | --- |
| program_deploy | `4gFz23i7VobDjpvPAXQ1SPU1mXEk4VARTeT6SiFUhDPgpBdvwd22WGbGKz92vcjn94eRKnsWxo9yot3S1ncpdthY` |
| create_mint | `58LM63KftL59o7XY9MDsiuhQGriXZXM7gSvhDRJgRjSdfGzKGkBxT63rWuU5CoyZHh2n8ofobdtK4tPo9RsWpEyV` |
| initialize_config | `632uoTAjqLugHJXp5NSQSDL1tStquCyWWbYEREZdQagVHzbuuwa4JBKQVCe2HpF1SV9Y9WJ7AHPtstaajCt3pSsM` |
| mint_prize | `5r1mxt4SZRryTACtx2zmcuYEtSyNY8moM4sbnzaBT6hyft9tZhNDCEtnxaxjnNKZjcUwMuvpMFyNymMC3t3hqA4Q` |
| create_cup | `3gTo1wwo6pErBv7MEjd6yMUrcaremN84ruw3gofYpgGTBL9TK2MzmvVRXRh3KdcbUtvjyevWXprPbdDpS5g6jRz4` |
| request_course_seed | `2PUet4GLcJxJn1zUoXH2mukrQBbVuA5V9bx3L2v2JitWXjJrNbkDm6K2BLv9mLVvALuFfkgVv9fCJcVxu8xbfM1B` |
| vrf_callback | `52dUopNf4Bprg7KnUKo6otTEWw49N34uzpfa7dxQGiE2xoFi1vVa6yZigLCpdTnP1wLwqDtUoQoFE5ufEPoDeJBJ` |
| fund_cup | `43ZhBYD5htvEKCE39oJVNTMV6voYpEvJ77fRUCjaZUgkexQNwa1h1vBASwsxnJm4xL6qLC7xigdR2YsaXyhXELBt` |
| open_cup | `4Erw7UXqvZEVhWzXvWK4HVC3N4jp12U7LVLkDDDKtjXupXqVvMbFdqUFctiD2W2gr7PebCFv9mwZJtw2AVvSKApT` |
| create_profile | `3e1wPXa59aaKr61uDXNx1MhW4aGMcUtNXo5S68jyKQYLrk1zH8LrGX1rNsLrtXHiD6MQe37GHSGixcNALYk7HQHj` |
| create_main_gum_session | `38QjxfptKfC94m8ycf2MXBLLW9iBReBzvdRTugEk4MBGJTqx8esmj5A5QhKNUBRtvbLmDBiRQbzi9NN1op4E1FtG` |
| create_wrong_gum_session | `4T3wDhD6y7i9ee2Wa7XhAipeBZUCwYirWfp9NCMVwEn5uu9Gwx5VLJ3Wn2V333xNt9xjtfYmsuWfKWtD9hyyd574` |
| full_run_start_run | `3Ny6uTXwVVtBkPdtVssdTaPFXMhCXrPtn9LuULqHtWyCkatXc4vwLjyZBsJQy4Lcp4JoJ5jURg9iwdvsxcnejpPn` |
| full_run_delegate_run | `3ucZSBHFhxUYVyiButugAec68zFr5ztpCxRcjxSjYwqZe2VEgYuf9UqWC4JxtgUTS4mR2gMBskPL3xh4cquVDHmj` |
| batch_00 | `4oj4x1rMxmjz8oZbC5UPzYuu49V1eyfNXRQVMb4bVgBZWdfsquP8VXGf4aNfNmYHcXmVu2UeF35unu2ugXybWSyg` |
| batch_01_wallet | `2ht199a6ndTtjW3NU8vphe5p1DfbPm9JVtH6JQLxnqTUuwamnxQ1jM5L9kmf73sT4m5qfXdPtUEnAmm3J7cH6Y9x` |
| create_short_gum_session | `8TvYy1MeXFG71W8rhoWURkgmhXfcinTcuX9zWNtG8QnNrHWnk3sPij2vKow6KrpQfecgYdjmf8NZWtbxtsW2hDw` |
| expired_run_start_run | `4uJkvQ8M65XfMA7SqfZP4PitAXhzZ5WomeRfwBXWSYqaTtqWW2DNJLcJZsx9SSfECzHa9qHYjc78HcGfLv92yjei` |
| expired_run_delegate_run | `5bm6NV66qukfNGo7dmFo22fayo2fYjRB4LBHcHAKidUZuakfi2SjhdyL822u7yXZjbz2zcDxUiBP5ChK89PKKWbK` |
| expired_run_wallet_batch | `4JhtLa9zMGuusvFv2fbFGdFrcHkpi96wMLsSM92AzT44iCNFJmLUEqgtM2UEGwV4Hq5FQ8jbnFZZEDeaR6n7kR1u` |
| batch_02 | `2EyXpZYAwmiq4KwLGNHqroJatz65fRqRc47j7z5F5UoJoLS3kbqPcHfymLrWtiQq1rY23f7g8KfhEYPeKABMsqtk` |
| batch_03 | `4TjjSxLLqMXx98umTponPVdQ4vWiPgHAUk6bDmnqkBGKTEvptRSPPyHnJg1pEKbUrBtoiSag7g4wZq3GAjhzzAdk` |
| batch_04 | `aJGWkAA64QSzMBayQ82W59m9nPwZFhB71TWJB3rzfq3AdwBpPwworhT6SBU9XBwBr7FpCioqBpgVE11cLeXf6AU` |
| batch_05 | `5dGPJHZmyhg8vigroAKqen915UDvcL8p9WaZ4t2HXpVTRXyPUoEeahFnnoGuELq7UXpyzxXNtszstsvdbRYDKXT1` |
| batch_06 | `5U4nhgBaGJpNJneDzd5xZGsqhGiEgxC7Eb2dNrD7GieErboAbNYzoYxPMPGP3tsNPxjAzo2hQ3wu21dxLNaRpbv9` |
| batch_07 | `4VyaKepWY1kfCE4o6zMCUHSnUdppyyoevttiPcHyycBodSdzFX2zTSnYmfcMAWTeQqasXgVFikUMokSCbBCa4ZRs` |
| batch_08 | `63worJEvqDjUn9NppV6p7pXPsLZj353Zwj99cYt8RRNGiqxqpWL9GLnPutYVsYygHDAvTKMiDJwoWmohANw7GizU` |
| batch_09 | `4EYYXLfUzKkrNs76GPNiPwVqF4Yfq4eNszg9tp3effWF6GmRMfqBgF12GPxRZXpPHB6syScZ4xmQk2z3ywW7CfzK` |
| batch_10 | `39BxBcJ3RmJmZcU9akBtFSWawnoRj9D5cbULjqr2xQ4WqDtwgJJyQJMdtP6UfP2yA2RRB5SpxTz2qTc3M2PxX79y` |
| batch_11 | `2WHETDQRQjYURQTaM1HXria4Cgfc8GR9D6XcfjzZFx1TBoeoFnKtsUQvgnZYW2sVFscHBkjevMhjnCG12ep8Fwy5` |
| batch_12 | `2kf1xKnNnBgycXsChrjAz2rj9KXniEv4n5A5Z3KU2YrDhyjCzrqeQJC42YkBJFdPWfMKzCC6UQ8JHrBBxFdyRE2v` |
| batch_13 | `7UtDwwckjeGPU26poi83XkPQ2DM9zYPYVUnH47vq3nGNF4reBdcjpkXsfHn3APUiSTDVz5LKgUS8FFEXLTJtupF` |
| batch_14 | `5gBEngTFbzREvPUbpETouXaZZMv9VzByxekdsY7Go7kDowELwMVFbtVKNFFBhR1Bah9UbMLSYxuFhkZ7XTafiz5z` |
| batch_15 | `2URKnY4WPrabqCCx3xahyuCK937xhGqF1zvuMbBH8FiFCoB3Avd4AgovqfV2mccj6xkvS3pwQsoVmToTFHzDjqLA` |
| batch_16 | `44ckFY4swUeji3HjbJSrdkTUyn2hFYPgzT9XZaCpSTMDFsV2KbfMQAt91Bw2jietCBduKbGte71S1X12qx6BZfUS` |
| batch_17 | `4TxkNZuvrPPVGFKwzsqzFoJ9xY3uGkeD22vfVDDU4A1m6Ghov1xwXDB3fEdEeL3RHB5CYnqHki9Rw1RAqhdqrwnU` |
| batch_18 | `5ewgwCZ1BP2x2QtfrAnHBT2QLu7XgGfsjL6uukhLMd1Xj24TmWckZd93vudr7RP1jLT6D4uhfQXdr917ko3to6Mo` |
| batch_19 | `4AaNAqhzcmdWdatgVnoRWevJJX8qAgyi77c98gH3zPGpzwB5Vir93R1JYSxf5ZUWMBy8pSfH8zQk7UiDxYiwCWzP` |
| batch_20 | `4SMN6rJo8XcZxQZoutVamVz6MxcxEHLyL4vaDC4zoPJwaa2aiWtwBSKiyyBJZSa48FbHzVXTqLQDSAKNbQ9NDEUf` |
| batch_21 | `2zvQBrs7XJ6PkNdTWXodHgRccJH7YztCMxZXKqr59SGsaxQGFgzQcb1ToS7m3h1qTLaaqhW8x4RsJuzzgrb746a5` |
| batch_22 | `2E8BmQzPHpvW5zZQdhJp6QuPV4YKTEXoUHDbq5MoSVBfWZorTkhRb6kFVCGTMeoSP5mV4TCnHzirHPgResYMS1GM` |
| batch_23 | `5RNYV6cccBnNXPHfab4VrW6JqrfLRbJzhHw5Y57vcJQV7tkf6eE8kGSTCa6ccAshuWJFHEyV1DfqmXmejQQ4xQuQ` |
| batch_24 | `wpFb1ibABZYwFqjfnqBLYBvbxo5yRFYTpy4L3AfcordcWP3XYX2wRfvfmJRiEFtH7WvrzRLdGqZREJcjFvwMkXM` |
| batch_25 | `TVEkFRUgbpCBjqo1XDEzSprB46zztGD8DYCD4vfsSibJ449mtuXn5aUjHGYcjLLpzYgKv9BoaUyozvCm7gDESkS` |
| batch_26 | `BGkm77nWjPy8VBUx1KzJLxfdaMaMPaXwi7JAg57ncwa8tgszG5JySZJ2DJFzat3LNwS1F8fWYemz5qDWwJws4kD` |
| batch_27 | `gFt6WRtKPEnUvE5JY1oMBV6zvPu7trAizatajDx4tPdpSuBS32v87yqQUQaSNArazJFwY8CT1ZZxeBTbYkmpWnA` |
| batch_28 | `5cFD64SQvXN5Y7y2ajy1J7NMBXh73uqh8VY8dNZoWdHkpjA5UNFXitrRY8gfsM7kdBL4Y9hSkm2AtLTST4m9BYZX` |
| batch_29 | `5UAjhrbkmhskqjrYX3dy6VinRM16acQt62CKE7oUP1N8JZw1mEm6KT7YWMdrw4NZfHrDoJvpkWK7FWcFXs8dEHjX` |
| batch_30 | `3KjDhNVovD4xvLy2qhMb3YssYDuXKr3vrxzQb5heQgPhCG9DEDvEuG4jiNmb2xGmoLYuU6WoALPN1XdKtkD8HvXW` |
| batch_31 | `3TqfUNbZZVagJrVRJFcpVrvtGeVYeYv4hHgg7bFZs6X6xya1KweMGvyp6TdAYyUZk7NxBiRfRFtJ6K3aKcxqMDYF` |
| batch_32 | `23tazQpYoi37Hrmxwdh6Lopt9hy96rUChFjEbtdnRYtXP9SWrBTnEyXY2s2cfuMD4UU3JcKwmCv5JMHEhTPK7U51` |
| batch_33 | `5jPpDeCiLPrPtpp16Sk4mTSozFMepDbQd9BUJrGstRwRSBtxPVQd7tc46WLuKVk9tHF3PJX51crbZeRVFyV3pmXJ` |
| batch_34 | `5RtNzwG6NEm65HveDBqWWEzNEgxFaAxu9193GZMuCaivNBtbUoGZdkoi2VwsRiFzfHBMMaMdqPYtMgaUfDdX4VZ8` |
| batch_35 | `5LAnStZhgFCVUDNQDw8svJijjC8YBZQ3isEfKR3EYBxuWCRXh6MzRYpzNFi2VZHDGLyJ1XaA9jGoQbmQ38AJeQRf` |
| batch_36 | `5Lz3Hc4b8a7cdC5VNXtvk1eUMzRETzTggNHBS2xsBJq9mhU2yBXSo9XASP6XCnGTpFdtAU4Ao6ktpYvhYRqcanSq` |
| batch_37 | `iPeH7QQSjBBxYf4RZQf3TdWPQBS1XPk1MaC2NtXVzoRJEF3oS47X7EdpAGTBXfyroUZxGSbbW5uzNjfPuU5Dd5D` |
| batch_38 | `4XgTTxEgzoGyVrRA1UVvZPXjTMdd5bkqPyCCQpPw3X4CmKoJMb4nBgjAtcs1qcQJ9MTANtRsUtd65WQwMhQsJ84s` |
| batch_39 | `2nm4RoAvipVsp8xTFbVnp7imGiAvVfFAhqwgMYSP8ocp7s2LSQLGGqeSywP1WR115uEUxN6o5GzTxbsNBPFxyG7b` |
| batch_40 | `E7j344KPo5YdZzDeskLJathSseo9VQT4gev6fVMTUJZidxA94DknSBmzEocBQJ6vsSgdjpFnXmNtck9E9L6MNri` |
| batch_41 | `iFDwkE5zgkfNWkRkELEhvcGGbjW7fK6oU89raFTnCdRw6XbutiXMb3VxfpYAGcrkr6qtcuj3TRLk27DuYXipCvH` |
| batch_42 | `5eXNrKrLSGqqLDbtQPvL7XZxdvvVbHxadgRL4wjTAnUcQPqYKHPLHrFhhFS6BuDrnwN1nUJCpYeKfPhgzAJAgycv` |
| batch_43 | `2rxMXXnWTYazNGTFKGHQbD4XKKR98vtLs2fYib8NoWiRwBBcPUKMwHchE28MSX6RM8Z8bj6rqzcgGTsfEQ4tbqH8` |
| batch_44 | `2JLrR19qRV5ERHwmDEJBpJ44ux8UPdDaB6oZg9oMH9dhjZGWfxAbALPsfwi9Xox6EjBVbwH66suitcGDj3uDGFXs` |
| batch_45 | `cUGeXY6gDF4pSer7hFWjMiZaZbgncFDQFTyG2PNW7GpUry7tsxGdCNYQLu1tAwr3i5ZknGFN7Sob3CwyorXHGwo` |
| batch_46 | `4rvHi55qSJvig6gVJSuQzVdG34aVPScNbKu2Ho1oMQmPuKHV2PF2seKeANy6LqMyviXAGkuDM8iRCgNkPvN8tu52` |
| batch_47 | `Pujj9NuyjTcf5PXzfsZofPCocXrDovWyHzLZsXGNLGS6pjxgSRMyUGNSpBt39PrDMn1iac1YnwNpVnuonEuwdgK` |
| batch_48 | `BnUNKJNNBjN2m1tMpfkWLXXmQmS1CqdPG5CV4BAKAti6RNXUrfSs1DmDoDhcHCoAFHmSKSHhUTET4kfSw7H1WUR` |
| batch_49 | `51cBwrtd7TbuGNRBxNS5ytMGZoUwrtfFrhLArw2c6JM5quDaAAQoRjUzSzL88yZ8nExUesh59cvRHBxAJRWgBPUk` |
| batch_50 | `2ArZWgLqXP2uFAy79xd4JDt1PWmx2ZnuMyBLfvW9hGL6tbsqaHxd6DBf5hT1Ve3ShPrL1fxMBrAXwcMhzUGGRs8R` |
| batch_51 | `Ga8EzdfpjJQ5HP7FA5L7EzkZ5K4ZQFFENCvU2hr6agwJZhXtWnwVXzS6XTUWohU3y2jdLciYCLbSv3jDy9ikueN` |
| batch_52 | `3zwQmugT7PFsVZXpUzaBdKBDk8jA7cpfr9QRMZAqVjsrjnUKPDM7mCVzMjgbnEVNQnmWgxGALhpUHq627MrAtWDJ` |
| batch_53 | `61FUinvsM1PrLUwYmYxzhQ7REM5HYXjMcxwZvcoHkMeQNRsjUoes9J7AfYYnzxDMGtg1UkpufZx3RXL4rZ8WDeFS` |
| batch_54 | `GHZsW39VjxqYLKaKmv4ghZnoiZ57c6hBpA4robq33DT7r4ys7FtB99G1yrVVva1xPjTwaGaDAyf9fymVpfsbTLc` |
| batch_55 | `5Cjpu4nyZoCnnsaF6sZRLuDEG8hVtYfeJwkWqxyFDc9axVX4MQMycqfYbuAgh5eq7vemJLN2wHQBjCniy12Z9A4o` |
| batch_56 | `4F4u8ES2dWvcGuVqNebwWwGTTVtuxJdrNtnxxxPgNYvVGyy5ehE6Z8kAe3ne8A8v4ZmDmVkvebuUHCifZSWKux8` |
| batch_57 | `4ecDeg7bSnS9YL5oH5eSSEsfA8bdqyUBRCcuRJ3HPdudanXXq1Gd7hBNHQJQrfxzURh2fR3mDfpsMYsTTLpipt4c` |
| batch_58 | `3UT3fZopmW4vKMnWeGXBAMu7QepCg2ao5GLpDBfXiruFDsbWguPJ9WqytjdvZrVyD742AEBHN1naxqQibAaJH5P6` |
| batch_59 | `28dEr7G9ebSoMy6C8gRmk1pKmYkdj1wVEZWhtipHjtCDRmbGBpVDT46BSiNMjSR1wkv38cTB2PT5S3GmF44hkMV1` |
| finalize_run | `28jsdZzUxmWdwgEi3T3pyc15TPm7NdeZa91ySrxFBPP1D1vPaHQ2Nyd4BH6zfu2otyNgM1ZiMTHK5RD5w2xs9epp` |
| scheduled_commit | `4B6a8fgwUEJV6KfAm7CWHR9MrNPa9BzkEjroAzxQZR187p5wL6ch5mEysWzB4aqvRCfLymg8FKHQNoBDpzgYTefU` |
| commitment | `5uaKsf6rVvLfsDotQUB8CDM3f7T3GGnTk6QsVWsNyb82YRcfJXtkQigttibyMQsZ9Xm6Jex46p9viXqBdcsdyfjk` |

## Timings

| Operation | Wall time |
| --- | --- |
| temporary_program_build | 6530 ms |
| local_stack_start | 2568 ms |
| program_deploy | 26403 ms |
| create_mint | 109 ms |
| initialize_config | 221 ms |
| mint_prize | 220 ms |
| create_cup | 271 ms |
| request_course_seed | 276 ms |
| vrf_wait | 1007 ms |
| fund_cup | 166 ms |
| open_cup | 264 ms |
| create_profile | 168 ms |
| create_main_gum_session | 251 ms |
| create_wrong_gum_session | 271 ms |
| full_run_start_run | 221 ms |
| full_run_delegate_run | 281 ms |
| er_visibility | 6 ms |
| batch_00 | 114 ms |
| duplicate_batch_rejected | 6 ms |
| out_of_order_batch_rejected | 7 ms |
| invalid_action_rejected | 5 ms |
| empty_batch_rejected | 6 ms |
| oversized_batch_rejected | 5 ms |
| wrong_session_rejected | 63 ms |
| premature_finalize_rejected | 16 ms |
| batch_01_wallet | 59 ms |
| create_short_gum_session | 131 ms |
| expired_run_start_run | 268 ms |
| expired_run_delegate_run | 214 ms |
| expired_session_wait | 29113 ms |
| expired_session_rejected | 60 ms |
| expired_run_wallet_batch | 697 ms |
| batch_02 | 46 ms |
| batch_03 | 6 ms |
| batch_04 | 46 ms |
| batch_05 | 4 ms |
| batch_06 | 45 ms |
| batch_07 | 9 ms |
| batch_08 | 48 ms |
| batch_09 | 6 ms |
| batch_10 | 47 ms |
| batch_11 | 7 ms |
| batch_12 | 47 ms |
| batch_13 | 5 ms |
| batch_14 | 49 ms |
| batch_15 | 6 ms |
| batch_16 | 47 ms |
| batch_17 | 7 ms |
| batch_18 | 46 ms |
| batch_19 | 5 ms |
| batch_20 | 48 ms |
| batch_21 | 6 ms |
| batch_22 | 50 ms |
| batch_23 | 5 ms |
| batch_24 | 45 ms |
| batch_25 | 5 ms |
| batch_26 | 49 ms |
| batch_27 | 5 ms |
| batch_28 | 45 ms |
| batch_29 | 5 ms |
| batch_30 | 48 ms |
| batch_31 | 5 ms |
| batch_32 | 47 ms |
| batch_33 | 4 ms |
| batch_34 | 47 ms |
| batch_35 | 6 ms |
| batch_36 | 54 ms |
| batch_37 | 6 ms |
| batch_38 | 48 ms |
| batch_39 | 5 ms |
| batch_40 | 44 ms |
| batch_41 | 9 ms |
| batch_42 | 48 ms |
| batch_43 | 6 ms |
| batch_44 | 44 ms |
| batch_45 | 4 ms |
| batch_46 | 49 ms |
| batch_47 | 7 ms |
| batch_48 | 48 ms |
| batch_49 | 5 ms |
| batch_50 | 45 ms |
| batch_51 | 5 ms |
| batch_52 | 44 ms |
| batch_53 | 4 ms |
| batch_54 | 46 ms |
| batch_55 | 4 ms |
| batch_56 | 46 ms |
| batch_57 | 5 ms |
| batch_58 | 45 ms |
| batch_59 | 7 ms |
| all_batches_total | 1627 ms |
| all_batches_min | 5 ms |
| all_batches_max | 55 ms |
| all_batches_mean | 28 ms |
| finalize_run | 65 ms |
| scheduled_commit_observation | 254 ms |
| commitment_observation | 262 ms |
| base_commitment_confirmation | 2 ms |
| base_owner_restore | 2 ms |
| post_final_batch_rejected | 6 ms |
| double_finalize_rejected | 98 ms |

## Assertions observed

- Starting local balance for 4dYjFP9NvfcDCXqPe2CZQVGfMhxvqEUkEWxUpQcH7vMH: 100 SOL.
- Surfpool VRF queue length after optional expired-request purge: 0.
- batch_00 had the Gum session signer as its only signer and fee payer.
- duplicate_batch rejected with Wrong batch index.
- out_of_order_batch rejected with Wrong batch index.
- invalid_action rejected with Invalid action.
- empty_batch rejected with Invalid batch length.
- oversized_batch rejected with Invalid batch length.
- wrong_session rejected with Invalid session signer.
- premature_finalize rejected with Run is not finished.
- The base owner wallet was accepted without a session token.
- expired_session rejected with Invalid session signer.
- An expired Gum session was rejected while the same delegated Run remained wallet-playable.
- All 60 strict batches matched TypeScript replay: score 3100, tick 600, shields 3, orbs 100, checkpoint 917edb773e45327d283e72dd92215d76cc51c0bbad41a924ad46d7ec61b74ac4.
- finalize_run had the Gum session signer as its only signer and fee payer.
- SDK 0.18 commit-and-undelegate restored base owner 7vjbvkYoyTi6nZUgoTqcpRRg6dc3p7rXwxx5ZnZU2JiE; finalized slot 6452; score/checkpoint matched replay.
- post_final_batch rejected with Invalid run state.
- double_finalize rejected.
- double_undelegate rejected.
- Post-final batch, double finalize, and a second direct SDK commit-and-undelegate all failed; base state and ownership stayed finalized and unchanged.