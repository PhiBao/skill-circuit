import { expect, test, type Page } from "playwright/test";
import {
  advanceBatch,
  courseEvent,
  createGameState,
  TICKS_PER_BATCH,
} from "../src/lib/game/engine";

const SEED = 0x5eed_c0de_2026n;

function safeAction(tick: number, lane: number) {
  const event = courseEvent(SEED, Math.floor(tick / 6));
  const blocked = (candidate: number) => (event.obstacleMask & (1 << candidate)) !== 0;
  if (!blocked(lane)) return 0;
  const safe = [0, 1, 2].filter((candidate) => !blocked(candidate));
  safe.sort((left, right) => Math.abs(left - lane) - Math.abs(right - lane));
  return safe[0] < lane ? 1 : safe[0] > lane ? 2 : 0;
}

async function expectSafeCue(page: Page, tick: number) {
  const cue = await page.locator(".practice-cue").getAttribute("data-incoming-lane");
  const expected = ["left", "center", "right"][courseEvent(SEED, Math.floor(tick / 6)).orbLane];
  expect(cue).toBe(expected);
}

async function activateByTab(page: Page, label: string) {
  for (let step = 0; step < 30; step += 1) {
    await page.keyboard.press("Tab");
    const text = await page.evaluate(() => {
      const element = document.activeElement;
      return `${element?.textContent ?? ""} ${element?.getAttribute("aria-label") ?? ""}`.trim();
    });
    if (text.includes(label)) {
      await page.keyboard.press("Enter");
      return;
    }
  }
  throw new Error(`Could not reach ${label} by keyboard`);
}

async function completePractice(page: Page, keyboardOnly: boolean) {
  await page.clock.install({ time: new Date("2026-11-25T12:00:00Z") });
  await page.goto("/play", { waitUntil: "networkidle" });
  const choosePractice = page.getByRole("button", { name: "Practice instead" });
  if (keyboardOnly) {
    await activateByTab(page, "Practice instead");
  } else {
    await choosePractice.click();
  }
  await page.getByRole("button", { name: "Start practice" }).waitFor();
  await expectSafeCue(page, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const name of ["Move left", "Move right", "Pause run"]) {
    const box = await page.getByRole("button", { name }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  }

  const start = page.getByRole("button", { name: "Start practice" });
  if (keyboardOnly) await activateByTab(page, "Start practice");
  else {
    await start.focus();
    await page.keyboard.press("Enter");
  }
  const fakeNow = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(fakeNow + 1_000);
  await page.clock.runFor(700);
  await expect(page.locator(".run-panel")).toHaveAttribute("data-audio-state", "running");
  await expect.poll(async () => Number(await page.locator(".run-panel").getAttribute("data-cue-count"))).toBeGreaterThan(0);

  let observedOrbTick = 0;
  let observedOrbCue: { name: string; tick: number } | null = null;
  for (let step = 0; step < 700; step += 1) {
    if (await page.getByRole("heading", { name: "Practice timing slip" }).count()) break;
    if (step === 20) {
      await page.keyboard.press("p");
      await expect(page.getByRole("heading", { name: "Clock held" })).toBeVisible();
      const heldTick = await page.locator("#signal-run-canvas").getAttribute("data-tick");
      await page.clock.runFor(500);
      await expect(page.locator("#signal-run-canvas")).toHaveAttribute("data-tick", heldTick ?? "");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("heading", { name: "Resuming 3" })).toBeVisible();
      await page.clock.runFor(3_000);
    }
    const before = await page.locator("#signal-run-canvas").evaluate((canvas) => ({
      tick: Number(canvas.dataset.tick),
      lane: Number(canvas.dataset.lane),
    }));
    if (before.tick === 18) await expectSafeCue(page, before.tick);
    if (before.tick >= 600) break;
    const action = safeAction(before.tick, before.lane);
    if (action !== 0) {
      if (keyboardOnly) {
        await page.keyboard.press(action === 1 ? "ArrowLeft" : "ArrowRight");
      } else {
        const box = await page.locator("#signal-run-canvas").boundingBox();
        expect(box).not.toBeNull();
        await page.locator("#signal-run-canvas").click({
          position: { x: action === 1 ? 40 : box!.width - 40, y: 180 },
        });
      }
    }
    await page.clock.runFor(100);
    const orbAttr = await page.locator(".run-panel").getAttribute("data-last-orb-tick");
    if (orbAttr && Number(orbAttr) !== observedOrbTick) {
      observedOrbTick = Number(orbAttr);
      observedOrbCue = {
        name: (await page.locator(".run-panel").getAttribute("data-last-cue")) ?? "",
        tick: Number(await page.locator(".run-panel").getAttribute("data-last-cue-tick")),
      };
    }
    if (await page.getByRole("heading", { name: "Practice timing slip" }).count()) break;
    let after = await page.locator("#signal-run-canvas").evaluate((canvas) => Number(canvas.dataset.tick));
    while (after === before.tick && step < 699) {
      await page.clock.runFor(16);
      if (await page.getByRole("heading", { name: "Practice timing slip" }).count()) break;
      after = await page.locator("#signal-run-canvas").evaluate((canvas) => Number(canvas.dataset.tick));
    }
  }

  await page.clock.runFor(700);
  await expect(page.getByRole("heading", { name: "Practice timing slip" })).toBeVisible();
  const orbTick = observedOrbTick;
  expect(orbTick).toBeGreaterThan(0);
  expect(orbTick % 6).toBe(0);
  expect(observedOrbCue).toEqual({ name: "orb", tick: orbTick });

  const recorded = (await page.locator(".practice-slip").getAttribute("data-actions")) ?? "";
  const actions = [...recorded].map(Number);
  expect(actions).toHaveLength(600);
  let expected = createGameState(SEED);
  for (let index = 0; index < actions.length; index += TICKS_PER_BATCH) {
    expected = advanceBatch(expected, SEED, index / TICKS_PER_BATCH, actions.slice(index, index + TICKS_PER_BATCH));
  }
  await expect(page.locator(".slip-score")).toHaveText(expected.score.toLocaleString());
  await expect(page.locator(`.slip-table dd[title="${Buffer.from(expected.checkpoint).toString("hex")}"]`)).toBeVisible();
  await expect(page.getByText("Not verified", { exact: true })).toBeVisible();
}

test("mobile practice completes with canvas taps", async ({ page }) => {
  await completePractice(page, false);
});

test("desktop keyboard-only practice completes", async ({ page }) => {
  await completePractice(page, true);
});
