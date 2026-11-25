declare module "@solana/wallet-adapter-wallets" {
  import type { Adapter } from "@solana/wallet-adapter-base";

  export const PhantomWalletAdapter: new () => Adapter;
  export const SolflareWalletAdapter: new () => Adapter;
}
