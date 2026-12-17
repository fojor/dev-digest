import { describe, expect, it } from 'vitest';
import {
  buildIssues,
  estimateFromSamples,
  groupFindings,
  groupSiblings,
  isComparable,
  normalizePath,
  runTotals,
} from '../src/modules/reviews/domain/multi-agent/policies.js';
import type { MultiAgentMemberRun, MultiAgentRunRecord } from '../src/modules/reviews/domain/multi-agent/types.js';
import type { ReviewFinding } from '../src/modules/reviews/domain/types.js';

let seq = 0;
function finding(over: Partial<ReviewFinding> = {}): ReviewFinding {
  seq += 1;
  return {
    id: `f${seq}`,
    reviewId: 'r',
    file: 'a.ts',
    startLine: 10,
    endLine: 12,
    severity: 'WARNING',
    category: 'bug',
    title: 'T',
    rationale: 'R',
    suggestion: null,
    confidence: 0.9,
    kind: 'finding',
    trifectaComponents: null,
    acceptedAt: null,
    dismissedAt: null,
    scope: null,
    ...over,
  };
}

function member(runId: string, findings: ReviewFinding[], over: Partial<MultiAgentMemberRun> = {}): MultiAgentMemberRun {
  return {
    runId,
    agentId: runId,
    agentName: runId,
    agentDeleted: false,
    status: 'done',
    error: null,
    durationMs: 1000,
    costUsd: 0.01,
    findingsCount: findings.length,
    score: 80,
    review: null,
    findings,
    ...over,
  };
}

describe('groupFindings', () => {
  it('AC20: same file, overlapping lines and category form one group', () => {
    const a = finding({ startLine: 10, endLine: 12 });
    const b = finding({ startLine: 11, endLine: 15 });
    const groups = groupFindings([member('A', [a]), member('B', [b])]);
    expect(groups).toEqual([{ findingIds: [a.id, b.id], runIds: ['A', 'B'] }]);
  });

  it('a different category is not grouped', () => {
    const groups = groupFindings([
      member('A', [finding({ category: 'bug' })]),
      member('B', [finding({ category: 'security' })]),
    ]);
    expect(groups).toEqual([]);
  });

  it('matches ./a.ts with a.ts', () => {
    expect(normalizePath('./a.ts')).toBe('a.ts');
    const groups = groupFindings([member('A', [finding({ file: './a.ts' })]), member('B', [finding({ file: 'a.ts' })])]);
    expect(groups).toHaveLength(1);
  });

  it('E12: two findings of one agent are never grouped', () => {
    expect(groupFindings([member('A', [finding(), finding()])])).toEqual([]);
  });

  it('AC32: pairs with the larger overlap', () => {
    const a = finding({ startLine: 10, endLine: 20 });
    const near = finding({ startLine: 10, endLine: 11 });
    const far = finding({ startLine: 12, endLine: 20 });
    const groups = groupFindings([member('A', [a]), member('B', [near, far])]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.findingIds).toEqual([a.id, far.id]);
  });

  it('AC32: equal overlap goes to the nearer start line', () => {
    const a = finding({ startLine: 10, endLine: 14 });
    const far = finding({ startLine: 14, endLine: 14 });
    const near = finding({ startLine: 10, endLine: 10 });
    // overlaps are 1 and 1; near starts at 10 like a
    const groups = groupFindings([member('A', [a]), member('B', [far, near])]);
    expect(groups[0]!.findingIds).toEqual([a.id, near.id]);
  });

  it('three agents on one spot form one group', () => {
    const f = [finding(), finding(), finding()];
    const groups = groupFindings([member('A', [f[0]!]), member('B', [f[1]!]), member('C', [f[2]!])]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.runIds).toEqual(['A', 'B', 'C']);
  });

  it('ignores findings of runs that are not done', () => {
    const groups = groupFindings([member('A', [finding()]), member('B', [finding()], { status: 'failed' })]);
    expect(groups).toEqual([]);
  });

  it('groupSiblings returns the other ids of the group', () => {
    const groups = [{ findingIds: ['x', 'y', 'z'], runIds: ['A', 'B', 'C'] }];
    expect(groupSiblings(groups, 'y')).toEqual(['x', 'z']);
    expect(groupSiblings(groups, 'q')).toEqual([]);
  });
});

