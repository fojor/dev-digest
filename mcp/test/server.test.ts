import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { INSTRUCTIONS } from '../src/instructions.js';
import { createServer } from '../src/server.js';
import { makeDeps } from './helpers/deps.js';
import type { FakeHandler } from './helpers/fake-api.js';
import { sseResponse } from './helpers/fake-api.js';
import { agent, blast, candidate, finding, pull, repo, review, run, UUID_A } from './helpers/fixtures.js';

const ORDER = ['list_agents', 'run_agent_on_pr', 'get_findings', 'get_conventions', 'get_blast_radius'];

function baseRoutes(): Record<string, FakeHandler> {
  let posted = false;
  let polls = 0;
  return {
    'GET /agents': { json: [agent()] },
    'GET /repos': { json: [repo()] },
    'GET /repos/:id/pulls': { json: [pull(3)] },
    'GET /repos/:id/conventions': {
      json: { scan: { scanned_at: '2026-11-30T10:00:00Z', sample_count: 3 }, scanning: false, candidates: [candidate()] },
    },
    'GET /pulls/:id/runs': () => {
      if (!posted) return { json: [] };
      return { json: [run(polls++ < 2 ? { status: 'running' } : {})] };
    },
    'POST /pulls/:id/review': () => {
      posted = true;
      return { json: { pr_id: 'pr-3', runs: [{ run_id: 'run-1', agent_id: UUID_A, agent_name: 'Security Reviewer' }], reviews: [] } };
    },
    'GET /runs/:id/events': { status: 404, json: { error: { code: 'not_found', message: 'x' } } },
    'GET /pulls/:id/reviews': { json: [review()] },
  };
}

