import { describe, expect, it } from "vitest";
import type { ContextDocRow } from "@/components/context-doc-list";
import { attachedCount, isLargeContext, totalTokens } from "./helpers";

const row = (path: string, tokens: number | null, attached = true): ContextDocRow => ({
  path,
  type: "docs",
  tokens,
  attached,
  readOnly: false,
  state: "ok",
});

describe("ContextTab helpers", () => {
  it("counts a path once and ignores unattached and unknown sizes", () => {
    const rows = [row("a.md", 100), row("a.md", 100), row("b.md", null), row("c.md", 50, false), row("d.md", 5)];
    expect(totalTokens(rows)).toBe(105);
    expect(attachedCount(rows)).toBe(4);
  });

  it("warns strictly above 20 000 tokens", () => {
    expect(isLargeContext(20_000)).toBe(false);
    expect(isLargeContext(20_001)).toBe(true);
  });
});
