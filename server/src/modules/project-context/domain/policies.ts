import { compileGlob, validateGlob } from './glob.js';
import type {
  AttachmentState,
  DocType,
  RootsProblem,
  RunAttachment,
  SkillAttachments,
  WriteRejection,
} from './types.js';

export const DEFAULT_ROOTS: readonly string[] = ['**/*.md'];
export const EXCLUDED_DIRS: readonly string[] = ['.git', 'node_modules'];
export const MAX_UPLOAD_BYTES = 1_048_576;
/** Memory guard for one document read (listing and run); not a token cap. */
export const MAX_DOC_READ_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 500;

const MAX_PATH_LEN = 300;
const TYPE_FOLDERS: readonly DocType[] = ['specs', 'docs', 'insights'];

/** First invalid pattern (with its index) or null. An empty list is invalid. */
export function validateRoots(
  list: string[],
): { index: number; pattern: string; reason: RootsProblem } | null {
  if (list.length === 0) return { index: 0, pattern: '', reason: 'empty_list' };
  for (let i = 0; i < list.length; i++) {
    const reason = validateGlob(list[i]!);
    if (reason) return { index: i, pattern: list[i]!, reason };
  }
  return null;
}

export function isExcludedPath(path: string): boolean {
  const dirs = path.split('/').slice(0, -1);
  return dirs.some((d) => EXCLUDED_DIRS.includes(d));
}

/** Compile the roots once; the matcher also enforces `.md` and the excluded folders. */
export function compileRoots(roots: readonly string[]): (path: string) => boolean {
  const matchers = roots.filter((r) => validateGlob(r) === null).map(compileGlob);
  return (path) => path.endsWith('.md') && !isExcludedPath(path) && matchers.some((m) => m(path));
}

export function matchesRoots(path: string, roots: readonly string[]): boolean {
  return compileRoots(roots)(path);
}

/** Relative, plain, `.md` path with no traversal or odd characters. */
export function isSafeDocPath(path: string): boolean {
  return (
    path.length > 0 &&
    path.length <= MAX_PATH_LEN &&
    !path.startsWith('/') &&
    !/[\0\n\r:\\]/.test(path) &&
    !path.split('/').some((seg) => seg === '..' || seg === '') &&
    path.endsWith('.md')
  );
}

export function docFolder(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

/** Deepest ancestor folder named `specs`, `docs` or `insights`, else `other`. */
export function docType(path: string): DocType {
  const dirs = path.split('/').slice(0, -1);
  for (let i = dirs.length - 1; i >= 0; i--) {
    const hit = TYPE_FOLDERS.find((t) => t === dirs[i]);
    if (hit) return hit;
  }
  return 'other';
}

export function targetPathFor(folder: string, name: string): string {
  const f = folder.trim().replace(/^\/+|\/+$/g, '');
  const n = name.trim();
  return f ? `${f}/${n}` : n;
}

/** A file name only: no separators. */
export function isPlainFileName(name: string): boolean {
  return name.trim() !== '' && !/[/\\]/.test(name);
}

export function checkWriteTarget(
  path: string,
  roots: readonly string[],
): Exclude<WriteRejection, 'symlink'> | null {
  if (!path.endsWith('.md')) return 'not_md';
  if (!isSafeDocPath(path)) return 'unsafe_path';
  if (isExcludedPath(path)) return 'excluded_dir';
  if (!matchesRoots(path, roots)) return 'outside_roots';
  return null;
}

/** Binary-looking content: a NUL byte or a U+FFFD from failed UTF-8 decoding. */
export function isProbablyText(text: string): boolean {
  return !text.includes('\0') && !text.includes('\uFFFD');
}

/** Trim, dedupe keeping the first occurrence, keep only safe `.md` paths. */
export function normalizeAttachmentPaths(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of paths) {
    const p = raw.trim();
    if (!isSafeDocPath(p) || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out;
}

/** Agent's own paths first, then each skill's in the given order; every path once. */
export function mergeRunAttachments(
  own: readonly string[],
  skills: readonly SkillAttachments[],
): RunAttachment[] {
  const seen = new Set<string>();
  const out: RunAttachment[] = [];
  for (const path of own) {
    if (seen.has(path)) continue;
    seen.add(path);
    out.push({ path, origin: 'agent', skillName: null });
  }
  for (const s of skills) {
    for (const path of s.paths) {
      if (seen.has(path)) continue;
      seen.add(path);
      out.push({ path, origin: 'skill', skillName: s.skillName });
    }
  }
  return out;
}

/** `listedPaths` null = no listing available (repo not ready): only the roots are checked. */
export function attachmentState(
  path: string,
  roots: readonly string[],
  listedPaths: ReadonlySet<string> | null,
): AttachmentState {
  if (!matchesRoots(path, roots)) return 'outside_roots';
  if (listedPaths && !listedPaths.has(path)) return 'missing';
  return 'ok';
}
