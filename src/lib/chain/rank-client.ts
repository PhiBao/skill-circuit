import { PublicKey } from "@solana/web3.js";
import {
  cupAccounts,
  entryPda,
  getProgram,
  profilePda,
} from "@/lib/chain/program";
import { fetchCupView } from "@/lib/chain/cup-client";
import { publicConfig } from "@/lib/config";
import type { ReturnCupView } from "@/lib/return-signal";

export interface RankView {
  wallet: string;
  ratingPoints: number;
  verifiedRuns: number;
  bestScore: number;
  podiums: number;
  band: string;
  nextBand: { name: string; points: number } | null;
  lastRun: {
    address: string;
    score: number;
    state: string;
  } | null;
  lastCup: {
    address: string;
    bestScore: number;
    position: number | null;
    attempts: number;
    settledRuns: number;
  } | null;
  currentCup: ReturnCupView | null;
}

const BANDS = [
  { name: "Rookie", points: 0 },
  { name: "Club", points: 1_000 },
  { name: "National", points: 3_000 },
  { name: "Pro", points: 7_500 },
  { name: "Works", points: 15_000 },
  { name: "Legend", points: 30_000 },
];

export function bandFor(ratingPoints: number) {
  let index = 0;
  for (const [candidate, band] of BANDS.entries()) {
    if (ratingPoints >= band.points) index = candidate;
  }
  return { band: BANDS[index], nextBand: BANDS[index + 1] ?? null };
}

async function fetchReturnCup(walletAddress: string): Promise<ReturnCupView | null> {
  try {
    const cup = await fetchCupView(publicConfig.demoCupAddress, walletAddress);
    return {
      address: cup.address,
      title: cup.metadata?.title ?? "Signal Run cup",
      sponsor: cup.sponsor,
      sponsorName: cup.metadata?.sponsorName ?? null,
      state: cup.state,
      courseState: cup.courseState,
      endsAt: cup.endsAt,
      funded: cup.vaultBalance >= cup.prizeTotal,
      minRatingPoints: cup.minRatingPoints,
      attempts: cup.player?.attempts ?? 0,
      settledRuns: cup.player?.settledRuns ?? 0,
      bestScore: cup.player?.bestScore ?? 0,
      position: cup.rows.find((row) => row.player === walletAddress)?.position ?? null,
    };
  } catch {
    return null;
  }
}

export async function fetchRankView(walletAddress: string): Promise<RankView | null> {
  const wallet = new PublicKey(walletAddress);
  const program = getProgram();
  let profile: any;
  try {
    profile = await (program.account as any).playerProfile.fetch(profilePda(wallet));
  } catch {
    return null;
  }

  const ratingPoints = Number(profile.ratingPoints);
  const { band, nextBand } = bandFor(ratingPoints);
  const currentCupPromise = fetchReturnCup(walletAddress);
  let lastRun: RankView["lastRun"] = null;
  let lastCup: RankView["lastCup"] = null;

  if (!profile.lastSettledRun.equals(PublicKey.default)) {
    const run = await (program.account as any).run.fetch(profile.lastSettledRun);
    lastRun = {
      address: profile.lastSettledRun.toBase58(),
      score: Number(run.score),
      state: Object.keys(run.state)[0],
    };
    const cupKey = run.cup as PublicKey;
    const cup = await (program.account as any).cup.fetch(cupKey);
    const sponsor = cup.sponsor as PublicKey;
    const nonce = BigInt(cup.nonce.toString());
    const { leaderboard } = cupAccounts(sponsor, nonce);
    const [entry, board] = await Promise.all([
      (program.account as any).playerCupEntry.fetch(entryPda(cupKey, wallet)),
      (program.account as any).cupLeaderboard.fetch(leaderboard),
    ]);
    const rows = (board.entries as any[]).filter((row) => !row.player.equals(PublicKey.default));
    const index = rows.findIndex((row) => row.player.equals(wallet));
    lastCup = {
      address: cupKey.toBase58(),
      bestScore: Number(entry.bestScore),
      position: index >= 0 ? index + 1 : null,
      attempts: Number(entry.attempts),
      settledRuns: Number(entry.settledRuns),
    };
  }

  return {
    wallet: wallet.toBase58(),
    ratingPoints,
    verifiedRuns: Number(profile.verifiedRuns),
    bestScore: Number(profile.bestScore),
    podiums: Number(profile.podiums),
    band: band.name,
    nextBand,
    lastRun,
    lastCup,
    currentCup: await currentCupPromise,
  };
}
