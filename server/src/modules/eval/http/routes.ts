import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { RequestContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { EvalCasesService } from '../application/eval-cases.service.js';
import type { EvalDashboardService } from '../application/eval-dashboard.service.js';
import type { EvalPromoteService } from '../application/eval-promote.service.js';
import type { EvalRunsService } from '../application/eval-runs.service.js';
import type { SkillEvalSettingsService } from '../application/skill-eval-settings.service.js';
import {
  presentCase,
  presentComparison,
  presentDraft,
  presentLink,
  presentOwnerDashboard,
  presentPromotePreview,
  presentPromoteResult,
  presentRun,
  presentRunAll,
  presentRunDetail,
  presentSkillSettings,
  presentWorkspaceDashboard,
  toCreateInput,
  toUpdateInput,
} from './presenter.js';
import {
  CompareQuery,
  DaysQuery,
  EmptyBody,
  EvalCaseCreate,
  EvalCaseUpdate,
  LinksQuery,
  SkillEvalSettingsUpdate,
} from './schemas.js';

export interface EvalRouteDeps {
  cases: EvalCasesService;
  runs: EvalRunsService;
  dashboard: EvalDashboardService;
  promote: EvalPromoteService;
  skillSettings: SkillEvalSettingsService;
  context: (req: FastifyRequest) => Promise<RequestContext>;
}

/**
 * Eval pipeline routes. Each handler: parsed input -> context -> one use case -> presenter.
 * Domain errors (eval_*) are mapped to statuses by the error handler in app.ts.
 * Request / response bodies are snake_case; diffs and PR text are never logged here.
 */
export async function registerEvalRoutes(appBase: FastifyInstance, d: EvalRouteDeps): Promise<void> {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { context } = d;

  // ---------- cases ----------

  app.get('/findings/:id/eval-case-draft', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentDraft(await d.cases.draftFromFinding(workspaceId, req.params.id));
  });

  app.get('/eval-cases/links', { schema: { querystring: LinksQuery } }, async (req) => {
    const { workspaceId } = await context(req);
    return (await d.cases.linksForFindings(workspaceId, req.query.finding_ids)).map(presentLink);
  });

  app.post('/eval-cases', { schema: { body: EvalCaseCreate } }, async (req, reply) => {
    const { workspaceId } = await context(req);
    const created = await d.cases.create(workspaceId, toCreateInput(req.body));
    reply.status(201);
    return presentCase(created);
  });

  app.get('/agents/:id/eval-cases', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await context(req);
    return (await d.cases.listByOwner(workspaceId, { kind: 'agent', id: req.params.id })).map(presentCase);
  });

  app.get('/skills/:id/eval-cases', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await context(req);
    return (await d.cases.listByOwner(workspaceId, { kind: 'skill', id: req.params.id })).map(presentCase);
  });

  app.get('/eval-cases/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentCase(await d.cases.get(workspaceId, req.params.id));
  });

  app.patch('/eval-cases/:id', { schema: { params: IdParams, body: EvalCaseUpdate } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentCase(await d.cases.update(workspaceId, req.params.id, toUpdateInput(req.body)));
  });

  app.delete('/eval-cases/:id', { schema: { params: IdParams } }, async (req, reply) => {
    const { workspaceId } = await context(req);
    await d.cases.delete(workspaceId, req.params.id);
    reply.status(204);
  });

  app.post('/eval-cases/:id/confirm', { schema: { params: IdParams, body: EmptyBody } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentCase(await d.cases.confirm(workspaceId, req.params.id));
  });

  // ---------- runs ----------

  app.post('/eval-cases/:id/runs', { schema: { params: IdParams, body: EmptyBody } }, async (req, reply) => {
    const { workspaceId } = await context(req);
    const run = await d.runs.startSingleCase(workspaceId, req.params.id);
    reply.status(202);
    return presentRun(run);
  });

  app.post('/agents/:id/eval-runs', { schema: { params: IdParams, body: EmptyBody } }, async (req, reply) => {
    const { workspaceId } = await context(req);
    const run = await d.runs.startFull(workspaceId, { kind: 'agent', id: req.params.id });
    reply.status(202);
    return presentRun(run);
  });

  app.post('/skills/:id/eval-runs', { schema: { params: IdParams, body: EmptyBody } }, async (req, reply) => {
    const { workspaceId } = await context(req);
    const run = await d.runs.startFull(workspaceId, { kind: 'skill', id: req.params.id });
    reply.status(202);
    return presentRun(run);
  });

  app.get('/agents/:id/eval-runs', { schema: { params: IdParams, querystring: DaysQuery } }, async (req) => {
    const { workspaceId } = await context(req);
    const runs = await d.runs.listByOwner(workspaceId, { kind: 'agent', id: req.params.id }, req.query.days);
    return runs.map(presentRun);
  });

  app.get('/skills/:id/eval-runs', { schema: { params: IdParams, querystring: DaysQuery } }, async (req) => {
    const { workspaceId } = await context(req);
    const runs = await d.runs.listByOwner(workspaceId, { kind: 'skill', id: req.params.id }, req.query.days);
    return runs.map(presentRun);
  });

  app.get('/eval-runs/compare', { schema: { querystring: CompareQuery } }, async (req) => {
    const { workspaceId } = await context(req);
    const { base, head } = req.query;
    return presentComparison(await d.runs.compare(workspaceId, base, head));
  });

  app.get('/eval-runs/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentRunDetail(await d.runs.detail(workspaceId, req.params.id));
  });

  // ---------- dashboards ----------

  app.get('/agents/:id/eval-dashboard', { schema: { params: IdParams, querystring: DaysQuery } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentOwnerDashboard(
      await d.dashboard.forOwner(workspaceId, { kind: 'agent', id: req.params.id }, req.query.days),
    );
  });

  app.get('/skills/:id/eval-dashboard', { schema: { params: IdParams, querystring: DaysQuery } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentOwnerDashboard(
      await d.dashboard.forOwner(workspaceId, { kind: 'skill', id: req.params.id }, req.query.days),
    );
  });

  app.get('/eval/dashboard', async (req) => {
    const { workspaceId } = await context(req);
    return presentWorkspaceDashboard(await d.dashboard.workspace(workspaceId));
  });

  app.post('/eval/run-all', { schema: { body: EmptyBody } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentRunAll(await d.runs.runAllAgents(workspaceId));
  });

  // ---------- promote ----------

  app.get('/eval-runs/:id/promote-preview', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentPromotePreview(await d.promote.preview(workspaceId, req.params.id));
  });

  app.post('/eval-runs/:id/promote', { schema: { params: IdParams, body: EmptyBody } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentPromoteResult(await d.promote.promote(workspaceId, req.params.id));
  });

  // ---------- skill eval settings ----------

  app.get('/skills/:id/eval-settings', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await context(req);
    return presentSkillSettings(await d.skillSettings.get(workspaceId, req.params.id));
  });

  app.put(
    '/skills/:id/eval-settings',
    { schema: { params: IdParams, body: SkillEvalSettingsUpdate } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentSkillSettings(
        await d.skillSettings.set(workspaceId, req.params.id, req.body.host_agent_id),
      );
    },
  );
}
