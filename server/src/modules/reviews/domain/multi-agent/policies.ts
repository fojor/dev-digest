import type { ReviewFinding } from '../types.js';
import type {
  AgentEstimateValue,
  AgentRunSample,
  FindingGroup,
  Issue,
  MultiAgentMemberRun,
  MultiAgentRunRecord,
  RunTotals,
  Verdict,
} from './types.js';

/**
 * Pure multi-agent policies: grouping, issue rows, conflicts, totals, estimates.
 * No I/O and no model call (NFR2): everything derives from saved findings.
 */

// ---- location helpers -------------------------------------------------------
// Copied (not imported) from modules/eval/domain/scoring.ts: a module never
// imports another module's folder. Keep the two in step when the rule changes.

/** Strip one leading `./`, `a/` or `b/`; the compare itself is exact and case-sensitive. */
export function normalizePath(path: string): string {
  if (path.startsWith('./')) return path.slice(2);
  if (path.startsWith('a/') || path.startsWith('b/')) return path.slice(2);
  return path;
}

interface Range {
  startLine: number;
  endLine: number;
}

function bounds(r: Range): [number, number] {
  return r.startLine <= r.endLine ? [r.startLine, r.endLine] : [r.endLine, r.startLine];
}

/** Number of lines two closed ranges share (reversed ranges are normalised); 0 = disjoint. */
export function overlapLength(a: Range, b: Range): number {
  const [a1, a2] = bounds(a);
  const [b1, b2] = bounds(b);
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1) + 1);
}

// ---- grouping ---------------------------------------------------------------

interface Candidate {
  finding: ReviewFinding;
  runId: string;
  runIdx: number;
  findingIdx: number;
  path: string;
  start: number;
}

interface Pair {
  a: Candidate;
  b: Candidate;
  overlap: number;
  distance: number;
}

/**
 * Groups findings of DIFFERENT done agent runs that share a file, a category and
 * at least one line. Pairs are taken by most shared lines, then nearest start
 * line, then agent/finding order (deterministic). A merge is skipped when the
 * merged group would hold two findings of one agent run, so a finding ends in at
 * most one group and an agent never groups with itself.
 */
export function groupFindings(members: MultiAgentMemberRun[]): FindingGroup[] {
  const candidates: Candidate[] = [];
  members.forEach((m, runIdx) => {
    if (m.status !== 'done') return;
    m.findings.forEach((finding, findingIdx) => {
      candidates.push({
        finding,
        runId: m.runId,
        runIdx,
        findingIdx,
        path: normalizePath(finding.file),
        start: Math.min(finding.startLine, finding.endLine),
      });
    });
  });

  const pairs: Pair[] = [];
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i]!;
      const b = candidates[j]!;
      if (a.runId === b.runId) continue;
      if (a.path !== b.path || a.finding.category !== b.finding.category) continue;
      const overlap = overlapLength(a.finding, b.finding);
      if (overlap === 0) continue;
      pairs.push({ a, b, overlap, distance: Math.abs(a.start - b.start) });
    }
  }
  pairs.sort(
    (x, y) =>
      y.overlap - x.overlap ||
      x.distance - y.distance ||
      x.a.runIdx - y.a.runIdx ||
      x.a.findingIdx - y.a.findingIdx ||
      x.b.runIdx - y.b.runIdx ||
      x.b.findingIdx - y.b.findingIdx,
  );

  // Greedy union: group id per finding, members per group.
  const groupOf = new Map<string, number>();
  const groups = new Map<number, Candidate[]>();
  let next = 0;
  for (const { a, b } of pairs) {
    const ga = groupOf.get(a.finding.id);
    const gb = groupOf.get(b.finding.id);
    if (ga !== undefined && ga === gb) continue;
    const left = ga !== undefined ? groups.get(ga)! : [a];
    const right = gb !== undefined ? groups.get(gb)! : [b];
    const runs = new Set(left.map((c) => c.runId));
    if (right.some((c) => runs.has(c.runId))) continue;
    const id = ga ?? gb ?? next++;
    const merged = [...left, ...right];
    if (ga !== undefined && ga !== id) groups.delete(ga);
    if (gb !== undefined && gb !== id) groups.delete(gb);
    groups.set(id, merged);
    for (const c of merged) groupOf.set(c.finding.id, id);
  }

  return [...groups.values()].map((cs) => {
    const sorted = [...cs].sort((x, y) => x.runIdx - y.runIdx || x.findingIdx - y.findingIdx);
    return { findingIds: sorted.map((c) => c.finding.id), runIds: sorted.map((c) => c.runId) };
  });
}

