import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { toToolError, type ErrorContext } from '../errors.js';
import { fail } from '../format/result.js';
import type { ToolDeps } from './types.js';

/**
 * Runs a handler body; anything thrown becomes an actionable `isError` result, so handlers
 * never throw into the SDK. `ctx` is mutable: the body fills in repo/PR once resolved.
 */
export async function guarded(
  deps: ToolDeps,
  ctx: ErrorContext,
  body: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    return await body();
  } catch (err) {
    deps.log('warn', 'tool call failed', { error: err instanceof Error ? err.name : 'unknown' });
    return fail(toToolError(err, ctx));
  }
}
