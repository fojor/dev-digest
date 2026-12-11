import { describe, it, expect } from 'vitest';
import { renderSkillBlock, reviewPullRequest } from '@devdigest/reviewer-core';
import type {
  CompletionRequest,
  CompletionResult,
  LLMProvider,
  ModelInfo,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { RunExecutor } from '../src/modules/eval/application/run-executor.js';
import { buildAgentConfig } from '../src/modules/eval/application/owner-config.js';
import type { EvalEngine } from '../src/modules/eval/domain/ports.js';
import type { FrozenCase } from '../src/modules/eval/domain/types.js';
import { FakeRunsRepo, agentSource, clock, hasher } from './helpers/eval-fakes.js';

const BASELINE = 'You are a careful reviewer.';
const MODIFIED = 'You are a careful reviewer. Be brief.';
const BAD = 'Only report style nits and ignore everything else.';

/** Deterministic LLM whose findings depend on the system prompt; records every call. */
class PromptSensitiveLLM implements LLMProvider {
  readonly id = 'openrouter' as const;
  calls = 0;
  async listModels(): Promise<ModelInfo[]> {
    return [];
  }
  async complete(_req: CompletionRequest): Promise<CompletionResult> {
    throw new Error('complete is not used');
  }
  async embed(): Promise<number[][]> {
    throw new Error('embed is not used');
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls++;
    const system = req.messages.find((m) => m.role === 'system')?.content ?? '';
    const all = req.messages.map((m) => m.content).join('\n');
    const files = [...all.matchAll(/^diff --git a\/(\S+) b\//gm)].map((m) => m[1]!);
    const finding = (file: string, line: number, title: string) => ({
      id: `${file}:${line}`,
      severity: 'WARNING',
      category: 'bug',
      title,
      file,
      start_line: line,
      end_line: line,
      rationale: 'r',
      confidence: 0.9,
    });
    let findings: ReturnType<typeof finding>[] = [];
    if (system.includes('Only report style nits')) findings = [];
    else if (system.includes('Be brief')) {
      findings = files
        .filter((f) => Number(/f(\d+)/.exec(f)?.[1]) <= 5)
        .map((f) => finding(f, 2, 'planted'))
        .concat(files.slice(0, 1).map((f) => finding(f, 4, 'unlabelled')));
    } else findings = files.map((f) => finding(f, 2, 'planted'));
    const data = {
      verdict: 'comment',
      summary: 's',
      score: findings.length ? 50 : 95,
      findings,
    };
    const parsed = (req.schema as { parse(v: unknown): T }).parse(data);
    return { data: parsed, model: req.model, tokensIn: 10, tokensOut: 5, costUsd: 0.001, raw: '{}', attempts: 1 };
  }
}

const SECRET_FIXTURE = `const key = '${'sk_' + 'live_' + 'x'.repeat(24)}';`; // built at runtime (C11)

const caseDiff = (n: number) =>
  `diff --git a/src/f${n}.ts b/src/f${n}.ts\n--- a/src/f${n}.ts\n+++ b/src/f${n}.ts\n@@ -1,3 +1,4 @@\n a\n+${n === 1 ? SECRET_FIXTURE : 'const b = 1;'}\n c\n d\n`;

const frozenCases = (): FrozenCase[] =>
  Array.from({ length: 8 }, (_, i) => {
    const n = i + 1;
    return {
      caseId: `c${n}`,
      caseName: `case-${n}`,
      position: i,
      input: {
        diff: caseDiff(n),
        files: [`src/f${n}.ts`],
        meta: { repo: 'o/n', prNumber: n, title: `PR ${n}`, base: 'main', headSha: 'abc' },
      },
      expectations: [{ kind: 'must_find' as const, file: `src/f${n}.ts`, startLine: 2, endLine: 2 }],
      fingerprint: `fp${n}`,
    };
  });

async function runWith(systemPrompt: string, llm: PromptSensitiveLLM) {
  const runs = new FakeRunsRepo();
  const config = buildAgentConfig(agentSource('a1', { systemPrompt }), hasher);
  const created = await runs.createFrozenRun(
    {
      workspaceId: 'w',
      owner: { kind: 'agent', id: 'a1' },
      scope: 'full',
      caseId: null,
      datasetVersion: 'ds-111111',
      config,
      configVersion: 1,
    },
    frozenCases(),
  );
  if ('conflict' in created) throw new Error('unexpected');
  // Engine adapter shaped like the container's: only frozen values reach reviewPullRequest.
  const engine: EvalEngine = {
    review: async (input) => {
      const outcome = await reviewPullRequest({
        systemPrompt: input.systemPrompt,
        model: input.model,
        strategy: input.strategy,
        skills: input.skills,
        diff: input.diff,
        prDescription: input.prDescription,
        task: input.task,
        llm: input.llm,
        sessionId: input.sessionId,
      });
      return {
        findings: outcome.review.findings.map((f) => ({
          file: f.file,
          startLine: f.start_line,
          endLine: f.end_line,
          title: f.title,
          severity: f.severity,
          category: f.category,
          rationale: f.rationale,
        })),
        dropped: outcome.dropped.map((d) => ({
          finding: { file: d.finding.file, startLine: d.finding.start_line, endLine: d.finding.end_line, title: d.finding.title },
          reason: d.reason,
        })),
        tokensIn: outcome.tokensIn,
        tokensOut: outcome.tokensOut,
        costUsd: outcome.costUsd,
      };
    },
  };
  const executor = new RunExecutor({
    runs,
    engine,
    llm: { resolve: async () => llm },
    parseDiff: parseUnifiedDiff,
    renderSkill: (s) => renderSkillBlock({ name: s.name, description: '', body: s.body }),
    clock: clock(),
    log: { info: () => undefined, error: () => undefined },
  });
  await executor.execute(created.run);
  return runs.runs.get(created.run.id)!;
}

describe('eval sensitivity (AC-47): the real executor and engine tell prompts apart', () => {
  it('a bad prompt scores lower recall than baseline; a modified prompt changes a metric', async () => {
    const llm = new PromptSensitiveLLM();
    const base = await runWith(BASELINE, llm);
    const modified = await runWith(MODIFIED, llm);
    const bad = await runWith(BAD, llm);

    expect([base.status, modified.status, bad.status]).toEqual(['completed', 'completed', 'completed']);
    expect(base.metrics!.recall).toBe(1);
    expect(bad.metrics!.recall).toBe(0);
    expect(bad.metrics!.recall!).toBeLessThan(base.metrics!.recall!);
    expect(modified.metrics!.recall).toBe(5 / 8);
    expect(modified.metrics!.precision).not.toBe(base.metrics!.precision);
    expect(llm.calls).toBe(24); // only the injected fake provider was ever called: no network
  });
});
