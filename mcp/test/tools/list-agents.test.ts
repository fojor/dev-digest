import { describe, expect, it } from 'vitest';
import { listAgents } from '../../src/tools/list-agents.js';
import { call, json, makeDeps, text } from '../helpers/deps.js';
import { agent, UUID_B } from '../helpers/fixtures.js';

describe('list_agents', () => {
  const routes = () => ({
    'GET /agents': { json: [agent(), agent({ id: UUID_B, name: 'Off', enabled: false })] },
  });

  it('lists enabled agents only, without prompts or schemas', async () => {
    const { deps } = makeDeps(routes());
    const res = await call(listAgents, deps, {});
    expect(res.isError).toBeFalsy();
    const out = json(res);
    expect(out.agents).toEqual([
      { id: agent().id, name: 'Security Reviewer', description: 'Finds security problems', provider: 'openai', model: 'gpt-4o' },
    ]);
    expect(text(res)).not.toContain('SECRET PROMPT');
    expect(text(res)).not.toContain('system_prompt');
    expect(text(res)).not.toContain('\n');
  });

  it('include_disabled adds every agent with an enabled flag', async () => {
    const { deps } = makeDeps(routes());
    const out = json(await call(listAgents, deps, { include_disabled: true }));
    expect(out.agents.map((a: { enabled: boolean }) => a.enabled)).toEqual([true, false]);
  });

  it('clips long descriptions to 160 chars', async () => {
    const { deps } = makeDeps({ 'GET /agents': { json: [agent({ description: 'd'.repeat(500) })] } });
    expect(json(await call(listAgents, deps, {})).agents[0].description).toHaveLength(160);
  });

  it('gives a hint (not an error) when no agent is enabled', async () => {
    const { deps } = makeDeps({ 'GET /agents': { json: [agent({ enabled: false })] } });
    const res = await call(listAgents, deps, {});
    expect(res.isError).toBeFalsy();
    expect(json(res)).toMatchObject({ agents: [], hint: expect.stringContaining('Agents page') });
  });

  it('names the base URL and dev.sh when the API is down', async () => {
    const { deps } = makeDeps({}, {}, () => Promise.reject(new TypeError('fetch failed')));
    const res = await call(listAgents, deps, {});
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('http://127.0.0.1:3001');
    expect(text(res)).toContain('./scripts/dev.sh');
  });
});
