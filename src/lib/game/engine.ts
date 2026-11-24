import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";

export const RULES_VERSION = 1 as const;
export const MAX_TICKS = 600;
export const TICKS_PER_BATCH = 10;
export const EVENT_EVERY_TICKS = 6;
export const INVULNERABILITY_TICKS = 20;

const MASK = (1n << 64n) - 1n;

export type Action = 0 | 1 | 2;

export interface CourseEvent {
  obstacleMask: number;
  orbLane: number;
}

export interface GameState {
  lane: number;
  shields: number;
  score: number;
  tick: number;
  orbs: number;
  collisions: number;
  invulnerableUntil: number;
  nextBatch: number;
  checkpoint: Uint8Array;
  finished: boolean;
}

export type GameError =
  | "invalid-action"
  | "invalid-batch-length"
  | "wrong-batch-index"
  | "run-finished";

export class DeterminismError extends Error {
  constructor(public readonly code: GameError) {
    super(code);
    this.name = "DeterminismError";
  }
}

export function splitmix64(input: bigint): bigint {
  let z = (input + 0x9e3779b97f4a7c15n) & MASK;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
  return (z ^ (z >> 31n)) & MASK;
}

export function courseEvent(seed: bigint, spawnIndex: number): CourseEvent {
  const value = splitmix64(seed ^ BigInt(spawnIndex));
  const obstacleMask = [0b001, 0b010, 0b100, 0b011, 0b110][Number(value % 5n)];
  let orbLane = Number((value >> 8n) % 3n);
  while ((obstacleMask & (1 << orbLane)) !== 0) {
    orbLane = (orbLane + 1) % 3;
  }
  return { obstacleMask, orbLane };
}

export function hasObstacle(event: CourseEvent, lane: number): boolean {
  return (event.obstacleMask & (1 << lane)) !== 0;
}

function u32Le(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

function seedBytes(seed: bigint): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, seed, true);
  return bytes;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

export function createGameState(seed: bigint): GameState {
  return {
    lane: 1,
    shields: 3,
    score: 0,
    tick: 0,
    orbs: 0,
    collisions: 0,
    invulnerableUntil: 0,
    nextBatch: 0,
    checkpoint: sha256(concat(new TextEncoder().encode("SKILL_CIRCUIT_V1"), seedBytes(seed))),
    finished: false,
  };
}

export function advanceTick(
  state: GameState,
  seed: bigint,
  action: number,
): GameState {
  if (state.finished) throw new DeterminismError("run-finished");
  if (![0, 1, 2].includes(action)) throw new DeterminismError("invalid-action");

  const next: GameState = { ...state, checkpoint: state.checkpoint };
  if (action === 1) next.lane = Math.max(0, next.lane - 1);
  if (action === 2) next.lane = Math.min(2, next.lane + 1);

  const tick = next.tick;
  let collided = false;
  if ((tick + 1) % EVENT_EVERY_TICKS === 0) {
    const event = courseEvent(seed, Math.floor(tick / EVENT_EVERY_TICKS));
    if (hasObstacle(event, next.lane) && tick >= next.invulnerableUntil) {
      collided = true;
      next.collisions += 1;
      next.shields -= 1;
      next.invulnerableUntil = tick + INVULNERABILITY_TICKS;
      if (next.shields === 0) {
        next.finished = true;
        return next;
      }
    }
  }

  if (!collided) {
    next.score += 1;
    if ((tick + 1) % EVENT_EVERY_TICKS === 0) {
      const event = courseEvent(seed, Math.floor(tick / EVENT_EVERY_TICKS));
      if (event.orbLane === next.lane) {
        next.score += 25;
        next.orbs += 1;
      }
    }
  }

  next.tick = tick + 1;
  if (next.tick === MAX_TICKS) next.finished = true;
  return next;
}

export function advanceBatch(
  state: GameState,
  seed: bigint,
  batchIndex: number,
  actions: readonly number[],
): GameState {
  if (state.finished) throw new DeterminismError("run-finished");
  if (batchIndex !== state.nextBatch) throw new DeterminismError("wrong-batch-index");
  if (actions.length === 0 || actions.length > TICKS_PER_BATCH) {
    throw new DeterminismError("invalid-batch-length");
  }

  let next = state;
  let consumed = 0;
  for (const action of actions) {
    next = advanceTick(next, seed, action);
    consumed += 1;
    if (next.finished) break;
  }

  next.checkpoint = sha256(
    concat(
      state.checkpoint,
      u32Le(batchIndex),
      Uint8Array.from(actions.slice(0, consumed)),
      u32Le(next.score),
      Uint8Array.of(next.lane),
      u32Le(next.tick),
    ),
  );
  next.nextBatch += 1;
  return next;
}

export function checkpointHex(state: GameState): string {
  return bytesToHex(state.checkpoint);
}
