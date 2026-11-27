export const publicConfig = {
  appEnv: process.env.NEXT_PUBLIC_APP_ENV || "devnet",
  solanaRpcUrl:
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://rpc.magicblock.app/devnet",
  erRpcUrl:
    process.env.NEXT_PUBLIC_ER_RPC_URL || "https://devnet-as.magicblock.app",
  programId:
    process.env.NEXT_PUBLIC_PROGRAM_ID ||
    "5oncRto5NmbaBswisNyFJhjjUjVCXtbB3nNzAtkBdtnA",
  usdcMint:
    process.env.NEXT_PUBLIC_USDC_MINT ||
    "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
  magicblockValidator:
    process.env.NEXT_PUBLIC_MAGICBLOCK_VALIDATOR ||
    "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57",
  vrfQueue:
    process.env.NEXT_PUBLIC_VRF_QUEUE ||
    "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh",
  demoCupAddress:
    process.env.NEXT_PUBLIC_DEMO_CUP_ADDRESS ||
    "DRmw1X3kWaiRwNjqZX1JtAnoFtjRAfLaHKnCReW8UXUw",
  explorerBase:
    process.env.NEXT_PUBLIC_EXPLORER_BASE || "https://explorer.solana.com",
} as const;

export function isDevnet() {
  return publicConfig.appEnv === "devnet";
}
