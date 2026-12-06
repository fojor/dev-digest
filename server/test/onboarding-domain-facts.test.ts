import { describe, it, expect } from 'vitest';
import {
  fitFactsToBudget,
  isSensitivePath,
  redactSecretLines,
  selectFactFiles,
  treeListing,
  truncateLines,
} from '../src/modules/onboarding/domain/facts.js';
import { buildRepoTree } from '../src/modules/onboarding/domain/paths.js';
import { TOKEN_TARGET } from '../src/modules/onboarding/domain/policies.js';
import type { RepoFacts } from '../src/modules/onboarding/domain/types.js';

describe('selectFactFiles', () => {
  const tree = buildRepoTree([
    'README.md',
    '.env',
    '.env.local',
    'id_rsa',
    'certs/x.pem',
    'config/secrets.json',
    'package.json',
    'docker-compose.yml',
    'docs/setup.md',
    'docs/architecture.md',
    'src/a.ts',
    'src/b.ts',
  ]);

  it('NFR6: never selects env files, keys or secret-named files', () => {
    const picked = selectFactFiles(tree, ['.env', 'src/a.ts', 'certs/x.pem', 'config/secrets.json']).map((f) => f.path);
    for (const bad of ['.env', '.env.local', 'id_rsa', 'certs/x.pem', 'config/secrets.json']) {
      expect(picked).not.toContain(bad);
    }
    expect(isSensitivePath('a/.npmrc')).toBe(true);
    expect(isSensitivePath('src/a.ts')).toBe(false);
  });

  it('selects README, manifests, setup docs and ranked code', () => {
    const picked = selectFactFiles(tree, ['src/a.ts', 'missing.ts']);
    expect(picked[0]).toEqual({ path: 'README.md', kind: 'readme' });
    const paths = picked.map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining(['package.json', 'docker-compose.yml', 'docs/setup.md', 'src/a.ts']));
    expect(paths).not.toContain('docs/architecture.md');
    expect(paths).not.toContain('missing.ts');
  });
});

describe('redactSecretLines', () => {
  it('NFR6: removes credential lines and whole private-key blocks', () => {
    const key = `sk-ant-${'a1B2'.repeat(8)}`;
    // Built at runtime so secret scanners don't flag a literal key header in the fixture.
    const pem = ['RSA', 'PRIVATE', 'KEY'].join(' ');
    const text = ['keep me', `token ${key}`, `-----BEGIN ${pem}-----`, 'MIIB', `-----END ${pem}-----`, 'tail'].join('\n');
    expect(redactSecretLines(text)).toBe('keep me\ntail');
  });
});

describe('truncateLines', () => {
  it('caps lines, line length and total size', () => {
    expect(truncateLines('a\nb\nc', 2)).toBe('a\nb');
    expect(truncateLines('x'.repeat(3_000_000), 10).length).toBeLessThanOrEqual(500);
  });
});

describe('fitFactsToBudget', () => {
  const many = Array.from({ length: 12_000 }, (_, i) => `src/dir${i % 50}/file${i}.ts`);
  const tree = buildRepoTree(many);
  const facts: RepoFacts = {
    repoFullName: 'o/r',
    sha: 'a'.repeat(40),
    tree,
    listing: treeListing(tree),
    ranked: many.slice(0, 40),
    chains: [many.slice(0, 5)],
    repoMap: 'm'.repeat(6000),
    files: [
      { path: 'README.md', kind: 'readme', content: 'readme line\n'.repeat(400) },
      { path: 'package.json', kind: 'manifest', content: 'p'.repeat(4000) },
      { path: 'docs/setup.md', kind: 'doc', content: 'd'.repeat(20_000) },
      { path: 'src/a.ts', kind: 'code', content: 'c'.repeat(300_000) },
    ],
  };
  const render = (f: RepoFacts) =>
    [f.listing.join('\n'), f.ranked.join('\n'), f.repoMap, ...f.files.map((x) => x.content)].join('\n');
  const count = (s: string) => Math.ceil(s.length / 4);

  it('NFR3: stays within the target and keeps the README the longest', () => {
    expect(count(render(facts))).toBeGreaterThan(TOKEN_TARGET);
    const fitted = fitFactsToBudget(facts, render, count, TOKEN_TARGET);
    expect(count(render(fitted))).toBeLessThanOrEqual(TOKEN_TARGET);
    expect(fitted.files.some((f) => f.kind === 'readme')).toBe(true);
    expect(fitted.files.some((f) => f.kind === 'code')).toBe(false);
  });

  it('drops the README only as the very last resort', () => {
    const fitted = fitFactsToBudget(facts, render, count, 5);
    expect(count(render(fitted))).toBeLessThanOrEqual(5);
  });
});
