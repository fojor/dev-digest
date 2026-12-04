import { fitBlastToBudget, toBlastResult } from '../format/blast.js';
import { ok } from '../format/result.js';
import { prNumberField, repoField } from './schemas.js';
import { guarded } from './support.js';
import { READ_ONLY, type ToolDefinition } from './types.js';

const inputSchema = {
  repo: repoField,
  pr_number: prNumberField,
};

export const getBlastRadius: ToolDefinition<typeof inputSchema> = {
  name: 'get_blast_radius',
  description:
    "Get a PR's blast radius from DevDigest's prebuilt index: changed symbols, their callers (file:line), and affected endpoints and crons.",
  inputSchema,
  annotations: READ_ONLY,
  handler: (deps) => (args) => {
    const ctx = { baseUrl: deps.api.baseUrl, repo: args.repo, prNumber: args.pr_number };
    return guarded(deps, ctx, async () => {
      const repo = await deps.resolver.resolveRepo(args.repo);
      ctx.repo = repo.fullName;
      const data = await deps.resolver.withPull(repo, args.pr_number, (prId) => deps.api.getBlast(prId));
      return ok(fitBlastToBudget(toBlastResult(repo.fullName, args.pr_number, data)));
    });
  },
};
