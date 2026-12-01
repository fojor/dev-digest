import { RunRequest, SmartDiffResponse } from '@devdigest/shared';

/** POST /pulls/:id/review body. Fastify passes an absent body as null; it counts as {}. */
export const ReviewRunBody = RunRequest.nullish().transform((body) => body ?? {});

/** GET /pulls/:id/smart-diff response. */
export const SmartDiffResponseSchema = SmartDiffResponse;
