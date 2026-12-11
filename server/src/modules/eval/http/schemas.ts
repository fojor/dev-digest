import { z } from 'zod';
import { EvalCaseCreate, EvalCaseUpdate, SkillEvalSettingsUpdate } from '@devdigest/shared';

export { EvalCaseCreate, EvalCaseUpdate, SkillEvalSettingsUpdate };

export const MAX_LINK_IDS = 500;

/** Window of the per-owner dashboard / runs table, in days (AC-44, AC-63). */
export const DaysQuery = z.object({
  days: z
    .enum(['7', '30', '90'])
    .default('30')
    .transform((d) => Number(d)),
});

export const LinksQuery = z.object({
  finding_ids: z
    .string()
    .default('')
    .transform((s) => s.split(',').filter((x) => x.length > 0))
    .pipe(z.array(z.string().uuid()).max(MAX_LINK_IDS)),
});

export const CompareQuery = z.object({
  base: z.string().uuid(),
  head: z.string().uuid(),
});

/** Body-less POSTs: the client may send nothing or `null` (`.nullish`, not `.default`). */
export const EmptyBody = z.object({}).passthrough().nullish();
