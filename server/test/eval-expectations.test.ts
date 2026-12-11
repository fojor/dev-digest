import { describe, it, expect } from 'vitest';
import {
  filesMissingFromDiff,
  findContradictions,
  MAX_EXPECTATIONS,
  structuralIssues,
} from '../src/modules/eval/domain/expectations.js';
import type { Expectation } from '../src/modules/eval/domain/types.js';

const exp = (kind: Expectation['kind'], s: number, e: number, file = 'a.ts'): Expectation => ({
  kind,
  file,
  startLine: s,
  endLine: e,
});

describe('findContradictions (AC-12)', () => {
  it('flags an overlapping must_find / must_not_flag pair on one file', () => {
    expect(findContradictions([exp('must_find', 1, 5), exp('must_not_flag', 5, 8)])).toEqual([
      { mustFindIndex: 0, mustNotFlagIndex: 1 },
    ]);
  });

  it('ignores other files, adjacent ranges and same-kind overlaps', () => {
    expect(findContradictions([exp('must_find', 1, 5), exp('must_not_flag', 1, 5, 'b.ts')])).toEqual([]);
    expect(findContradictions([exp('must_find', 1, 5), exp('must_not_flag', 6, 8)])).toEqual([]);
    expect(findContradictions([exp('must_find', 1, 5), exp('must_find', 1, 5)])).toEqual([]);
  });

  it('normalises path prefixes', () => {
    expect(findContradictions([exp('must_find', 1, 5), exp('must_not_flag', 1, 5, './a.ts')])).toHaveLength(1);
  });
});

describe('filesMissingFromDiff (AC-11)', () => {
  it('returns indexes of expectations whose file is not in the diff', () => {
    expect(filesMissingFromDiff([exp('must_find', 1, 2), exp('must_find', 1, 2, 'z.ts')], ['a.ts'])).toEqual([1]);
    expect(filesMissingFromDiff([exp('must_find', 1, 2, 'b/a.ts')], ['a.ts'])).toEqual([]);
  });
});

describe('structuralIssues', () => {
  it('accepts a valid list', () => {
    expect(structuralIssues([exp('must_find', 1, 2)])).toEqual([]);
  });

  it('rejects empty, > 20 and reversed ranges', () => {
    expect(structuralIssues([])).toEqual([{ code: 'empty' }]);
    const many = Array.from({ length: MAX_EXPECTATIONS + 1 }, () => exp('must_find', 1, 2));
    expect(structuralIssues(many)).toEqual([{ code: 'too_many', max: 20 }]);
    expect(structuralIssues([exp('must_find', 5, 2)])).toEqual([{ code: 'bad_range', index: 0 }]);
  });
});
