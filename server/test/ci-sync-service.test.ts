import { describe, it, expect, beforeEach } from 'vitest';
import { CiSyncService } from '../src/modules/ci/application/ci-sync.service.js';
import { CiGitHubCallFailed } from '../src/modules/ci/domain/errors.js';
import type {
  CiArtifactRead,
  CiGitHub,
  CiInstallationsRepository,
  CiRunsRepository,
  InstallationPatch,
} from '../src/modules/ci/domain/ports.js';
import type {
  CiResult,
  Installation,
  NewRecordedRun,
  WorkflowRun,
} from '../src/modules/ci/domain/types.js';

const WS = 'ws1';
const SHA = 'a'.repeat(40);

const result: CiResult = {
  schema_version: 1,
  repository: 'acme/app',
  pr_number: 7,
  commit_sha: SHA,
  agent: 'Security Agent',
  agent_version: 2,
  model: 'openai/gpt-4.1',
  runner_version: '1.0.0',
  verdict: 'APPROVE',
  blockers: 0,
  findings_count: 0,
  critical: 0,
  warning: 0,
  suggestion: 0,
  cost_usd: 0.01,
  duration_ms: 1200,
};

const inst = (over: Partial<Installation> = {}): Installation => ({
  id: 'i1',
  workspaceId: WS,
  agentId: 'a1',
  repoId: 'r1',
  repo: 'acme/app',
  state: 'active',
  exportedVersion: 2,
  exportedFailOn: 'critical',
  exportedAgentName: 'Security Agent',
  choices: { triggers: ['opened'], post_as: 'github_review', install_method: 'pr', workflow_override: null },
  prNumber: null,
  prUrl: null,
  exportedAt: new Date('2026-01-01T00:00:00Z'),
  activatedAt: null,
  replacedByAgentId: null,
  ingestAfter: new Date('2026-01-01T00:00:00Z'),
  lastSyncedAt: null,
  lastSyncError: null,
  lastRejectionReason: null,
  lastRejectionAt: null,
  ...over,
});

const run = (id: number, over: Partial<WorkflowRun> = {}): WorkflowRun => ({
  id,
  attempt: 1,
  status: 'completed',
  conclusion: 'success',
  headSha: SHA,
  repoFullName: 'acme/app',
  prNumbers: [7],
  htmlUrl: `https://github.com/acme/app/actions/runs/${id}`,
  createdAt: `2026-01-02T00:00:0${id % 10}Z`,
  runStartedAt: null,
  updatedAt: `2026-01-02T00:01:0${id % 10}Z`,
  ...over,
});

function setup(initial: Installation[] = [inst()]) {
  const store = [...initial];
  const patches: [string, InstallationPatch][] = [];
  const recorded: NewRecordedRun[] = [];
  const logs: Record<string, unknown>[] = [];
  const g = {
    runs: new Map<string, WorkflowRun[]>(),
    artifacts: new Map<number, CiArtifactRead>(),
    pr: 'open' as 'open' | 'closed' | 'merged',
    fail: false as boolean | Error | ((repo: string) => Error | null),
    listed: [] as string[],
    artifactReads: [] as number[],
    gate: null as null | { started: number; release: () => void; wait: Promise<void> },
  };
  const github = {
    async listWorkflowRuns(r: { owner: string; name: string }) {
      const key = `${r.owner}/${r.name}`;
      g.listed.push(key);
      if (g.gate) {
        g.gate.started++;
        await g.gate.wait;
      }
      if (typeof g.fail === 'function') {
        const err = g.fail(key);
        if (err) throw err;
      } else if (g.fail instanceof Error) throw g.fail;
      else if (g.fail) throw new Error('network down');
      return g.runs.get(key) ?? [];
    },
    async readRunArtifactFile(_r: unknown, id: number): Promise<CiArtifactRead> {
      g.artifactReads.push(id);
      return g.artifacts.get(id) ?? { kind: 'missing' };
    },
    async getRunJobUrl(_r: unknown, id: number) {
      return `https://github.com/acme/app/actions/runs/${id}/job/1`;
    },
    async getPullState() {
      return g.pr;
    },
  } as unknown as CiGitHub;
  const installs: CiInstallationsRepository = {
    async listForAgent() {
      return store;
    },
    async listForWorkspace() {
      return store;
    },
    async listByRepo(_w, repo) {
      return store.filter((i) => i.repo.toLowerCase() === repo.toLowerCase());
    },
    async listSyncable() {
      return store.filter((i) => ['pr_open', 'active', 'manual'].includes(i.state));
    },
    async upsert() {
      throw new Error('unused');
    },
    async update(id, patch) {
      patches.push([id, patch]);
      const i = store.find((s) => s.id === id);
      if (i) Object.assign(i, patch);
    },
  };
  const keys = new Set<string>();
  const runs: CiRunsRepository = {
    async knownRunKeys(repo) {
      return new Set([...keys].filter((k) => k.startsWith(`${repo}|`)).map((k) => k.split('|')[1]!));
    },
    async recordRun(r) {
      const k = `${r.repo}|${r.workflowRunId}:${r.runAttempt}`;
      if (keys.has(k)) return false;
      keys.add(k);
      recorded.push(r);
      return true;
    },
    async listPage() {
      return { items: [], nextCursor: null };
    },
    async listRecentForAgent() {
      return [];
    },
    async lastForInstallations() {
      return new Map();
    },
  };
  const svc = new CiSyncService({
    installs,
    runs,
    github,
    results: {
      parse(text) {
        try {
          const v = JSON.parse(text) as CiResult;
          return v.schema_version === 1 ? v : null;
        } catch {
          return null;
        }
      },
    },
    clock: { now: () => new Date('2026-01-03T00:00:00Z') },
    log: { info: (e) => logs.push(e) },
  });
  return { svc, store, patches, recorded, logs, g };
}

