import { z } from 'zod';
import type { FailureReason, GenerationRecord, Tour, TourSections } from '../domain/types.js';
import type { onboarding, onboardingGenerations } from '../../../db/schema/context.js';

type TourRow = typeof onboarding.$inferSelect;
type GenerationRow = typeof onboardingGenerations.$inferSelect;

const failed = z.object({ status: z.literal('failed') });
const fileItem = z.object({ path: z.string(), kind: z.enum(['file', 'dir']), reason: z.string() });
const command = z.object({ command: z.string(), source: z.string() });
const diagram = z.object({
  components: z.array(z.object({ id: z.string(), label: z.string(), path: z.string().nullable() })),
  connections: z.array(z.object({ from: z.string(), to: z.string() })),
});

/** Shape of the `onboarding.json` column (domain sections, camelCase). */
export const StoredSections = z.object({
  architecture: z.discriminatedUnion('status', [
    z.object({ status: z.literal('ok'), paragraphs: z.array(z.string()), diagram: diagram.nullable() }),
    failed,
  ]),
  criticalPaths: z.discriminatedUnion('status', [z.object({ status: z.literal('ok'), items: z.array(fileItem) }), failed]),
  runLocally: z.discriminatedUnion('status', [z.object({ status: z.literal('ok'), items: z.array(command) }), failed]),
  readingPath: z.discriminatedUnion('status', [z.object({ status: z.literal('ok'), items: z.array(fileItem) }), failed]),
});

export function sectionsToJson(tour: TourSections): unknown {
  return {
    architecture: tour.architecture,
    criticalPaths: tour.criticalPaths,
    runLocally: tour.runLocally,
    readingPath: tour.readingPath,
  };
}

/** Row → domain tour; null when the stored JSON is unreadable (caller logs, the page treats it as no tour). */
export function toTour(row: TourRow): Tour | null {
  const parsed = StoredSections.safeParse(row.json);
  if (!parsed.success) return null;
  return {
    ...parsed.data,
    commitSha: row.commitSha,
    filesIndexed: row.filesIndexed,
    indexPartial: row.indexPartial,
    generatedAt: row.generatedAt,
  };
}

const REASONS: readonly FailureReason[] = [
  'timeout',
  'no_credentials',
  'model_unavailable',
  'unreadable_answer',
  'no_usable_sections',
  'interrupted',
  'internal_error',
];

export function toGeneration(row: GenerationRow): GenerationRecord {
  const reason = REASONS.find((r) => r === row.failureReason) ?? null;
  return {
    status: row.status,
    trigger: row.trigger,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    failureReason: row.status === 'failed' ? (reason ?? 'internal_error') : null,
  };
}
