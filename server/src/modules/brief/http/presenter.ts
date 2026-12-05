import type { PrBriefResponse } from '@devdigest/shared';
import type { BriefState } from '../domain/types.js';

export function presentBriefState(state: BriefState): PrBriefResponse {
  const rec = state.record;
  const b = rec?.brief ?? null;
  return {
    pr_id: state.prId,
    head_sha: state.headSha,
    brief: b
      ? {
          summary: b.summary,
          risks: b.risks.map((r) => ({
            kind: r.kind,
            title: r.title,
            explanation: r.explanation,
            severity: r.severity,
            file_refs: r.fileRefs,
          })),
          review_focus: b.reviewFocus.map((f) => ({ file: f.file, line: f.line, reason: f.reason })),
          provenance: {
            head_sha: b.provenance.headSha,
            trigger: b.provenance.trigger,
            generated_at: b.provenance.generatedAt,
            provider: b.provenance.provider,
            model: b.provenance.model,
            facts_used: b.provenance.factsUsed,
            facts_missing: b.provenance.factsMissing,
            facts_shortened: b.provenance.factsShortened,
            intent_from_earlier_commit: b.provenance.intentFromEarlierCommit,
            omitted_files: b.provenance.omittedFiles,
            removed_items: b.provenance.removedItems,
          },
        }
      : null,
    generating: state.generating
      ? { trigger: state.generating.trigger, head_sha: state.generating.headSha }
      : null,
    auto_eligible: state.autoEligible,
    model_key_configured: state.modelKeyConfigured,
    last_failure: rec?.lastFailure
      ? {
          reason: rec.lastFailure.reason,
          trigger: rec.lastFailure.trigger,
          head_sha: rec.lastFailure.headSha,
          at: rec.lastFailure.at,
        }
      : null,
  };
}
