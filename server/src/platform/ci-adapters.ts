import type { GitHubClient } from '@devdigest/shared';
import type { AgentsRepository } from '../modules/agents/domain/ports.js';
import type { SkillsRepository } from '../modules/skills/domain/ports.js';
import type { YamlCodec as AdapterYamlCodec } from '../adapters/yaml/index.js';
import type { CiAgentSource, CiGitHub, YamlCodec } from '../modules/ci/domain/ports.js';
import type { GhResult, InstallFailureReason, SyncFailure } from '../modules/ci/domain/types.js';
import { CiGitHubCallFailed } from '../modules/ci/domain/errors.js';
import { ConfigError } from './errors.js';

/**
 * Adapters that turn other modules' repositories and the GitHub client into the
 * narrow ports the ci module declares. The ci module never imports another
 * module; this file (composition-root side) is where they meet.
 */

export function makeCiAgentSource(agents: AgentsRepository, skills: SkillsRepository): CiAgentSource {
  return {
    async get(workspaceId, agentId) {
      const agent = await agents.getById(workspaceId, agentId);
      if (!agent) return null;
      const linked = await skills.listEnabledForAgent(agent.id);
      return {
        id: agent.id,
        name: agent.name,
        version: agent.version,
        provider: agent.provider,
        model: agent.model,
        systemPrompt: agent.systemPrompt,
        strategy: agent.strategy,
        ciFailOn: agent.ciFailOn,
        skills: linked.map((s) => ({ name: s.name, body: s.body })),
      };
    },
    async names(workspaceId, agentIds) {
      const wanted = new Set(agentIds);
      const out = new Map<string, string>();
      if (wanted.size === 0) return out;
      for (const a of await agents.list(workspaceId)) {
        if (wanted.has(a.id)) out.set(a.id, a.name);
      }
      return out;
    },
  };
}

/** The YAML adapter as the ci domain sees it: an unknown path resolves to line 1. */
export function makeCiYaml(codec: AdapterYamlCodec): YamlCodec {
  return {
    stringify: (value) => codec.stringify(value),
    parseWithLines(text) {
      const res = codec.parseWithLines(text);
      if (!res.ok) return res;
      return { ok: true, value: res.value, lineOf: (path) => res.lineOf(path) ?? 1 };
    },
  };
}

interface GitHubFailureFacts {
  status?: unknown;
  githubMessage?: unknown;
  rateLimited?: unknown;
}

/** AC15: the reason shown to the user for a failed GitHub call. */
export function mapInstallFailure(err: unknown): InstallFailureReason {
  if (err instanceof ConfigError) return 'no_token';
  const details = (err as { details?: GitHubFailureFacts } | null)?.details;
  const status = typeof details?.status === 'number' ? details.status : undefined;
  const message = typeof details?.githubMessage === 'string' ? details.githubMessage : '';
  if (details?.rateLimited === true || status === 429) return 'rate_limited';
  if ((status === 403 || status === 404) && /workflow/i.test(message)) return 'workflow_permission';
  if (status === 403) return 'contents_permission';
  return 'repo_unreachable';
}

/**
 * NFR12: why a GitHub call made while syncing CI runs failed. A fine-grained token without
 * Actions: Read gets 403 on workflow runs/artifacts; one without access to the repo gets 404.
 * Only network errors, timeouts and 5xx are "unreachable".
 */
export function mapSyncFailure(err: unknown): SyncFailure {
  if (err instanceof ConfigError) return 'no_token';
  const details = (err as { details?: GitHubFailureFacts } | null)?.details;
  const status = typeof details?.status === 'number' ? details.status : undefined;
  if (details?.rateLimited === true || status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'permission';
  if (status === 404) return 'not_found';
  return 'unreachable';
}

function statusOf(err: unknown): number | undefined {
  const status = (err as { details?: GitHubFailureFacts } | null)?.details?.status;
  return typeof status === 'number' ? status : undefined;
}

/** The CI port over the live GitHub client; failures that the user must see become `GhResult` reasons. */
export function makeCiGitHub(github: () => Promise<GitHubClient>): CiGitHub {
  async function guard<T>(fn: (gh: GitHubClient) => Promise<T>): Promise<GhResult<T>> {
    try {
      return { ok: true, value: await fn(await github()) };
    } catch (err) {
      return { ok: false, reason: mapInstallFailure(err) };
    }
  }
  /** Sync-side calls throw CiGitHubCallFailed so CiSyncService can report the reason (NFR12). */
  async function syncCall<T>(fn: (gh: GitHubClient) => Promise<T>): Promise<T> {
    try {
      return await fn(await github());
    } catch (err) {
      throw new CiGitHubCallFailed(mapSyncFailure(err), statusOf(err));
    }
  }
  return {
    getRepoInfo: (repo) => guard((gh) => gh.getRepoInfo(repo)),
    findOpenPr: (repo, branch) => guard((gh) => gh.findOpenPr(repo, branch)),
    openPullRequest: (repo, payload) => guard((gh) => gh.openPullRequest(repo, payload)),
    commitFiles: (repo, payload) => guard((gh) => gh.commitFiles(repo, payload)),
    async listActionsSecretNames(repo) {
      return (await github()).listActionsSecretNames(repo);
    },
    async listDirectory(repo, path, ref) {
      return (await github()).listDirectory(repo, path, ref);
    },
    async readTextFile(repo, path, maxBytes, ref) {
      return (await github()).readTextFile(repo, path, maxBytes, ref);
    },
    getPullState: (repo, n) => syncCall((gh) => gh.getPullState(repo, n)),
    listWorkflowRuns: (repo, workflowFile, opts) => syncCall((gh) => gh.listWorkflowRuns(repo, workflowFile, opts)),
    getRunJobUrl: (repo, runId, attempt, jobName) => syncCall((gh) => gh.getRunJobUrl(repo, runId, attempt, jobName)),
    readRunArtifactFile: (repo, runId, artifactName, fileName, maxBytes) => syncCall((gh) => gh.readRunArtifactFile(repo, runId, artifactName, fileName, maxBytes)),
  };
}
