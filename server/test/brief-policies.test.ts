import { describe, it, expect } from 'vitest';
import {
  blastAvailable,
  firstSentences,
  isAutoEligible,
  mergeContextDocs,
  sortAgents,
  validateAnswer,
} from '../src/modules/brief/domain/policies.js';
import type { BriefAnswerEntity, BriefRecord, BriefRisk } from '../src/modules/brief/domain/types.js';

const risk = (over: Partial<BriefRisk> = {}): BriefRisk => ({
  kind: 'k',
  title: 't',
  explanation: 'e',
  severity: 'low',
  fileRefs: ['src/a.ts'],
  ...over,
});
const ctx = (over: Partial<Parameters<typeof validateAnswer>[1]> = {}) => ({
  changed: new Set(['src/a.ts', 'src/bin.png']),
  blastFiles: new Set(['src/caller.ts']),
  ranges: new Map([['src/a.ts', [{ start: 40, end: 44 }]]]),
  ...over,
});
const answer = (over: Partial<BriefAnswerEntity> = {}): BriefAnswerEntity => ({
  summary: 'One.',
  risks: [],
  reviewFocus: [],
  ...over,
});

describe('validateAnswer', () => {
  it('AC13: removes unknown, absolute, ../ and URL paths; drops risks left without a path; counts', () => {
    const r = validateAnswer(
      answer({
        risks: [
          risk({ fileRefs: ['src/a.ts', 'src/ghost.ts'] }),
          risk({ fileRefs: ['/etc/passwd', '../x', 'https://x.io/a'] }),
          risk({ fileRefs: ['./src/caller.ts'] }),
        ],
      }),
      ctx(),
    );
    expect(r.risks.map((x) => x.fileRefs)).toEqual([['src/a.ts'], ['src/caller.ts']]);
    expect(r.removedItems).toBe(2); // one stripped path + one dropped risk
  });

  it('AC11: 7 risks → 5, high → medium → low, stable', () => {
    const sev = ['low', 'high', 'medium', 'high', 'low', 'medium', 'low'] as const;
    const r = validateAnswer(
      answer({ risks: sev.map((s, i) => risk({ severity: s, title: `r${i}` })) }),
      ctx(),
    );
    expect(r.risks.map((x) => x.title)).toEqual(['r1', 'r3', 'r2', 'r5', 'r0']);
  });

  it('AC36: snaps an out-of-range line to the nearest range start', () => {
    const r = validateAnswer(answer({ reviewFocus: [{ file: 'src/a.ts', line: 3, reason: 'x' }] }), ctx());
    expect(r.reviewFocus).toEqual([{ file: 'src/a.ts', line: 40, reason: 'x' }]);
    expect(r.removedItems).toBe(0);
  });

  it('AC36/E27: a changed file without ranges is removed and counted', () => {
    const r = validateAnswer(answer({ reviewFocus: [{ file: 'src/bin.png', line: 1, reason: 'x' }] }), ctx());
    expect(r.reviewFocus).toEqual([]);
    expect(r.removedItems).toBe(1);
  });

  it('AC36/E28: items snapped to the same line keep the first', () => {
    const r = validateAnswer(
      answer({
        reviewFocus: [
          { file: 'src/a.ts', line: 1, reason: 'first' },
          { file: 'src/a.ts', line: 2, reason: 'second' },
        ],
      }),
      ctx(),
    );
    expect(r.reviewFocus).toEqual([{ file: 'src/a.ts', line: 40, reason: 'first' }]);
  });

  it('AC36/E30: a blast-only file keeps its line', () => {
    const r = validateAnswer(answer({ reviewFocus: [{ file: 'src/caller.ts', line: 7, reason: 'x' }] }), ctx());
    expect(r.reviewFocus[0]?.line).toBe(7);
  });

  it('AC12: caps focus to 5, keeps order, cuts the reason to one sentence', () => {
    const focus = Array.from({ length: 7 }, (_, i) => ({
      file: 'src/a.ts',
      line: 40 + i,
      reason: 'src/foo.ts is changed. Also more.',
    }));
    const r = validateAnswer(answer({ reviewFocus: focus }), ctx());
    expect(r.reviewFocus).toHaveLength(5);
    expect(r.reviewFocus[0]?.reason).toBe('src/foo.ts is changed.');
    expect(r.reviewFocus.map((f) => f.line)).toEqual([40, 41, 42, 43, 44]);
  });

  it('AC4: cuts the summary to 3 sentences', () => {
    const r = validateAnswer(answer({ summary: 'A. B. C. D. E.' }), ctx());
    expect(r.summary).toBe('A. B. C.');
  });

  it('AC4: a 3-sentence summary over the cap keeps whole sentences, never ends mid-word', () => {
    const s1 = `${'Alpha '.repeat(40).trim()}.`; // ~239 chars
    const s2 = `${'Beta '.repeat(40).trim()}.`; // ~199 chars
    const s3 = `${'Gamma '.repeat(40).trim()}.`; // ~239 chars
    const r = validateAnswer(answer({ summary: `${s1} ${s2} ${s3}` }), ctx());
    expect(r.summary).toBe(`${s1} ${s2}`);
    expect(r.summary.length).toBeLessThanOrEqual(500);
  });

  it('AC4: when even the first sentence is over the cap it is cut at a word boundary with an ellipsis', () => {
    const r = validateAnswer(answer({ summary: `${'word '.repeat(150).trim()}.` }), ctx());
    expect(r.summary.endsWith('word…')).toBe(true);
    expect(r.summary.length).toBeLessThanOrEqual(500);
  });

  it('E8: everything removed leaves empty lists and the summary', () => {
    const r = validateAnswer(
      answer({ risks: [risk({ fileRefs: ['nope'] })], reviewFocus: [{ file: 'nope', line: 1, reason: 'x' }] }),
      ctx(),
    );
    expect(r).toMatchObject({ risks: [], reviewFocus: [], summary: 'One.', removedItems: 2 });
  });
});

