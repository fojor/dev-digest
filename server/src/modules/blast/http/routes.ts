import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { RequestContext } from '../../_shared/context.js';
import type { PriorPrsService } from '../application/prior-prs.service.js';
import type { BlastService } from '../application/blast.service.js';
import { presentBlast, presentHistory } from './presenter.js';
import { BlastResponse, HistoryResponse, IdParams } from './schemas.js';

export interface BlastRouteDeps {
  service: BlastService;
  history: PriorPrsService;
  context: (req: FastifyRequest) => Promise<RequestContext>;
}

/**
 *   GET /pulls/:id/blast     → blast radius of the PR, read from the repo-intel index (no model call)
 *   GET /pulls/:id/history   → merged PRs that touched the same files (GitHub, no model call)
 */
export async function registerBlastRoutes(
  appBase: FastifyInstance,
  { service, history, context }: BlastRouteDeps,
): Promise<void> {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/pulls/:id/blast',
    { schema: { params: IdParams, response: { 200: BlastResponse } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentBlast(await service.forPull(workspaceId, req.params.id));
    },
  );

  app.get(
    '/pulls/:id/history',
    { schema: { params: IdParams, response: { 200: HistoryResponse } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentHistory(await history.forPull(workspaceId, req.params.id));
    },
  );
}
