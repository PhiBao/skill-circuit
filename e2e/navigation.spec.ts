import { expect, test } from "playwright/test";

test("header aligns wallet controls and centered navigation containers", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator(".wallet-adapter-dropdown-list")).toBeHidden();
  await expect(page.getByText("Change wallet", { exact: true })).toBeHidden();

  const tabs = page.locator(".tabs .tab");
  await expect(tabs).toHaveCount(3);
  const alignment = await tabs.evaluateAll((elements) => elements.map((element) => {
    const style = getComputedStyle(element);
    return {
      align: style.alignItems,
      justify: style.justifyContent,
      height: element.getBoundingClientRect().height,
    };
  }));
  for (const tab of alignment) {
    expect(tab.align).toBe("center");
    expect(tab.justify).toBe("center");
    expect(tab.height).toBeGreaterThanOrEqual(48);
  }

  await expect(page.getByRole("link", { name: "Cups", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".tabs .tab-current")).toHaveCount(1);

  await page.goto("/play", { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Play", exact: true })).toHaveAttribute("aria-current", "page");

  await page.goto("/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ", { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Rank", exact: true })).toHaveAttribute("aria-current", "page");

  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await expect(page.locator(".wallet-adapter-dropdown-list")).toBeHidden();
});
