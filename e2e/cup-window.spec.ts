import { expect, test } from "playwright/test";

test("expired cup window is consistent across home and verified staging", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator(".cup-sheet .network-tag")).toHaveText(/WINDOW ENDED|CLOSED/i);
  await expect(page.locator(".cup-strip")).toContainText(/CUP WINDOW ENDED|CUP CLOSED/i);

  await page.goto("/play", { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Start verified run" })).toBeDisabled();
  await expect(page.locator(".staging-sheet")).not.toContainText(/closes\s+closed/i);
  await expect(page.getByRole("heading", { name: /Cup window ended|Cup closed|No verified qualifiers/ })).toBeVisible();
});
