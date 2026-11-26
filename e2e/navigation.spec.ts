import { expect, test } from "playwright/test";

test("main navigation avoids the full-width play block and closed countdown wording", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const play = page.getByRole("link", { name: "Play", exact: true });
  const style = await play.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { background: computed.backgroundColor, shadow: computed.boxShadow };
  });
  expect(style.background).toBe("rgba(0, 0, 0, 0)");
  expect(style.shadow).toContain("inset");
  await expect(page.locator(".cup-strip")).not.toContainText(/closes closed/i);
});
