import type {
  BlastFacts,
  BriefGenerator,
  BriefModelAccess,
  BriefRepository,
  ContextDocsSource,
  DiffFacts,
  IntentFacts,
  LinkedIssueSource,
} from '../domain/ports.js';
import type {
  BriefFactId,
  BriefFailureCode,
  BriefModelStatus,
  BriefRecord,
  BriefRunLogLine,
  BriefState,
  BriefTriggerId,
  PullInfo,
  StoredBrief,
} from '../domain/types.js';
import { BriefGenerationFailed, PullNotFound } from '../domain/errors.js';
import { FIRST_REQUEST_BUDGET, fitBriefInput, type BriefPromptInput } from '../domain/budget.js';
import {
  GENERATION_TIMEOUT_MS,
  blastAvailable,
  factsReport,
  isAutoEligible,
  mergeContextDocs,
  sortAgents,
  validateAnswer,
} from '../domain/policies.js';
import { buildBriefMessages, makeMeasure } from './brief-prompt.js';

export interface BriefServiceDeps {
  repo: BriefRepository;
  intent: IntentFacts;
  blast: BlastFacts;
  diff: DiffFacts;
  context: ContextDocsSource;
  issues: LinkedIssueSource;
  generator: BriefGenerator;
  model: BriefModelAccess;
  countTokens(text: string): number;
  /** JSON of the answer schema (sent with every request, so it counts against the budget). */
  answerSchemaJson: string;
  log(line: BriefRunLogLine): void;
  /** Records a failure nobody awaits (event and error only, no content). */
  logError?(event: string, err: unknown): void;
  now?(): Date;
  timeoutMs?: number;
}

interface Flight {
  promise: Promise<void>;
  trigger: BriefTriggerId;
  headSha: string;
}

const EMPTY: BriefRecord = { brief: null, autoAttemptedSha: null, lastFailure: null };

/** PR Brief use cases: read, generate (single-flight per PR) and the once-per-head auto rule. */
export class BriefService {
  private readonly inflight = new Map<string, Flight>();
  private readonly autoStartedFor = new Set<string>();

