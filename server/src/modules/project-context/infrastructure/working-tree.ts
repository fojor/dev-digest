import { lstat, mkdir, readFile, readdir, realpath, stat, writeFile, access } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { ContextDocExists, ContextPathRejected } from '../domain/errors.js';
import { EXCLUDED_DIRS } from '../domain/policies.js';
import type { TextRead, WorkingTreeDocs } from '../domain/ports.js';
import type { WorkingTreeEntry } from '../domain/types.js';

const inside = (root: string, p: string): boolean => p.startsWith(root.endsWith(sep) ? root : root + sep);

/**
 * Reads and writes markdown in the clone's working copy. The clone is untrusted:
 * every read proves the real path stays inside the clone, symlinked folders are
 * never entered and every existing parent of a write is checked with lstat.
 */
export class FsWorkingTreeDocs implements WorkingTreeDocs {
  async isCloneReady(clonePath: string | null): Promise<boolean> {
    if (!clonePath) return false;
    try {
      await access(join(clonePath, '.git'));
      return true;
    } catch {
      return false;
    }
  }

  async listMarkdown(root: string): Promise<WorkingTreeEntry[]> {
    const realRoot = await realpath(root);
    const out: WorkingTreeEntry[] = [];
    const stack: string[] = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      let entries;
      try {
        entries = await readdir(join(realRoot, rel), { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        const childRel = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) {
          if (!EXCLUDED_DIRS.includes(e.name)) stack.push(childRel);
        } else if (e.name.endsWith('.md') && (e.isFile() || e.isSymbolicLink())) {
          try {
            let abs = join(realRoot, childRel);
            if (e.isSymbolicLink()) {
              abs = await realpath(abs);
              if (!inside(realRoot, abs)) continue;
            }
            const info = await stat(abs);
            if (info.isFile()) out.push({ path: childRel, size: info.size, mtimeMs: info.mtimeMs });
          } catch {
            // dangling link or unreadable: not listed
          }
        }
      }
    }
    return out;
  }

  async readText(root: string, path: string, maxBytes: number): Promise<TextRead> {
    try {
      const realRoot = await realpath(root);
      const real = await realpath(join(realRoot, path));
      if (!inside(realRoot, real)) return { kind: 'missing' };
      const info = await stat(real);
      if (!info.isFile()) return { kind: 'missing' };
      if (info.size > maxBytes) return { kind: 'too_large' };
      return { kind: 'ok', text: await readFile(real, 'utf8') };
    } catch {
      return { kind: 'missing' };
    }
  }

  async writeText(root: string, path: string, content: string, overwrite: boolean): Promise<void> {
    const realRoot = await realpath(root);
    const segments = path.split('/');
    const file = segments.pop()!;
    let cur = realRoot;
    for (let i = 0; i < segments.length; i++) {
      const next = join(cur, segments[i]!);
      let info;
      try {
        info = await lstat(next);
      } catch {
        // First missing folder: create it and the rest.
        await mkdir(join(cur, ...segments.slice(i)), { recursive: true });
        cur = join(cur, ...segments.slice(i));
        break;
      }
      if (info.isSymbolicLink()) throw new ContextPathRejected('symlink');
      if (!info.isDirectory()) throw new ContextPathRejected('unsafe_path');
      cur = next;
    }
    const target = join(cur, file);
    try {
      if ((await lstat(target)).isSymbolicLink()) throw new ContextPathRejected('symlink');
    } catch (e) {
      if (e instanceof ContextPathRejected) throw e;
    }
    try {
      await writeFile(target, content, { encoding: 'utf8', flag: overwrite ? 'w' : 'wx' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new ContextDocExists();
      throw e;
    }
  }
}
