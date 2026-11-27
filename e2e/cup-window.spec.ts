import { expect, test } from "playwright/test";

test("cup window state is consistent across home and verified staging", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator(".cup-sheet .network-tag")).toHaveText(/OPEN|WINDOW ENDED|CLOSED/i);
  await expect(page.locator(".cup-strip")).toContainText(/CLOSES|CUP WINDOW ENDED|CUP CLOSED/i);

  await page.goto("/play", { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Start verified run" })).toBeDisabled();
  await expect(page.locator(".staging-sheet")).not.toContainText(/closes\s+closed/i);
});
