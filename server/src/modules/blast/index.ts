import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';
import { PriorPrsService } from './application/prior-prs.service.js';
import { BlastService } from './application/blast.service.js';
import { registerBlastRoutes } from './http/routes.js';
import { DrizzleBlastRepository } from './infrastructure/blast.repository.js';

/**
 * Blast radius module factory. repo-intel is reached only through the lambdas
 * below (structurally typed against the domain `IndexReader` port); the module
 * has no LLM, git or clone dependency.
 */
export default async function blastModule(app: FastifyInstance): Promise<void> {
  const c = app.container;
  const repo = new DrizzleBlastRepository(c.db);
  const service = new BlastService({
    repo,
    index: {
      state: (repoId) => c.repoIntel.getIndexState(repoId),
      blast: (repoId, files) => c.repoIntel.getBlastRadius(repoId, files),
    },
    enabled: c.config.repoIntelEnabled,
    log: (line) => app.log.info({ blastRead: line }, 'blast radius read from repo-intel index'),
  });
  const history = new PriorPrsService({
    repo,
    source: { mergedPullsForPaths: async (r, p, n) => (await c.github()).listMergedPullsForPaths(r, p, n) },
  });
  await registerBlastRoutes(app, { service, history, context: (req) => getContext(c, req) });
}
