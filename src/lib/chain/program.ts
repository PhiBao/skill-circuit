import * as anchor from "@coral-xyz/anchor";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { Connection, PublicKey } from "@solana/web3.js";
import idl from "./idl/skill_circuit.json";
import { publicConfig } from "@/lib/config";
import { baseConnection } from "./connections";

export const programId = new PublicKey(publicConfig.programId);

export function getProgram(
  wallet?: AnchorWallet | null,
  connection: Connection = baseConnection,
) {
  const provider = new anchor.AnchorProvider(
    connection,
    wallet ?? ({} as anchor.Wallet),
    { commitment: "confirmed" },
  );
  return new anchor.Program(idl as anchor.Idl, provider);
}

export function configPda() {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    programId,
  )[0];
}

export function cupPda(sponsor: PublicKey, nonce: bigint) {
  const bytes = Buffer.alloc(8);
  let value = nonce;
  for (let index = 0; index < 8; index += 1) {
    bytes[index] = Number(value & 0xffn);
    value >>= 8n;
  }
  return PublicKey.findProgramAddressSync(
    [Buffer.from("cup"), sponsor.toBuffer(), bytes],
    programId,
  )[0];
}

export function cupAccounts(sponsor: PublicKey, nonce: bigint) {
  const cup = cupPda(sponsor, nonce);
  return {
    cup,
    course: PublicKey.findProgramAddressSync(
      [Buffer.from("course"), cup.toBuffer()],
      programId,
    )[0],
    leaderboard: PublicKey.findProgramAddressSync(
      [Buffer.from("leaderboard"), cup.toBuffer()],
      programId,
    )[0],
    vault: PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), cup.toBuffer()],
      programId,
    )[0],
  };
}

export function profilePda(wallet: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("profile"), wallet.toBuffer()],
    programId,
  )[0];
}

export function entryPda(cup: PublicKey, wallet: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("entry"), cup.toBuffer(), wallet.toBuffer()],
    programId,
  )[0];
}

export function runPda(cup: PublicKey, wallet: PublicKey, attempt: number) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("run"),
      cup.toBuffer(),
      wallet.toBuffer(),
      Buffer.from([attempt]),
    ],
    programId,
  )[0];
}
