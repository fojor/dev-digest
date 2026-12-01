import { ApiHttpError, ToolFailure } from '../errors.js';
import type { ApiClient } from './client.js';

const REPO_TTL_MS = 60_000;
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;
const GITHUB_PREFIX = /^https?:\/\/github\.com\//i;

export interface ResolvedRepo {
  id: string;
  fullName: string;
}

export interface Resolver {
  resolveRepo(input: string): Promise<ResolvedRepo>;
  /** PR uuid for `repo#number`; cached for the process lifetime. */
  resolvePull(repo: ResolvedRepo, prNumber: number): Promise<string>;
  /**
   * Runs `fn(prId)`; if the API answers 404 `pull_not_found` (stale cached uuid), evicts the
   * cache entry, re-resolves once and retries.
   */
  withPull<T>(repo: ResolvedRepo, prNumber: number, fn: (prId: string) => Promise<T>): Promise<T>;
}

export function normalizeRepoInput(input: string): string {
  return input
    .trim()
    .replace(GITHUB_PREFIX, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '');
}

export function createResolver(deps: { api: ApiClient; now: () => number }): Resolver {
  const { api, now } = deps;
  let repoCache: { at: number; repos: ResolvedRepo[] } | undefined;
  const prCache = new Map<string, string>();

  async function repos(forceFresh: boolean): Promise<{ list: ResolvedRepo[]; fresh: boolean }> {
    if (!forceFresh && repoCache && now() - repoCache.at < REPO_TTL_MS) {
      return { list: repoCache.repos, fresh: false };
    }
    const list = (await api.listRepos()).map((r) => ({ id: r.id, fullName: r.full_name }));
    repoCache = { at: now(), repos: list };
    return { list, fresh: true };
  }

  async function resolveRepo(input: string): Promise<ResolvedRepo> {
    const name = normalizeRepoInput(input);
    if (!REPO_PATTERN.test(name)) throw new ToolFailure({ kind: 'malformed_repo' });
    const lower = name.toLowerCase();
    let { list, fresh } = await repos(false);
    let hit = list.find((r) => r.fullName.toLowerCase() === lower);
    if (!hit && !fresh) {
      // A repo added in the UI within the TTL must still be found.
      ({ list } = await repos(true));
      hit = list.find((r) => r.fullName.toLowerCase() === lower);
    }
    if (!hit) throw new ToolFailure({ kind: 'repo_not_found', repo: name, known: list.map((r) => r.fullName) });
    return hit;
  }

  const key = (repoId: string, n: number): string => `${repoId}#${n}`;

  async function resolvePull(repo: ResolvedRepo, prNumber: number): Promise<string> {
    const cached = prCache.get(key(repo.id, prNumber));
    if (cached) return cached;
    const pulls = await api.listPulls(repo.id);
    const hit = pulls.find((p) => p.number === prNumber && p.id);
    if (!hit?.id) {
      throw new ToolFailure({
        kind: 'pr_not_found',
        repo: repo.fullName,
        prNumber,
        known: pulls.filter((p) => p.id).map((p) => p.number),
      });
    }
    prCache.set(key(repo.id, prNumber), hit.id);
    return hit.id;
  }

  async function withPull<T>(repo: ResolvedRepo, prNumber: number, fn: (prId: string) => Promise<T>): Promise<T> {
    const prId = await resolvePull(repo, prNumber);
    try {
      return await fn(prId);
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 404 && err.code === 'pull_not_found') {
        prCache.delete(key(repo.id, prNumber));
        return fn(await resolvePull(repo, prNumber));
      }
      throw err;
    }
  }

  return { resolveRepo, resolvePull, withPull };
}
