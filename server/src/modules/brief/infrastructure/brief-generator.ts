import type { LLMProvider } from '@devdigest/shared';
import type { BriefGenerator } from '../domain/ports.js';
import type { BriefFailureCode, BriefMessage, GeneratorResult } from '../domain/types.js';
import { BriefGenerationFailed } from '../domain/errors.js';
import { BRIEF_ANSWER_SCHEMA_NAME, BriefAnswer, toAnswerEntity } from './brief-answer.schema.js';

type ProviderId = LLMProvider['id'];

export interface BriefGeneratorDeps {
  /** The `risk_brief` model chosen in Settings (workspace override, else default). */
  resolveModel(workspaceId: string): Promise<{ provider: ProviderId; model: string }>;
  llmFor(provider: ProviderId): Promise<LLMProvider>;
  /** Records a failure nobody awaits; receives only `{ name, code }`, never provider text. */
  logError?(event: string, err: unknown): void;
}

export const MAX_ANSWER_TOKENS = 1200;

const SCHEMA_FAILURE = /structured output failed schema validation/i;

function reasonFor(err: unknown): BriefFailureCode {
  if (err instanceof BriefGenerationFailed) return err.reason;
  const e = err as { code?: unknown; message?: unknown } | null;
  if (e?.code === 'config_error') return 'no_api_key';
  if (SCHEMA_FAILURE.test(String(e?.message ?? ''))) return 'invalid_answer';
  return 'provider_error';
}

function safeFields(err: unknown): { name: string | undefined; code: unknown } {
  const e = err as { name?: unknown; code?: unknown } | null;
  return { name: typeof e?.name === 'string' ? e.name : undefined, code: e?.code };
}

/** The structured completion of one brief: one request, at most one repeat on a shape mismatch. */
export class LlmBriefGenerator implements BriefGenerator {
  constructor(private readonly deps: BriefGeneratorDeps) {}

  async generate(
    workspaceId: string,
    messages: BriefMessage[],
    opts: { timeoutMs: number; sessionId: string },
  ): Promise<GeneratorResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resolved: { provider: ProviderId; model: string } | null = null;
    let timedOut = false;
    try {
      const { provider, model } = await this.deps.resolveModel(workspaceId);
      resolved = { provider, model };
      const llm = await this.deps.llmFor(provider);
      const call = llm.completeStructured({
        model,
        schema: BriefAnswer,
        schemaName: BRIEF_ANSWER_SCHEMA_NAME,
        messages,
        temperature: 0,
        maxRetries: 1,
        maxTokens: MAX_ANSWER_TOKENS,
        timeoutMs: opts.timeoutMs,
        sessionId: opts.sessionId,
      });
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new BriefGenerationFailed('timeout'));
        }, opts.timeoutMs);
      });
      call.catch((err: unknown) => {
        if (timedOut) this.deps.logError?.('brief.generator.late_rejection', safeFields(err));
      });
      const res = await Promise.race([call, timeout]);
      return {
        answer: toAnswerEntity(res.data),
        provider,
        model: res.model,
        tokensIn: res.tokensIn,
        tokensOut: res.tokensOut,
        costUsd: res.costUsd,
        requests: res.attempts,
      };
    } catch (err) {
      throw new BriefGenerationFailed(reasonFor(err), resolved);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
