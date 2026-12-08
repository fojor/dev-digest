import { describe, it, expect } from 'vitest';
import { fitBriefInput, type BriefPromptInput } from '../src/modules/brief/domain/budget.js';

const base = (over: Partial<BriefPromptInput> = {}): BriefPromptInput => ({
  title: 'T',
  description: 'd'.repeat(100),
  intent: { summary: 'S', inScope: [], outOfScope: [], headSha: 'h', status: 'ok' },
  intentFromEarlierCommit: false,
  blast: { summary: 'B', callerFiles: [] },
  files: [],
  omitted: null,
  issue: null,
  docs: [],
  missing: [],
  ...over,
});

/** A character-count measure: every part of the input costs its length. */
function measureOf(counter?: { n: number }) {
  return (i: BriefPromptInput) => {
    if (counter) counter.n++;
    return (
      i.title.length +
      i.description.length +
      (i.intent?.summary.length ?? 0) +
      (i.blast?.summary.length ?? 0) +
      (i.blast?.callerFiles.join('').length ?? 0) +
      (i.issue?.body.length ?? 0) +
      i.docs.reduce((s, d) => s + d.text.length, 0) +
      i.files.reduce((s, f) => s + f.path.length + f.ranges.length * 5, 0) +
      (i.omitted ? 10 : 0)
    );
  };
}

describe('fitBriefInput (AC7)', () => {
  it('leaves an input under budget unchanged', () => {
    const input = base();
    const r = fitBriefInput(input, measureOf(), 10_000);
    expect(r.input).toBe(input);
    expect(r.shortened).toEqual([]);
    expect(r.fits).toBe(true);
  });

  it('E6: cuts the last doc first and never touches title, intent or blast summary', () => {
    const input = base({
      docs: [
        { path: 'a', text: 'x'.repeat(100) },
        { path: 'b', text: 'y'.repeat(100) },
      ],
    });
    const r = fitBriefInput(input, measureOf(), 300);
    expect(r.fits).toBe(true);
    expect(r.input.docs[0]?.text).toHaveLength(100);
    expect(r.input.docs[1]?.text.length).toBeLessThan(100);
    expect(r.input.title).toBe('T');
    expect(r.input.intent).toBe(input.intent);
    expect(r.input.blast?.summary).toBe('B');
    expect(r.shortened).toEqual(['project_context']);
  });

  it('AC7 (4)/E29: removes ranges smallest-change file first, keeps the file list', () => {
    const files = [
      { path: 'big.ts', additions: 100, deletions: 0, role: 'core', ranges: [{ start: 1, end: 2 }] },
      { path: 'small.ts', additions: 1, deletions: 0, role: 'core', ranges: [{ start: 1, end: 2 }] },
    ];
    const input = base({ description: '', files });
    const full = measureOf()(input);
    const r = fitBriefInput(input, measureOf(), full - 3);
    expect(r.fits).toBe(true);
    expect(r.input.files.map((f) => f.path)).toEqual(['big.ts', 'small.ts']);
    expect(r.input.files[1]?.ranges).toEqual([]);
    expect(r.input.files[0]?.ranges).toHaveLength(1);
    expect(r.shortened).toEqual(['changed_line_ranges']);
  });

  it('E5: 500 files → smallest dropped first, totals correct, O(log n) measurements', () => {
    const files = Array.from({ length: 500 }, (_, i) => ({
      path: `f${String(i).padStart(3, '0')}.ts`,
      additions: i + 1,
      deletions: 0,
      role: 'core',
      ranges: [],
    }));
    const counter = { n: 0 };
    const input = base({ description: '', files });
    const r = fitBriefInput(input, measureOf(counter), 500 * 3);
    expect(r.fits).toBe(true);
    expect(r.input.omitted).not.toBeNull();
    const omitted = r.input.omitted!;
    expect(r.input.files.length + omitted.count).toBe(500);
    // The omitted files are the smallest ones.
    expect(omitted.additions).toBe((omitted.count * (omitted.count + 1)) / 2);
    expect(counter.n).toBeLessThan(40);
    expect(r.shortened).toContain('changed_files');
  });

  it('keeps the description untouched while earlier steps suffice', () => {
    const input = base({ docs: [{ path: 'a', text: 'x'.repeat(200) }] });
    const r = fitBriefInput(input, measureOf(), 300);
    expect(r.input.description).toHaveLength(100);
    expect(r.shortened).not.toContain('pr_description');
  });

  it('reports fits: false when the never-shortened parts alone exceed the budget', () => {
    const r = fitBriefInput(base({ description: '' }), measureOf(), 2);
    expect(r.fits).toBe(false);
  });
});
