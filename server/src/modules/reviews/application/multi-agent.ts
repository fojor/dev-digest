import { PullNotFound, RepoNotFound } from '../../_shared/domain/errors.js';
import { InvalidRunRequest, MultiAgentRunActive, MultiAgentRunNotFound, RunAgentNotFound } from '../domain/errors.js';
import type { AgentsReader, Logger, ReviewsRepository } from '../domain/ports.js';
import type { ReviewAgent } from '../domain/types.js';
import {
  buildIssues,
  estimateFromSamples,
  groupFindings,
  isComparable,
  runTotals,
} from '../domain/multi-agent/policies.js';
import type {
  AgentEstimateValue,
  Issue,
  MultiAgentMemberRun,
  MultiAgentRunRecord,
  RunTotals,
} from '../domain/multi-agent/types.js';
import type { ReviewRunExecutor } from './run-executor.js';

/** The narrow deps the multi-agent use cases need (never the Container). */
export interface MultiAgentDeps {
  repo: ReviewsRepository;
  agents: AgentsReader;
}

export interface MultiAgentStarted {
  id: string;
  prId: string;
  runs: { run_id: string; agent_id: string; agent_name: string }[];
}

/** Everything the detail read returns, computed from saved rows only (no model call). */
export interface MultiAgentRunView {
  record: MultiAgentRunRecord;
  members: MultiAgentMemberRun[];
  issues: Issue[];
  comparable: boolean;
  totals: RunTotals;
}

export interface AgentEstimateEntry extends AgentEstimateValue {
  agentId: string;
}

/**
 * Start one multi-agent run: one agent run per ticked agent (disabled agents
 * allowed), created atomically with the "one active run per PR" check, then
 * executed in the background — all agents in parallel.
 */
export async function startMultiAgentRun(
  d: MultiAgentDeps,
  executor: ReviewRunExecutor,
  workspaceId: string,
  prId: string,
  agentIds: string[],
  logger?: Logger,
): Promise<MultiAgentStarted> {
  if (agentIds.length === 0) throw new InvalidRunRequest();
  const pull = await d.repo.getPull(workspaceId, prId);
  if (!pull) throw new PullNotFound();
  const repo = await d.repo.getRepo(pull.repoId);
  if (!repo) throw new RepoNotFound();

  const agents: ReviewAgent[] = [];
  for (const id of [...new Set(agentIds)]) {
    const agent = await d.agents.getById(workspaceId, id);
    if (!agent) throw new RunAgentNotFound();
    agents.push(agent);
  }

  const created = await d.repo.createMultiAgentRunUnlessActive({
    workspaceId,
    prId,
    agents: agents.map((a) => ({ id: a.id, name: a.name, provider: a.provider, model: a.model })),
  });
  if (created.kind === 'active') throw new MultiAgentRunActive(created.id);

  const jobs = created.runs.map(({ agentId, runId }) => ({
    agent: agents.find((a) => a.id === agentId)!,
    runId,
  }));
  void executor
    .executeRuns(workspaceId, pull, repo, jobs, logger, { multiAgentRunId: created.id })
    .catch((err: unknown) => {
      logger?.error(
        { prId, multiAgentRunId: created.id, err: (err as Error)?.message },
        'review: multi-agent background execution crashed',
      );
    });

  return {
    id: created.id,
    prId,
    runs: jobs.map((j) => ({ run_id: j.runId, agent_id: j.agent.id, agent_name: j.agent.name })),
  };
}

/** Header data, member runs, grouped issues with verdicts, totals. */
export async function getMultiAgentRunView(
  repo: ReviewsRepository,
  workspaceId: string,
  id: string,
): Promise<MultiAgentRunView> {
  const record = await repo.getMultiAgentRun(workspaceId, id);
  if (!record) throw new MultiAgentRunNotFound();
  const members = await repo.multiAgentMembers(id);
  const groups = groupFindings(members);
  return {
    record,
    members,
    issues: buildIssues(members, groups),
    comparable: isComparable(members),
    totals: runTotals(record, members),
  };
}

/** Averages over each agent's last 10 done runs; agents without one are absent. */
export async function agentEstimates(repo: ReviewsRepository, workspaceId: string): Promise<AgentEstimateEntry[]> {
  const samples = await repo.agentRunSamples(workspaceId);
  const byAgent = new Map<string, typeof samples>();
  for (const s of samples) byAgent.set(s.agentId, [...(byAgent.get(s.agentId) ?? []), s]);
  return [...byAgent.entries()].map(([agentId, list]) => ({ agentId, ...estimateFromSamples(list) }));
}

/** Member run ids split by whether they are still running (source: the DB). */
export async function multiAgentLiveRunIds(
  repo: ReviewsRepository,
  workspaceId: string,
  id: string,
): Promise<{ running: string[]; settled: string[] }> {
  const record = await repo.getMultiAgentRun(workspaceId, id);
  if (!record) throw new MultiAgentRunNotFound();
  const members = await repo.multiAgentMembers(id);
  return {
    running: members.filter((m) => m.status === 'running').map((m) => m.runId),
    settled: members.filter((m) => m.status !== 'running').map((m) => m.runId),
  };
}
