import { describe, expect, it } from "vitest";
import type { DownstreamImpact } from "@devdigest/shared";
import { COLUMNS, MAX_GRAPH_NODES_PER_COLUMN } from "./constants";
import { edgePath, layoutGraph, truncateLabel } from "./helpers";

const more = (n: number) => `+${n} more`;
const group = (symbol: string, callers: [string, string][]): DownstreamImpact => ({
  symbol,
  callers: callers.map(([name, file], i) => ({ name, file, line: i + 1 })),
  endpoints_affected: [],
  crons_affected: [],
});

describe("layoutGraph", () => {
  const down = [group("rateLimit", [["publicRouter", "a.ts"], ["webhookHandler", "b.ts"]]), group("bucketKey", [["healthCheck", "c.ts"]])];
  const facts = {
    "a.ts": { endpoints: ["GET /items"], crons: [] },
    "b.ts": { endpoints: ["POST /hooks", "GET /items"], crons: [] },
  };

  it("assigns columns and builds edges only from real data", () => {
    const l = layoutGraph(down, facts, more);
    const col = (c: string) => l.nodes.filter((n) => n.column === c).map((n) => n.title);
    expect(col("symbol")).toEqual(["rateLimit", "bucketKey"]);
    expect(col("caller")).toEqual(["publicRouter", "webhookHandler", "healthCheck"]);
    expect(col("endpoint")).toEqual(["GET /items", "POST /hooks"]);
    expect(l.nodes.find((n) => n.title === "rateLimit")!.x).toBe(COLUMNS.symbol.x);

    const strong = l.edges.filter((e) => !e.weak).map((e) => `${e.from}>${e.to}`);
    expect(strong).toEqual(["s:rateLimit>c:publicRouter|a.ts", "s:rateLimit>c:webhookHandler|b.ts", "s:bucketKey>c:healthCheck|c.ts"]);
    const weak = l.edges.filter((e) => e.weak).map((e) => `${e.from}>${e.to}`);
    expect(weak).toEqual([
      "c:publicRouter|a.ts>e:GET /items",
      "c:webhookHandler|b.ts>e:POST /hooks",
      "c:webhookHandler|b.ts>e:GET /items",
    ]);
    // healthCheck's file has no facts: no edge out of it.
    expect(weak.some((e) => e.startsWith("c:healthCheck"))).toBe(false);
  });

  it("caps a column and adds a more node with the hidden count", () => {
    const many = [group("f", Array.from({ length: 15 }, (_, i) => [`fn${i}`, `f${i}.ts`] as [string, string]))];
    const l = layoutGraph(many, {}, more);
    const callers = l.nodes.filter((n) => n.column === "caller");
    expect(callers).toHaveLength(MAX_GRAPH_NODES_PER_COLUMN + 1);
    expect(callers.at(-1)).toMatchObject({ kind: "more", hidden: 3, label: "+3 more" });
  });

  it("dedupes callers by name+file", () => {
    const l = layoutGraph([group("a", [["x", "f.ts"]]), group("b", [["x", "f.ts"]])], {}, more);
    expect(l.nodes.filter((n) => n.column === "caller")).toHaveLength(1);
    expect(l.edges).toHaveLength(2);
  });
});

describe("truncateLabel / edgePath", () => {
  it("truncates to 16 chars with an ellipsis", () => {
    expect(truncateLabel("short")).toBe("short");
    expect(truncateLabel("a".repeat(16))).toBe("a".repeat(16));
    expect(truncateLabel("a".repeat(20))).toBe(`${"a".repeat(15)}…`);
  });
  it("draws a bezier from the right edge to the left edge", () => {
    const a = { x: 70, w: 100, y: 27 } as never;
    const b = { x: 290, y: 67 } as never;
    expect(edgePath(a, b)).toBe("M 174,27 C 230,27 230,67 286,67");
  });
});
