import { z } from 'zod';
import { clip } from '../format/findings.js';
import { ok } from '../format/result.js';
import { guarded } from './support.js';
import { READ_ONLY, type ToolDefinition } from './types.js';

const inputSchema = {
  include_disabled: z.boolean().optional().describe('Also list disabled agents'),
};

const DESCRIPTION_MAX = 160;
const EMPTY_HINT = 'No enabled agents. Next: create or enable one on the DevDigest Agents page.';

export const listAgents: ToolDefinition<typeof inputSchema> = {
  name: 'list_agents',
  description: 'List DevDigest reviewer agents (id, name, model); pass an id as `agent` to run_agent_on_pr.',
  inputSchema,
  annotations: READ_ONLY,
  handler: (deps) => (args) =>
    guarded(deps, { baseUrl: deps.api.baseUrl }, async () => {
      const includeDisabled = args.include_disabled === true;
      const agents = (await deps.api.listAgents()).filter((a) => includeDisabled || a.enabled);
      const rows = agents.map((a) => ({
        id: a.id,
        name: a.name,
        description: clip(a.description, DESCRIPTION_MAX),
        provider: a.provider,
        model: a.model,
        ...(includeDisabled ? { enabled: a.enabled } : {}),
      }));
      return ok(rows.length === 0 ? { agents: rows, hint: EMPTY_HINT } : { agents: rows });
    }),
};
