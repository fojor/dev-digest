import { describe, expect, it } from "vitest";
import { agoParts } from "./relative-time";

describe("agoParts", () => {
  it("buckets now / minutes / hours / days", () => {
    const at = Date.parse("2026-11-26T10:00:00Z");
    expect(agoParts("2026-11-26T10:00:00Z", at + 30_000)).toEqual({ key: "now", n: 0 });
    expect(agoParts("2026-11-26T10:00:00Z", at + 19 * 60_000)).toEqual({ key: "minutes", n: 19 });
    expect(agoParts("2026-11-26T10:00:00Z", at + 3 * 3_600_000)).toEqual({ key: "hours", n: 3 });
    expect(agoParts("2026-11-26T10:00:00Z", at + 50 * 3_600_000)).toEqual({ key: "days", n: 2 });
  });
});
