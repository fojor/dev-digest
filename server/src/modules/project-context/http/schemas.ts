import { z } from 'zod';
import {
  AgentContext,
  ContextAttachmentsInput,
  ContextDoc,
  ContextDocContent,
  ContextDocCreate,
  ContextListing,
  ContextRootsInput,
  SkillContext,
} from '@devdigest/shared';

export { AgentContext, ContextAttachmentsInput, ContextDoc, ContextDocContent, ContextDocCreate };
export { ContextListing, ContextRootsInput, SkillContext };

export const RepoParams = z.object({ repoId: z.string().uuid() });
export const DocQuery = z.object({ path: z.string().min(1) });
export const OwnerParams = z.object({ id: z.string().uuid() });
export const RepoQuery = z.object({ repo_id: z.string().uuid() });

/** `POST …/docs` carries up to 1 MB of text; JSON escaping can grow it, so the route allows 2 MiB. */
export const DOC_BODY_LIMIT = 2 * 1024 * 1024;
