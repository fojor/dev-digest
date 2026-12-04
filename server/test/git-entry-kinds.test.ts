import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile, symlink, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
    .toString()
    .trim();

let work: string;
let sha: string;
let client: SimpleGitClient;
const repo = { owner: 'o', name: 'r' };

beforeAll(async () => {
  work = await realpath(await mkdtemp(join(tmpdir(), 'dd-entry-kinds-')));
  const dest = join(work, 'o', 'r');
  await mkdir(join(dest, 'docs'), { recursive: true });
  run(dest, 'init', '-q', '-b', 'main');
  run(dest, 'config', 'user.email', 't@example.com');
  run(dest, 'config', 'user.name', 't');
  await writeFile(join(dest, 'README.md'), 'hi\n');
  await writeFile(join(dest, 'docs', 'a.md'), 'a\n');
  await symlink('README.md', join(dest, 'link.md'));
  run(dest, 'add', '.');
  run(dest, 'commit', '-q', '-m', 'init');
  sha = run(dest, 'rev-parse', 'HEAD');
  client = new SimpleGitClient(work);
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient.entryKindsAt', () => {
  it('maps file, symlink and dir kinds; missing paths are absent', async () => {
    const out = await client.entryKindsAt(repo, sha, ['README.md', 'docs/a.md', 'link.md', 'nope.md']);
    expect(out).toEqual({
      'README.md': 'file',
      'docs/a.md': 'file',
      'link.md': 'symlink',
    });
  });

  it('reports a folder as dir', async () => {
    expect(await client.entryKindsAt(repo, sha, ['docs'])).toEqual({ docs: 'dir' });
  });

  it('returns {} for an empty list', async () => {
    expect(await client.entryKindsAt(repo, sha, [])).toEqual({});
  });

  it('rejects a bad sha and unsafe paths with invalid_argument', async () => {
    await expect(client.entryKindsAt(repo, 'HEAD', ['a.md'])).rejects.toMatchObject({ code: 'invalid_argument' });
    await expect(client.entryKindsAt(repo, sha, ['../x'])).rejects.toMatchObject({ code: 'invalid_argument' });
  });

  it('throws missing_object for an unknown commit', async () => {
    await expect(client.entryKindsAt(repo, 'a'.repeat(40), ['README.md'])).rejects.toMatchObject({
      code: 'missing_object',
    });
  });
});
