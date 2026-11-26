import { afterEach, describe, expect, it, vi } from "vitest";
import { compactCount, fitFontSize, shareOrDownload } from "./share-card";

afterEach(() => vi.unstubAllGlobals());

describe("share card numerals", () => {
  it("shrinks a valid u64 rating until it fits the left column", () => {
    const text = "18,446,744,073,709,500,000";
    const size = fitFontSize(text, 108, 36, 700, (value, fontSize) => value.length * fontSize * 0.62);
    expect(size).toBeLessThan(108);
    expect(size).toBeGreaterThanOrEqual(36);
    expect(text.length * size * 0.62).toBeLessThanOrEqual(700);
  });

  it("never shrinks below the readable floor", () => {
    const size = fitFontSize("123456789012345678901234567890", 42, 20, 10, (value, fontSize) => value.length * fontSize);
    expect(size).toBe(20);
  });

  it("compacts large counters for stat slots", () => {
    expect(compactCount(2)).toBe("2");
    expect(compactCount(1_500_000)).toBe("1.5M");
    expect(compactCount(2_250_000_000)).toBe("2.3B");
  });

  it("reports native share cancellation without claiming a download", async () => {
    vi.stubGlobal("navigator", {
      canShare: () => true,
      share: vi.fn().mockRejectedValue(new DOMException("cancelled", "AbortError")),
    });
    const canvas = {
      toBlob: (callback: (blob: Blob) => void) => callback(new Blob(["png"])),
    } as HTMLCanvasElement;
    await expect(shareOrDownload(canvas, "card.png", "Card", "Text")).resolves.toBe("cancelled");
  });
});
