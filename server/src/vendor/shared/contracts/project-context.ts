import { z } from 'zod';

/**
 * Project Context DTOs: repo markdown docs (specs, docs, insights) that can be
 * attached per repo to agents and skills and are injected into review prompts.
 * This file imports only `zod` so the client can load it as a runtime schema.
 */

export const ContextDocType = z.enum(['specs', 'docs', 'insights', 'other']);
export type ContextDocType = z.infer<typeof ContextDocType>;

export const ContextDoc = z.object({
  path: z.string(),
  folder: z.string(),
  type: ContextDocType,
  /** Token count of the exact prompt block; null when the file is unreadable. */
  tokens: z.number().int().nullable(),
  readable: z.boolean(),
  /** True when the path is absent from the HEAD commit tree. */
  uncommitted: z.boolean(),
  used_by: z.object({ agents: z.number().int(), skills: z.number().int() }),
});
export type ContextDoc = z.infer<typeof ContextDoc>;

export const ContextListing = z.object({
  repo_id: z.string().uuid(),
  status: z.enum(['ready', 'not_ready']),
  roots: z.array(z.string()),
  roots_default: z.boolean(),
  scanned_at: z.string().nullable(),
  docs: z.array(ContextDoc),
});
export type ContextListing = z.infer<typeof ContextListing>;

export const ContextDocContent = z.object({
  path: z.string(),
  type: ContextDocType,
  content: z.string(),
  tokens: z.number().int().nullable(),
  uncommitted: z.boolean(),
});
export type ContextDocContent = z.infer<typeof ContextDocContent>;

/** The array is validated in the domain so the error can name the bad pattern. */
export const ContextRootsInput = z.object({
  roots: z.array(z.string()),
});
export type ContextRootsInput = z.infer<typeof ContextRootsInput>;

export const ContextDocCreate = z.object({
  folder: z.string(),
  name: z.string(),
  content: z.string(),
  overwrite: z.boolean().optional(),
});
export type ContextDocCreate = z.infer<typeof ContextDocCreate>;

export const ContextAttachmentState = z.enum(['ok', 'outside_roots', 'missing']);
export type ContextAttachmentState = z.infer<typeof ContextAttachmentState>;

export const AttachedContextDoc = z.object({
  path: z.string(),
  state: ContextAttachmentState,
});
export type AttachedContextDoc = z.infer<typeof AttachedContextDoc>;

export const InheritedContextDoc = z.object({
  path: z.string(),
  state: ContextAttachmentState,
  skill_id: z.string(),
  skill_name: z.string(),
});
export type InheritedContextDoc = z.infer<typeof InheritedContextDoc>;

export const AgentContext = z.object({
  repo_id: z.string().uuid(),
  attached: z.array(AttachedContextDoc),
  inherited: z.array(InheritedContextDoc),
});
export type AgentContext = z.infer<typeof AgentContext>;

export const SkillContext = z.object({
  repo_id: z.string().uuid(),
  attached: z.array(AttachedContextDoc),
});
export type SkillContext = z.infer<typeof SkillContext>;

export const ContextAttachmentsInput = z.object({
  repo_id: z.string().uuid(),
  paths: z.array(z.string()).max(500),
});
export type ContextAttachmentsInput = z.infer<typeof ContextAttachmentsInput>;
