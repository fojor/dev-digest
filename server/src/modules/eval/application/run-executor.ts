import type { LLMProvider } from '@devdigest/shared';
import { aggregateRun, sumCost } from '../domain/metrics.js';
import type {
  Clock,
  DiffParser,
  EvalEngine,
  EvalEngineInput,
  EvalRunsRepository,
  LlmResolver,
} from '../domain/ports.js';
import { finalStatus } from '../domain/run-state.js';
import { scoreCase } from '../domain/scoring.js';
import type { CaseResult, EvalRun, FrozenCase, RunConfig } from '../domain/types.js';

export const DEFAULT_CASE_TIMEOUT_MS = 120_000;

/** Logs carry ids, statuses and error codes only — never diffs, PR text or model output (C15). */
export interface EvalLog {
  info(msg: string, ctx: Record<string, string | number>): void;
  error(msg: string, ctx: Record<string, string | number>): void;
}

export interface RunExecutorDeps {
  runs: EvalRunsRepository;
  engine: EvalEngine;
  llm: LlmResolver;
  parseDiff: DiffParser['parse'];
  /** Renders one skill block exactly like the review engine does. */
  renderSkill: (skill: { name: string; body: string }) => string;
  clock: Clock;
  log: EvalLog;
  /** Per-case budget; injectable for tests. */
  timeoutMs?: number;
}

class CaseTimeout extends Error {
  constructor() {
    super('timeout');
  }
}

const ERROR_MAX_CHARS = 300;

function reasonOf(err: unknown): string {
  if (err instanceof CaseTimeout) return 'timeout';
  const msg = err instanceof Error ? err.message : 'engine error';
  return msg.slice(0, ERROR_MAX_CHARS) || 'engine error';
}

function providerOf(config: RunConfig) {
  return config.kind === 'agent' ? config.provider : config.hostAgent.provider;
}

/** Everything the engine is allowed to see comes from the frozen run (AC-18, AC-79). */
function frozenSettings(config: RunConfig, render: RunExecutorDeps['renderSkill']) {
  if (config.kind === 'agent') {
    return {
      systemPrompt: config.systemPrompt,
      model: config.model,
      strategy: config.strategy,
      skills: config.skills
        .filter((s): s is typeof s & { body: string } => typeof s.body === 'string')
        .map((s) => render({ name: s.name, body: s.body })),
    };
  }
  return {
    systemPrompt: config.hostAgent.systemPrompt,
    model: config.hostAgent.model,
    strategy: config.hostAgent.strategy,
    skills: [render({ name: config.skillName ?? config.skillId, body: config.skillBody })],
  };
}

/**
 * Background execution of one frozen run. Cases run sequentially. Every write reports whether
 * a row changed; `false` means the run was deleted with its owner (D11) and the executor
 * returns at once — no further engine call, write, throw or error log (C14).
 */
export class RunExecutor {
  constructor(private readonly d: RunExecutorDeps) {}

  async execute(run: EvalRun): Promise<void> {
    try {
      await this.run(run);
    } catch (err) {
      // Unexpected failure (e.g. the database): record it and try to close the run.
      this.d.log.error('eval.run.crashed', { runId: run.id, code: reasonOf(err).slice(0, 80) });
      await this.d.runs.fail(run.id, 'internal error').catch(() => false);
    }
  }

  private gone(runId: string): void {
    this.d.log.info('eval.run.gone', { runId });
  }

  private async run(run: EvalRun): Promise<void> {
    const { runs } = this.d;
    if (!(await runs.markRunning(run.id))) return this.gone(run.id);

    let llm: LLMProvider;
    try {
      llm = await this.d.llm.resolve(providerOf(run.config));
    } catch (err) {
      await runs.fail(run.id, reasonOf(err)); // false = run gone; nothing more to do
      return;
    }

    const frozen = await runs.frozenCases(run.id);
    const settings = frozenSettings(run.config, this.d.renderSkill);
    const results: CaseResult[] = [];

    for (const [i, fc] of frozen.entries()) {
      const result = await this.runCase(run, fc, settings, llm);
      results.push(result);
      if (!(await runs.saveCaseResult(run.id, result, i + 1))) return this.gone(run.id);
    }

    const status = finalStatus(results);
    const done = await runs.complete(
      run.id,
      status,
      aggregateRun(results),
      sumCost(results),
      status === 'failed' ? 'All cases errored' : undefined,
    );
    if (!done) return this.gone(run.id);
    this.d.log.info('eval.run.finished', { runId: run.id, status, cases: results.length });
  }

  private async runCase(
    run: EvalRun,
    fc: FrozenCase,
    settings: ReturnType<typeof frozenSettings>,
    llm: LLMProvider,
  ): Promise<CaseResult> {
    const started = this.d.clock.now().getTime();
    const base = { caseId: fc.caseId, caseName: fc.caseName, position: fc.position };
    const timeoutMs = this.d.timeoutMs ?? DEFAULT_CASE_TIMEOUT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const meta = fc.input.meta;
      const input: EvalEngineInput = {
        ...settings,
        diff: this.d.parseDiff(fc.input.diff),
        ...(meta.body ? { prDescription: meta.body } : {}),
        task: `Review PR #${meta.prNumber}: ${meta.title}`,
        llm,
        sessionId: `eval:${run.id}:${fc.caseId}`,
      };
      const engineCall = this.d.engine.review(input);
      engineCall.catch(() => undefined); // a late rejection after the timeout must not go unhandled (C6)
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new CaseTimeout()), timeoutMs);
      });
      const out = await Promise.race([engineCall, timeout]);
      const scored = scoreCase(fc.expectations, out.findings);
      return {
        ...base,
        status: scored.status,
        expectations: scored.expectations,
        findings: scored.findings,
        dropped: out.dropped,
        durationMs: this.d.clock.now().getTime() - started,
        tokensIn: out.tokensIn,
        tokensOut: out.tokensOut,
        costUsd: out.costUsd,
      };
    } catch (err) {
      const error = reasonOf(err);
      this.d.log.info('eval.case.errored', {
        runId: run.id,
        caseId: fc.caseId,
        code: err instanceof CaseTimeout ? 'timeout' : 'engine_error',
      });
      return {
        ...base,
        status: 'errored',
        error,
        expectations: fc.expectations.map((e) => ({ ...e, matchedFindingIndex: null })),
        findings: [],
        dropped: [],
        durationMs: this.d.clock.now().getTime() - started,
        tokensIn: null,
        tokensOut: null,
        costUsd: null,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
