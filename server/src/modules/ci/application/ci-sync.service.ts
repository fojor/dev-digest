import type { CiSyncResult } from '@devdigest/shared';
import type {
  CiGitHub,
  CiInstallationsRepository,
  CiLog,
  CiRepoRef,
  CiRunsRepository,
  Clock,
  InstallationPatch,
  ResultParser,
} from '../domain/ports.js';
import { CiGitHubCallFailed } from '../domain/errors.js';
import { matchResult } from '../domain/result-match.js';
import { mostActionableFailure } from '../domain/sync-failure.js';
import { classifyRun, onPrState, replacedBy } from '../domain/states.js';
import type {
  Installation,
  NewRecordedRun,
  RejectionReason,
  SyncFailure,
  WorkflowRun,
} from '../domain/types.js';
import { CI_CHECK_NAME, RESULT_ARTIFACT_NAME, RESULT_FILE_NAME, WORKFLOW_FILE } from '../domain/workflow.js';

export interface CiSyncDeps {
  installs: CiInstallationsRepository;
  runs: CiRunsRepository;
  github: CiGitHub;
  results: ResultParser;
  clock: Clock;
  log: CiLog;
}

/** Largest result file accepted (mirrors `CI_RESULT_MAX_BYTES` in the shared contract). */
const RESULT_MAX_BYTES = 1_048_576;
const MAX_RUNS_PER_SYNC = 50;
const MAX_PARALLEL_REPOS = 10;
const GITHUB_TIMEOUT_MS = 8_000;

interface Tally {
  recorded: number;
  rejected: number;
  failures: SyncFailure[];
}

function repoRef(repo: string): CiRepoRef {
  const [owner = '', name = ''] = repo.split('/');
  return { owner, name };
}

