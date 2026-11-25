import { ProofPage } from "@/components/ProofPage";

export default async function ProofRunPage({
  params,
}: {
  params: Promise<{ run: string }>;
}) {
  const { run } = await params;
  return <ProofPage key={run} runAddress={run} />;
}
