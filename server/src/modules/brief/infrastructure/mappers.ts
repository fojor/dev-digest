import { z } from 'zod';
import { BriefFailureReason, BriefTrigger, PrBrief } from '@devdigest/shared';
import type { BriefRecord, StoredBrief } from '../domain/types.js';

/** The stored document of `pr_brief.json`, version 1 (snake_case, as the API contract). */
const StoredBriefJsonV1 = z.object({
  version: z.literal(1),
  brief: PrBrief.nullable(),
  auto_attempted_sha: z.string().nullable(),
  last_failure: z
    .object({
      head_sha: z.string(),
      trigger: BriefTrigger,
      reason: BriefFailureReason,
      at: z.string(),
    })
    .nullable(),
});
export type StoredBriefJsonV1 = z.infer<typeof StoredBriefJsonV1>;

function toStored(b: z.infer<typeof PrBrief>): StoredBrief {
  const p = b.provenance;
  return {
    summary: b.summary,
    risks: b.risks.map((r) => ({
      kind: r.kind,
      title: r.title,
      explanation: r.explanation,
      severity: r.severity,
      fileRefs: r.file_refs,
    })),
    reviewFocus: b.review_focus.map((f) => ({ file: f.file, line: f.line, reason: f.reason })),
    provenance: {
      headSha: p.head_sha,
      trigger: p.trigger,
      generatedAt: p.generated_at,
      provider: p.provider,
      model: p.model,
      factsUsed: p.facts_used,
      factsMissing: p.facts_missing,
      factsShortened: p.facts_shortened,
      intentFromEarlierCommit: p.intent_from_earlier_commit,
      omittedFiles: p.omitted_files,
      removedItems: p.removed_items,
    },
  };
}

function fromStored(b: StoredBrief): z.infer<typeof PrBrief> {
  const p = b.provenance;
  return {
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
      head_sha: p.headSha,
      trigger: p.trigger,
      generated_at: p.generatedAt,
      provider: p.provider,
      model: p.model,
      facts_used: p.factsUsed,
      facts_missing: p.factsMissing,
      facts_shortened: p.factsShortened,
      intent_from_earlier_commit: p.intentFromEarlierCommit,
      omitted_files: p.omittedFiles,
      removed_items: p.removedItems,
    },
  };
}

/** A row that does not parse (legacy shape, missing fields) is read as "no row". */
export function toRecord(json: unknown): BriefRecord | undefined {
  const parsed = StoredBriefJsonV1.safeParse(json);
  if (!parsed.success) return undefined;
  const d = parsed.data;
  return {
    brief: d.brief ? toStored(d.brief) : null,
    autoAttemptedSha: d.auto_attempted_sha,
    lastFailure: d.last_failure
      ? {
          headSha: d.last_failure.head_sha,
          trigger: d.last_failure.trigger,
          reason: d.last_failure.reason,
          at: d.last_failure.at,
        }
      : null,
  };
}

export function toJson(record: BriefRecord): StoredBriefJsonV1 {
  return {
    version: 1,
    brief: record.brief ? fromStored(record.brief) : null,
    auto_attempted_sha: record.autoAttemptedSha,
    last_failure: record.lastFailure
      ? {
          head_sha: record.lastFailure.headSha,
          trigger: record.lastFailure.trigger,
          reason: record.lastFailure.reason,
          at: record.lastFailure.at,
        }
      : null,
  };
}
