import { AgentEstimate, MultiAgentRunDetail, MultiAgentRunRequest, RunRequest, SmartDiffResponse } from '@devdigest/shared';
import { z } from 'zod';

/** POST /pulls/:id/multi-agent-runs body (a missing body is a 422). */
export const MultiAgentRunBody = MultiAgentRunRequest;

/** GET /multi-agent-runs/:id response. */
export const MultiAgentRunDetailSchema = MultiAgentRunDetail;

/** GET /agent-estimates response. */
export const AgentEstimatesSchema = z.array(AgentEstimate);

/** POST /pulls/:id/review body. Fastify passes an absent body as null; it counts as {}. */
export const ReviewRunBody = RunRequest.nullish().transform((body) => body ?? {});

/** GET /pulls/:id/smart-diff response. */
export const SmartDiffResponseSchema = SmartDiffResponse;
