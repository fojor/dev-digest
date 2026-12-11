import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';
import { registerEvalRoutes } from './http/routes.js';

/**
 * Eval module factory. The services are built in the composition root
 * (platform/container.ts) because the boot reaper in app.ts needs them before
 * modules register; this factory only mounts the routes.
 */
export default async function evalModule(app: FastifyInstance): Promise<void> {
  const c = app.container;
  await registerEvalRoutes(app, {
    cases: c.evalCasesService,
    runs: c.evalRunsService,
    dashboard: c.evalDashboardService,
    promote: c.evalPromoteService,
    skillSettings: c.skillEvalSettingsService,
    context: (req) => getContext(c, req),
  });
}
