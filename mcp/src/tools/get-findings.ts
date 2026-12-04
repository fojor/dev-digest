import { z } from 'zod';
import { ToolFailure } from '../errors.js';
import { fitToBudget } from '../format/budget.js';
import { selectLatestPerAgent, toRunResult, type RunResult } from '../format/findings.js';
import { ok } from '../format/result.js';
import { minSeverityField, prNumberField, repoField } from './schemas.js';
import { guarded } from './support.js';
import { READ_ONLY, type ToolDefinition } from './types.js';

const inputSchema = {
  repo: repoField,
  pr_number: prNumberField,
  agent_id: z.string().max(100).optional().describe("Only this agent's latest run"),
  run_id: z.string().max(100).optional().describe('One specific run id'),
  min_severity: minSeverityField,
  limit: z.number().int().min(1).max(50).optional().describe('Max findings per run (default 20)'),
  offset: z.number().int().min(0).optional().describe('Findings to skip'),
  detail: z.boolean().optional().describe('Add rationale and suggestion'),
};

const DEFAULT_LIMIT = 20;
const DEFAULT_LIMIT_DETAIL = 5;
const NO_RUNS_HINT = 'No finished review for this PR yet. Next: call list_agents, then run_agent_on_pr(repo, pr_number, agent).';
const NO_AGENT_RUNS_HINT = 'This agent has not reviewed this PR yet. Next: call run_agent_on_pr(repo, pr_number, agent) with this agent_id.';

export const getFindings: ToolDefinition<typeof inputSchema> = {
  name: 'get_findings',
  description:
    'Get DevDigest review findings for a PR: latest run per agent or one run, with verdict and findings; recovers backgrounded runs.',
  inputSchema,
  annotations: READ_ONLY,
  handler: (deps) => (args) => {
    const ctx = { baseUrl: deps.api.baseUrl, repo: args.repo, prNumber: args.pr_number };
    return guarded(deps, ctx, async () => {
      const detail = args.detail === true;
      const offset = args.offset ?? 0;
      const opts = {
        minSeverity: args.min_severity,
        limit: args.limit ?? (detail ? DEFAULT_LIMIT_DETAIL : DEFAULT_LIMIT),
        offset,
        detail,
      };

      const repo = await deps.resolver.resolveRepo(args.repo);
      ctx.repo = repo.fullName;
      const { runs, reviews } = await deps.resolver.withPull(repo, args.pr_number, async (prId) => {
        const all = await deps.api.listRuns(prId);
        const selected = args.run_id
          ? all.filter((r) => r.run_id === args.run_id)
          : selectLatestPerAgent(all, args.agent_id);
        if (args.run_id && selected.length === 0) {
          throw new ToolFailure({ kind: 'run_not_of_pr', runId: args.run_id, repo: repo.fullName, prNumber: args.pr_number });
        }
        const needReviews = selected.some((r) => r.status === 'done');
        return { runs: selected, reviews: needReviews ? await deps.api.listReviews(prId) : [] };
      });

      const base = { repo: repo.fullName, pr_number: args.pr_number };
      if (runs.length === 0) {
        // An agent_id filter that matched nothing may be a typo or a name: say so instead of "no review yet".
        // Checked only on this empty path, so a normal read makes no extra call and a disabled agent's runs still show.
        if (args.agent_id && !args.run_id) {
          const known = (await deps.api.listAgents()).some((a) => a.id === args.agent_id);
          if (!known) throw new ToolFailure({ kind: 'agent_not_found', agentId: args.agent_id });
          return ok({ ...base, runs: [], hint: NO_AGENT_RUNS_HINT });
        }
        return ok({ ...base, runs: [], hint: NO_RUNS_HINT });
      }
      const results: RunResult[] = runs.map((run) =>
        toRunResult(run, reviews.find((rv) => rv.run_id === run.run_id), opts),
      );
      return ok(fitToBudget({ ...base, runs: results }, undefined, offset));
    });
  },
};
