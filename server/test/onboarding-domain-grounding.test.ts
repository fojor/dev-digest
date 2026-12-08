import { describe, it, expect } from 'vitest';
import { groundSections } from '../src/modules/onboarding/domain/grounding.js';
import { normalizeDraft } from '../src/modules/onboarding/domain/normalize.js';
import { buildRepoTree, normalizeRepoPath, resolvePath } from '../src/modules/onboarding/domain/paths.js';

const files = ['README.md', 'package.json', 'src/index.ts', 'src/api/a.ts', 'src/api/b.ts', 'src/db/c.ts', 'src/util/d.ts', 'src/util/e.ts'];
const tree = buildRepoTree(files);
const sources = new Map([['README.md', 'Run:\n  npm   run dev\nthen npm test']]);

const ground = (raw: unknown) => groundSections(normalizeDraft(raw), { tree, sources });
const items = (...paths: string[]) => paths.map((path) => ({ path, reason: 'because' }));

describe('paths', () => {
  it('UT4: rejects crafted paths', () => {
    for (const bad of ['../etc/passwd', '/abs', 'https://x', 'a/../b', 'a\\b']) {
      expect(normalizeRepoPath(bad)).toBeNull();
    }
    expect(normalizeRepoPath('./src/')).toBe('src');
  });

  it('resolves files, folders and patterns', () => {
    expect(resolvePath(tree, 'src/index.ts')).toBe('file');
    expect(resolvePath(tree, 'src/api')).toBe('dir');
    expect(resolvePath(tree, 'src/api/*')).toBe('pattern');
    expect(resolvePath(tree, 'src/**/*.ts')).toBe('pattern');
    expect(resolvePath(tree, 'src/none/*')).toBeNull();
  });
});

describe('groundSections', () => {
  it('AC17: unknown files are removed, folders kept as dir', () => {
    const r = ground({
      architecture: { paragraphs: ['x'] },
      critical_paths: items('src/index.ts', 'src/ghost.ts', 'src/api', '../etc/passwd', '/abs', 'https://x'),
      run_locally: [],
      reading_path: items('src/index.ts'),
    });
    expect(r.sections.criticalPaths).toEqual({ status: 'ok', items: [] }); // 2 left < min 3
    expect(r.removed.paths).toBeGreaterThanOrEqual(4);
  });

  it('keeps grounded items, folders as dir, dedupes, and cuts to the max', () => {
    const r = ground({
      architecture: { paragraphs: ['x'] },
      critical_paths: items('src/index.ts', 'src/api', 'src/db/c.ts', 'src/index.ts'),
      run_locally: [],
      reading_path: [],
    });
    expect(r.sections.criticalPaths).toMatchObject({
      status: 'ok',
      items: [{ path: 'src/index.ts', kind: 'file' }, { path: 'src/api', kind: 'dir' }, { path: 'src/db/c.ts', kind: 'file' }],
    });
    const nine = ground({
      architecture: { paragraphs: ['x'] },
      critical_paths: items(...files.concat(['src/api', 'src/util'])),
      run_locally: [],
      reading_path: items(...files),
    });
    expect(nine.sections.criticalPaths.status === 'ok' && nine.sections.criticalPaths.items).toHaveLength(8);
  });

  it('AC17: path code spans stay code only when they resolve', () => {
    const r = ground({
      architecture: { paragraphs: ['Entry `src/index.ts`, ghost `src/nope.ts`, glob `src/api/*`, cmd `npm run dev`, name `db`.'] },
      critical_paths: [],
      run_locally: [],
      reading_path: [],
    });
    const a = r.sections.architecture;
    expect(a.status === 'ok' && a.paragraphs[0]).toBe(
      'Entry `src/index.ts`, ghost src/nope.ts, glob `src/api/*`, cmd `npm run dev`, name `db`.',
    );
    expect(r.removed.paths).toBe(1);
  });

  it('E15: an injected fake path in a diagram label is dropped', () => {
    const r = ground({
      architecture: {
        paragraphs: ['x'],
        diagram: {
          components: [{ label: 'src/api' }, { label: 'src/fake/inject.ts' }, { label: 'Service', path: 'src/db/c.ts' }, { label: 'Bad', path: 'src/ghost.ts' }],
          connections: [{ from: 0, to: 2 }, { from: 2, to: 3 }, { from: 1, to: 0 }],
        },
      },
      critical_paths: [],
      run_locally: [],
      reading_path: [],
    });
    const a = r.sections.architecture;
    expect(a.status === 'ok' && a.diagram).toEqual({
      components: [
        { id: 'c0', label: 'api', path: 'src/api' },
        { id: 'c1', label: 'Service', path: 'src/db/c.ts' },
        { id: 'c2', label: 'Bad', path: null },
      ],
      connections: [{ from: 'c0', to: 'c1' }, { from: 'c1', to: 'c2' }],
    });
  });

  it('AC18: a command absent from its source, or whose source was not read, is removed', () => {
    const r = ground({
      architecture: { paragraphs: ['x'] },
      critical_paths: [],
      run_locally: [
        { command: 'npm run dev', source: 'README.md' },
        { command: 'rm -rf /', source: 'README.md' },
        { command: 'npm test', source: 'package.json' },
      ],
      reading_path: [],
    });
    expect(r.sections.runLocally).toEqual({ status: 'ok', items: [{ command: 'npm run dev', source: 'README.md' }] });
    expect(r.removed.commands).toBe(2);
  });

  it('AC19: everything removed gives empty lists, not failure', () => {
    const r = ground({
      architecture: { paragraphs: ['x'] },
      critical_paths: items('ghost.ts'),
      run_locally: [{ command: 'nope', source: 'README.md' }],
      reading_path: items('ghost.ts'),
    });
    expect(r.sections.criticalPaths).toEqual({ status: 'ok', items: [] });
    expect(r.sections.runLocally).toEqual({ status: 'ok', items: [] });
    expect(r.sections.readingPath).toEqual({ status: 'ok', items: [] });
  });

  it('unusable sections stay failed', () => {
    expect(ground({}).sections.architecture).toEqual({ status: 'failed' });
  });
});