async function withTimeout<T>(fn: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('GitHub request timed out')), GITHUB_TIMEOUT_MS);
  });
  try {
    return await Promise.race([fn(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pulls finished workflow runs of installed repositories from GitHub and
 * records them (AC28–AC30, AC34, AC39). The studio uses only its own token and
 * only for repositories with an installation; nothing is pushed to the API.
 */
export class CiSyncService {
  constructor(private readonly deps: CiSyncDeps) {}

  async sync(workspaceId: string, opts: { agentId?: string } = {}): Promise<CiSyncResult> {
    const installs = await this.deps.installs.listSyncable(workspaceId, opts.agentId);
    const tally: Tally = { recorded: 0, rejected: 0, failures: [] };

    // Up to MAX_PARALLEL_REPOS installations at a time; one failing never stops the others.
    for (let i = 0; i < installs.length; i += MAX_PARALLEL_REPOS) {
      const batch = installs.slice(i, i + MAX_PARALLEL_REPOS);
      await Promise.all(batch.map((inst) => this.syncOne(inst, tally)));
    }
    const failure = mostActionableFailure(tally.failures);
    return {
      synced_at: this.deps.clock.now().toISOString(),
      unreachable: failure !== null,
      failure,
      recorded: tally.recorded,
      rejected: tally.rejected,
    };
  }

  private async syncOne(initial: Installation, tally: Tally): Promise<void> {
    let inst = initial;
    const patch: InstallationPatch = {};
    try {
      inst = await this.refreshPrState(inst);
      if (inst.state === 'pr_open' || inst.state === 'active' || inst.state === 'manual') {
        inst = await this.ingestRuns(inst, patch, tally);
      }
      patch.lastSyncedAt = this.deps.clock.now();
      patch.lastSyncError = null;
    } catch (err) {
      // NFR12: keep WHY it failed — a 403 (token lacks Actions: Read) is not a network problem.
      // Anything that is not a classified GitHub failure (timeouts included) is `unreachable`.
      const reason: SyncFailure = err instanceof CiGitHubCallFailed ? err.reason : 'unreachable';
      tally.failures.push(reason);
      patch.lastSyncError = reason;
      this.deps.log.info({
        event: 'ci.sync.failed',
        repo: inst.repo,
        reason,
        status: err instanceof CiGitHubCallFailed ? err.status : undefined,
        error: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
      });
    }
    await this.deps.installs.update(inst.id, patch).catch((err: unknown) => {
      this.deps.log.info({ event: 'ci.sync.update_failed', repo: inst.repo, error: String(err) });
    });
  }

  /** AC34: the export PR was merged or closed. */
  private async refreshPrState(inst: Installation): Promise<Installation> {
    if (inst.state !== 'pr_open' || inst.prNumber === null) return inst;
    const pr = await withTimeout(() => this.deps.github.getPullState(repoRef(inst.repo), inst.prNumber!));
    const next = onPrState(inst.state, pr, this.deps.clock.now());
    if (!next) return inst;
    await this.deps.installs.update(inst.id, { state: next.state, activatedAt: next.activatedAt });
    const updated = { ...inst, state: next.state, activatedAt: next.activatedAt };
    if (next.state === 'active') await this.replaceOthers(updated);
    return updated;
  }

  /** AC42: once an agent is active in a repo, other agents' installations there are replaced. */
  private async replaceOthers(active: Installation): Promise<void> {
    const all = await this.deps.installs.listByRepo(active.workspaceId, active.repo);
    for (const other of replacedBy(all, { agentId: active.agentId, repo: active.repo })) {
      await this.deps.installs.update(other.id, { state: 'replaced', replacedByAgentId: active.agentId });
    }
  }

  private async ingestRuns(inst: Installation, patch: InstallationPatch, tally: Tally): Promise<Installation> {
    const ref = repoRef(inst.repo);
    const runs = await withTimeout(() =>
      this.deps.github.listWorkflowRuns(ref, WORKFLOW_FILE, {
        createdAfter: inst.ingestAfter ? inst.ingestAfter.toISOString() : null,
        limit: MAX_RUNS_PER_SYNC,
      }),
    );
    const known = await this.deps.runs.knownRunKeys(
      inst.repo,
      runs.map((r) => r.id),
    );
    let current = inst;
    // `undefined` = leave as is, `null` = clear, object = set.
    let rejection: { reason: RejectionReason; at: Date } | null | undefined;
    const advance = (run: WorkflowRun): void => {
      const created = new Date(run.createdAt);
      if (!patch.ingestAfter || created > patch.ingestAfter) patch.ingestAfter = created;
    };
    const flush = (): void => {
      if (rejection === undefined) return;
      patch.lastRejectionReason = rejection ? rejection.reason : null;
      patch.lastRejectionAt = rejection ? rejection.at : null;
    };

    try {
      for (const run of runs) {
        if (known.has(`${run.id}:${run.attempt}`)) continue;
        // The run that set `ingest_after` was processed by an earlier sync.
        if (inst.lastSyncedAt && inst.ingestAfter && run.createdAt === inst.ingestAfter.toISOString()) continue;
        const outcome = await this.processRun(current, run);
        if (outcome.kind === 'recorded') tally.recorded++;
        if (outcome.kind === 'rejected') {
          tally.rejected++;
          rejection = { reason: outcome.reason, at: this.deps.clock.now() };
        }
        if (outcome.kind === 'accepted') {
          tally.recorded += outcome.created ? 1 : 0;
          rejection = null;
          if (current.state === 'manual') {
            const activatedAt = this.deps.clock.now();
            await this.deps.installs.update(current.id, { state: 'active', activatedAt });
            current = { ...current, state: 'active', activatedAt };
            await this.replaceOthers(current);
          }
        }
        advance(run);
      }
    } finally {
      flush();
    }
    return current;
  }

  private async processRun(
    inst: Installation,
    run: WorkflowRun,
  ): Promise<
    | { kind: 'ignored' }
    | { kind: 'recorded' }
    | { kind: 'accepted'; created: boolean }
    | { kind: 'rejected'; reason: RejectionReason }
  > {
    const ref = repoRef(inst.repo);
    const prNumber = run.prNumbers[0];
    const artifact = await withTimeout(() =>
      this.deps.github.readRunArtifactFile(ref, run.id, RESULT_ARTIFACT_NAME, RESULT_FILE_NAME, RESULT_MAX_BYTES),
    );
    const cls = classifyRun(run, artifact.kind);
    if (cls === 'skip') return { kind: 'ignored' };
    if (cls === 'too_large') return this.reject(inst, run, 'too_large');

    if (cls === 'failed' || cls === 'cancelled') {
      if (prNumber === undefined) return { kind: 'ignored' };
      const created = await this.deps.runs.recordRun(
        await this.baseRun(inst, run, prNumber, cls === 'failed' ? 'failed' : 'cancelled'),
      );
      return created ? { kind: 'recorded' } : { kind: 'ignored' };
    }

    // cls === 'parse': the artifact text is untrusted until it parses and matches (UT3, AC29).
    const text = artifact.kind === 'ok' ? artifact.text : '';
    const result = this.deps.results.parse(text);
    if (!result) return this.reject(inst, run, 'format');
    const match = matchResult(result, run, inst);
    if (!match.ok) return this.reject(inst, run, match.reason);

    const base = await this.baseRun(inst, run, result.pr_number, 'completed');
    const created = await this.deps.runs.recordRun({
      ...base,
      commitSha: result.commit_sha,
      verdict: result.verdict,
      findingsCount: result.findings_count,
      blockers: result.blockers,
      critical: result.critical,
      warning: result.warning,
      suggestion: result.suggestion,
      costUsd: result.cost_usd,
      durationMs: result.duration_ms,
      agentVersion: result.agent_version,
      runnerVersion: result.runner_version,
      model: result.model,
    });
    return { kind: 'accepted', created };
  }

  /** NFR10: one log line with repo, run id and reason; never any result content. */
  private reject(inst: Installation, run: WorkflowRun, reason: RejectionReason): { kind: 'rejected'; reason: RejectionReason } {
    this.deps.log.info({ event: 'ci.result.rejected', repo: inst.repo, workflowRunId: run.id, reason });
    return { kind: 'rejected', reason };
  }

  private async baseRun(
    inst: Installation,
    run: WorkflowRun,
    prNumber: number,
    status: NewRecordedRun['status'],
  ): Promise<NewRecordedRun> {
    let jobUrl: string | null = null;
    try {
      jobUrl = await withTimeout(() =>
        this.deps.github.getRunJobUrl(repoRef(inst.repo), run.id, run.attempt, CI_CHECK_NAME),
      );
    } catch {
      jobUrl = null;
    }
    const started = run.runStartedAt ? Date.parse(run.runStartedAt) : NaN;
    const ended = Date.parse(run.updatedAt);
    return {
      workspaceId: inst.workspaceId,
      installationId: inst.id,
      agentId: inst.agentId,
      repo: inst.repo,
      prNumber,
      commitSha: run.headSha,
      workflowRunId: run.id,
      runAttempt: run.attempt,
      jobUrl: jobUrl ?? run.htmlUrl,
      status,
      verdict: null,
      findingsCount: null,
      blockers: null,
      critical: null,
      warning: null,
      suggestion: null,
      costUsd: null,
      durationMs: Number.isNaN(started) || Number.isNaN(ended) ? null : Math.max(0, ended - started),
      agentVersion: null,
      runnerVersion: null,
      model: null,
      ranAt: new Date(run.updatedAt),
    };
  }
}
