import { describe, expect, it } from "vitest";
import { hasSettledRun } from "./active-runs";

const r = (run_id: string) => ({ run_id });

describe("hasSettledRun", () => {
  it("is true when a previous run is gone from the next list", () => {
    expect(hasSettledRun([r("a"), r("b")], [r("b")])).toBe(true);
    expect(hasSettledRun([r("a")], [])).toBe(true);
  });

  it("is false when nothing disappeared, even if a new run started", () => {
    expect(hasSettledRun([r("a")], [r("a")])).toBe(false);
    expect(hasSettledRun([r("a")], [r("a"), r("b")])).toBe(false);
    expect(hasSettledRun([], [r("a")])).toBe(false);
    expect(hasSettledRun([], [])).toBe(false);
  });
});
