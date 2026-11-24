# Signal Run v1 — Deterministic Rules

Rules version: `1`. This document is the shared specification for the Rust authority, TypeScript predictor/replay, and canvas renderer.

## Fixed simulation

- Duration: 600 ticks at 10 ticks/second (60 seconds).
- Lanes: `0`, `1`, `2`; player starts in lane `1`.
- Shields: `3`; collisions: `0`; score: `0`; tick: `0`.
- Invulnerability: initially `0`. A collision sets `invulnerable_until = tick + 20`.
- Actions: `0 = hold`, `1 = left`, `2 = right`. Lane changes clamp at `0` and `2`.
- Inputs are grouped into fixed batches of 10 ticks. The last batch may be shorter when the run terminates early.
- No floats, wall-clock time, device frame rate, or animation state may affect simulation state.

## Tick transition

For each tick `t` while the run is active:

1. Apply `actions[t]` to the lane.
2. If `(t + 1) % 6 == 0`, generate the event for `spawn_index = t / 6`.
3. If the event has an obstacle in the player's lane and `t >= invulnerable_until`:
   - `collisions += 1`
   - `shields -= 1`
   - `invulnerable_until = t + 20`
   - If `shields == 0`, terminate at `tick = t`; do not award the survived-tick point or orb for this tick.
4. Otherwise:
   - `score += 1`
   - If an orb exists and the player is in its lane, `score += 25` and `orbs += 1`.
5. Set `tick = t + 1`. If `tick == 600`, terminate successfully.

## Course generation

The course seed is an unsigned 64-bit integer. Each event uses SplitMix64 with input `seed XOR spawn_index`:

```text
state = (seed XOR spawn_index) + 0x9E3779B97F4A7C15  (u64 wrapping)
z = state
z = (z XOR (z >> 30)) * 0xBF58476D1CE4E5B9          (u64 wrapping)
z = (z XOR (z >> 27)) * 0x94D049BB133111EB          (u64 wrapping)
z = z XOR (z >> 31)
pattern = z % 5
orb_lane = (z >> 8) % 3
```

Obstacle patterns:

| `pattern` | Obstacle lanes |
|---:|---|
| 0 | `{0}` |
| 1 | `{1}` |
| 2 | `{2}` |
| 3 | `{0,1}` |
| 4 | `{1,2}` |

If `orb_lane` is an obstacle lane, increment it modulo 3 until it is not. Every event has exactly one orb.

## Checkpoint hash

- Seed bytes are the seed as 8-byte little-endian.
- Initial checkpoint: `SHA256("SKILL_CIRCUIT_V1" || seed_bytes)`.
- After each accepted batch:
  `SHA256(previous_checkpoint || batch_index_u32_le || action_bytes || score_u32_le || lane_u8 || tick_u32_le)`.
- `action_bytes` are the raw action values (`0`, `1`, `2`) in tick order.
- The final checkpoint is stored onchain and recomputed by the proof page.

## Golden vectors

`test-vectors/signal-run-v1.json` contains vectors for:

- full 600-tick hold run;
- left and right clamping;
- orb collection;
- collision plus invulnerability;
- third-collision termination;
- a mixed 60-batch run.

Each vector contains the seed as a decimal string, actions, and expected final score, lane, shields, tick, orbs, collisions, and checkpoint hash.
