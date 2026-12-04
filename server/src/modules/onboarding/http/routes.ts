import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { RequestContext } from '../../_shared/context.js';
import type { OnboardingService } from '../application/onboarding.service.js';
import { presentView } from './presenter.js';
import { OnboardingView, RepoParams } from './schemas.js';

export interface OnboardingRouteDeps {
  service: OnboardingService;
  context: (req: FastifyRequest) => Promise<RequestContext>;
}

/**
 * Onboarding Tour routes. Workspace-scoped; a foreign repo is «not found».
 *   GET  /repos/:repoId/onboarding           → saved tour + generation state (DB only: no git, no LLM)
 *   POST /repos/:repoId/onboarding/generate  → start a generation, 202 with the running view (no body)
 */
export async function registerOnboardingRoutes(
  appBase: FastifyInstance,
  { service, context }: OnboardingRouteDeps,
): Promise<void> {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/repos/:repoId/onboarding',
    { schema: { params: RepoParams, response: { 200: OnboardingView } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentView(await service.view(workspaceId, req.params.repoId));
    },
  );

  app.post(
    '/repos/:repoId/onboarding/generate',
    { schema: { params: RepoParams, response: { 202: OnboardingView } } },
    async (req, reply) => {
      const { workspaceId } = await context(req);
      const view = await service.startManual(workspaceId, req.params.repoId);
      return reply.code(202).send(presentView(view));
    },
  );
}
