// Manual smoke test against a RUNNING stack (./scripts/dev.sh). Never run in CI.
//   npx tsx test/live.smoke.ts <owner/name> <pr_number> [--run <agentId>]
// run_agent_on_pr starts a real, paid LLM review, so it only runs with --run.
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const [repo, prArg, flag, agentId] = process.argv.slice(2);
const prNumber = Number(prArg);
if (!repo || !Number.isInteger(prNumber) || prNumber < 1) {
  process.stderr.write('usage: npx tsx test/live.smoke.ts <owner/name> <pr_number> [--run <agentId>]\n');
  process.exit(2);
}

const pkgDir = fileURLToPath(new URL('..', import.meta.url));
const client = new Client({ name: 'live-smoke', version: '0' });
await client.connect(
  new StdioClientTransport({
    command: fileURLToPath(new URL('../node_modules/.bin/tsx', import.meta.url)),
    args: ['--tsconfig', 'tsconfig.json', 'src/index.ts'],
    cwd: pkgDir,
    env: {
      PATH: process.env.PATH ?? '',
      DEVDIGEST_API_URL: process.env.DEVDIGEST_API_URL ?? 'http://127.0.0.1:3001',
    },
  }),
);

async function show(name: string, args: Record<string, unknown>): Promise<void> {
  const res = await client.callTool({ name, arguments: args });
  const first = Array.isArray(res.content) ? (res.content[0] as { type: string; text?: string } | undefined) : undefined;
  const text = first?.type === 'text' ? (first.text ?? '') : '';
  process.stdout.write(`\n== ${name} ${JSON.stringify(args)} -> ${res.isError ? 'ERROR' : 'ok'} (${text.length} chars)\n${text}\n`);
}

try {
  await show('list_agents', {});
  await show('get_findings', { repo, pr_number: prNumber });
  await show('get_conventions', { repo });
  if (flag === '--run' && agentId) {
    await show('run_agent_on_pr', { repo, pr_number: prNumber, agent: agentId });
  } else {
    process.stdout.write('\n(run_agent_on_pr skipped: pass --run <agentId> to start a paid review)\n');
  }
} finally {
  await client.close();
}
