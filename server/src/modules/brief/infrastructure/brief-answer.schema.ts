import { z } from 'zod';
import { ReviewFocusItem, Risk } from '@devdigest/shared';
import type { BriefAnswerEntity } from '../domain/types.js';

/**
 * What the model must answer. No optional fields (strict json_schema); the caps
 * are enforced in the domain, not here.
 */
export const BriefAnswer = z.object({
  summary: z.string(),
  risks: z.array(Risk),
  review_focus: z.array(ReviewFocusItem),
});
export type BriefAnswer = z.infer<typeof BriefAnswer>;

export const BRIEF_ANSWER_SCHEMA_NAME = 'PrBriefAnswer';

export function toAnswerEntity(a: BriefAnswer): BriefAnswerEntity {
  return {
    summary: a.summary,
    risks: a.risks.map((r) => ({
      kind: r.kind,
      title: r.title,
      explanation: r.explanation,
      severity: r.severity,
      fileRefs: r.file_refs,
    })),
    reviewFocus: a.review_focus.map((f) => ({ file: f.file, line: f.line, reason: f.reason })),
  };
}