async function connect(routes = baseRoutes()) {
  const { deps, api } = makeDeps(routes);
  const server = createServer(deps);
  const client = new Client({ name: 'test', version: '0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, api };
}

const textOf = (r: CallToolResult): string => {
  const c = r.content[0];
  return c && c.type === 'text' ? c.text : '';
};
const jsonOf = (r: CallToolResult): Record<string, any> => JSON.parse(textOf(r)) as Record<string, any>;
const callTool = (client: Client, name: string, args: Record<string, unknown>) =>
  client.callTool({ name, arguments: args }) as Promise<CallToolResult>;

describe('server surface', () => {
  it('AC1: five tools in a fixed order, no outputSchema or _meta, tools capability only', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(ORDER);
    for (const t of tools) {
      expect(t.outputSchema).toBeUndefined();
      expect(t._meta).toBeUndefined();
    }
    const caps = client.getServerCapabilities() ?? {};
    expect(Object.keys(caps)).toEqual(['tools']);
    expect(client.getServerVersion()?.name).toBe('devdigest');
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
  });

  it('AC2: annotations', async () => {
    const { tools } = await (await connect()).client.listTools();
    for (const t of tools) {
      if (t.name === 'run_agent_on_pr') {
        expect(t.annotations).toEqual({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true });
      } else {
        expect(t.annotations).toEqual({ readOnlyHint: true, openWorldHint: false });
      }
    }
  });

  it('AC3: token economy limits', async () => {
    const { client } = await connect();
    const lines = INSTRUCTIONS.split('\n');
    expect(lines.length).toBeLessThanOrEqual(7);
    expect(INSTRUCTIONS.length).toBeLessThanOrEqual(750);
    expect(INSTRUCTIONS).toContain('never invent or guess findings');
    expect(INSTRUCTIONS).toContain("If the user names no repo, use the current git origin's owner/name.");
    const listed = await client.listTools();
    for (const t of listed.tools) {
      expect(t.description?.length ?? 0).toBeLessThanOrEqual(200);
      expect((t.description ?? '').match(/[.!?](\s|$)/g)?.length ?? 0).toBe(1); // exactly one sentence
      const props = (t.inputSchema.properties ?? {}) as Record<string, { description?: string }>;
      for (const [name, p] of Object.entries(props)) {
        expect(p.description, `${t.name}.${name} has a description`).toBeTruthy();
        expect((p.description ?? '').length, `${t.name}.${name}`).toBeLessThanOrEqual(60);
      }
    }
    expect(JSON.stringify(listed).length).toBeLessThanOrEqual(5000);
  });

  it('AC4: flat arguments only', async () => {
    const { tools } = await (await connect()).client.listTools();
    for (const t of tools) {
      const props = (t.inputSchema.properties ?? {}) as Record<string, { type?: string; items?: { type?: string } }>;
      for (const [name, p] of Object.entries(props)) {
        expect(['string', 'number', 'integer', 'boolean', 'array'], `${t.name}.${name}`).toContain(p.type);
        if (p.type === 'array') expect(p.items?.type).toBe('string');
      }
    }
    const run = tools.find((t) => t.name === 'run_agent_on_pr');
    expect(Object.keys(run?.inputSchema.properties ?? {})).toEqual(['repo', 'pr_number', 'agent', 'min_severity']);
  });

  it('Q7: a schema-invalid call comes back as an isError result', async () => {
    const { client } = await connect();
    const res = await callTool(client, 'get_findings', { repo: 'acme/api', pr_number: 'three' });
    expect(res.isError).toBe(true);
  });
});

describe('callTool on every tool', () => {
  it('list_agents: happy and error', async () => {
    const { client } = await connect();
    expect(jsonOf(await callTool(client, 'list_agents', {})).agents).toHaveLength(1);
    const down = makeDeps({}, {}, () => Promise.reject(new TypeError('x')));
    const server = createServer(down.deps);
    const c2 = new Client({ name: 't', version: '0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), c2.connect(b)]);
    const res = await callTool(c2, 'list_agents', {});
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('./scripts/dev.sh');
  });

  it('run_agent_on_pr: happy and error', async () => {
    const { client } = await connect();
    expect(jsonOf(await callTool(client, 'run_agent_on_pr', { repo: 'acme/api', pr_number: 3, agent: UUID_A })).status).toBe('done');
    const bad = await callTool(client, 'run_agent_on_pr', { repo: 'acme/api', pr_number: 3, agent: 'Security Reviewer' });
    expect(bad.isError).toBe(true);
  });

  it('get_findings: happy and error', async () => {
    const { client } = await connect({ ...baseRoutes(), 'GET /pulls/:id/runs': { json: [run()] } });
    expect(jsonOf(await callTool(client, 'get_findings', { repo: 'acme/api', pr_number: 3 })).runs).toHaveLength(1);
    expect((await callTool(client, 'get_findings', { repo: 'acme/api', pr_number: 99 })).isError).toBe(true);
  });

  it('get_conventions: happy and error', async () => {
    const { client } = await connect();
    expect(jsonOf(await callTool(client, 'get_conventions', { repo: 'acme/api' })).total).toBe(1);
    expect((await callTool(client, 'get_conventions', { repo: 'x/y' })).isError).toBe(true);
  });

  it('get_blast_radius: happy and error', async () => {
    const { client } = await connect({ ...baseRoutes(), 'GET /pulls/:id/blast': { json: blast() } });
    const out = jsonOf(await callTool(client, 'get_blast_radius', { repo: 'acme/api', pr_number: 3 }));
    expect(out.stats.callers).toBe(1);
    expect(out.facts_by_file).toBeUndefined();
    expect((await callTool(client, 'get_blast_radius', { repo: 'acme/api', pr_number: 99 })).isError).toBe(true);
  });

  it('AC6: run_agent_on_pr progress reaches the client through onprogress', async () => {
    const frames = ['reading', 'thinking'].map(
      (msg, i) => `event: info\ndata: ${JSON.stringify({ runId: 'run-1', seq: i, kind: 'info', msg, t: '0' })}\n\n`,
    );
    let posted = false;
    let polls = 0;
    const routes: Record<string, FakeHandler> = {
      ...baseRoutes(),
      'GET /runs/:id/events': { response: sseResponse(frames, { end: false }) },
      'GET /pulls/:id/runs': () => (posted ? { json: [run(polls++ < 3 ? { status: 'running' } : {})] } : { json: [] }),
      'POST /pulls/:id/review': () => {
        posted = true;
        return { json: { pr_id: 'pr-3', runs: [{ run_id: 'run-1', agent_id: UUID_A, agent_name: 'Security Reviewer' }], reviews: [] } };
      },
    };
    const { client } = await connect(routes);
    const seen: Array<{ progress: number; message?: string }> = [];
    await client.callTool(
      { name: 'run_agent_on_pr', arguments: { repo: 'acme/api', pr_number: 3, agent: UUID_A } },
      undefined,
      { onprogress: (p) => seen.push({ progress: p.progress, message: p.message }) },
    );
    expect(seen.filter((s) => !s.message?.startsWith('waiting for')).map((s) => s.message)).toEqual(['reading', 'thinking']);
    expect(seen.map((s) => s.progress)).toEqual(seen.map((_, i) => i + 1));
  });
});

describe('AC23 scenario: list_agents -> run_agent_on_pr -> get_findings', () => {
  it('uses the agent id from step 1 and returns the fake API data byte for byte', async () => {
    const sec = agent({ id: UUID_A, name: 'Security Reviewer' });
    const crit = finding({
      id: 'f-crit-1',
      title: 'Hard-coded admin token in config loader',
      file: 'src/config/loader.ts',
      start_line: 41,
      end_line: 44,
      rationale: 'A bearer token literal ships in source; rotate it & read from env.',
    });
    const routes: Record<string, FakeHandler> = { ...baseRoutes(), 'GET /agents': { json: [sec, agent({ id: '33333333-3333-4333-8333-333333333333', name: 'Perf' })] }, 'GET /pulls/:id/reviews': { json: [review({ findings: [crit] })] } };
    let posted = false;
    let polls = 0;
    routes['GET /pulls/:id/runs'] = () => (posted ? { json: [run(polls++ < 1 ? { status: 'running' } : {})] } : { json: [] });
    routes['POST /pulls/:id/review'] = () => {
      posted = true;
      return { json: { pr_id: 'pr-3', runs: [{ run_id: 'run-1', agent_id: UUID_A, agent_name: 'Security Reviewer' }], reviews: [] } };
    };
    const { client, api } = await connect(routes);

    // 1. list_agents -> the model gets a valid id
    const listed = jsonOf(await callTool(client, 'list_agents', {}));
    const picked = (listed.agents as Array<{ id: string; name: string }>).find((a) => a.name === 'Security Reviewer');
    expect(picked?.id).toBe(UUID_A);

    // 2. run_agent_on_pr with that id
    const ran = jsonOf(await callTool(client, 'run_agent_on_pr', { repo: 'acme/api', pr_number: 3, agent: picked?.id }));
    expect(api.callsTo('POST /pulls/:id/review')[0]?.body).toEqual({ agentId: picked?.id });
    expect(ran.counts.CRITICAL).toBe(1);
    expect(ran.hint).toContain("get_findings(repo, pr_number, min_severity:'CRITICAL', detail:true)");

    // 3. get_findings as the hint says
    const got = jsonOf(await callTool(client, 'get_findings', { repo: 'acme/api', pr_number: 3, min_severity: 'CRITICAL', detail: true }));
    const f = got.runs[0].findings[0];
    expect(f.id).toBe(crit.id);
    expect(f.title).toBe(crit.title);
    expect(f.file).toBe(crit.file);
    expect(f.lines).toBe('41-44');
    expect(f.rationale).toBe(crit.rationale);
  });
});
