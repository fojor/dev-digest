import { describe, expect, it } from 'vitest';
import {
  agentEstimates,
  getMultiAgentRunView,
  multiAgentLiveRunIds,
  startMultiAgentRun,
} from '../src/modules/reviews/application/multi-agent.js';
import { actOnFinding } from '../src/modules/reviews/application/findings.js';
import { MultiAgentRunActive, MultiAgentRunNotFound, RunAgentNotFound } from '../src/modules/reviews/domain/errors.js';
import type { ReviewsRepository } from '../src/modules/reviews/domain/ports.js';
import type { MultiAgentMemberRun } from '../src/modules/reviews/domain/multi-agent/types.js';
import type { ReviewAgent, ReviewFinding } from '../src/modules/reviews/domain/types.js';
import type { ReviewRunExecutor } from '../src/modules/reviews/application/run-executor.js';

const pull = { id: 'p1', workspaceId: 'w1', repoId: 'r1', number: 3, title: 'PR', headSha: 'x' };

function agent(id: string, enabled = true): ReviewAgent {
  return { id, name: `Agent ${id}`, provider: 'openai', model: 'm', enabled } as unknown as ReviewAgent;
}

let seq = 0;
function finding(over: Partial<ReviewFinding> = {}): ReviewFinding {
  seq += 1;
  return {
    id: `f${seq}`,
    reviewId: 'rev',
    file: 'a.ts',
    startLine: 5,
    endLine: 6,
    severity: 'WARNING',
    category: 'bug',
    title: 'T',
    rationale: 'R',
    suggestion: null,
    confidence: 0.8,
    kind: 'finding',
    trifectaComponents: null,
    acceptedAt: null,
    dismissedAt: null,
    scope: null,
    ...over,
  };
}

function member(runId: string, status: MultiAgentMemberRun['status'], findings: ReviewFinding[] = []): MultiAgentMemberRun {
  return {
    runId,
    agentId: runId,
    agentName: runId,
    agentDeleted: false,
    status,
    error: null,
    durationMs: 1000,
    costUsd: 0.01,
    findingsCount: findings.length,
    score: 90,
    review: { id: `rev-${runId}` } as never,
    findings,
  };
}

function fakeRepo(over: Record<string, unknown> = {}) {
  const calls: Record<string, unknown[]> = {};
  const track = (name: string, fn: (...a: never[]) => unknown) => (...a: never[]) => {
    (calls[name] ??= []).push(a);
    return fn(...a);
  };
  const repo = {
    getPull: async (ws: string) => (ws === 'w1' ? pull : undefined),
    getRepo: async () => ({ owner: 'o', name: 'n' }),
    createMultiAgentRunUnlessActive: track('create', (async (input: { agents: { id: string }[] }) => ({
      kind: 'created',
      id: 'm1',
      runs: input.agents.map((a) => ({ agentId: a.id, runId: `run-${a.id}` })),
    })) as never),
    ...over,
  };
  return { repo: repo as unknown as ReviewsRepository, calls };
}

function fakeExecutor() {
  const started: unknown[][] = [];
  const executor = {
    executeRuns: async (...args: unknown[]) => void started.push(args),
  } as unknown as ReviewRunExecutor;
  return { executor, started };
}

describe('startMultiAgentRun', () => {
  const agents = {
    listEnabled: async () => [],
    getById: async (_ws: string, id: string) => (id === 'zz' ? undefined : agent(id, id !== 'off')),
  };

  it('AC4: creates exactly the ticked agents (disabled allowed), dedupes ids, runs them in one multi-agent run', async () => {
    const { repo, calls } = fakeRepo();
    const { executor, started } = fakeExecutor();
    const res = await startMultiAgentRun({ repo, agents }, executor, 'w1', 'p1', ['a', 'off', 'a']);
    expect(res.id).toBe('m1');
    expect(res.runs.map((r) => r.agent_id)).toEqual(['a', 'off']);
    expect((calls.create![0] as [{ agents: { id: string }[] }])[0].agents.map((a) => a.id)).toEqual(['a', 'off']);
    expect(started).toHaveLength(1);
    expect(started[0]![5]).toEqual({ multiAgentRunId: 'm1' });
  });

  it('unknown agent id → agent_not_found', async () => {
    const { repo } = fakeRepo();
    await expect(startMultiAgentRun({ repo, agents }, fakeExecutor().executor, 'w1', 'p1', ['zz'])).rejects.toBeInstanceOf(
      RunAgentNotFound,
    );
  });

  it('AC37: an active run refuses with the active id', async () => {
    const { repo } = fakeRepo({ createMultiAgentRunUnlessActive: async () => ({ kind: 'active', id: 'm0' }) });
    const { executor, started } = fakeExecutor();
    const err = await startMultiAgentRun({ repo, agents }, executor, 'w1', 'p1', ['a']).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MultiAgentRunActive);
    expect((err as MultiAgentRunActive).details).toEqual({ multi_agent_run_id: 'm0' });
    expect(started).toHaveLength(0);
  });
});