describe('buildIssues', () => {
  it('AC24: verdicts per agent run, did_not_flag for a silent done agent', () => {
    const a = finding({ severity: 'CRITICAL' });
    const b = finding({ severity: 'WARNING' });
    const members = [member('A', [a]), member('B', [b]), member('C', [])];
    const issues = buildIssues(members, groupFindings(members));
    expect(issues).toHaveLength(1);
    expect(issues[0]!.severity).toBe('CRITICAL');
    expect(issues[0]!.verdicts).toEqual([
      { runId: 'A', verdict: 'CRITICAL' },
      { runId: 'B', verdict: 'WARNING' },
      { runId: 'C', verdict: 'did_not_flag' },
    ]);
  });

  it('E11: an agent with no findings is did_not_flag everywhere', () => {
    const members = [member('A', [finding(), finding({ file: 'b.ts' })]), member('B', [])];
    const issues = buildIssues(members, []);
    expect(issues).toHaveLength(2);
    for (const i of issues) expect(i.verdicts[1]).toEqual({ runId: 'B', verdict: 'did_not_flag' });
  });

  it('shows failed / cancelled / running statuses as verdicts', () => {
    const members = [
      member('A', [finding()]),
      member('B', [], { status: 'failed' }),
      member('C', [], { status: 'cancelled' }),
      member('D', [], { status: 'running' }),
    ];
    const [issue] = buildIssues(members, []);
    expect(issue!.verdicts.map((v) => v.verdict)).toEqual(['WARNING', 'failed', 'cancelled', 'running']);
  });

  it('AC25: conflict cases', () => {
    const same = [member('A', [finding()]), member('B', [finding()])];
    expect(buildIssues(same, groupFindings(same))[0]!.conflict).toBe(false);

    const oneMissing = [member('A', [finding()]), member('B', [])];
    expect(buildIssues(oneMissing, [])[0]!.conflict).toBe(true);

    const differing = [member('A', [finding({ severity: 'CRITICAL' })]), member('B', [finding({ severity: 'SUGGESTION' })])];
    expect(buildIssues(differing, groupFindings(differing))[0]!.conflict).toBe(true);
  });

  it('sorts by file then line', () => {
    const members = [member('A', [finding({ file: 'b.ts', startLine: 1, endLine: 1 }), finding({ file: 'a.ts', startLine: 9, endLine: 9 })])];
    expect(buildIssues(members, []).map((i) => i.file)).toEqual(['a.ts', 'b.ts']);
  });
});

describe('isComparable', () => {
  it('needs two done runs (AC26)', () => {
    expect(isComparable([])).toBe(false);
    expect(isComparable([member('A', [])])).toBe(false);
    expect(isComparable([member('A', []), member('B', [], { status: 'failed' })])).toBe(false);
    expect(isComparable([member('A', []), member('B', [])])).toBe(true);
  });
});

describe('runTotals', () => {
  const record: MultiAgentRunRecord = {
    id: 'm',
    workspaceId: 'w',
    prId: 'p',
    prNumber: 1,
    prTitle: 't',
    ranAt: new Date('2026-01-01T00:00:00Z'),
    completedAt: new Date('2026-01-01T00:00:10Z'),
  };

  it('AC30: wall-clock and summed cost', () => {
    const t = runTotals(record, [member('A', [], { costUsd: 0.1 }), member('B', [], { costUsd: 0.2 })]);
    expect(t.totalDurationMs).toBe(10000);
    expect(t.totalCostUsd).toBeCloseTo(0.3);
    expect(t.costPartial).toBe(false);
  });

  it('E20: a null cost makes the total partial; no completion → null time', () => {
    const t = runTotals({ ...record, completedAt: null }, [member('A', [], { costUsd: 0.1 }), member('B', [], { costUsd: null })]);
    expect(t.totalDurationMs).toBeNull();
    expect(t.totalCostUsd).toBeCloseTo(0.1);
    expect(t.costPartial).toBe(true);
    expect(runTotals(record, [member('A', [], { costUsd: null })]).totalCostUsd).toBeNull();
  });
});

describe('estimateFromSamples', () => {
  it('AC9: means; AC10: nulls when nothing is known', () => {
    expect(
      estimateFromSamples([
        { agentId: 'a', durationMs: 1000, costUsd: 0.1 },
        { agentId: 'a', durationMs: 3000, costUsd: null },
      ]),
    ).toEqual({ avgDurationMs: 2000, avgCostUsd: 0.1, sampleSize: 2 });
    expect(estimateFromSamples([{ agentId: 'a', durationMs: 1000, costUsd: null }]).avgCostUsd).toBeNull();
    expect(estimateFromSamples([])).toEqual({ avgDurationMs: null, avgCostUsd: null, sampleSize: 0 });
  });
});
