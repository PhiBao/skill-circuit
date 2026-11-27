import { describe, expect, it } from "vitest";
import { cupWindowStatus, formatCountdown, formatCupWindow, formatUsdc, shortAddress } from "./format";

describe("format", () => {
  it("formats USDC base units", () => {
    expect(formatUsdc(5_000_000n)).toBe("5.000000");
    expect(formatUsdc(1)).toBe("0.000001");
  });

  it("formats real countdowns", () => {
    expect(formatCountdown(0)).toBe("CLOSED");
    expect(formatCountdown(3_600)).toBe("01:00:00");
    expect(formatCountdown(90_061)).toBe("1d 01:01:01");
  });

  it("labels cup windows without 'Closes CLOSED'", () => {
    expect(formatCupWindow("open", 3_700, 100)).toBe("Closes 01:00:00");
    expect(cupWindowStatus("open", 100, 100)).toBe("ended");
    expect(formatCupWindow("open", 100, 100)).toBe("Cup window ended");
    expect(formatCupWindow("closed", 3_700, 100)).toBe("Cup closed");
    expect(formatCupWindow("funded", 3_700, 100)).toBe("Cup funded");
    expect(formatCupWindow("funded", 100, 100)).toBe("Cup funded");
    expect(formatCupWindow("cancelled", 100, 100)).toBe("Cup cancelled");
  });

  it("shortens addresses", () => {
    expect(shortAddress("1234567890")).toBe("1234…7890");
  });
});
