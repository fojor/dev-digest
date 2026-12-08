import { describe, it, expect } from 'vitest';
import { MockGitClient } from '../src/adapters/mocks.js';
import { GitRepoFactsSource } from '../src/modules/onboarding/infrastructure/facts-source.js';
import type { TourRepo } from '../src/modules/onboarding/domain/types.js';

const repo: TourRepo = { id: 'r1', workspaceId: 'w', owner: 'o', name: 'r', fullName: 'o/r', cloned: true };
const SHA = 'b'.repeat(40);

function source(git: MockGitClient) {
  const asked: string[] = [];
  const spy = git.showFile.bind(git);
  git.showFile = async (r, sha, path, max) => {
    asked.push(`${sha}:${path}`);
    return spy(r, sha, path, max);
  };
  const src = new GitRepoFactsSource({
    git: () => git,
    ranked: async () => ['src/a.ts', '.env', 'src/gone.ts'],
    chains: async () => [['src/a.ts', 'src/b.ts']],
    repoMap: async () => 'MAP',
  });
  return { src, asked };
}

describe('GitRepoFactsSource', () => {
  it('reads only selected files at the given sha and skips missing ones', async () => {
    const key = `sk-ant-${'a1B2'.repeat(8)}`;
    const git = new MockGitClient({
      treeFiles: ['README.md', 'package.json', '.env', 'src/a.ts', 'src/gone.ts', 'src/unrelated.ts'],
      showFiles: {
        'README.md': `Install\nnpm run dev\nTOKEN ${key}\n`,
        'package.json': '{}',
        '.env': 'SECRET=1',
        'src/a.ts': 'export const a = 1;',
      },
    });
    const { src, asked } = source(git);
    const facts = await src.gather(repo, SHA);

    expect(asked.every((a) => a.startsWith(`${SHA}:`))).toBe(true);
    const paths = asked.map((a) => a.slice(SHA.length + 1));
    expect(paths).toEqual(expect.arrayContaining(['README.md', 'package.json', 'src/a.ts']));
    expect(paths).not.toContain('.env');
    expect(paths).not.toContain('src/unrelated.ts');
    expect(facts.files.map((f) => f.path)).not.toContain('src/gone.ts');
    expect(facts.ranked).toEqual(['src/a.ts', 'src/gone.ts']);
    expect(facts.repoMap).toBe('MAP');
  });

  it('NFR6: credential lines are absent from the sources', async () => {
    const key = `sk-ant-${'a1B2'.repeat(8)}`;
    const git = new MockGitClient({
      treeFiles: ['README.md'],
      showFiles: { 'README.md': `Install\nkey ${key}\nnpm run dev\n` },
    });
    const facts = await source(git).src.gather(repo, SHA);
    const readme = facts.files.find((f) => f.path === 'README.md')!;
    expect(readme.content).toBe('Install\nnpm run dev\n');
    expect(JSON.stringify(facts)).not.toContain(key);
  });
});
