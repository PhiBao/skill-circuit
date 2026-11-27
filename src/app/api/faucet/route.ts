import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { publicConfig } from "@/lib/config";

export const runtime = "nodejs";

const TOP_UP_LAMPORTS = Math.floor(0.05 * LAMPORTS_PER_SOL);
const LOW_BALANCE_LAMPORTS = Math.floor(0.02 * LAMPORTS_PER_SOL);
const DAY_MS = 24 * 60 * 60 * 1_000;

type RateStore = {
  wallets: Map<string, number>;
  ips: Map<string, number>;
};

const globalStore = globalThis as typeof globalThis & { __skillCircuitFaucet?: RateStore };
const rateStore = globalStore.__skillCircuitFaucet ??= {
  wallets: new Map(),
  ips: new Map(),
};

function recent(entry: number | undefined, now: number) {
  return entry !== undefined && now - entry < DAY_MS;
}

function faucetKeypair() {
  const raw = process.env.DEVNET_FAUCET_SECRET;
  if (!raw) throw new Error("Devnet faucet is not configured");
  const bytes = JSON.parse(raw) as number[];
  if (!Array.isArray(bytes) || bytes.length !== 64) throw new Error("Devnet faucet key is invalid");
  return Keypair.fromSecretKey(Uint8Array.from(bytes));
}

export async function POST(request: Request) {
  if (publicConfig.appEnv !== "devnet") {
    return Response.json({ error: "The app faucet is devnet-only." }, { status: 503 });
  }
  const now = Date.now();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (recent(rateStore.ips.get(ip), now)) {
    return Response.json({ error: "This network already received test SOL in the last 24 hours." }, { status: 429 });
  }

  let body: { address?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof body.address !== "string") {
    return Response.json({ error: "Wallet address is required." }, { status: 400 });
  }

  let address: PublicKey;
  try {
    address = new PublicKey(body.address);
  } catch {
    return Response.json({ error: "Invalid Solana wallet address." }, { status: 400 });
  }
  if (recent(rateStore.wallets.get(address.toBase58()), now)) {
    return Response.json({ error: "This wallet already received test SOL in the last 24 hours." }, { status: 429 });
  }

  try {
    const connection = new Connection(publicConfig.solanaRpcUrl, "confirmed");
    const [balance, faucetBalance] = await Promise.all([
      connection.getBalance(address, "confirmed"),
      (async () => {
        const payer = faucetKeypair();
        return { payer, balance: await connection.getBalance(payer.publicKey, "confirmed") };
      })(),
    ]);
    if (balance >= LOW_BALANCE_LAMPORTS) {
      return Response.json({ skipped: true, balance });
    }
    if (faucetBalance.balance <= TOP_UP_LAMPORTS) {
      return Response.json({ error: "The devnet faucet is temporarily empty." }, { status: 503 });
    }

    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: faucetBalance.payer.publicKey,
        toPubkey: address,
        lamports: TOP_UP_LAMPORTS,
      }),
    );
    const signature = await connection.sendTransaction(transaction, [faucetBalance.payer], {
      skipPreflight: false,
    });
    await connection.confirmTransaction(signature, "confirmed");
    rateStore.wallets.set(address.toBase58(), now);
    rateStore.ips.set(ip, now);
    return Response.json({ signature, lamports: TOP_UP_LAMPORTS });
  } catch (cause) {
    console.error("Devnet faucet failed", cause);
    return Response.json({ error: "Devnet top-up is temporarily unavailable." }, { status: 500 });
  }
}
