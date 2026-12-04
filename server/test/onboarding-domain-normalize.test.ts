import { describe, it, expect } from 'vitest';
import { normalizeDraft } from '../src/modules/onboarding/domain/normalize.js';

const goodDiagram = {
  components: [{ label: 'API' }, { label: 'Service' }, { label: 'DB' }],
  connections: [
    { from: 'API', to: 'Service' },
    { from: 1, to: 2 },
  ],
};
const good = {
  architecture: { paragraphs: ['The `src/a.ts` entry.'], diagram: goodDiagram },
  critical_paths: [{ path: 'src/a.ts', reason: 'entry' }],
  run_locally: [{ command: '$ npm   run dev', source: 'README.md' }],
  reading_path: [{ path: 'src/a.ts', reason: 'start here' }],
};

describe('normalizeDraft', () => {
  it('parses a good draft', () => {
    const d = normalizeDraft(good);
    expect(d.architecture.usable && d.architecture.value.diagram?.connections).toEqual([
      { from: 0, to: 1 },
      { from: 1, to: 2 },
    ]);
    expect(d.runLocally.usable && d.runLocally.value[0]?.command).toBe('npm run dev');
  });

  it('AC20: one bad section fails alone', () => {
    const d = normalizeDraft({ ...good, critical_paths: 'nope' });
    expect(d.criticalPaths.usable).toBe(false);
    expect(d.architecture.usable && d.runLocally.usable && d.readingPath.usable).toBe(true);
  });

  it('architecture without a paragraph is unusable', () => {
    expect(normalizeDraft({ ...good, architecture: { paragraphs: [] } }).architecture.usable).toBe(false);
  });

  it('AC8/E12: 2 or 13 components give no diagram', () => {
    const mk = (n: number) => ({
      paragraphs: ['x'],
      diagram: {
        components: Array.from({ length: n }, (_, i) => ({ label: `C${i}` })),
        connections: [{ from: 0, to: 1 }],
      },
    });
    for (const n of [2, 13]) {
      const d = normalizeDraft({ ...good, architecture: mk(n) });
      expect(d.architecture.usable && d.architecture.value.diagram).toBeNull();
    }
  });

  it('AC8: dangling and self edges are dropped; zero connections give no diagram', () => {
    const d = normalizeDraft({
      ...good,
      architecture: {
        paragraphs: ['x'],
        diagram: { ...goodDiagram, connections: [{ from: 'API', to: 'Ghost' }, { from: 'DB', to: 'DB' }] },
      },
    });
    expect(d.architecture.usable && d.architecture.value.diagram).toBeNull();
  });

  it('UT2: links, images and HTML become plain text', () => {
    const d = normalizeDraft({
      ...good,
      architecture: { paragraphs: ['See [docs](javascript:alert(1)) and ![i](http://x/y.png)<script>z</script>'] },
    });
    expect(d.architecture.usable && d.architecture.value.paragraphs[0]).toBe('See docs and iz');
  });

  it('drops items and commands carrying a credential', () => {
    const key = `sk-ant-${'a1B2'.repeat(8)}`;
    const d = normalizeDraft({
      ...good,
      critical_paths: [{ path: 'src/a.ts', reason: `uses ${key}` }],
      run_locally: [{ command: `curl -H ${key}`, source: 'README.md' }],
    });
    expect(d.criticalPaths.usable && d.criticalPaths.value).toEqual([]);
    expect(d.runLocally.usable && d.runLocally.value).toEqual([]);
  });

  it('a non-object answer fails every section', () => {
    const d = normalizeDraft('garbage');
    expect([d.architecture, d.criticalPaths, d.runLocally, d.readingPath].every((s) => !s.usable)).toBe(true);
  });
});
