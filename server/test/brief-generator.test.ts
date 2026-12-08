import { describe, it, expect, vi } from 'vitest';
import type { LLMProvider, StructuredRequest } from '@devdigest/shared';
import { LlmBriefGenerator } from '../src/modules/brief/infrastructure/brief-generator.js';
import { BriefGenerationFailed } from '../src/modules/brief/domain/errors.js';
import { ExternalServiceError, ConfigError } from '../src/platform/errors.js';

const OK = { summary: 's', risks: [], review_focus: [] };
const MSGS = [{ role: 'user' as const, content: 'hi' }];

function make(complete: (req: StructuredRequest<unknown>) => Promise<unknown>, logError = vi.fn()) {
  const requests: StructuredRequest<unknown>[] = [];
  const llm = {
    id: 'openai',
    completeStructured: (req: StructuredRequest<unknown>) => {
      requests.push(req);
      return complete(req);
    },
  } as unknown as LLMProvider;
  const gen = new LlmBriefGenerator({
    resolveModel: async () => ({ provider: 'openai', model: 'gpt-4.1' }),
    llmFor: async () => llm,
    logError,
  });
  return { gen, requests, logError };
}

const call = (g: LlmBriefGenerator, timeoutMs = 1000) => g.generate('ws', MSGS, { timeoutMs, sessionId: 's1' });

describe('LlmBriefGenerator', () => {
  it('AC10/AC5: uses the resolved model, one repeat max, 1,200 tokens; requests = attempts', async () => {
    const { gen, requests } = make(async () => ({ data: OK, model: 'gpt-4.1', tokensIn: 1, tokensOut: 2, costUsd: 0.1, raw: '', attempts: 2 }));
    const r = await call(gen);
    expect(requests[0]).toMatchObject({ model: 'gpt-4.1', maxRetries: 1, maxTokens: 1200, schemaName: 'PrBriefAnswer', temperature: 0 });
    expect(r).toMatchObject({ provider: 'openai', model: 'gpt-4.1', requests: 2 });
    expect(r.answer.summary).toBe('s');
  });

  it.each([
    new ExternalServiceError('OpenAI structured output failed schema validation'),
    new ExternalServiceError('Anthropic structured output failed schema validation'),
    new Error('OpenRouter structured output failed schema validation for PrBriefAnswer'),
  ])('AC14/E17: %s → invalid_answer', async (err) => {
    const { gen } = make(async () => { throw err; });
    await expect(call(gen)).rejects.toMatchObject({ reason: 'invalid_answer' });
  });

  it('a 503 mentioning json is a provider_error', async () => {
    const { gen } = make(async () => { throw new ExternalServiceError('503 upstream json gateway'); });
    await expect(call(gen)).rejects.toMatchObject({ reason: 'provider_error' });
  });

  it('AC22: config_error → no_api_key; a hang → timeout', async () => {
    const a = make(async () => { throw new ConfigError('no key'); });
    await expect(call(a.gen)).rejects.toMatchObject({ reason: 'no_api_key' });
    const b = make(() => new Promise(() => undefined));
    await expect(call(b.gen, 20)).rejects.toMatchObject({ reason: 'timeout' });
  });

  it('NFR8: provider text never reaches the thrown error or the late-rejection log', async () => {
    const secret = `sk-${'a1B2'.repeat(8)}`;
    let rejectLate!: (e: unknown) => void;
    const { gen, logError } = make(() => new Promise((_, rej) => { rejectLate = rej; }));
    const err = await call(gen, 10).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BriefGenerationFailed);
    expect(JSON.stringify(err) + String((err as Error).message)).not.toContain(secret);
    rejectLate(new Error(`bad key ${secret}`));
    await new Promise((r) => setImmediate(r));
    expect(logError).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logError.mock.calls)).not.toContain(secret);
  });
});
