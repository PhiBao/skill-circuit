import { describe, expect, it } from "vitest";
import { bandFor } from "./rank-client";

describe("rank bands", () => {
  it("uses the approved thresholds", () => {
    expect(bandFor(0).band.name).toBe("Rookie");
    expect(bandFor(999).band.name).toBe("Rookie");
    expect(bandFor(1_000).band.name).toBe("Club");
    expect(bandFor(3_000).band.name).toBe("National");
    expect(bandFor(7_500).band.name).toBe("Pro");
    expect(bandFor(15_000).band.name).toBe("Works");
    expect(bandFor(30_000).band.name).toBe("Legend");
    expect(bandFor(30_000).nextBand).toBeNull();
  });
});
