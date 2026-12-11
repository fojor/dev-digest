import type { EvalMetricName, EvalRun, EvalRunComparison, EvalRunConfig } from "@devdigest/shared";
import { formatDeltaPoints, formatEvalCost, formatMetric, NO_VALUE } from "@/lib/eval-format";

export type CompareCellKey = "recall" | "precision" | "citation" | "cost" | "invalid" | "passed";
/** better / worse already account for direction: lower cost and fewer invalid citations are better. */
export type CompareTone = "better" | "worse" | "flat" | "none";
export type CompareCell = { key: CompareCellKey; base: string; head: string; delta: string; tone: CompareTone };

const RATE_CELLS: { key: CompareCellKey; metric: EvalMetricName }[] = [
  { key: "recall", metric: "recall" },
  { key: "precision", metric: "precision" },
  { key: "citation", metric: "grounding_pass_rate" },
];

function toneOf(delta: number | null, higherIsBetter: boolean, epsilon = 0): CompareTone {
  if (delta == null || !Number.isFinite(delta)) return "none";
  if (Math.abs(delta) <= epsilon) return "flat";
  return delta > 0 === higherIsBetter ? "better" : "worse";
}

const signed = (n: number, text: string) => (n > 0 ? `+${text}` : n < 0 ? `-${text}` : text);

function costDelta(base: EvalRun, head: EvalRun): number | null {
  return base.cost_usd == null || head.cost_usd == null ? null : head.cost_usd - base.cost_usd;
}

/**
 * The compare cards, older → newer (AC-37, screen 04): recall, precision, citation accuracy and cost,
 * plus invalid citations and pass count. Rate deltas come from the server in 0..1; the rest are derived
 * from the two runs.
 */
export function compareCells(cmp: EvalRunComparison): CompareCell[] {
  const { base, head } = cmp;
  const rates = RATE_CELLS.map(({ key, metric }): CompareCell => {
    const points = toPoints(cmp.metric_deltas[metric]);
    return {
      key,
      base: formatMetric(base.metrics?.[metric]),
      head: formatMetric(head.metrics?.[metric]),
      delta: formatDeltaPoints(points),
      tone: toneOf(points == null ? null : Math.round(points), true),
    };
  });
  const cost = costDelta(base, head);
  const invalid = base.metrics && head.metrics ? head.metrics.invalid_citations - base.metrics.invalid_citations : null;
  const passed = base.metrics && head.metrics ? head.metrics.cases_passed - base.metrics.cases_passed : null;
  const passText = (r: EvalRun) => (r.metrics ? `${r.metrics.cases_passed}/${r.metrics.cases_total}` : NO_VALUE);
  return [
    ...rates,
    {
      key: "cost",
      base: formatEvalCost(base.cost_usd, base.cost_partial),
      head: formatEvalCost(head.cost_usd, head.cost_partial),
      delta: cost == null ? NO_VALUE : signed(cost, formatEvalCost(Math.abs(cost), false)),
      tone: toneOf(cost, false, 0.0005),
    },
    {
      key: "invalid",
      base: base.metrics ? String(base.metrics.invalid_citations) : NO_VALUE,
      head: head.metrics ? String(head.metrics.invalid_citations) : NO_VALUE,
      delta: invalid == null ? NO_VALUE : signed(invalid, String(Math.abs(invalid))),
      tone: toneOf(invalid, false),
    },
    {
      key: "passed",
      base: passText(base),
      head: passText(head),
      delta: passed == null ? NO_VALUE : signed(passed, String(Math.abs(passed))),
      tone: toneOf(passed, true),
    },
  ];
}

export type DiffLine = { kind: "same" | "add" | "del"; text: string };

/** Line diff of two texts (longest common subsequence); `del` lines come from `a`, `add` from `b`. */
export function lineDiff(a: string, b: string): DiffLine[] {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = x.length;
  const m = y.length;
  // lcs[i][j] = length of the LCS of x[i..] and y[j..]
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = x[i] === y[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push({ kind: "same", text: x[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ kind: "del", text: x[i++]! });
    } else {
      out.push({ kind: "add", text: y[j++]! });
    }
  }
  while (i < n) out.push({ kind: "del", text: x[i++]! });
  while (j < m) out.push({ kind: "add", text: y[j++]! });
  return out;
}

export function hasChanges(lines: readonly DiffLine[]): boolean {
  return lines.some((l) => l.kind !== "same");
}

export type ConfigParts = {
  provider: string;
  model: string;
  strategy: string;
  /** The system prompt of an agent run, the skill body of a skill run. */
  text: string;
  textKind: "prompt" | "skill";
};

export function configParts(config: EvalRunConfig): ConfigParts {
  if (config.kind === "agent") {
    return {
      provider: config.provider,
      model: config.model,
      strategy: config.strategy,
      text: config.system_prompt,
      textKind: "prompt",
    };
  }
  const host = config.host_agent;
  return {
    provider: host.provider,
    model: host.model,
    strategy: host.strategy,
    text: config.skill_body,
    textKind: "skill",
  };
}

export type ConfigField = "model" | "provider" | "strategy";
export type ConfigChange = { field: ConfigField; from: string; to: string };

/** Model / provider / strategy values that differ between two configs. */
export function configChanges(from: EvalRunConfig, to: EvalRunConfig): ConfigChange[] {
  const a = configParts(from);
  const b = configParts(to);
  return (["model", "provider", "strategy"] as const)
    .filter((field) => a[field] !== b[field])
    .map((field) => ({ field, from: a[field], to: b[field] }));
}

/** A 0..1 delta as percentage points, null stays null. */
export function toPoints(delta: number | null | undefined): number | null {
  return delta == null ? null : delta * 100;
}

/** Case status changes only (same status on both sides is not a change). */
export function changedCases<T extends { base_status: string | null; head_status: string | null }>(
  changes: readonly T[] | null,
): T[] {
  return (changes ?? []).filter((c) => c.base_status !== c.head_status);
}
