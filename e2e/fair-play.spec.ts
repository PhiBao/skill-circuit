import { expect, test } from "playwright/test";

test("fair-play page states devnet, anti-abuse, and trust limits", async ({ page }) => {
  await page.goto("/fair-play", { waitUntil: "networkidle" });
  await expect(page).toHaveTitle(/Fair play & risk/);
  await expect(page.getByRole("heading", { name: "Fair play, clear limits." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Devnet only" })).toBeVisible();
  await expect(page.getByText(/There is no mainnet deployment or real-money payout/)).toBeVisible();
  await expect(page.getByText(/require devnet SOL for network fees/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Anti-abuse limits" })).toBeVisible();
  await expect(page.getByText(/There is no Sybil resistance, KYC, or personhood check/)).toBeVisible();
  await expect(page.getByText(/Top 8 leaderboard keeps at most one row per wallet/)).toBeVisible();
  await expect(page.getByText(/Course seed is public before play/)).toBeVisible();
  await expect(page.getByText(/Practice shows a next-safe-lane assist/)).toBeVisible();
  await expect(page.getByText(/abandoned Active or Delegated attempt still consumes/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Trust boundaries" })).toBeVisible();
  await expect(page.getByText(/trusts configured public RPC endpoints/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("fair-play limits are linked at player and sponsor decision points", async ({ page }) => {
  await page.goto("/play", { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Fair play & run limits" })).toHaveAttribute("href", "/fair-play");

  await page.goto("/sponsor", { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Read sponsor and fair-play limits" })).toHaveAttribute("href", "/fair-play");

  await page.goto("/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ", { waitUntil: "networkidle" });
  await expect(page).toHaveTitle(/Verified Skill, Sponsor Purses/);
  await expect(page.locator(".site-footer").getByRole("link", { name: "Fair play & risk" })).toHaveAttribute("href", "/fair-play");
});
