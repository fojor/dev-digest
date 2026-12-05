import { describe, it, expect } from 'vitest';
import { parseNewSideRanges, snapLine } from '../src/modules/brief/domain/ranges.js';

describe('parseNewSideRanges (AC6, AC36)', () => {
  it('reads the new-side numbers and ignores trailing header text', () => {
    expect(parseNewSideRanges('@@ -10,4 +12,6 @@ function foo()\n+a\n-b')).toEqual([{ start: 12, end: 17 }]);
  });
  it('defaults the length to 1', () => {
    expect(parseNewSideRanges('@@ -5 +5 @@')).toEqual([{ start: 5, end: 5 }]);
  });
  it('skips deletion-only hunks', () => {
    expect(parseNewSideRanges('@@ -7,3 +7,0 @@')).toEqual([]);
  });
  it('returns [] for null or empty patches', () => {
    expect(parseNewSideRanges(null)).toEqual([]);
    expect(parseNewSideRanges('')).toEqual([]);
  });
  it('reads every hunk', () => {
    expect(parseNewSideRanges('@@ -1,2 +1,2 @@\n x\n@@ -9,1 +40,3 @@\n y')).toEqual([
      { start: 1, end: 2 },
      { start: 40, end: 42 },
    ]);
  });
});

describe('snapLine (AC36)', () => {
  const ranges = [
    { start: 10, end: 12 },
    { start: 20, end: 22 },
  ];
  it('keeps a line inside a range', () => expect(snapLine(11, ranges)).toBe(11));
  it('moves a line before the first range to its start', () => expect(snapLine(3, ranges)).toBe(10));
  it('moves to the nearest range start', () => expect(snapLine(30, ranges)).toBe(20));
  it('picks the earlier range on a tie', () => expect(snapLine(16, ranges)).toBe(10));
  it('returns null without ranges', () => expect(snapLine(3, [])).toBeNull());
});
