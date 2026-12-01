import { describe, expect, it } from "vitest";
import { historyState, mergedDate, noteSegments } from "./helpers";

describe("noteSegments", () => {
  it("splits inline code and bold", () => {
    expect(noteSegments("Use `rateLimit` for **all** routes")).toEqual([
      { kind: "text", text: "Use " },
      { kind: "code", text: "rateLimit" },
      { kind: "text", text: " for " },
      { kind: "bold", text: "all" },
      { kind: "text", text: " routes" },
    ]);
  });
  it("leaves unclosed markers and plain text as text", () => {
    expect(noteSegments("a `b and **c")).toEqual([{ kind: "text", text: "a `b and **c" }]);
    expect(noteSegments("plain")).toEqual([{ kind: "text", text: "plain" }]);
    expect(noteSegments("")).toEqual([]);
  });
  it("never produces markup: tags stay text", () => {
    expect(noteSegments("<script>alert(1)</script>")).toEqual([{ kind: "text", text: "<script>alert(1)</script>" }]);
  });
});

describe("historyState", () => {
  it("covers loading, error, empty and data", () => {
    expect(historyState({ isLoading: true, isError: false }, undefined)).toBe("loading");
    expect(historyState({ isLoading: false, isError: true }, undefined)).toBe("error");
    expect(historyState({ isLoading: false, isError: false }, { history: [] })).toBe("empty");
    expect(historyState({ isLoading: false, isError: false }, { history: [1] })).toBe("data");
  });
});

describe("mergedDate", () => {
  it("renders the UTC calendar date of an ISO timestamp", () => {
    expect(mergedDate("2026-03-18T23:30:00Z")).toBe("2026-03-18");
    expect(mergedDate("2026-03-18T23:30:00-05:00")).toBe("2026-03-19");
  });
  it("returns the input when it is not a date", () => {
    expect(mergedDate("soon")).toBe("soon");
  });
});
