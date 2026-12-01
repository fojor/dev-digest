import { z } from 'zod';
import { ContractMismatch, ToolFailure, type ErrorContext } from '../errors.js';
import { fitToBudget } from '../format/budget.js';
import { drillDownHint, toRunResult, type RunResult } from '../format/findings.js';
import { ok } from '../format/result.js';
import { waitForRun } from '../wait.js';
import { minSeverityField, prNumberField, repoField, UUID_SHAPE } from './schemas.js';
import { guarded } from './support.js';
import { type ToolDefinition } from './types.js';

const inputSchema = {
  repo: repoField,
  pr_number: prNumberField,
  agent: z.string().min(1).max(100).describe('Agent id from list_agents'),
  min_severity: minSeverityField,
};

const DEFAULT_LIMIT = 20;

export const runAgentOnPr: ToolDefinition<typeof inputSchema> = {
  name: 'run_agent_on_pr',
  description:
    'Run one DevDigest reviewer agent (pass an agent id from list_agents) on a GitHub PR and wait for the result: verdict, score and findings (may take minutes).',
  inputSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: (deps) => (args, extra) => {
    const ctx: ErrorContext = { baseUrl: deps.api.baseUrl, repo: args.repo, prNumber: args.pr_number, agentId: args.agent, op: 'read' };
    return guarded(deps, ctx, async () => {
      // 1. Agent: uuid-shaped, known and enabled — all checked before anything is written.
      if (!UUID_SHAPE.test(args.agent)) throw new ToolFailure({ kind: 'agent_not_uuid' });
      const agent = (await deps.api.listAgents()).find((a) => a.id === args.agent);
      if (!agent) throw new ToolFailure({ kind: 'agent_not_found', agentId: args.agent });
      if (!agent.enabled) throw new ToolFailure({ kind: 'agent_disabled', name: agent.name });

      // 2-4. Repo, PR, then join an in-flight run of the same agent or start a new one.
      const repo = await deps.resolver.resolveRepo(args.repo);
      ctx.repo = repo.fullName;
      const started = await deps.resolver.withPull(repo, args.pr_number, async (prId) => {
        const runs = await deps.api.listRuns(prId);
        const running = runs.find((r) => r.status === 'running' && r.agent_id === agent.id);
        if (running) return { prId, runId: running.run_id, joined: true };
        ctx.op = 'review';
        const res = await deps.api.startReview(prId, agent.id);
        ctx.op = 'read';
        const target = res.runs[0];
        if (!target) throw new ContractMismatch('/pulls/:id/review', 'no run returned');
        return { prId, runId: target.run_id, joined: false };
      });
      ctx.runId = started.runId;

      // 5. Wait. Progress notifications only when the caller asked for them.
      const progressToken = extra._meta?.progressToken;
      const onProgress = (message: string, progress: number): void => {
        if (progressToken === undefined) return;
        extra
          .sendNotification({ method: 'notifications/progress', params: { progressToken, progress, message } })
          .catch((err: unknown) => deps.log('warn', 'progress notification failed', { error: String(err) }));
      };
      const outcome = await waitForRun({
        api: deps.api,
        prId: started.prId,
        runId: started.runId,
        label: agent.name,
        onProgress,
        signal: extra.signal,
        now: deps.now,
        sleep: deps.sleep,
        timeoutMs: deps.config.runTimeoutMs,
      });

      const stillRunning = (hint: string): RunResult => ({
        run_id: started.runId,
        agent_id: agent.id,
        agent: agent.name,
        status: 'running',
        ran_at: null,
        hint,
        ...(started.joined ? { joined_existing_run: true as const } : {}),
      });

      // 6. Map the outcome.
      switch (outcome.kind) {
        case 'timeout': {
          const minutes = Math.round(deps.config.runTimeoutMs / 60_000);
          return ok(stillRunning(`Still running after ${minutes} min. Next: call get_findings(repo, pr_number) later.`));
        }
        case 'aborted':
          return ok(stillRunning('Stopped waiting (call cancelled); the run continues on the server. Next: call get_findings(repo, pr_number) later.'));
        case 'lost':
          throw new ToolFailure({ kind: 'lost_contact', runId: started.runId });
        case 'deleted':
          throw new ToolFailure({ kind: 'run_deleted', runId: started.runId });
        case 'ended': {
          const run = outcome.run;
          if (run.status === 'failed') throw new ToolFailure({ kind: 'run_failed', runId: run.run_id, error: run.error });
          if (run.status === 'cancelled') throw new ToolFailure({ kind: 'run_cancelled', runId: run.run_id });
          const reviews = await deps.api.listReviews(started.prId);
          const review = reviews.find((r) => r.run_id === run.run_id);
          const result = toRunResult(run, review, { minSeverity: args.min_severity, limit: DEFAULT_LIMIT, offset: 0, detail: false });
          const hint = drillDownHint(result);
          if (hint) result.hint = hint;
          if (started.joined) result.joined_existing_run = true;
          return ok(fitToBudget(result));
        }
      }
    });
  },
};

