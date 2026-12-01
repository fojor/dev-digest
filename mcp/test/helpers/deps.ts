import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createApiClient, type FetchFn } from '../../src/api/client.js';
import { createResolver } from '../../src/api/resolve.js';
import { loadConfig } from '../../src/config.js';
import { noopLog } from '../../src/log.js';
import type { ToolDeps } from '../../src/tools/types.js';
import { makeClock } from './clock.js';
import { createFakeApi, type FakeApi, type FakeHandler } from './fake-api.js';

export interface TestDeps {
  deps: ToolDeps;
  api: FakeApi;
}

export function makeDeps(
  routes: Record<string, FakeHandler>,
  env: Record<string, string> = {},
  fetchImpl?: FetchFn,
): TestDeps {
  const api = createFakeApi(routes);
  const config = loadConfig(env);
  const clock = makeClock();
  const client = createApiClient({
    baseUrl: config.apiBaseUrl,
    fetch: fetchImpl ?? api.fetch,
    sleep: (ms) => clock.sleep(ms, new AbortController().signal),
  });
  const deps: ToolDeps = {
    api: client,
    resolver: createResolver({ api: client, now: clock.now }),
    now: clock.now,
    sleep: clock.sleep,
    config,
    log: noopLog,
  };
  return { deps, api };
}

export interface Extra {
  signal?: AbortSignal;
  _meta?: { progressToken?: string | number };
  sendNotification?: (n: unknown) => Promise<void>;
}

/** Calls a tool handler directly, bypassing the SDK's schema validation. */
export async function call(
  tool: { handler: (deps: ToolDeps) => unknown },
  deps: ToolDeps,
  args: Record<string, unknown>,
  extra: Extra = {},
): Promise<CallToolResult> {
  const handler = tool.handler(deps) as unknown as (a: unknown, e: unknown) => Promise<CallToolResult>;
  return handler(args, { signal: new AbortController().signal, ...extra });
}

export function text(result: CallToolResult): string {
  const first = result.content[0];
  return first && first.type === 'text' ? first.text : '';
}

// eslint-friendly loose JSON access for assertions only
export function json(result: CallToolResult): Record<string, any> {
  return JSON.parse(text(result)) as Record<string, any>;
}
