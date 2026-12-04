import { containsSecret } from '../../_shared/domain/secret-patterns.js';
import { buildRepoTree } from './paths.js';
import type { FactFile, FactKind, RepoFacts, RepoTree } from './types.js';

export const LISTING_MAX_ENTRIES = 400;
export const LISTING_MAX_DEPTH = 3;
export const README_MAX_LINES = 400;
export const MANIFEST_MAX_LINES = 200;
export const DOC_MAX_LINES = 200;
export const CODE_MAX_LINES = 120;
export const CODE_FILES = 8;
export const MAX_DOCS = 4;
export const MAX_PACKAGE_JSONS = 6;
export const MAX_FILE_BYTES = 200_000;
const MAX_LINE_CHARS = 500;
const MAX_TEXT_CHARS = 40_000;

const SENSITIVE_NAME = /^(?:\.env.*|.*\.(?:pem|key|p12|pfx)|id_rsa.*|id_ed25519.*|\.npmrc|\.pypirc|\.netrc)$/i;

/** Env files, private keys, token stores and anything named secret/credential never reach the model. */
export function isSensitivePath(path: string): boolean {
  return path.split('/').some((seg) => {
    const lower = seg.toLowerCase();
    return SENSITIVE_NAME.test(seg) || lower.includes('secret') || lower.includes('credential');
  });
}

const ROOT_MANIFEST =
  /^(?:Makefile|justfile|Procfile|Dockerfile|pyproject\.toml|go\.mod|Cargo\.toml|docker-compose[^/]*\.ya?ml|compose[^/]*\.ya?ml)$/;
const DOC_NAME = /(?:setup|getting-started|development|install|running)/i;
const DOC_EXT = /\.(?:md|mdx|markdown|rst|txt)$/i;

export interface SelectedFile {
  path: string;
  kind: FactKind;
}

/** Allowlist of files whose content may be read (caps from the plan); the sensitive denylist runs on top. */
export function selectFactFiles(tree: RepoTree, rankedPaths: readonly string[]): SelectedFile[] {
  const all = [...tree.files].filter((p) => !isSensitivePath(p)).sort();
  const picked: SelectedFile[] = [];
  const seen = new Set<string>();
  const add = (path: string, kind: FactKind) => {
    if (!seen.has(path)) {
      seen.add(path);
      picked.push({ path, kind });
    }
  };
  const root = all.filter((p) => !p.includes('/'));

  const readme = root.find((p) => /^README/i.test(p));
  if (readme) add(readme, 'readme');
  const contributing = root.find((p) => /^CONTRIBUTING/i.test(p));
  if (contributing) add(contributing, 'doc');

  all
    .filter((p) => p.startsWith('docs/') && DOC_EXT.test(p) && DOC_NAME.test(p.slice(p.lastIndexOf('/') + 1)))
    .slice(0, MAX_DOCS)
    .forEach((p) => add(p, 'doc'));

  all
    .filter((p) => p.split('/').length <= 3 && p.split('/').pop() === 'package.json')
    .slice(0, MAX_PACKAGE_JSONS)
    .forEach((p) => add(p, 'manifest'));
  root.filter((p) => ROOT_MANIFEST.test(p)).forEach((p) => add(p, 'manifest'));

  let code = 0;
  for (const p of rankedPaths) {
    if (code >= CODE_FILES) break;
    if (!tree.files.has(p) || isSensitivePath(p) || seen.has(p)) continue;
    add(p, 'code');
    code++;
  }
  return picked;
}

/** Per-kind line cap. */
export function maxLinesFor(kind: FactKind): number {
  switch (kind) {
    case 'readme':
      return README_MAX_LINES;
    case 'manifest':
      return MANIFEST_MAX_LINES;
    case 'doc':
      return DOC_MAX_LINES;
    default:
      return CODE_MAX_LINES;
  }
}

