import { describe, it, expect } from 'vitest';
import { validateGlob } from '../src/modules/project-context/domain/glob.js';
import {
  validateRoots,
  matchesRoots,
  docType,
  checkWriteTarget,
  isSafeDocPath,
  mergeRunAttachments,
  attachmentState,
  isProbablyText,
  normalizeAttachmentPaths,
  DEFAULT_ROOTS,
} from '../src/modules/project-context/domain/policies.js';

describe('matchesRoots (AC10)', () => {
  it.each([
    ['README.md', true],
    ['docs/a.md', true],
    ['.devdigest/specs/x.md', true],
    ['.git/x.md', false],
    ['node_modules/p/README.md', false],
    ['docs/a.txt', false],
  ])('default roots: %s -> %s', (p, ok) => {
    expect(matchesRoots(p, DEFAULT_ROOTS)).toBe(ok);
  });

  it('supports ?, [..], {a,b} and * not crossing /', () => {
    expect(matchesRoots('docs/a.md', ['docs/*.md'])).toBe(true);
    expect(matchesRoots('docs/x/a.md', ['docs/*.md'])).toBe(false);
    expect(matchesRoots('docs/x/a.md', ['docs/**/*.md'])).toBe(true);
    expect(matchesRoots('docs/a.md', ['docs/**/*.md'])).toBe(true);
    expect(matchesRoots('specs/a.md', ['{docs,specs}/?.md'])).toBe(true);
    expect(matchesRoots('specs/ab.md', ['{docs,specs}/?.md'])).toBe(false);
    expect(matchesRoots('d/b.md', ['d/[ab].md'])).toBe(true);
    expect(matchesRoots('d/c.md', ['d/[!ab].md'])).toBe(true);
  });
});

describe('validateRoots (AC11)', () => {
  it('rejects an empty list', () => {
    expect(validateRoots([])).toMatchObject({ reason: 'empty_list' });
  });
  it.each([
    ['', 'empty'],
    ['/abs/*.md', 'absolute'],
    ['../*.md', 'parent_segment'],
    ['docs/[a.md', 'unbalanced'],
    ['{a,b', 'unbalanced'],
    ['a\0b', 'invalid_char'],
  ])('pattern %j -> %s with index', (p, reason) => {
    expect(validateRoots(['ok/*.md', p])).toEqual({ index: 1, pattern: p, reason });
    expect(validateGlob(p)).toBe(reason);
  });
  it('accepts valid lists', () => {
    expect(validateRoots(['**/*.md', 'docs/**'])).toBeNull();
  });
});

describe('docType (AC5)', () => {
  it.each([
    ['specs/a.md', 'specs'],
    ['docs/specs/x/y.md', 'specs'],
    ['src/README.md', 'other'],
    ['a/insights/b.md', 'insights'],
    ['docs/a.md', 'docs'],
  ])('%s -> %s', (p, t) => {
    expect(docType(p)).toBe(t);
  });
});

describe('write targets (AC15, UT3)', () => {
  it.each([
    ['x.txt', ['**/*.md'], 'not_md'],
    ['../a.md', ['**/*.md'], 'unsafe_path'],
    ['node_modules/a.md', ['**/*.md'], 'excluded_dir'],
    ['src/a.md', ['docs/**/*.md'], 'outside_roots'],
    ['docs/a.md', ['docs/**/*.md'], null],
  ])('%s with %j -> %s', (p, roots, res) => {
    expect(checkWriteTarget(p, roots)).toBe(res);
  });
});

describe('isSafeDocPath (NFR5, UT2)', () => {
  it.each(['/etc/x.md', 'a/../../x.md', 'a\\b.md', 'a.txt', 'a:b.md'])('rejects %s', (p) => {
    expect(isSafeDocPath(p)).toBe(false);
  });
  it('accepts a plain path', () => {
    expect(isSafeDocPath('docs/a.md')).toBe(true);
  });
});

describe('attachments', () => {
  it('merges own first, then skills in order, each path once (AC29, E6)', () => {
    const out = mergeRunAttachments(
      ['b.md', 'a.md'],
      [
        { skillId: 's1', skillName: 'S1', paths: ['a.md', 'c.md'] },
        { skillId: 's2', skillName: 'S2', paths: ['c.md', 'd.md'] },
      ],
    );
    expect(out).toEqual([
      { path: 'b.md', origin: 'agent', skillName: null },
      { path: 'a.md', origin: 'agent', skillName: null },
      { path: 'c.md', origin: 'skill', skillName: 'S1' },
      { path: 'd.md', origin: 'skill', skillName: 'S2' },
    ]);
  });

  it('attachmentState covers ok / outside_roots / missing (E8)', () => {
    const listed = new Set(['docs/a.md']);
    expect(attachmentState('docs/a.md', ['docs/**'], listed)).toBe('ok');
    expect(attachmentState('src/a.md', ['docs/**'], listed)).toBe('outside_roots');
    expect(attachmentState('docs/b.md', ['docs/**'], listed)).toBe('missing');
    expect(attachmentState('docs/b.md', ['docs/**'], null)).toBe('ok');
  });

  it('normalizes: trims, dedupes, drops unsafe', () => {
    expect(normalizeAttachmentPaths([' a.md', 'a.md', '../b.md', 'c.txt', 'd.md'])).toEqual(['a.md', 'd.md']);
  });
});

describe('isProbablyText (E13)', () => {
  it('flags NUL and replacement characters', () => {
    expect(isProbablyText('hello')).toBe(true);
    expect(isProbablyText('a\0b')).toBe(false);
    expect(isProbablyText('a�b')).toBe(false);
  });
});