  constructor(private readonly deps: BriefServiceDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Model + key status; a throw is logged (name/code only) and read as "not configured" (AC41). */
  private async modelStatus(workspaceId: string): Promise<BriefModelStatus | null> {
    try {
      return await this.deps.model.status(workspaceId);
    } catch (err) {
      this.deps.logError?.('brief.model_status.failed', err);
      return null;
    }
  }

  private state(pull: PullInfo, record: BriefRecord | null, keyConfigured: boolean): BriefState {
    const flight = this.inflight.get(pull.id) ?? null;
    return {
      prId: pull.id,
      headSha: pull.headSha,
      record,
      generating: flight ? { trigger: flight.trigger, headSha: flight.headSha } : null,
      autoEligible: isAutoEligible(
        record,
        pull.headSha,
        flight !== null,
        this.autoStartedFor.has(`${pull.id}@${pull.headSha}`),
        keyConfigured,
      ),
      modelKeyConfigured: keyConfigured,
    };
  }

  /** Stored brief + status; no fact reads, no model call, no write. */
  async get(workspaceId: string, prId: string): Promise<BriefState> {
    const pull = await this.deps.repo.findPull(workspaceId, prId);
    if (!pull) throw new PullNotFound();
    const [record, status] = await Promise.all([this.deps.repo.find(prId), this.modelStatus(workspaceId)]);
    return this.state(pull, record ?? null, status?.keyConfigured === true);
  }

  /** Generate (or join the running generation of) the brief; resolves with the state afterwards. */
  async generate(workspaceId: string, prId: string, trigger: BriefTriggerId): Promise<BriefState> {
    // Join a running generation before any await: a concurrent caller always shares the run.
    const running = this.inflight.get(prId);
    if (running) {
      await running.promise;
      const joined = await this.deps.repo.findPull(workspaceId, prId);
      if (!joined) throw new PullNotFound();
      const joinedStatus = await this.modelStatus(workspaceId);
      return this.refreshed(joined, joinedStatus?.keyConfigured === true);
    }
    const pull = await this.deps.repo.findPull(workspaceId, prId);
    if (!pull) throw new PullNotFound();
    const record = (await this.deps.repo.find(prId)) ?? null;
    const status = await this.modelStatus(workspaceId);
    const keyConfigured = status?.keyConfigured === true;

    // Starting a run: no await between this re-check and the map write.
    const raced = this.inflight.get(prId);
    if (raced) {
      await raced.promise;
      return this.refreshed(pull, keyConfigured);
    }
    const key = `${prId}@${pull.headSha}`;
    if (trigger === 'auto') {
      // Not eligible (incl. no key): no write, no log line (AC38).
      if (!isAutoEligible(record, pull.headSha, false, this.autoStartedFor.has(key), keyConfigured)) {
        return this.state(pull, record, keyConfigured);
      }
      this.autoStartedFor.add(key);
    }
    const promise = this.run(pull, record, trigger, status);
    this.inflight.set(prId, { promise, trigger, headSha: pull.headSha });
    const tracked = promise.finally(() => {
      this.inflight.delete(prId);
    });
    tracked.catch((err: unknown) => this.deps.logError?.('brief.generate.failed', err));
    await promise;
    return this.refreshed(pull, keyConfigured);
  }

  private async refreshed(pull: PullInfo, keyConfigured: boolean): Promise<BriefState> {
    return this.state(pull, (await this.deps.repo.find(pull.id)) ?? null, keyConfigured);
  }

  private async run(
    pull: PullInfo,
    existing: BriefRecord | null,
    trigger: BriefTriggerId,
    status: BriefModelStatus | null,
  ): Promise<void> {
    const started = this.now().getTime();
    const timeoutMs = this.deps.timeoutMs ?? GENERATION_TIMEOUT_MS;
    const ctl = { cancelled: false, entered: false };
    let base: BriefRecord = existing ?? EMPTY;
    let line: Omit<BriefRunLogLine, 'durationMs'>;
    try {
      // Before any fact read, budget or model request (E31, NFR12).
      if (!status?.keyConfigured) {
        throw new BriefGenerationFailed('no_api_key', status ? { provider: status.provider, model: status.model } : null);
      }
      if (trigger === 'auto') {
        // Before the model call: NFR11 holds even if the server dies mid-run.
        base = { ...base, autoAttemptedSha: pull.headSha };
        await this.deps.repo.save(pull.id, base);
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const work = this.build(pull, trigger, started, timeoutMs, ctl);
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          ctl.cancelled = true;
          reject(new BriefGenerationFailed('timeout'));
        }, timeoutMs);
      });
      // The losing branch may reject later: record name/code only.
      work.catch((err: unknown) => {
        if (ctl.cancelled) this.deps.logError?.('brief.run.late_rejection', err);
      });
      let built: Awaited<typeof work>;
      try {
        built = await Promise.race([work, timeout]);
      } finally {
        if (timer) clearTimeout(timer);
      }
      const brief = built.brief;
      await this.deps.repo.save(pull.id, {
        brief,
        autoAttemptedSha: base.autoAttemptedSha,
        lastFailure: null,
      });
      line = {
        prId: pull.id,
        prNumber: pull.number,
        headSha: pull.headSha,
        trigger,
        provider: brief.provenance.provider,
        model: brief.provenance.model,
        outcome: 'ok',
        requests: built.requests,
        tokensIn: built.tokensIn,
        tokensOut: built.tokensOut,
        costUsd: built.costUsd,
        factsMissing: brief.provenance.factsMissing,
        factsShortened: brief.provenance.factsShortened,
        removedItems: brief.provenance.removedItems,
      };
    } catch (err) {
      ctl.cancelled = true;
      const reason: BriefFailureCode = err instanceof BriefGenerationFailed ? err.reason : 'provider_error';
      const model = err instanceof BriefGenerationFailed ? err.model : null;
      // Also without a stored brief: the client needs the failure to show the error and Retry (AC22).
      try {
        await this.deps.repo.save(pull.id, {
          ...base,
          lastFailure: { headSha: pull.headSha, trigger, reason, at: this.now().toISOString() },
        });
      } catch (saveErr) {
        this.deps.logError?.('brief.save_failure.failed', saveErr);
      }
      line = {
        prId: pull.id,
        prNumber: pull.number,
        headSha: pull.headSha,
        trigger,
        provider: model?.provider ?? null,
        model: model?.model ?? null,
        outcome: 'failed',
        reason,
        // No key: the provider never made a request, so nothing was answered (AC5).
        requests: reason === 'invalid_answer' ? 2 : ctl.entered && reason !== 'no_api_key' ? 1 : 0,
        tokensIn: null,
        tokensOut: null,
        costUsd: null,
        factsMissing: [],
        factsShortened: [],
        removedItems: 0,
      };
    }
    this.deps.log({ ...line, durationMs: this.now().getTime() - started });
  }

  private async build(
    pull: PullInfo,
    trigger: BriefTriggerId,
    started: number,
    timeoutMs: number,
    ctl: { cancelled: boolean; entered: boolean },
  ): Promise<{
    brief: StoredBrief;
    requests: number;
    tokensIn: number;
    tokensOut: number;
    costUsd: number | null;
  }> {
    const { repo, intent, blast, diff, context, issues, generator } = this.deps;
    const [intentR, blastR, diffR, rangesR, docsR, issueR] = await Promise.allSettled([
      intent.forPull(pull.workspaceId, pull.id),
      blast.forPull(pull.workspaceId, pull.id),
      diff.forPull(pull.workspaceId, pull.id),
      repo.changedRanges(pull.id),
      this.collectDocs(pull),
      issues.firstLinked({ owner: pull.owner, name: pull.name }, pull.number, pull.body ?? ''),
    ]);
    const intentFact = intentR.status === 'fulfilled' ? intentR.value : null;
    const blastFact = blastR.status === 'fulfilled' && blastAvailable(blastR.value) ? blastR.value : null;
    const diffFiles = diffR.status === 'fulfilled' ? diffR.value : [];
    const ranges = rangesR.status === 'fulfilled' ? rangesR.value : new Map();
    const docs = docsR.status === 'fulfilled' ? docsR.value : [];
    const issue = issueR.status === 'fulfilled' ? issueR.value : null;
    const description = (pull.body ?? '').trim().length > 0 ? (pull.body ?? '') : '';
    const anyRange = diffFiles.some((f) => (ranges.get(f.path) ?? []).length > 0);
    const earlier = intentFact !== null && intentFact.headSha !== pull.headSha;

    const report = factsReport({
      pr_title: true,
      pr_description: description.length > 0,
      intent: intentFact !== null,
      blast_radius: blastFact !== null,
      changed_files: diffFiles.length > 0,
      changed_line_ranges: anyRange,
      linked_issue: issue !== null,
      project_context: docs.length > 0,
    });

    const raw: BriefPromptInput = {
      title: pull.title,
      description,
      intent: intentFact,
      intentFromEarlierCommit: earlier,
      blast: blastFact ? { summary: blastFact.summary, callerFiles: unique(blastFact.callerFiles) } : null,
      files: diffFiles.map((f) => ({ ...f, ranges: ranges.get(f.path) ?? [] })),
      omitted: null,
      issue,
      docs,
      missing: report.missing,
    };
    const fit = fitBriefInput(raw, makeMeasure(this.deps.countTokens, this.deps.answerSchemaJson), FIRST_REQUEST_BUDGET);
    if (!fit.fits) throw new BriefGenerationFailed('budget_exceeded');

    const remaining = timeoutMs - (this.now().getTime() - started);
    ctl.entered = true;
    const res = await generator.generate(pull.workspaceId, buildBriefMessages(fit.input), {
      timeoutMs: Math.max(remaining, 1),
      sessionId: `brief-${pull.id}`,
    });
    if (ctl.cancelled) throw new BriefGenerationFailed('timeout');

    // Validation uses the full file list and ALL ranges, never the shortened prompt copy.
    const valid = validateAnswer(res.answer, {
      changed: new Set(diffFiles.map((f) => f.path)),
      blastFiles: new Set(blastFact ? [...blastFact.callerFiles, ...blastFact.symbolFiles] : []),
      ranges,
    });
    const brief: StoredBrief = {
      summary: valid.summary,
      risks: valid.risks,
      reviewFocus: valid.reviewFocus,
      provenance: {
        headSha: pull.headSha,
        trigger,
        generatedAt: this.now().toISOString(),
        provider: res.provider,
        model: res.model,
        factsUsed: report.used,
        factsMissing: report.missing,
        factsShortened: fit.shortened as BriefFactId[],
        intentFromEarlierCommit: earlier,
        omittedFiles: fit.input.omitted?.count ?? 0,
        removedItems: valid.removedItems,
      },
    };
    return { brief, requests: res.requests, tokensIn: res.tokensIn, tokensOut: res.tokensOut, costUsd: res.costUsd };
  }

  private async collectDocs(pull: PullInfo) {
    const agents = sortAgents(await this.deps.context.enabledAgents(pull.workspaceId));
    const settled = await Promise.allSettled(
      agents.map((a) =>
        this.deps.context.docsForAgent({
          workspaceId: pull.workspaceId,
          agentId: a.id,
          repoId: pull.repoId,
          repo: { owner: pull.owner, name: pull.name },
          prNumber: pull.number,
          headSha: pull.headSha,
        }),
      ),
    );
    return mergeContextDocs(settled.map((s) => (s.status === 'fulfilled' ? s.value : [])));
  }
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}
