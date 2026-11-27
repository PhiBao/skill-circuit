import { expect, test } from "playwright/test";

test("live campaign identity resolves from the sponsor-signed memo", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".cup-campaign-title").first()).toHaveText("North Pole Circuit", {
    timeout: 60_000,
  });
  await expect(page.getByText("Skill Circuit Demo").first()).toBeVisible();
  await expect(page.getByText("One course. Verified skill. Christmas onchain.").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Sponsor campaign" })).toHaveAttribute(
    "href",
    "https://skill-circuit-christmas.vercel.app",
  );
  await expect(page.getByRole("heading", { name: /Don't trust the scoreboard/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Verify the run" })).toHaveAttribute(
    "href",
    "/proof/9sYYr58GQESETsbwhSVMGF2b1KKFqScTNFfTmTG2pVNX",
  );
});
