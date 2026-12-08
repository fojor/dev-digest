import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';
import { registerBriefRoutes } from './http/routes.js';

/**
 * PR Brief module factory. The service is built in the container (it reads
 * intent, blast, Smart Diff and Project Context through ports wired there);
 * this factory only mounts the routes.
 */
export default async function briefModule(app: FastifyInstance): Promise<void> {
  const c = app.container;
  await registerBriefRoutes(app, { service: c.briefService, context: (req) => getContext(c, req) });
}
