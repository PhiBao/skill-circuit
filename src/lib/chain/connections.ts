import { Connection } from "@solana/web3.js";
import { publicConfig } from "@/lib/config";

export const baseConnection = new Connection(publicConfig.solanaRpcUrl, {
  commitment: "confirmed",
});

export const erConnection = new Connection(publicConfig.erRpcUrl, {
  commitment: "confirmed",
});

export function explorerAddress(address: string, rpcUrl = publicConfig.solanaRpcUrl) {
  const query = new URLSearchParams({
    cluster: "custom",
    customUrl: rpcUrl,
  });
  return `${publicConfig.explorerBase}/address/${address}?${query}`;
}

export function explorerTransaction(signature: string, rpcUrl = publicConfig.solanaRpcUrl) {
  const query = new URLSearchParams({
    cluster: "custom",
    customUrl: rpcUrl,
  });
  return `${publicConfig.explorerBase}/tx/${signature}?${query}`;
}
