import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';
import { registerProjectContextRoutes } from './http/routes.js';

/**
 * Project Context module factory. The service is built once in the container
 * (the reviews module reads attachments through it via its own port); this
 * factory only mounts the routes.
 */
export default async function projectContextModule(app: FastifyInstance): Promise<void> {
  const c = app.container;
  await registerProjectContextRoutes(app, {
    service: c.projectContextService,
    context: (req) => getContext(c, req),
  });
}