describe('firstSentences', () => {
  it('does not split inside file names', () => {
    expect(firstSentences('see foo.ts now. next', 1)).toBe('see foo.ts now.');
  });
});

describe('isAutoEligible (AC20, AC33, NFR11)', () => {
  const rec = (sha: string, auto: string | null = null): BriefRecord => ({
    brief: {
      summary: '',
      risks: [],
      reviewFocus: [],
      provenance: {
        headSha: sha,
        trigger: 'user',
        generatedAt: '',
        provider: 'p',
        model: 'm',
        factsUsed: [],
        factsMissing: [],
        factsShortened: [],
        intentFromEarlierCommit: false,
        omittedFiles: 0,
        removedItems: 0,
      },
    },
    autoAttemptedSha: auto,
    lastFailure: null,
  });
  it('is true for a brief of an older head', () => expect(isAutoEligible(rec('a'), 'b', false, false, true)).toBe(true));
  it('is false for no brief', () => expect(isAutoEligible(null, 'b', false, false, true)).toBe(false));
  it('is false for the same head', () => expect(isAutoEligible(rec('b'), 'b', false, false, true)).toBe(false));
  it('is false after an attempt for this head', () =>
    expect(isAutoEligible(rec('a', 'b'), 'b', false, false, true)).toBe(false));
  it('is false when started or in flight', () => {
    expect(isAutoEligible(rec('a'), 'b', false, true, true)).toBe(false);
    expect(isAutoEligible(rec('a'), 'b', true, false, true)).toBe(false);
  });
  it('AC20/AC38: is false while no key is configured, even for an otherwise eligible record', () =>
    expect(isAutoEligible(rec('a'), 'b', false, false, false)).toBe(false));
});

describe('misc policies', () => {
  it('AC9: blastAvailable', () => {
    const base = { summary: '', degraded: true, reason: null, callerFiles: [], symbolFiles: [], changedSymbolCount: 0, callerCount: 0 };
    expect(blastAvailable(null)).toBe(false);
    expect(blastAvailable(base)).toBe(false);
    expect(blastAvailable({ ...base, callerCount: 1 })).toBe(true);
    expect(blastAvailable({ ...base, degraded: false })).toBe(true);
  });
  it('AC6: mergeContextDocs dedupes by path in agent order; agents sorted by name', () => {
    expect(
      mergeContextDocs([
        [{ path: 'a', text: '1' }, { path: 'b', text: '2' }],
        [{ path: 'b', text: 'x' }, { path: 'c', text: '3' }],
      ]).map((d) => d.path),
    ).toEqual(['a', 'b', 'c']);
    expect(sortAgents([{ id: '2', name: 'beta' }, { id: '1', name: 'Alpha' }]).map((a) => a.id)).toEqual(['1', '2']);
  });
});
