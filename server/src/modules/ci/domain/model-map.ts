/**
 * Static model → OpenRouter id table (plan P2). Deterministic and offline, so
 * Preview needs no key or network (NFR3). A new OpenAI/Anthropic model needs an
 * entry here, otherwise the export is blocked (AC41).
 */

const OPENAI_IDS = new Set([
  'gpt-5.5',
  'gpt-5.4',
  'gpt-5.4-mini',
  'gpt-5.4-nano',
  'gpt-5.1',
  'gpt-5',
  'gpt-4.1',
  'gpt-4.1-mini',
  'gpt-4o',
  'gpt-4o-mini',
]);

const ANTHROPIC_IDS: Record<string, string> = {
  'claude-3-5-sonnet-latest': 'anthropic/claude-3.5-sonnet',
  'claude-3-5-haiku-latest': 'anthropic/claude-3.5-haiku',
  'claude-3-opus-latest': 'anthropic/claude-3-opus',
};

export function toOpenRouterId(provider: string, model: string): string | null {
  const id = model.trim();
  if (!id) return null;
  switch (provider) {
    case 'openrouter':
      return id;
    case 'openai':
      return OPENAI_IDS.has(id) ? `openai/${id}` : null;
    case 'anthropic':
      return ANTHROPIC_IDS[id] ?? null;
    default:
      return null;
  }
}