/** Remove every line carrying a credential; a private-key block is removed whole. */
export function redactSecretLines(text: string): string {
  const out: string[] = [];
  let inKey = false;
  for (const line of text.split('\n')) {
    if (inKey) {
      if (/-----END [A-Z ]*PRIVATE KEY-----/.test(line)) inKey = false;
      continue;
    }
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(line)) {
      inKey = !/-----END [A-Z ]*PRIVATE KEY-----/.test(line);
      continue;
    }
    if (containsSecret(line)) continue;
    out.push(line);
  }
  return out.join('\n');
}

/** At most `maxLines` lines, each cut to 500 chars, the whole under 40 000 chars. */
export function truncateLines(text: string, maxLines: number): string {
  const lines = text
    .split('\n')
    .slice(0, maxLines)
    .map((l) => (l.length > MAX_LINE_CHARS ? l.slice(0, MAX_LINE_CHARS) : l));
  const joined = lines.join('\n');
  return joined.length > MAX_TEXT_CHARS ? joined.slice(0, MAX_TEXT_CHARS) : joined;
}

/** Layout lines: folders to depth 3 (with a trailing slash) and root files, at most 400. */
export function treeListing(tree: RepoTree, max = LISTING_MAX_ENTRIES): string[] {
  const dirs = [...tree.dirs]
    .filter((d) => d.split('/').length <= LISTING_MAX_DEPTH && !isSensitivePath(d))
    .map((d) => `${d}/`);
  const rootFiles = [...tree.files].filter((f) => !f.includes('/') && !isSensitivePath(f));
  return [...dirs, ...rootFiles].sort().slice(0, max);
}

export function listingFromFiles(files: readonly string[]): string[] {
  return treeListing(buildRepoTree(files));
}

/**
 * Drop facts lowest-priority first until `count(render(facts)) <= target`:
 * code excerpts, docs, non-root manifests, repo map, ranked tail, tree tail;
 * root manifests and the README go last.
 */
export function fitFactsToBudget(
  facts: RepoFacts,
  render: (f: RepoFacts) => string,
  count: (s: string) => number,
  target: number,
): RepoFacts {
  let f: RepoFacts = { ...facts, files: [...facts.files], ranked: [...facts.ranked], listing: [...facts.listing] };
  const fits = () => count(render(f)) <= target;
  const dropLast = (pred: (x: FactFile) => boolean): boolean => {
    for (let i = f.files.length - 1; i >= 0; i--) {
      if (pred(f.files[i]!)) {
        f = { ...f, files: f.files.filter((_, j) => j !== i) };
        return true;
      }
    }
    return false;
  };
  const steps: (() => boolean)[] = [
    () => dropLast((x) => x.kind === 'code'),
    () => dropLast((x) => x.kind === 'doc'),
    () => dropLast((x) => x.kind === 'manifest' && x.path.includes('/')),
    () => {
      if (f.repoMap === '' && f.chains.length === 0) return false;
      f = { ...f, repoMap: '', chains: [] };
      return true;
    },
    () => {
      if (f.ranked.length === 0) return false;
      f = { ...f, ranked: f.ranked.slice(0, Math.floor(f.ranked.length / 2)) };
      return true;
    },
    () => {
      if (f.listing.length === 0) return false;
      f = { ...f, listing: f.listing.slice(0, Math.floor(f.listing.length / 2)) };
      return true;
    },
    () => dropLast((x) => x.kind === 'manifest'),
    () => {
      const i = f.files.findIndex((x) => x.kind === 'readme');
      if (i < 0) return false;
      const lines = f.files[i]!.content.split('\n');
      if (lines.length <= 1) {
        f = { ...f, files: f.files.filter((_, j) => j !== i) };
      } else {
        const files = [...f.files];
        files[i] = { ...files[i]!, content: lines.slice(0, Math.floor(lines.length / 2)).join('\n') };
        f = { ...f, files };
      }
      return true;
    },
  ];
  while (!fits()) {
    const progressed = steps.some((step) => step());
    if (!progressed) break;
  }
  return f;
}
