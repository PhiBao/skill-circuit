import {
  BaseSignerWalletAdapter,
  WalletNotConnectedError,
  WalletReadyState,
  type WalletName,
} from "@solana/wallet-adapter-base";
import {
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";

const STORAGE_KEY = "skill-circuit:devnet-burner:v1";
const NAME = "Devnet Burner" as WalletName<"Devnet Burner">;
const ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#111417"/><path d="M32 10v44M12 21l40 22M12 43l40-22M24 15l8 6 8-6M24 49l8-6 8 6" stroke="#00c2a8" stroke-width="4" stroke-linecap="round"/></svg>',
)}`;

function loadKeypair() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const bytes = JSON.parse(stored) as number[];
      if (Array.isArray(bytes) && bytes.length === 64) {
        return Keypair.fromSecretKey(Uint8Array.from(bytes));
      }
    }
  } catch {
    // Generate an in-memory burner if storage is unavailable.
  }
  const keypair = Keypair.generate();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...keypair.secretKey]));
  } catch {
    // The wallet remains usable for this page session.
  }
  return keypair;
}

export class DevnetBurnerWalletAdapter extends BaseSignerWalletAdapter {
  name = NAME;
  url = "https://skill-circuit-christmas.vercel.app/fair-play";
  icon = ICON;
  readyState = WalletReadyState.Loadable;
  supportedTransactionVersions = new Set(["legacy", 0] as const);
  publicKey: PublicKey | null = null;
  connecting = false;
  private keypair: Keypair | null = null;

  async connect() {
    if (this.connected || this.connecting) return;
    this.connecting = true;
    try {
      this.keypair = loadKeypair();
      this.publicKey = this.keypair.publicKey;
      this.emit("connect", this.publicKey);
    } finally {
      this.connecting = false;
    }
  }

  async disconnect() {
    this.keypair = null;
    this.publicKey = null;
    this.emit("disconnect");
  }

  async signTransaction<T extends Transaction | VersionedTransaction>(transaction: T): Promise<T> {
    if (!this.keypair) throw new WalletNotConnectedError();
    if (transaction instanceof VersionedTransaction) {
      transaction.sign([this.keypair]);
    } else {
      transaction.partialSign(this.keypair);
    }
    return transaction;
  }

  async signAllTransactions<T extends Transaction | VersionedTransaction>(transactions: T[]): Promise<T[]> {
    for (const transaction of transactions) await this.signTransaction(transaction);
    return transactions;
  }
}
