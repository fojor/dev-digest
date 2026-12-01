import { describe, it, expect } from "vitest";
import { findingLineKey, partitionFindings, strongestActive, type DiffFinding } from "./findings";
import { keysForLine } from "./comments";
import { parsePatch } from "./helpers";

const f = (id: string, line: number, over: Partial<DiffFinding> = {}): DiffFinding => ({
  id,
  path: "a.ts",
  line,
  severity: "WARNING",
  muted: false,
  ...over,
});

const PATCH = "@@ -1,3 +1,3 @@\n ctx\n-old\n+new\n tail";

function renderedKeys(patch: string | null): Set<string> {
  const keys = new Set<string>();
  for (const ln of parsePatch(patch)) for (const k of keysForLine(ln)) keys.add(k);
  return keys;
}

describe("partitionFindings", () => {
  it("anchors to a rendered new-side line (add or context)", () => {
    const { matched, outside } = partitionFindings([f("1", 1), f("2", 2)], renderedKeys(PATCH));
    expect([...matched.keys()].sort()).toEqual(["RIGHT:1", "RIGHT:2"]);
    expect(outside).toEqual([]);
  });

  it("puts a line outside the patch into the outside bucket", () => {
    const { matched, outside } = partitionFindings([f("1", 99)], renderedKeys(PATCH));
    expect(matched.size).toBe(0);
    expect(outside.map((x) => x.id)).toEqual(["1"]);
  });

  it("a deleted-only line number is not a new-side anchor", () => {
    const keys = renderedKeys("@@ -5,1 +5,0 @@\n-gone");
    const { outside } = partitionFindings([f("1", 5)], keys);
    expect(outside).toHaveLength(1);
  });

  it("patch null → everything is outside", () => {
    const { outside } = partitionFindings([f("1", 1)], renderedKeys(null));
    expect(outside).toHaveLength(1);
  });
});

describe("strongestActive / findingLineKey", () => {
  it("ignores muted findings and ranks by severity", () => {
    expect(strongestActive([f("1", 1, { severity: "CRITICAL", muted: true }), f("2", 1)])).toBe("WARNING");
    expect(strongestActive([f("1", 1, { severity: "CRITICAL", muted: true })])).toBeNull();
    expect(strongestActive([f("1", 1), f("2", 1, { severity: "CRITICAL" })])).toBe("CRITICAL");
    expect(strongestActive(undefined)).toBeNull();
  });

  it("the key equals keysForLine's RIGHT key", () => {
    const add = parsePatch("@@ -0,0 +7,1 @@\n+x").find((l) => l.kind === "add")!;
    expect(keysForLine(add)).toContain(findingLineKey(7));
  });
});
