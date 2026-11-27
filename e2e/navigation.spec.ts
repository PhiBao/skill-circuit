import { expect, test } from "playwright/test";

test("wallet focus follows a delayed Phantom connection", async ({ page }) => {
  await page.context().addInitScript(() => {
    const provider = {
      isPhantom: true,
      isConnected: false,
      publicKey: { toBytes: () => new Uint8Array(32).fill(1) },
      connect: async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 500));
        provider.isConnected = true;
      },
      disconnect: async () => {
        provider.isConnected = false;
      },
      on: () => undefined,
      off: () => undefined,
    };
    Object.assign(window, { isPhantomInstalled: true, phantom: { solana: provider } });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Select wallet" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible" });
  await dialog.getByRole("button", { name: "Phantom" }).click();
  await dialog.waitFor({ state: "hidden" });
  const connectedTrigger = page.locator('.wallet-control .wallet-button[title="Phantom"]');
  await connectedTrigger.waitFor({ state: "visible", timeout: 5_000 });
  await expect(connectedTrigger).toBeFocused();
});

test("devnet burner connects without a browser wallet", async ({ page }) => {
  await page.goto("/play", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Select wallet" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible" });
  await dialog.getByRole("button", { name: "Devnet Burner" }).click();
  await dialog.waitFor({ state: "hidden" });
  await expect(page.locator('.wallet-control .wallet-button[title="Devnet Burner"]')).toBeVisible();
  await expect(page.getByText("Need devnet SOL for fees?")).toBeVisible();
});

test("header aligns wallet controls and centered navigation containers", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });
  const selectWallet = page.getByRole("button", { name: "Select wallet" });
  await expect(selectWallet).toBeVisible();
  await selectWallet.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect.poll(() => page.evaluate(
    () => Boolean(document.activeElement?.closest('[role="dialog"]')),
  )).toBe(true);
  const coveredControls = await page.getByRole("dialog").evaluate((dialog) =>
    [...dialog.querySelectorAll("button")].some((button) => {
      const rect = button.getBoundingClientRect();
      return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
        ?.classList.contains("wallet-adapter-modal-overlay");
    }),
  );
  expect(coveredControls).toBe(false);
  await page.getByRole("button", { name: "Close wallet dialog" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(selectWallet).toBeFocused();

  await selectWallet.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(selectWallet).toBeFocused();

  const walletBox = await selectWallet.boundingBox();
  const actionBox = await page.getByRole("button", { name: "Create session" }).boundingBox();
  expect(walletBox).not.toBeNull();
  expect(actionBox).not.toBeNull();
  expect(walletBox!.x).toBeGreaterThan(actionBox!.x);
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

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "networkidle" });
  const mobileWalletBox = await selectWallet.boundingBox();
  const mobileActionBox = await page.getByRole("button", { name: "Create session" }).boundingBox();
  expect(mobileWalletBox).not.toBeNull();
  expect(mobileActionBox).not.toBeNull();
  expect(mobileWalletBox!.x).toBeGreaterThan(mobileActionBox!.x);

  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await expect(page.getByText("Change wallet", { exact: true })).toBeHidden();
});
