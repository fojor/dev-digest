import type { RepoTree } from './types.js';

const CONTROL = /[\u0000-\u001f\u007f]/;
const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const MAX_PATTERN = 200;

/** A repo-relative path, or null when it is absolute, escapes the repo, or is not path-shaped. */
export function normalizeRepoPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let p = raw.trim();
  if (p === '' || CONTROL.test(p) || p.includes('\\') || SCHEME.test(p) || p.startsWith('/')) return null;
  while (p.startsWith('./')) p = p.slice(2);
  p = p.replace(/\/+$/, '');
  if (p === '' || p === '.') return null;
  if (p.split('/').some((seg) => seg === '..' || seg === '' || seg === '.')) return null;
  return p;
}

export function buildRepoTree(files: readonly string[]): RepoTree {
  const fileSet = new Set<string>();
  const dirs = new Set<string>();
  for (const f of files) {
    fileSet.add(f);
    const parts = f.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  return { files: fileSet, dirs };
}

const hasWildcard = (p: string) => p.includes('*') || p.includes('?');

/** Minimal glob: `*` and `?` stay inside a segment, `**` crosses segments. */
export function matchesGlob(pattern: string, path: string): boolean {
  if (pattern.length > MAX_PATTERN) return false;
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`).test(path);
}

/** What `p` is at the tree's commit: a file, a folder, a pattern matching at least one file, or nothing. */
export function resolvePath(tree: RepoTree, raw: string): 'file' | 'dir' | 'pattern' | null {
  const p = normalizeRepoPath(raw);
  if (p === null) return null;
  if (hasWildcard(p)) {
    for (const f of tree.files) if (matchesGlob(p, f)) return 'pattern';
    return null;
  }
  if (tree.files.has(p)) return 'file';
  if (tree.dirs.has(p)) return 'dir';
  return null;
}
