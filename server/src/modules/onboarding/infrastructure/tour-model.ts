import { z } from 'zod';
import type { ChatMessage, LLMProvider } from '@devdigest/shared';
import { wrapUntrusted } from '@devdigest/reviewer-core';
import { loadPromptTemplate } from '../../../platform/prompts.js';
import { GenerationFailed } from '../domain/errors.js';
import { fitFactsToBudget } from '../domain/facts.js';
import type { TourModel } from '../domain/ports.js';
import { GENERATION_TIMEOUT_MS, TOKEN_LIMIT, TOKEN_TARGET } from '../domain/policies.js';
import type { FailureReason, ModelChoice, RepoFacts } from '../domain/types.js';

type ProviderId = LLMProvider['id'];

export interface TourModelDeps {
  /** The Onboarding Tour model chosen in Settings (workspace override, else default). */
  resolveModel(workspaceId: string): Promise<ModelChoice & { provider: ProviderId }>;
  llmFor(provider: ProviderId): Promise<LLMProvider>;
  countTokens(text: string): number;
}

/** Each section stays loose here: a mistyped section is marked failed by the domain, not by the schema. */
const TourDraftSchema = z.object({
  architecture: z.unknown().optional(),
  critical_paths: z.unknown().optional(),
  run_locally: z.unknown().optional(),
  reading_path: z.unknown().optional(),
});

const PROMPT_FILE = 'onboarding.system.md';

/** Repo text must never close our delimiter, in any spelling. */
const neutralize = (text: string) => text.replace(/<\/\s*untrusted\s*>/gi, '<\\/untrusted>');
const wrap = (label: string, text: string) =>
  wrapUntrusted(label.replace(/[^A-Za-z0-9._/:-]/g, '_'), neutralize(text));

export function renderUserMessage(f: RepoFacts): string {
  const sections: string[] = [`## Repository\n${wrap('repo-name', f.repoFullName)}\nIndexed commit: ${f.sha}`];
  if (f.listing.length) sections.push(`## Layout\n${wrap('repo-layout', f.listing.join('\n'))}`);
  if (f.ranked.length) sections.push(`## Most central files\n${wrap('repo-ranked', f.ranked.join('\n'))}`);
  if (f.chains.length) {
    sections.push(`## Critical call chains\n${wrap('repo-chains', f.chains.map((c) => c.join(' -> ')).join('\n'))}`);
  }
  if (f.repoMap) sections.push(`## Repo map\n${wrap('repo-map', f.repoMap)}`);
  if (f.files.length) {
    const parts = f.files.map((x) => `### ${x.kind}\n${wrap(`repo-file:${x.path}`, x.content)}`);
    sections.push(`## File excerpts\n${parts.join('\n\n')}`);
  }
  return sections.join('\n\n');
}

function reasonFor(err: unknown): FailureReason {
  if (err instanceof GenerationFailed) return err.reason;
  const e = err as { code?: unknown; name?: unknown; message?: unknown } | null;
  if (e?.code === 'config_error') return 'no_credentials';
  const text = `${String(e?.name ?? '')} ${String(e?.message ?? '')}`;
  if (/zod|schema|parse|json/i.test(text)) return 'unreadable_answer';
  return 'model_unavailable';
}

/** The one structured completion of a generation (no retries, bounded by the remaining deadline). */
export class LlmTourModel implements TourModel {
  constructor(private readonly deps: TourModelDeps) {}

  async generate(input: {
    workspaceId: string;
    facts: RepoFacts;
    timeoutMs: number;
  }): Promise<{ model: string; draft: unknown }> {
    const timeoutMs = Math.min(input.timeoutMs, GENERATION_TIMEOUT_MS);
    const system = await loadPromptTemplate(PROMPT_FILE);
    const count = (t: string) => this.deps.countTokens(t);
    const facts = fitFactsToBudget(input.facts, (f) => `${system}\n${renderUserMessage(f)}`, count, TOKEN_TARGET);
    const user = renderUserMessage(facts);
    if (count(`${system}\n${user}`) > TOKEN_LIMIT) throw new GenerationFailed('internal_error');
    const messages: ChatMessage[] = [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { provider, model } = await this.deps.resolveModel(input.workspaceId);
      const llm = await this.deps.llmFor(provider);
      const call = llm.completeStructured({
        model,
        schema: TourDraftSchema,
        schemaName: 'OnboardingTourDraft',
        messages,
        temperature: 0,
        maxRetries: 0,
        timeoutMs,
      });
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new GenerationFailed('timeout')), timeoutMs);
      });
      // A call that loses the race must not surface later as an unhandled rejection.
      call.catch(() => undefined);
      const res = await Promise.race([call, timeout]);
      return { model: res.model, draft: res.data };
    } catch (err) {
      throw new GenerationFailed(reasonFor(err));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
