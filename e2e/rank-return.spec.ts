import { expect, test } from "playwright/test";

test("rank passport offers a live next-run action", async ({ page }) => {
  await page.goto("/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ", {
    waitUntil: "networkidle",
  });
  await expect(page.getByRole("heading", { name: "Rank passport" })).toBeVisible();
  await expect(page.getByText("Next run", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Builder Sprint Cup" })).toBeVisible();
  await expect(page.getByText("Sponsored by Skill Circuit Demo")).toBeVisible();
  await expect(page.locator(".return-stats dd").first()).toHaveText(/^[0-3] \/ 3 left$/);
  await expect(page.locator(".return-stats dd").nth(1)).not.toHaveText("—");
  await expect(page.locator(".return-card a.button")).toHaveAttribute("href", /^\/(play|proof\/.+)$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});
