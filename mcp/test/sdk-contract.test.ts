import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

async function connect(server: McpServer): Promise<Client> {
  const client = new Client({ name: 'test', version: '0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe('SDK 1.32 contract (spike)', () => {
  it('registerTool accepts title/description/inputSchema/annotations and lists them', async () => {
    const server = new McpServer({ name: 't', version: '0' }, { instructions: 'hello' });
    const inputSchema = { text: z.string().describe('Text') };
    server.registerTool(
      'echo',
      {
        title: 'Echo',
        description: 'Echo a value.',
        inputSchema,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (args) => ({ content: [{ type: 'text', text: args.text }] }),
    );
    const client = await connect(server);
    expect(client.getInstructions()).toBe('hello');
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(1);
    expect(tools[0]?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
    expect(tools[0]?.outputSchema).toBeUndefined();
    const res = await client.callTool({ name: 'echo', arguments: { text: 'x' } });
    expect(res.content).toEqual([{ type: 'text', text: 'x' }]);
  });

  it('progress notifications sent via extra.sendNotification reach onprogress', async () => {
    const server = new McpServer({ name: 't', version: '0' });
    server.registerTool('slow', { description: 'Slow.' }, async (extra) => {
      const token = extra._meta?.progressToken;
      expect(token).toBeDefined();
      for (const n of [1, 2]) {
        await extra.sendNotification({
          method: 'notifications/progress',
          params: { progressToken: token as string | number, progress: n, message: `step ${n}` },
        });
      }
      return { content: [{ type: 'text', text: 'done' }] };
    });
    const client = await connect(server);
    const seen: Array<{ progress: number; message?: string }> = [];
    await client.callTool({ name: 'slow', arguments: {} }, undefined, {
      onprogress: (p) => seen.push({ progress: p.progress, message: p.message }),
    });
    expect(seen).toEqual([
      { progress: 1, message: 'step 1' },
      { progress: 2, message: 'step 2' },
    ]);
  });

  it('Q7: a schema-invalid call is reported as an isError result, not a JSON-RPC error', async () => {
    const server = new McpServer({ name: 't', version: '0' });
    server.registerTool('n', { description: 'N.', inputSchema: { n: z.number().int().min(1) } }, () => ({
      content: [{ type: 'text', text: 'ok' }],
    }));
    const client = await connect(server);
    const res = await client.callTool({ name: 'n', arguments: { n: 'nope' } });
    expect(res.isError).toBe(true);
    expect(JSON.stringify(res.content)).toMatch(/Invalid arguments|invalid/i);
  });

  it('capabilities lack resources and prompts when none are registered', async () => {
    const server = new McpServer({ name: 't', version: '0' });
    server.registerTool('t', { description: 'T.' }, () => ({ content: [] }));
    const client = await connect(server);
    const caps = client.getServerCapabilities();
    expect(caps?.tools).toBeDefined();
    expect(caps?.resources).toBeUndefined();
    expect(caps?.prompts).toBeUndefined();
  });
});
