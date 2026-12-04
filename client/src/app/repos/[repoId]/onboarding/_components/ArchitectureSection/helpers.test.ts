import { describe, expect, it } from "vitest";
import type { OnboardingDiagram } from "@devdigest/shared";
import { buildMermaid, diagramText } from "./helpers";

const kinds = { code: "code", external: "external service" };

const diagram = (labels: string[], paths: Array<string | null> = []): OnboardingDiagram => ({
  components: labels.map((label, i) => ({ id: `c${i}`, label, path: paths[i] ?? null })),
  connections: [
    { from: "c0", to: "c1" },
    { from: "c1", to: "c2" },
    { from: "c1", to: "missing" },
  ],
});

describe("buildMermaid", () => {
  it("maps nodes and edges 1:1 and drops dangling edges", () => {
    const src = buildMermaid(diagram(["a", "b", "c"], [null, "src/b.ts", null]));
    expect(src.split("\n")).toEqual([
      "flowchart LR",
      '  n0["a"]',
      '  n1["src/b.ts"]',
      '  n2["c"]',
      "  n0 --> n1",
      "  n1 --> n2",
      "  classDef code stroke:#4f8cff,stroke-width:2px",
      "  classDef external stroke:#34c759,stroke-width:2px,stroke-dasharray:5 3",
      "  class n1 code",
      "  class n0,n2 external",
    ]);
  });

  it("keeps a hostile label as one quoted label with no click directive", () => {
    const src = buildMermaid(diagram(['a" --> x; click c0 call x()', "b", "c"]));
    const lines = src.split("\n");
    expect(lines).toHaveLength(9);
    expect(lines.some((l) => l.trim().startsWith("click"))).toBe(false);
    expect(lines[1]).toBe('  n0["a#quot; --#gt; x; click c0 call x()"]');
    expect(buildMermaid(diagram(["<b>\nx", "b", "c"]))).toContain('n0["#lt;b#gt; x"]');
  });
});

describe("diagramText", () => {
  it("lists every component with its kind and every a → b connection", () => {
    expect(diagramText(diagram(["a", "b", "c"], [null, "src/b.ts", null]), kinds)).toEqual({
      components: "a (external service), src/b.ts (code), c (external service)",
      connections: "a → src/b.ts, src/b.ts → c",
    });
  });
});
