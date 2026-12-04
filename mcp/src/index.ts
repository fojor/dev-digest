import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createApiClient } from './api/client.js';
import { createResolver } from './api/resolve.js';
import { ConfigInvalid, loadConfig } from './config.js';
import { log } from './log.js';
import { createServer } from './server.js';

// stdout is the protocol channel: everything below logs to stderr only.
process.on('unhandledRejection', (reason) => log('error', 'unhandledRejection', { reason: String(reason) }));
process.on('uncaughtException', (err) => log('error', 'uncaughtException', { error: err.message }));

let config;
try {
  // Exactly the two documented variables are read from the environment.
  config = loadConfig({
    DEVDIGEST_API_URL: process.env.DEVDIGEST_API_URL,
    DEVDIGEST_MCP_RUN_TIMEOUT_MS: process.env.DEVDIGEST_MCP_RUN_TIMEOUT_MS,
  });
} catch (err) {
  const message = err instanceof ConfigInvalid ? err.message : String(err);
  process.stderr.write(`devdigest-mcp: invalid configuration: ${message}\n`);
  process.exit(1);
}

const now = (): number => Date.now();

const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

const api = createApiClient({
  baseUrl: config.apiBaseUrl,
  fetch: globalThis.fetch,
  sleep: (ms) => sleep(ms, new AbortController().signal),
});

const server = createServer({ api, resolver: createResolver({ api, now }), now, sleep, config, log });
await server.connect(new StdioServerTransport());
log('info', 'devdigest-mcp ready', { api: api.baseUrl });
