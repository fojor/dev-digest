import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile, realpath } from 'node:fs/promises';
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
  work = await realpath(await mkdtemp(join(tmpdir(), 'dd-list-files-')));
  const dest = join(work, 'o', 'r');
  await mkdir(join(dest, 'src', 'api'), { recursive: true });
  run(dest, 'init', '-q', '-b', 'main');
  run(dest, 'config', 'user.email', 't@example.com');
  run(dest, 'config', 'user.name', 't');
  await writeFile(join(dest, 'README.md'), 'hi\n');
  await writeFile(join(dest, 'src', 'api', 'a.ts'), 'a\n');
  run(dest, 'add', '.');
  run(dest, 'commit', '-q', '-m', 'init');
  sha = run(dest, 'rev-parse', 'HEAD');
  await writeFile(join(dest, 'later.ts'), 'x\n');
  run(dest, 'add', '.');
  run(dest, 'commit', '-q', '-m', 'later');
  client = new SimpleGitClient(work);
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient.listFilesAt', () => {
  it('lists nested files at a commit and omits files added later', async () => {
    const files = await client.listFilesAt(repo, sha);
    expect(files.sort()).toEqual(['README.md', 'src/api/a.ts']);
  });

  it('rejects a malformed sha', async () => {
    await expect(client.listFilesAt(repo, 'HEAD')).rejects.toMatchObject({ code: 'invalid_argument' });
  });

  it('reports an unknown sha as missing_object', async () => {
    await expect(client.listFilesAt(repo, 'f'.repeat(40))).rejects.toMatchObject({ code: 'missing_object' });
  });
});
