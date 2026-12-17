import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { RequestContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { CiExportService } from '../application/ci-export.service.js';
import type { CiQueryService } from '../application/ci-query.service.js';
import type { CiSyncService } from '../application/ci-sync.service.js';
import { zipHeaders } from './presenter.js';
import {
  CiInstallRequest,
  CiPreviewRequest,
  CiWorkflowCheckRequest,
  RunsQuery,
  SyncBody,
  TargetQuery,
} from './schemas.js';

export interface CiRouteDeps {
  exporter: CiExportService;
  sync: CiSyncService;
  query: CiQueryService;
  context: (req: FastifyRequest) => Promise<RequestContext>;
}

/**
 * CI export routes. Each handler: parsed input -> context -> one use case.
 * The services already return the shared contract DTOs. Domain errors (ci_*)
 * are mapped to statuses by the error handler in app.ts.
 */
export async function registerCiRoutes(appBase: FastifyInstance, d: CiRouteDeps): Promise<void> {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { context } = d;

  app.get('/agents/:id/ci', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await context(req);
    return d.query.agentView(workspaceId, req.params.id);
  });

  app.get('/agents/:id/ci/target', { schema: { params: IdParams, querystring: TargetQuery } }, async (req) => {
    const { workspaceId } = await context(req);
    return d.exporter.target(workspaceId, req.params.id, req.query.repo_id);
  });

  app.post('/agents/:id/ci/preview', { schema: { params: IdParams, body: CiPreviewRequest } }, async (req) => {
    const { workspaceId } = await context(req);
    return d.exporter.preview(workspaceId, req.params.id, req.body);
  });

  app.post('/ci/workflow/check', { schema: { body: CiWorkflowCheckRequest } }, async (req) => {
    await context(req);
    return d.exporter.checkWorkflow(req.body.workflow);
  });

  app.post('/agents/:id/ci/install', { schema: { params: IdParams, body: CiInstallRequest } }, async (req) => {
    const { workspaceId } = await context(req);
    return d.exporter.install(workspaceId, req.params.id, req.body);
  });

  app.post('/agents/:id/ci/zip', { schema: { params: IdParams, body: CiInstallRequest } }, async (req, reply) => {
    const { workspaceId } = await context(req);
    const { fileName, bytes } = await d.exporter.zip(workspaceId, req.params.id, req.body);
    return reply.headers(zipHeaders(fileName)).send(Buffer.from(bytes));
  });

  app.post('/ci/sync', { schema: { body: SyncBody } }, async (req) => {
    const { workspaceId } = await context(req);
    return d.sync.sync(workspaceId, req.body.agent_id ? { agentId: req.body.agent_id } : {});
  });

  app.get('/ci/runs', { schema: { querystring: RunsQuery } }, async (req) => {
    const { workspaceId } = await context(req);
    return d.query.runsPage(workspaceId, req.query.cursor ?? null, req.query.limit);
  });
}
