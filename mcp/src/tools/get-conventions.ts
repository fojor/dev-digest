import { z } from 'zod';
import { fitConventionsToBudget } from '../format/budget.js';
import { toConventionsResult } from '../format/conventions.js';
import { ok } from '../format/result.js';
import { repoField } from './schemas.js';
import { guarded } from './support.js';
import { READ_ONLY, type ToolDefinition } from './types.js';

const inputSchema = {
  repo: repoField,
  limit: z.number().int().min(1).max(100).optional().describe('Max conventions (default 30)'),
  offset: z.number().int().min(0).optional().describe('Conventions to skip'),
};

const DEFAULT_LIMIT = 30;

export const getConventions: ToolDefinition<typeof inputSchema> = {
  name: 'get_conventions',
  description: "Get a repository's accepted coding conventions learned by DevDigest (rule, category, evidence file:lines).",
  inputSchema,
  annotations: READ_ONLY,
  handler: (deps) => (args) => {
    const ctx = { baseUrl: deps.api.baseUrl, repo: args.repo };
    return guarded(deps, ctx, async () => {
      const repo = await deps.resolver.resolveRepo(args.repo);
      ctx.repo = repo.fullName;
      const list = await deps.api.listConventions(repo.id);
      const offset = args.offset ?? 0;
      const result = toConventionsResult(list, { limit: args.limit ?? DEFAULT_LIMIT, offset });
      return ok(fitConventionsToBudget({ repo: repo.fullName, ...result }, undefined, offset));
    });
  },
};
