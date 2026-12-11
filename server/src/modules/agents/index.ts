import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';
import { registerAgentsRoutes } from './http/routes.js';

/**
 * Agents module factory. The service is built in the composition root
 * (platform/container.ts) so eval's promote port can share the same instance.
 */
export default async function agentsModule(app: FastifyInstance): Promise<void> {
  const c = app.container;
  const service = c.agentsService;
  await registerAgentsRoutes(app, { service, context: (req) => getContext(c, req) });
}
