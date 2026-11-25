import { expect, test } from "playwright/test";

test("live proof replays all ER batches and resolves lifecycle links", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Live RPC proof runs once on desktop.");
  await page.goto("/proof/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX", { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/RECOMPUTED SCORE = 2425 · HASH MATCH/)).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText("ER BATCH SIGNATURES · 60 RECORDED")).toBeVisible();
  const lifecycle = page.locator(".lifecycle-links a");
  await expect(lifecycle).toHaveCount(6);
  for (const link of await lifecycle.all()) {
    const href = await link.getAttribute("href");
    expect(href).toContain("explorer.solana.com/tx/");
  }
});

test("tampered fixture shows a hazard mismatch", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Fixture check runs once on desktop.");
  await page.goto("/proof/fixture?fixture=mismatch", { waitUntil: "networkidle" });
  await expect(page.getByText("TEST FIXTURE — NOT A CHAIN PROOF")).toBeVisible();
  await expect(page.getByText(/MISMATCH · expected/)).toBeVisible();
  await expect(page.getByText("Replay mismatch", { exact: true })).toBeVisible();
});
