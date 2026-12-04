import { z } from 'zod';
import { Provider } from './knowledge.js';

/**
 * Onboarding Tour — per-repo generated tour (architecture, critical paths,
 * run locally, reading path) and the read model the client polls.
 */

export const OnboardingReadiness = z.enum(['ready', 'not_ready', 'nothing_to_tour', 'no_api_key']);
export type OnboardingReadiness = z.infer<typeof OnboardingReadiness>;

export const OnboardingFailureReason = z.enum([
  'timeout',
  'no_credentials',
  'model_unavailable',
  'unreadable_answer',
  'no_usable_sections',
  'interrupted',
  'internal_error',
]);
export type OnboardingFailureReason = z.infer<typeof OnboardingFailureReason>;

export const OnboardingGeneration = z.object({
  status: z.enum(['idle', 'running', 'failed']),
  trigger: z.enum(['auto', 'manual']).nullable(),
  started_at: z.string().nullable(),
  failure: OnboardingFailureReason.nullable(),
});
export type OnboardingGeneration = z.infer<typeof OnboardingGeneration>;

export const OnboardingFileItem = z.object({
  path: z.string(),
  kind: z.enum(['file', 'dir']),
  reason: z.string(),
});
export type OnboardingFileItem = z.infer<typeof OnboardingFileItem>;

export const OnboardingCommand = z.object({
  command: z.string(),
  source: z.string(),
});
export type OnboardingCommand = z.infer<typeof OnboardingCommand>;

export const OnboardingDiagram = z.object({
  components: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      path: z.string().nullable(),
    }),
  ),
  connections: z.array(z.object({ from: z.string(), to: z.string() })),
});
export type OnboardingDiagram = z.infer<typeof OnboardingDiagram>;

const failedSection = z.object({ status: z.literal('failed') });

export const OnboardingArchitectureSection = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ok'),
    paragraphs: z.array(z.string()),
    diagram: OnboardingDiagram.nullable(),
  }),
  failedSection,
]);
export type OnboardingArchitectureSection = z.infer<typeof OnboardingArchitectureSection>;

export const OnboardingCriticalPathsSection = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), items: z.array(OnboardingFileItem) }),
  failedSection,
]);
export type OnboardingCriticalPathsSection = z.infer<typeof OnboardingCriticalPathsSection>;

export const OnboardingRunLocallySection = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), items: z.array(OnboardingCommand) }),
  failedSection,
]);
export type OnboardingRunLocallySection = z.infer<typeof OnboardingRunLocallySection>;

export const OnboardingReadingPathSection = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), items: z.array(OnboardingFileItem) }),
  failedSection,
]);
export type OnboardingReadingPathSection = z.infer<typeof OnboardingReadingPathSection>;

export const OnboardingTour = z.object({
  commit_sha: z.string(),
  files_indexed: z.number().int(),
  index_partial: z.boolean(),
  generated_at: z.string(),
  architecture: OnboardingArchitectureSection,
  critical_paths: OnboardingCriticalPathsSection,
  run_locally: OnboardingRunLocallySection,
  reading_path: OnboardingReadingPathSection,
});
export type OnboardingTour = z.infer<typeof OnboardingTour>;

export const OnboardingView = z.object({
  repo_full_name: z.string(),
  repo_name: z.string(),
  readiness: OnboardingReadiness,
  provider: Provider,
  latest_indexed_sha: z.string().nullable(),
  stale: z.boolean(),
  generation: OnboardingGeneration,
  tour: OnboardingTour.nullable(),
});
export type OnboardingView = z.infer<typeof OnboardingView>;
