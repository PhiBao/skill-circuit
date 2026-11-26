import { sha256 } from "@noble/hashes/sha2";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";

export const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
);

export interface CupMetadata {
  app: "skill-circuit";
  version: 1;
  cup: string;
  sponsor: string;
  title: string;
  sponsorName: string;
  sponsorUrl?: string;
  tagline?: string;
}

export function buildCupMetadata(params: {
  cup: PublicKey;
  sponsor: PublicKey;
  title: string;
  sponsorName: string;
  sponsorUrl?: string;
  tagline?: string;
}): CupMetadata {
  const title = params.title.trim();
  const sponsorName = params.sponsorName.trim();
  const sponsorUrl = params.sponsorUrl?.trim();
  const tagline = params.tagline?.trim();
  if (title.length < 1 || title.length > 64) throw new Error("Cup title must be 1–64 characters");
  if (sponsorName.length < 1 || sponsorName.length > 32) throw new Error("Sponsor name must be 1–32 characters");
  if (sponsorUrl && !/^https?:\/\/[^\s]+$/i.test(sponsorUrl)) throw new Error("Campaign URL must start with http:// or https://");
  if (sponsorUrl && sponsorUrl.length > 120) throw new Error("Campaign URL is too long");
  if (tagline && tagline.length > 80) throw new Error("Campaign line must be 80 characters or fewer");
  return {
    app: "skill-circuit",
    version: 1,
    cup: params.cup.toBase58(),
    sponsor: params.sponsor.toBase58(),
    title,
    sponsorName,
    ...(sponsorUrl ? { sponsorUrl } : {}),
    ...(tagline ? { tagline } : {}),
  };
}

export function cupMetadataInstruction(metadata: CupMetadata) {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: new PublicKey(metadata.sponsor), isSigner: true, isWritable: false }],
    data: Buffer.from(JSON.stringify(metadata), "utf8"),
  });
}

export function decodeCupMetadata(
  data: Uint8Array,
  expected: { cup: string; sponsor: string; titleHash: string },
): CupMetadata | null {
  return decodeCupMetadataText(new TextDecoder().decode(data), expected);
}

export function decodeParsedCupMetadata(
  memo: string,
  expected: { cup: string; sponsor: string; titleHash: string },
): CupMetadata | null {
  return decodeCupMetadataText(memo, expected);
}

function decodeCupMetadataText(
  memo: string,
  expected: { cup: string; sponsor: string; titleHash: string },
): CupMetadata | null {
  try {
    const value = JSON.parse(memo) as Partial<CupMetadata>;
    if (value.app !== "skill-circuit" || value.version !== 1) return null;
    if (value.cup !== expected.cup || value.sponsor !== expected.sponsor) return null;
    if (typeof value.title !== "string" || value.title.length < 1 || value.title.length > 64) return null;
    if (typeof value.sponsorName !== "string" || value.sponsorName.length < 1 || value.sponsorName.length > 32) return null;
    if (value.sponsorUrl !== undefined && (typeof value.sponsorUrl !== "string" || value.sponsorUrl.length > 120 || !/^https?:\/\/[^\s]+$/i.test(value.sponsorUrl))) return null;
    if (value.tagline !== undefined && (typeof value.tagline !== "string" || value.tagline.length > 80)) return null;
    const titleHash = Buffer.from(sha256(new TextEncoder().encode(value.title))).toString("hex");
    if (titleHash !== expected.titleHash) return null;
    return value as CupMetadata;
  } catch {
    return null;
  }
}