describe('multi-agent reads', () => {
  const record = {
    id: 'm1',
    workspaceId: 'w1',
    prId: 'p1',
    prNumber: 3,
    prTitle: 'PR',
    ranAt: new Date('2026-01-01T00:00:00Z'),
    completedAt: new Date('2026-01-01T00:00:05Z'),
  };

  it('detail view: groups, verdicts, comparable and totals', async () => {
    const a = finding({ severity: 'CRITICAL' });
    const b = finding({ severity: 'WARNING' });
    const { repo } = fakeRepo({
      getMultiAgentRun: async (ws: string) => (ws === 'w1' ? record : undefined),
      multiAgentMembers: async () => [member('A', 'done', [a]), member('B', 'done', [b]), member('C', 'failed')],
    });
    const view = await getMultiAgentRunView(repo, 'w1', 'm1');
    expect(view.issues).toHaveLength(1);
    expect(view.issues[0]!.findingIds).toEqual([a.id, b.id]);
    expect(view.issues[0]!.verdicts.map((v) => v.verdict)).toEqual(['CRITICAL', 'WARNING', 'failed']);
    expect(view.issues[0]!.conflict).toBe(true);
    expect(view.comparable).toBe(true);
    expect(view.totals.totalDurationMs).toBe(5000);
    await expect(getMultiAgentRunView(repo, 'other', 'm1')).rejects.toBeInstanceOf(MultiAgentRunNotFound);
  });

  it('AC9: estimates per agent from samples', async () => {
    const { repo } = fakeRepo({
      agentRunSamples: async () => [
        { agentId: 'a', durationMs: 1000, costUsd: 0.1 },
        { agentId: 'a', durationMs: 3000, costUsd: 0.3 },
        { agentId: 'b', durationMs: 500, costUsd: null },
      ],
    });
    expect(await agentEstimates(repo, 'w1')).toEqual([
      { agentId: 'a', avgDurationMs: 2000, avgCostUsd: 0.2, sampleSize: 2 },
      { agentId: 'b', avgDurationMs: 500, avgCostUsd: null, sampleSize: 1 },
    ]);
  });

  it('AC17: live run ids split into running / settled; foreign workspace → not found', async () => {
    const { repo } = fakeRepo({
      getMultiAgentRun: async (ws: string) => (ws === 'w1' ? record : undefined),
      multiAgentMembers: async () => [member('A', 'done'), member('B', 'running'), member('C', 'cancelled')],
    });
    expect(await multiAgentLiveRunIds(repo, 'w1', 'm1')).toEqual({ running: ['B'], settled: ['A', 'C'] });
    await expect(multiAgentLiveRunIds(repo, 'w2', 'm1')).rejects.toBeInstanceOf(MultiAgentRunNotFound);
  });
});

describe('actOnFinding on a multi-agent run', () => {
  function actRepo(multiAgentRunId: string | null, members: MultiAgentMemberRun[], clicked: ReviewFinding) {
    const stamped: { kind: string; ids: string[] }[] = [];
    const single: string[] = [];
    const { repo } = fakeRepo({
      findingContext: async () => ({ finding: clicked, review: { id: 'rev' }, pull }),
      multiAgentRunIdForReview: async () => multiAgentRunId,
      multiAgentMembers: async () => members,
      setFindingsAccepted: async (ids: string[]) => void stamped.push({ kind: 'accept', ids }),
      setFindingsDismissed: async (ids: string[]) => void stamped.push({ kind: 'dismiss', ids }),
      setFindingAccepted: async () => (single.push('accept'), clicked),
      setFindingDismissed: async () => (single.push('dismiss'), clicked),
    });
    return { repo, stamped, single };
  }

  it('AC34: accept stamps the finding and its group siblings', async () => {
    const a = finding();
    const b = finding();
    const { repo, stamped } = actRepo('m1', [member('A', 'done', [a]), member('B', 'done', [b])], a);
    await actOnFinding(repo, 'w1', a.id, 'accept');
    expect(stamped).toEqual([{ kind: 'accept', ids: [a.id, b.id] }]);
  });

  it('dismiss stamps siblings too; an ungrouped finding only itself', async () => {
    const a = finding();
    const lone = finding({ file: 'other.ts' });
    const { repo, stamped, single } = actRepo('m1', [member('A', 'done', [a, lone]), member('B', 'done', [finding()])], lone);
    await actOnFinding(repo, 'w1', lone.id, 'dismiss');
    expect(stamped).toEqual([]);
    expect(single).toEqual(['dismiss']);
  });

  it('a finding outside a multi-agent run behaves as before', async () => {
    const a = finding();
    const { repo, stamped, single } = actRepo(null, [], a);
    await actOnFinding(repo, 'w1', a.id, 'accept');
    expect(stamped).toEqual([]);
    expect(single).toEqual(['accept']);
  });
});
