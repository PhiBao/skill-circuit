import { expect, test } from "playwright/test";
import { readFileSync } from "node:fs";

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

  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Share proof card" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/^skill-circuit-proof-.*\.png$/);
  const path = await download.path();
  expect(path).not.toBeNull();
  const bytes = readFileSync(path!);
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  expect(bytes.readUInt32BE(16)).toBe(1200);
  expect(bytes.readUInt32BE(20)).toBe(630);
  expect(bytes.length).toBeLessThan(1_000_000);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByText("Show all 60 ER batches", { exact: true }).click();
  await expect(page.locator(".batch-all")).toBeVisible();
  await expect.poll(() => page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )).toBe(false);
});

test("tampered fixture shows a hazard mismatch", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Fixture check runs once on desktop.");
  await page.goto("/proof/fixture?fixture=mismatch", { waitUntil: "networkidle" });
  await expect(page.getByText("TEST FIXTURE — NOT A CHAIN PROOF")).toBeVisible();
  await expect(page.getByText(/MISMATCH · expected/)).toBeVisible();
  await expect(page.getByText("Replay mismatch", { exact: true })).toBeVisible();
});
