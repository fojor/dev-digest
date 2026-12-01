import type { DownstreamImpact, PrBlastRadius } from "@devdigest/shared";
import { COLUMNS, MAX_GRAPH_NODES_PER_COLUMN, MAX_LABEL_CHARS, NODE_HEIGHT, PAD_X, PAD_Y, ROW_PITCH } from "./constants";

export type GraphNodeKind = "symbol" | "caller" | "endpoint" | "more";

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  column: "symbol" | "caller" | "endpoint";
  /** Left edge. */
  x: number;
  /** Vertical centre. */
  y: number;
  w: number;
  label: string;
  /** Full text for the tooltip. */
  title: string;
  /** Hidden-node count, only for `more`. */
  hidden?: number;
}

export interface GraphEdge {
  from: string;
  to: string;
  /** Caller → endpoint edges are drawn lighter. */
  weak: boolean;
}

export interface GraphLayout {
  width: number;
  height: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export function truncateLabel(text: string, max = MAX_LABEL_CHARS): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

interface Item {
  id: string;
  label: string;
}

function column(column: GraphNode["column"], items: Item[], moreLabel: (n: number) => string): GraphNode[] {
  const { x, w } = COLUMNS[column];
  const shown = items.slice(0, MAX_GRAPH_NODES_PER_COLUMN);
  const nodes: GraphNode[] = shown.map((it, i) => ({
    id: it.id,
    kind: column,
    column,
    x,
    y: PAD_Y + NODE_HEIGHT / 2 + i * ROW_PITCH,
    w,
    label: truncateLabel(it.label),
    title: it.label,
  }));
  const hidden = items.length - shown.length;
  if (hidden > 0) {
    nodes.push({
      id: `more:${column}`,
      kind: "more",
      column,
      x,
      y: PAD_Y + NODE_HEIGHT / 2 + shown.length * ROW_PITCH,
      w,
      label: moreLabel(hidden),
      title: moreLabel(hidden),
      hidden,
    });
  }
  return nodes;
}

/**
 * Three columns: changed symbols → callers → endpoints. Symbol → caller edges
 * come from `downstream`; caller → endpoint edges only from the caller file's
 * `facts_by_file` entry.
 */
export function layoutGraph(
  downstream: DownstreamImpact[],
  factsByFile: PrBlastRadius["facts_by_file"],
  moreLabel: (n: number) => string,
): GraphLayout {
  const symbolItems: Item[] = downstream.map((g) => ({ id: `s:${g.symbol}`, label: g.symbol }));
  const symbolNodes = column("symbol", symbolItems, moreLabel);
  const shownSymbols = new Set(symbolNodes.map((n) => n.id));

  const callerItems = new Map<string, Item & { file: string }>();
  for (const g of downstream) {
    if (!shownSymbols.has(`s:${g.symbol}`)) continue;
    for (const c of g.callers) {
      const id = `c:${c.name}|${c.file}`;
      if (!callerItems.has(id)) callerItems.set(id, { id, label: c.name, file: c.file });
    }
  }
  const callerNodes = column("caller", [...callerItems.values()], moreLabel);
  const shownCallers = new Set(callerNodes.map((n) => n.id));

  const endpointItems = new Map<string, Item>();
  for (const id of shownCallers) {
    const file = callerItems.get(id)?.file;
    for (const e of (file && factsByFile[file]?.endpoints) || []) {
      if (!endpointItems.has(`e:${e}`)) endpointItems.set(`e:${e}`, { id: `e:${e}`, label: e });
    }
  }
  const endpointNodes = column("endpoint", [...endpointItems.values()], moreLabel);
  const shownEndpoints = new Set(endpointNodes.map((n) => n.id));

  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const add = (from: string, to: string, weak: boolean) => {
    const key = `${from}>${to}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from, to, weak });
  };
  for (const g of downstream) {
    const from = `s:${g.symbol}`;
    if (!shownSymbols.has(from)) continue;
    for (const c of g.callers) {
      const to = `c:${c.name}|${c.file}`;
      if (shownCallers.has(to)) add(from, to, false);
    }
  }
  for (const id of shownCallers) {
    const file = callerItems.get(id)?.file;
    for (const e of (file && factsByFile[file]?.endpoints) || []) {
      if (shownEndpoints.has(`e:${e}`)) add(id, `e:${e}`, true);
    }
  }

  const rows = Math.max(symbolNodes.length, callerNodes.length, endpointNodes.length, 1);
  return {
    width: COLUMNS.endpoint.x + COLUMNS.endpoint.w + PAD_X,
    height: PAD_Y * 2 + NODE_HEIGHT + (rows - 1) * ROW_PITCH,
    nodes: [...symbolNodes, ...callerNodes, ...endpointNodes],
    edges,
  };
}

/** Cubic bezier between the right edge of `a` and the left edge of `b`. */
export function edgePath(a: GraphNode, b: GraphNode): string {
  const x1 = a.x + a.w + 4;
  const x2 = b.x - 4;
  const mid = (x1 + x2) / 2;
  return `M ${x1},${a.y} C ${mid},${a.y} ${mid},${b.y} ${x2},${b.y}`;
}
