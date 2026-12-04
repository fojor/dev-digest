import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { describe, expect, it, vi } from 'vitest';

const pkgDir = fileURLToPath(new URL('..', import.meta.url));
const tsx = fileURLToPath(new URL('../node_modules/.bin/tsx', import.meta.url));

function transport(env: Record<string, string>): StdioClientTransport {
  return new StdioClientTransport({
    command: tsx,
    args: ['--tsconfig', 'tsconfig.json', 'src/index.ts'],
    cwd: pkgDir,
    env: { PATH: process.env.PATH ?? '', ...env },
    stderr: 'pipe',
  });
}

describe('stdio entry (AC17, hermetic: no API call needed)', () => {
  it('initialize + tools/list over a real child process; alias resolves at runtime', async () => {
    const client = new Client({ name: 'smoke', version: '0' });
    await client.connect(transport({ DEVDIGEST_API_URL: 'http://127.0.0.1:9' }));
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toEqual([
        'list_agents', 'run_agent_on_pr', 'get_findings', 'get_conventions', 'get_blast_radius',
      ]);
      // a tool that reaches for the (dead) API proves the contract imports load and the error is actionable
      const res = await client.callTool({ name: 'list_agents', arguments: {} });
      expect(res.isError).toBe(true);
      expect(JSON.stringify(res.content)).toContain('http://127.0.0.1:9');
    } finally {
      await client.close();
    }
  }, 30_000);

  it('a non-loopback API URL makes startup fail with a message on stderr', async () => {
    const t = transport({ DEVDIGEST_API_URL: 'http://example.com:3001' });
    let stderr = '';
    t.stderr?.on('data', (d: Buffer) => {
      stderr += d.toString();
    });
    const err = await new Client({ name: 'smoke', version: '0' }).connect(t).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(err).toBeDefined();
    await vi.waitFor(() => {
      expect(stderr).toContain('invalid configuration');
      expect(stderr).toContain('example.com');
    });
    await t.close().catch(() => undefined);
  }, 30_000);
});
