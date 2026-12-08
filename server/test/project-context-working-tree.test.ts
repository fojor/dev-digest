import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm, realpath, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsWorkingTreeDocs } from '../src/modules/project-context/infrastructure/working-tree.js';

let work: string;
let clone: string;
let outside: string;
const tree = new FsWorkingTreeDocs();

beforeEach(async () => {
  work = await realpath(await mkdtemp(join(tmpdir(), 'dd-ctx-')));
  clone = join(work, 'clone');
  outside = join(work, 'outside');
  await mkdir(join(clone, '.git'), { recursive: true });
  await mkdir(outside);
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('FsWorkingTreeDocs', () => {
  it('lists .md files incl. hidden folders and prunes .git / node_modules (AC1)', async () => {
    await mkdir(join(clone, '.devdigest/specs'), { recursive: true });
    await mkdir(join(clone, 'node_modules/p'), { recursive: true });
    await writeFile(join(clone, 'README.md'), 'r');
    await writeFile(join(clone, '.devdigest/specs/x.md'), 'x');
    await writeFile(join(clone, '.git/y.md'), 'y');
    await writeFile(join(clone, 'node_modules/p/z.md'), 'z');
    await writeFile(join(clone, 'a.txt'), 'a');
    const paths = (await tree.listMarkdown(clone)).map((e) => e.path).sort();
    expect(paths).toEqual(['.devdigest/specs/x.md', 'README.md']);
  });

  it('ignores symlinks that leave the clone and does not enter symlinked dirs (E12, NFR5)', async () => {
    await writeFile(join(outside, 'secret.md'), 'secret');
    await symlink(join(outside, 'secret.md'), join(clone, 'link.md'));
    await symlink(outside, join(clone, 'linkdir'));
    await writeFile(join(clone, 'real.md'), 'r');
    await symlink(join(clone, 'real.md'), join(clone, 'inner-link.md'));
    const paths = (await tree.listMarkdown(clone)).map((e) => e.path).sort();
    expect(paths).toEqual(['inner-link.md', 'real.md']);
    expect(await tree.readText(clone, 'link.md', 1000)).toEqual({ kind: 'missing' });
    expect(await tree.readText(clone, 'linkdir/secret.md', 1000)).toEqual({ kind: 'missing' });
  });

  it('reads text and enforces the size cap', async () => {
    await writeFile(join(clone, 'a.md'), 'hello');
    expect(await tree.readText(clone, 'a.md', 100)).toEqual({ kind: 'ok', text: 'hello' });
    expect(await tree.readText(clone, 'a.md', 2)).toEqual({ kind: 'too_large' });
    expect(await tree.readText(clone, 'nope.md', 100)).toEqual({ kind: 'missing' });
  });

  it('writeText refuses an existing file without overwrite, replaces with it (AC14)', async () => {
    await tree.writeText(clone, 'docs/new/a.md', 'one', false);
    await expect(tree.writeText(clone, 'docs/new/a.md', 'two', false)).rejects.toMatchObject({
      code: 'context_doc_exists',
    });
    expect(await readFile(join(clone, 'docs/new/a.md'), 'utf8')).toBe('one');
    await tree.writeText(clone, 'docs/new/a.md', 'two', true);
    expect(await readFile(join(clone, 'docs/new/a.md'), 'utf8')).toBe('two');
  });

  it('rejects a symlinked parent folder and writes nothing outside (UT3)', async () => {
    await symlink(outside, join(clone, 'docs'));
    await expect(tree.writeText(clone, 'docs/a.md', 'x', false)).rejects.toMatchObject({
      code: 'context_path_rejected',
      details: { reason: 'symlink' },
    });
    await expect(access(join(outside, 'a.md'))).rejects.toThrow();
  });

  it('rejects a symlink as the target file', async () => {
    await writeFile(join(outside, 'f.md'), 'f');
    await symlink(join(outside, 'f.md'), join(clone, 'l.md'));
    await expect(tree.writeText(clone, 'l.md', 'x', true)).rejects.toMatchObject({ code: 'context_path_rejected' });
    expect(await readFile(join(outside, 'f.md'), 'utf8')).toBe('f');
  });

  it('isCloneReady needs a clone path with .git', async () => {
    expect(await tree.isCloneReady(null)).toBe(false);
    expect(await tree.isCloneReady(outside)).toBe(false);
    expect(await tree.isCloneReady(clone)).toBe(true);
  });
});
