import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';
import { registerSkillsRoutes } from './http/routes.js';

/**
 * Skills module factory (M2). The service is built in the composition root
 * (platform/container.ts) so eval's restore port can share the same instance.
 */
export default async function skillsModule(app: FastifyInstance): Promise<void> {
  const c = app.container;
  const service = c.skillsService;
  await registerSkillsRoutes(app, { service, context: (req) => getContext(c, req) });
}
