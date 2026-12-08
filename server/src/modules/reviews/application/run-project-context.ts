import type { RunProjectContext } from '@devdigest/shared';
import { renderProjectDoc, type ProjectDoc } from '@devdigest/reviewer-core';
import type { ProjectContextSource, RunLog } from '../domain/ports.js';
import type { PullRequest, RepoCoordinates } from '../domain/types.js';

export interface BuiltProjectContext {
  /** Docs for the prompt, in prompt order; empty when nothing was read. */
  projectDocs: ProjectDoc[];
  /** Trace document; null when nothing was attached at all. */
  trace: RunProjectContext | null;
}

/**
 * Reads the agent's attached project docs (own, then inherited from skills) from
 * the PR head. Fail-open: a resolver error is logged and the run goes on
 * without project context. Always writes the live-log line (NFR8).
 */
export async function buildProjectContext(
  source: ProjectContextSource | undefined,
  input: { workspaceId: string; agentId: string; pull: PullRequest; repo: RepoCoordinates },
  countTokens: (text: string) => number,
  runLog: RunLog,
): Promise<BuiltProjectContext> {
  const { pull, repo } = input;
  let resolved;
  try {
    resolved = source
      ? await source.resolveForRun({
          workspaceId: input.workspaceId,
          agentId: input.agentId,
          repoId: pull.repoId,
          repo,
          prNumber: pull.number,
          headSha: pull.headSha,
        })
      : { docs: [], skipped: [] };
  } catch (err) {
    runLog.error(`Project context failed — continuing without it: ${(err as Error).message}`);
    resolved = { docs: [], skipped: [] };
  }

  const docs = resolved.docs.map((d) => ({
    ...d,
    tokens: countTokens(renderProjectDoc({ path: d.path, text: d.text })),
  }));
  const total = docs.reduce((sum, d) => sum + d.tokens, 0);
  runLog.info(
    `Project context: ${docs.length} document(s), ${total} tokens attached; ${resolved.skipped.length} skipped`,
  );

  const attached = docs.length + resolved.skipped.length;
  return {
    projectDocs: docs.map((d) => ({ path: d.path, text: d.text })),
    trace:
      attached === 0
        ? null
        : {
            total_tokens: total,
            docs: docs.map((d) => ({ path: d.path, tokens: d.tokens, origin: d.origin, skill_name: d.skillName })),
            skipped: resolved.skipped.map((s) => ({
              path: s.path,
              reason: s.reason,
              origin: s.origin,
              skill_name: s.skillName,
            })),
          },
  };
}
