import { expect, test } from "playwright/test";
import { readFileSync } from "node:fs";

test.describe("accessibility gates", () => {
  test.use({ reducedMotion: "reduce" });

  test("sound off survives reload", async ({ page }) => {
    await page.goto("/play", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Practice instead" }).click();
    await expect(page.locator(".run-panel")).toHaveAttribute("data-sound-enabled", "true");
    await page.getByRole("button", { name: "Sound on" }).click();
    await expect(page.locator(".run-panel")).toHaveAttribute("data-sound-enabled", "false");
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Practice instead" }).click();
    await expect(page.locator(".run-panel")).toHaveAttribute("data-sound-enabled", "false");
    await expect(page.getByRole("button", { name: "Sound off" })).toHaveAttribute("aria-pressed", "false");
  });

  test("rank card downloads as a 1200x630 PNG", async ({ page }) => {
    await page.goto("/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Rank passport" })).toBeVisible();
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Share rank card" }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(/^skill-circuit-rank-.*\.png$/);
    const path = await download.path();
    expect(path).not.toBeNull();
    const bytes = readFileSync(path!);
    expect(bytes.subarray(1, 4).toString()).toBe("PNG");
    expect(bytes.readUInt32BE(16)).toBe(1200);
    expect(bytes.readUInt32BE(20)).toBe(630);
    expect(bytes.length).toBeLessThan(1_000_000);
  });

  test("rank targets are at least 48px and numerals stay at 12px or larger", async ({ page }) => {
    await page.goto("/rank/AMM372nYWnkZ32qtiVrFfakFX2ZJm6g3EtCUkEGr8sBJ", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Rank passport" })).toBeVisible();

    const undersizedTargets = await page.evaluate(() => {
      return [...document.querySelectorAll("a, button, input, summary")]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && rect.height < 48;
        })
        .map((element) => `${element.tagName}:${element.textContent?.trim().slice(0, 30)}`);
    });
    expect(undersizedTargets).toEqual([]);

    const smallNumerals = await page.evaluate(() => {
      return [...document.querySelectorAll("body *")]
        .filter((element) => {
          const text = element.childNodes.length === 1 ? element.textContent ?? "" : "";
          if (!/\d/.test(text)) return false;
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && parseFloat(getComputedStyle(element).fontSize) < 12;
        })
        .map((element) => `${element.className}:${element.textContent}`);
    });
    expect(smallNumerals).toEqual([]);

    const reducedMotionRule = await page.evaluate(() =>
      [...document.styleSheets].some((sheet) => {
        try {
          return [...sheet.cssRules].some((rule) =>
            rule instanceof CSSMediaRule && rule.conditionText.includes("prefers-reduced-motion"),
          );
        } catch {
          return false;
        }
      }),
    );
    expect(reducedMotionRule).toBe(true);
  });
});