/** Ids of the findings grouped with `findingId` (excluding itself); [] when ungrouped. */
export function groupSiblings(groups: FindingGroup[], findingId: string): string[] {
  const group = groups.find((g) => g.findingIds.includes(findingId));
  return group ? group.findingIds.filter((id) => id !== findingId) : [];
}

// ---- issues, verdicts, conflicts ---------------------------------------------

const SEVERITY_RANK: Record<string, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };

function rank(severity: string): number {
  return SEVERITY_RANK[severity] ?? 0;
}

function statusVerdict(status: MultiAgentMemberRun['status']): Verdict {
  if (status === 'done') return 'did_not_flag';
  return status;
}

/** One row per group or ungrouped finding, with a verdict for every agent run. */
export function buildIssues(members: MultiAgentMemberRun[], groups: FindingGroup[]): Issue[] {
  const byId = new Map<string, { finding: ReviewFinding; runIdx: number; runId: string }>();
  members.forEach((m, runIdx) => {
    if (m.status !== 'done') return;
    for (const finding of m.findings) byId.set(finding.id, { finding, runIdx, runId: m.runId });
  });

  const grouped = new Set(groups.flatMap((g) => g.findingIds));
  const sets: string[][] = groups.map((g) => g.findingIds);
  for (const m of members) {
    if (m.status !== 'done') continue;
    for (const f of m.findings) if (!grouped.has(f.id)) sets.push([f.id]);
  }

  const issues: Issue[] = sets.map((ids) => {
    const entries = ids.map((id) => byId.get(id)!).filter(Boolean);
    const lead = [...entries].sort(
      (x, y) => rank(y.finding.severity) - rank(x.finding.severity) || x.runIdx - y.runIdx,
    )[0]!;
    const severityByRun = new Map(entries.map((e) => [e.runId, e.finding.severity]));
    const verdicts = members.map((m) => ({
      runId: m.runId,
      verdict: (severityByRun.get(m.runId) as Verdict | undefined) ?? statusVerdict(m.status),
    }));
    const done = verdicts.filter((v) => members.find((m) => m.runId === v.runId)?.status === 'done');
    const flagged = done.filter((v) => v.verdict !== 'did_not_flag');
    const severities = new Set(flagged.map((v) => v.verdict));
    const conflict = (flagged.length > 0 && flagged.length < done.length) || severities.size > 1;
    return {
      key: ids.join('+'),
      file: lead.finding.file,
      line: lead.finding.startLine,
      title: lead.finding.title,
      severity: lead.finding.severity,
      findingIds: ids,
      runIds: entries.map((e) => e.runId),
      conflict,
      verdicts,
    };
  });

  return issues.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.key.localeCompare(b.key));
}

/** Comparison needs at least two Done agent runs. */
export function isComparable(members: MultiAgentMemberRun[]): boolean {
  return members.filter((m) => m.status === 'done').length >= 2;
}

// ---- totals and estimates ----------------------------------------------------

/** Wall-clock time (null until completion is recorded) and summed known cost. */
export function runTotals(record: MultiAgentRunRecord, members: MultiAgentMemberRun[]): RunTotals {
  const costs = members.map((m) => m.costUsd).filter((c): c is number => c != null);
  return {
    totalDurationMs: record.completedAt ? Math.max(0, record.completedAt.getTime() - record.ranAt.getTime()) : null,
    totalCostUsd: costs.length > 0 ? costs.reduce((s, c) => s + c, 0) : null,
    costPartial: members.some((m) => m.costUsd == null),
  };
}

function mean(values: number[]): number | null {
  return values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null;
}

/** Means over samples (the repository already limits them to the last 10). */
export function estimateFromSamples(samples: AgentRunSample[]): AgentEstimateValue {
  const durations = samples.map((s) => s.durationMs);
  const costs = samples.map((s) => s.costUsd).filter((c): c is number => c != null);
  const avgDuration = mean(durations);
  return {
    avgDurationMs: avgDuration == null ? null : Math.round(avgDuration),
    avgCostUsd: mean(costs),
    sampleSize: samples.length,
  };
}
