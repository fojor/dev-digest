import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { RequestContext } from '../../_shared/context.js';
import type { BriefService } from '../application/brief.service.js';
import { presentBriefState } from './presenter.js';
import { BriefResponse, GenerateBody, IdParams } from './schemas.js';

export interface BriefRouteDeps {
  service: BriefService;
  context: (req: FastifyRequest) => Promise<RequestContext>;
}

/**
 *   GET  /pulls/:id/brief   → the stored brief + status (never calls a model)
 *   POST /pulls/:id/brief   → generate now (waits ≤60 s); 200 also on failure (`last_failure`)
 */
export async function registerBriefRoutes(
  appBase: FastifyInstance,
  { service, context }: BriefRouteDeps,
): Promise<void> {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/pulls/:id/brief',
    { schema: { params: IdParams, response: { 200: BriefResponse } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentBriefState(await service.get(workspaceId, req.params.id));
    },
  );

  app.post(
    '/pulls/:id/brief',
    {
      schema: { params: IdParams, body: GenerateBody, response: { 200: BriefResponse } },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentBriefState(await service.generate(workspaceId, req.params.id, req.body.trigger));
    },
  );
}
