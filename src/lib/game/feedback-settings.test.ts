import { afterEach, describe, expect, it, vi } from "vitest";
import { loadFeedbackSettings, saveFeedbackSettings } from "./feedback-settings";

function installStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    },
  });
  return values;
}

afterEach(() => vi.unstubAllGlobals());

describe("feedback settings", () => {
  it("defaults both feedback channels on", () => {
    installStorage();
    expect(loadFeedbackSettings()).toEqual({ sound: true, haptics: true });
  });

  it("persists off values and survives reload", () => {
    const values = installStorage();
    saveFeedbackSettings({ sound: false, haptics: false });
    expect(loadFeedbackSettings()).toEqual({ sound: false, haptics: false });
    expect(values.size).toBe(1);
  });

  it("ignores malformed storage", () => {
    installStorage({ "skill-circuit:feedback-settings:v1": "not-json" });
    expect(loadFeedbackSettings()).toEqual({ sound: true, haptics: true });
  });
});
