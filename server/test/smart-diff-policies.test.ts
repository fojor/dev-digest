import { describe, it, expect } from 'vitest';
import { buildSmartDiff, latestFindingsPerAgent } from '../src/modules/reviews/domain/smart-diff/policies.js';
import type { Review, ReviewFinding } from '../src/modules/reviews/domain/types.js';

const f = (file: string, startLine: number, over: Partial<ReviewFinding> = {}): ReviewFinding =>
  ({ id: `${file}:${startLine}`, file, startLine, dismissedAt: null, ...over }) as ReviewFinding;
const file = (path: string, additions = 1, deletions = 0) => ({ path, additions, deletions });

describe('buildSmartDiff', () => {
  it('orders groups by display order regardless of input and omits empty roles', () => {
    const v = buildSmartDiff([file('pnpm-lock.yaml'), file('README.md'), file('src/a.ts')], []);
    expect(v.groups.map((g) => g.role)).toEqual(['core', 'docs', 'boilerplate']);
  });

  it('keeps input order inside a group', () => {
    const v = buildSmartDiff([file('src/b.ts'), file('src/a.ts')], []);
    expect(v.groups[0]!.files.map((x) => x.path)).toEqual(['src/b.ts', 'src/a.ts']);
  });

  it('finding lines are unique, ascending, exclude dismissed and other files', () => {
    const v = buildSmartDiff(
      [file('src/a.ts')],
      [
        f('src/a.ts', 9),
        f('src/a.ts', 3),
        f('src/a.ts', 9),
        f('src/a.ts', 5, { dismissedAt: new Date() }),
        f('src/other.ts', 1),
      ],
    );
    expect(v.groups[0]!.files[0]!.findingLines).toEqual([3, 9]);
  });

  it('sums total lines and keeps the minimal split suggestion', () => {
    const v = buildSmartDiff([file('a.ts', 2, 3), file('b.ts', 4, 1)], []);
    expect(v.split).toEqual({ tooBig: false, totalLines: 10, proposedSplits: [] });
  });
});

describe('latestFindingsPerAgent', () => {
  const row = (id: string, agentId: string | null, lines: number[]) => ({
    review: { id, agentId } as Review,
    findings: lines.map((l) => f('a.ts', l, { reviewId: id })),
  });

  it('keeps only the newest review per agent (rows are newest-first)', () => {
    const out = latestFindingsPerAgent([row('r2', 'a1', [2]), row('r1', 'a1', [1])]);
    expect(out.map((x) => x.startLine)).toEqual([2]);
  });

  it('keeps one review per distinct agent', () => {
    const out = latestFindingsPerAgent([row('r3', 'a1', [3]), row('r2', 'a2', [2]), row('r1', 'a1', [1])]);
    expect(out.map((x) => x.startLine)).toEqual([3, 2]);
  });

  it('treats a null agent as one key', () => {
    const out = latestFindingsPerAgent([row('r2', null, [2]), row('r1', null, [1])]);
    expect(out.map((x) => x.startLine)).toEqual([2]);
  });
});