const ok = (r: Partial<CiResult> = {}): CiArtifactRead => ({ kind: 'ok', text: JSON.stringify({ ...result, ...r }) });

describe('CiSyncService', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('AC28/E13 repos without an installation are never fetched', async () => {
    const empty = setup([]);
    const out = await empty.svc.sync(WS);
    expect(empty.g.listed).toEqual([]);
    expect(out).toMatchObject({ recorded: 0, rejected: 0, unreachable: false });
  });

  it('AC30 an accepted result is recorded once, even when synced twice', async () => {
    t.g.runs.set('acme/app', [run(1)]);
    t.g.artifacts.set(1, ok());
    const first = await t.svc.sync(WS);
    const second = await t.svc.sync(WS);
    expect(first.recorded).toBe(1);
    expect(second.recorded).toBe(0);
    expect(t.recorded).toHaveLength(1);
    expect(t.recorded[0]).toMatchObject({
      status: 'completed',
      verdict: 'APPROVE',
      prNumber: 7,
      jobUrl: 'https://github.com/acme/app/actions/runs/1/job/1',
      agentVersion: 2,
    });
  });

  it('E15 a result with 0 findings is recorded', async () => {
    t.g.runs.set('acme/app', [run(1)]);
    t.g.artifacts.set(1, ok({ findings_count: 0 }));
    await t.svc.sync(WS);
    expect(t.recorded[0]).toMatchObject({ findingsCount: 0, costUsd: 0.01 });
  });

  it('AC29/E12/NFR10 a SHA mismatch is rejected with one log line and no content', async () => {
    t.g.runs.set('acme/app', [run(1)]);
    t.g.artifacts.set(1, ok({ commit_sha: 'b'.repeat(40), agent: 'SECRET-LOOKING-CONTENT' }));
    const out = await t.svc.sync(WS);
    expect(out.rejected).toBe(1);
    expect(t.recorded).toHaveLength(0);
    expect(t.store[0]!.lastRejectionReason).toBe('commit_mismatch');
    expect(t.logs).toEqual([{ event: 'ci.result.rejected', repo: 'acme/app', workflowRunId: 1, reason: 'commit_mismatch' }]);
  });

  it('AC29 too_large and format are rejected; a later accepted result clears the reason', async () => {
    t.g.runs.set('acme/app', [run(1), run(2)]);
    t.g.artifacts.set(1, { kind: 'too_large' });
    t.g.artifacts.set(2, { kind: 'ok', text: 'not json' });
    await t.svc.sync(WS);
    expect(t.logs.map((l) => l.reason)).toEqual(['too_large', 'format']);
    expect(t.store[0]!.lastRejectionReason).toBe('format');

    t.g.runs.set('acme/app', [run(3, { createdAt: '2026-01-02T00:00:09Z' })]);
    t.g.artifacts.set(3, ok());
    await t.svc.sync(WS);
    expect(t.store[0]!.lastRejectionReason).toBeNull();
  });

  it('AC39/E16 a failed run without a result is listed as failed, cancelled as cancelled', async () => {
    t.g.runs.set('acme/app', [run(1, { conclusion: 'failure' }), run(2, { conclusion: 'cancelled' })]);
    await t.svc.sync(WS);
    expect(t.recorded.map((r) => [r.status, r.verdict, r.costUsd])).toEqual([
      ['failed', null, null],
      ['cancelled', null, null],
    ]);
  });

  it('a successful run without a result (fork or not-installed skip) is not recorded', async () => {
    t.g.runs.set('acme/app', [run(1, { conclusion: 'success' })]);
    const out = await t.svc.sync(WS);
    expect(out).toMatchObject({ recorded: 0, rejected: 0 });
    expect(t.recorded).toHaveLength(0);
  });

  it('AC34/E10 a merged export PR activates, a closed one becomes pr_closed', async () => {
    const merged = setup([inst({ state: 'pr_open', prNumber: 5 })]);
    merged.g.pr = 'merged';
    await merged.svc.sync(WS);
    expect(merged.store[0]).toMatchObject({ state: 'active' });
    expect(merged.store[0]!.activatedAt).toBeInstanceOf(Date);

    const closed = setup([inst({ state: 'pr_open', prNumber: 5 })]);
    closed.g.pr = 'closed';
    await closed.svc.sync(WS);
    expect(closed.store[0]!.state).toBe('pr_closed');
    expect(closed.g.listed).toEqual([]);
  });

  it('AC34 a manual installation becomes active on its first accepted result', async () => {
    const m = setup([inst({ state: 'manual' })]);
    m.g.runs.set('acme/app', [run(1)]);
    m.g.artifacts.set(1, ok());
    await m.svc.sync(WS);
    expect(m.store[0]!.state).toBe('active');
  });

  it('AC42 activation marks the other agent installation replaced', async () => {
    const s = setup([
      inst({ id: 'i1', agentId: 'a1', state: 'pr_open', prNumber: 5 }),
      inst({ id: 'i2', agentId: 'a2', exportedAgentName: 'Other', state: 'active' }),
    ]);
    s.g.pr = 'merged';
    await s.svc.sync(WS, { agentId: 'a1' });
    expect(s.store.find((i) => i.id === 'i2')).toMatchObject({ state: 'replaced', replacedByAgentId: 'a1' });
  });

  it('NFR12/E22 a GitHub failure reports unreachable and keeps stored runs', async () => {
    t.g.fail = true;
    const out = await t.svc.sync(WS);
    expect(out).toMatchObject({ unreachable: true, failure: 'unreachable' });
    expect(t.store[0]!.lastSyncError).toBe('unreachable');
    expect(t.store[0]!.lastSyncedAt).toBeNull();
    expect(t.recorded).toHaveLength(0);
  });

  // Regression: a 403 (token without Actions: Read) used to be shown as "Could not reach GitHub".
  it('NFR12 a permission failure is reported as permission, not as unreachable', async () => {
    t.g.fail = new CiGitHubCallFailed('permission', 403);
    const out = await t.svc.sync(WS);
    expect(out).toMatchObject({ unreachable: true, failure: 'permission', recorded: 0 });
    expect(t.store[0]!.lastSyncError).toBe('permission');
  });

  it('NFR12 a successful sync clears the stored failure reason', async () => {
    t.store[0]!.lastSyncError = 'permission';
    const out = await t.svc.sync(WS);
    expect(out).toMatchObject({ unreachable: false, failure: null });
    expect(t.store[0]!.lastSyncError).toBeNull();
  });

  it('NFR12 with several failing repos the most actionable reason wins', async () => {
    const s = setup([
      inst({ id: 'i1', repo: 'acme/app' }),
      inst({ id: 'i2', agentId: 'a2', repo: 'acme/other' }),
    ]);
    s.g.fail = (repo) =>
      repo === 'acme/app' ? new Error('socket hang up') : new CiGitHubCallFailed('not_found', 404);
    const out = await s.svc.sync(WS);
    expect(out.failure).toBe('not_found');
    expect(s.store.map((i) => i.lastSyncError)).toEqual(['unreachable', 'not_found']);
  });

  it('NFR4 10 repositories are synced concurrently', async () => {
    let release!: () => void;
    const wait = new Promise<void>((r) => {
      release = r;
    });
    const many = setup(Array.from({ length: 10 }, (_, n) => inst({ id: `i${n}`, agentId: `a${n}`, repo: `acme/r${n}` })));
    many.g.gate = { started: 0, release, wait };
    const p = many.svc.sync(WS);
    // Wait until all 10 listings have started while none has resolved.
    for (let n = 0; n < 50 && many.g.gate.started < 10; n++) await new Promise((r) => setImmediate(r));
    expect(many.g.gate.started).toBe(10);
    release();
    await p;
  });
});
