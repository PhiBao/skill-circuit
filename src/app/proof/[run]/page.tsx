import { ProofPage } from "@/components/ProofPage";

export default async function ProofRunPage({
  params,
  searchParams,
}: {
  params: Promise<{ run: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { run } = await params;
  const query = await searchParams;
  return (
    <ProofPage
      key={run}
      runAddress={run}
      fixtureMode={query.fixture === "mismatch"}
    />
  );
}
