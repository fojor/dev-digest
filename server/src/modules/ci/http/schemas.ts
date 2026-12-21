import { z } from 'zod';
import {
  CiInstallRequest,
  CiPreviewRequest,
  CiSyncRequest,
  CiWorkflowCheckRequest,
} from '@devdigest/shared';

export { CiInstallRequest, CiPreviewRequest, CiWorkflowCheckRequest };

export const TargetQuery = z.object({ repo_id: z.string().min(1) });

export const RunsQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** `POST /ci/sync` may be sent without a body; Fastify then hands zod `null` (C10). */
export const SyncBody = CiSyncRequest.nullish().transform((b) => b ?? {});
