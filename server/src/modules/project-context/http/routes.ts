import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { RequestContext } from '../../_shared/context.js';
import type { ProjectContextService } from '../application/project-context.service.js';
import {
  presentAgentContext,
  presentContent,
  presentDoc,
  presentListing,
  presentSkillContext,
} from './presenter.js';
import {
  AgentContext,
  ContextAttachmentsInput,
  ContextDoc,
  ContextDocContent,
  ContextDocCreate,
  ContextListing,
  ContextRootsInput,
  DOC_BODY_LIMIT,
  DocQuery,
  OwnerParams,
  RepoParams,
  RepoQuery,
  SkillContext,
} from './schemas.js';

export interface ProjectContextRouteDeps {
  service: ProjectContextService;
  context: (req: FastifyRequest) => Promise<RequestContext>;
}

/**
 *   GET  /repos/:repoId/context              → ContextListing (cached snapshot)
 *   POST /repos/:repoId/context/refresh      → ContextListing (rescan)
 *   GET  /repos/:repoId/context/doc?path=    → ContextDocContent
 *   PUT  /repos/:repoId/context/roots        → ContextListing
 *   POST /repos/:repoId/context/docs         → 201 ContextDoc
 *   GET/PUT /agents/:id/context              → AgentContext
 *   GET/PUT /skills/:id/context              → SkillContext
 */
export async function registerProjectContextRoutes(
  appBase: FastifyInstance,
  { service, context }: ProjectContextRouteDeps,
): Promise<void> {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/repos/:repoId/context',
    { schema: { params: RepoParams, response: { 200: ContextListing } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentListing(await service.listing(workspaceId, req.params.repoId));
    },
  );

  app.post(
    '/repos/:repoId/context/refresh',
    { schema: { params: RepoParams, response: { 200: ContextListing } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentListing(await service.refresh(workspaceId, req.params.repoId));
    },
  );

  app.get(
    '/repos/:repoId/context/doc',
    { schema: { params: RepoParams, querystring: DocQuery, response: { 200: ContextDocContent } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentContent(await service.docContent(workspaceId, req.params.repoId, req.query.path));
    },
  );

  app.put(
    '/repos/:repoId/context/roots',
    { schema: { params: RepoParams, body: ContextRootsInput, response: { 200: ContextListing } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentListing(await service.setRoots(workspaceId, req.params.repoId, req.body.roots));
    },
  );

  app.post(
    '/repos/:repoId/context/docs',
    {
      bodyLimit: DOC_BODY_LIMIT,
      schema: { params: RepoParams, body: ContextDocCreate, response: { 201: ContextDoc } },
    },
    async (req, reply) => {
      const { workspaceId } = await context(req);
      const doc = await service.createDoc(workspaceId, req.params.repoId, req.body);
      return reply.code(201).send(presentDoc(doc));
    },
  );

  app.get(
    '/agents/:id/context',
    { schema: { params: OwnerParams, querystring: RepoQuery, response: { 200: AgentContext } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentAgentContext(await service.agentContext(workspaceId, req.params.id, req.query.repo_id));
    },
  );

  app.put(
    '/agents/:id/context',
    { schema: { params: OwnerParams, body: ContextAttachmentsInput, response: { 200: AgentContext } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const { repo_id, paths } = req.body;
      return presentAgentContext(await service.setAgentContext(workspaceId, req.params.id, repo_id, paths));
    },
  );

  app.get(
    '/skills/:id/context',
    { schema: { params: OwnerParams, querystring: RepoQuery, response: { 200: SkillContext } } },
    async (req) => {
      const { workspaceId } = await context(req);
      return presentSkillContext(await service.skillContext(workspaceId, req.params.id, req.query.repo_id));
    },
  );

  app.put(
    '/skills/:id/context',
    { schema: { params: OwnerParams, body: ContextAttachmentsInput, response: { 200: SkillContext } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const { repo_id, paths } = req.body;
      return presentSkillContext(await service.setSkillContext(workspaceId, req.params.id, repo_id, paths));
    },
  );
}
