import { describe, expect, it } from "vitest";
import type { PrBlastRadius } from "@devdigest/shared";
import { callerHref, cardState, isCapped, reasonKey, resyncSettled, symbolLabel } from "./helpers";

const base: PrBlastRadius = {
  pr_id: "p1",
  changed_symbols: [{ name: "f", file: "a.ts", kind: "function" }],
  downstream: [{ symbol: "f", callers: [{ name: "g", file: "b.ts", line: 3 }], endpoints_affected: [], crons_affected: [] }],
  summary: "",
  stats: { symbols: 1, callers: 1, endpoints: 0, crons: 0 },
  degraded: false,
  reason: null,
  indexed_sha: "idx",
  max_callers_per_symbol: 20,
  facts_by_file: {},
};
const ok = { isLoading: false, isError: false };

describe("cardState", () => {
  it("walks the states in order", () => {
    expect(cardState({ isLoading: true, isError: false }, undefined).state).toBe("loading");
    expect(cardState({ isLoading: false, isError: true }, undefined).state).toBe("error");
    expect(cardState(ok, { ...base, changed_symbols: [], downstream: [], degraded: true, reason: "no_data" }).state).toBe("unavailable");
    expect(cardState(ok, { ...base, changed_symbols: [], downstream: [] }).state).toBe("noSymbols");
    expect(cardState(ok, { ...base, downstream: [] }).state).toBe("noDownstream");
    expect(cardState(ok, base).state).toBe("data");
    expect(cardState(ok, { ...base, degraded: true, reason: "index_partial" }).state).toBe("data");
  });
});

describe("callerHref", () => {
  const c = { file: "src/a b.ts", line: 9 };
  it("prefers indexed_sha, falls back to head sha, null without a repo", () => {
    expect(callerHref("o/r", "idx", "head", c)).toBe("https://github.com/o/r/blob/idx/src/a%20b.ts#L9");
    expect(callerHref("o/r", null, "head", c)).toBe("https://github.com/o/r/blob/head/src/a%20b.ts#L9");
    expect(callerHref(null, "idx", "head", c)).toBeNull();
  });
});

describe("small helpers", () => {
  it("symbolLabel adds parentheses for callables only", () => {
    expect(symbolLabel("f", "function")).toBe("f()");
    expect(symbolLabel("m", "method")).toBe("m()");
    expect(symbolLabel("C", "class")).toBe("C");
  });
  it("reasonKey falls back to no_data", () => {
    expect(reasonKey("index_partial")).toBe("index_partial");
    expect(reasonKey("something_new")).toBe("no_data");
    expect(reasonKey(null)).toBe("no_data");
  });
  it("isCapped needs a positive limit", () => {
    expect(isCapped({ callers: new Array(20).fill(0) }, 20)).toBe(true);
    expect(isCapped({ callers: new Array(3).fill(0) }, 20)).toBe(false);
    expect(isCapped({ callers: [] }, 0)).toBe(false);
  });
  it("resyncSettled compares the index row", () => {
    const a = { updatedAt: "1", lastIndexedSha: "x" };
    expect(resyncSettled(a, a)).toBe(false);
    expect(resyncSettled(a, { ...a, updatedAt: "2" })).toBe(true);
    expect(resyncSettled(a, { ...a, lastIndexedSha: "y" })).toBe(true);
    expect(resyncSettled(null, a)).toBe(false);
    expect(resyncSettled(a, undefined)).toBe(false);
  });
});
