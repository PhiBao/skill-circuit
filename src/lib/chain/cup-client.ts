import { PublicKey } from "@solana/web3.js";
import { baseConnection } from "@/lib/chain/connections";
import { cupAccounts, entryPda, getProgram, profilePda } from "@/lib/chain/program";

const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);

export interface CupView {
  address: string;
  sponsor: string;
  state: string;
  prizeTotal: bigint;
  prizeFirst: bigint;
  prizeSecond: bigint;
  prizeThird: bigint;
  endsAt: number;
  claimDeadline: number;
  minRatingPoints: number;
  courseState: string;
  seed: string;
  vaultBalance: bigint;
  rows: { position: number; player: string; score: number }[];
  player?: {
    attempts: number;
    bestScore: number;
    ratingPoints: number;
  };
}

export async function fetchCupView(
  cupAddress: string,
  walletAddress?: string,
): Promise<CupView> {
  const program = getProgram();
  const cupKey = new PublicKey(cupAddress);
  const cup = await (program.account as any).cup.fetch(cupKey);
  const sponsor = cup.sponsor as PublicKey;
  const nonce = BigInt(cup.nonce.toString());
  const { course, leaderboard, vault } = cupAccounts(sponsor, nonce);
  const [courseAccount, board, vaultInfo] = await Promise.all([
    (program.account as any).course.fetch(course),
    (program.account as any).cupLeaderboard.fetch(leaderboard),
    baseConnection.getAccountInfo(vault),
  ]);
  if (!vaultInfo || !vaultInfo.owner.equals(TOKEN_PROGRAM_ID)) {
    throw new Error("Cup vault is unavailable");
  }
  const vaultBalance = vaultInfo.data.readBigUInt64LE(64);

  const rows = (board.entries as any[])
    .filter((entry) => !entry.player.equals(PublicKey.default))
    .map((entry, index) => ({
      position: index + 1,
      player: entry.player.toBase58(),
      score: Number(entry.score),
    }));

  let player: CupView["player"];
  if (walletAddress) {
    const wallet = new PublicKey(walletAddress);
    const [entryAddress, profileAddress] = [
      entryPda(cupKey, wallet),
      profilePda(wallet),
    ];
    try {
      const [entry, profile] = await Promise.all([
        (program.account as any).playerCupEntry.fetch(entryAddress),
        (program.account as any).playerProfile.fetch(profileAddress),
      ]);
      player = {
        attempts: Number(entry.attempts),
        bestScore: Number(entry.bestScore),
        ratingPoints: Number(profile.ratingPoints),
      };
    } catch {
      player = { attempts: 0, bestScore: 0, ratingPoints: 0 };
    }
  }

  return {
    address: cupAddress,
    sponsor: sponsor.toBase58(),
    state: Object.keys(cup.state)[0],
    prizeTotal: BigInt(cup.prizeTotal.toString()),
    prizeFirst: BigInt(cup.prizeFirst.toString()),
    prizeSecond: BigInt(cup.prizeSecond.toString()),
    prizeThird: BigInt(cup.prizeThird.toString()),
    endsAt: Number(cup.endsAt),
    claimDeadline: Number(cup.claimDeadline),
    minRatingPoints: Number(cup.minRatingPoints),
    courseState: Object.keys(courseAccount.state)[0],
    seed: courseAccount.seed.toString(),
    vaultBalance,
    rows,
    player,
  };
}
