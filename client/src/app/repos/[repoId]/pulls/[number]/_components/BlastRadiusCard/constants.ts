import type { BlastDegradedReason } from "@devdigest/shared";

/** Reason codes with an i18n key under `blast.degraded.reason.*` (mirrors the contract enum). */
export const KNOWN_REASONS: readonly BlastDegradedReason[] = [
  "flag_off",
  "index_failed",
  "index_partial",
  "repo_too_large",
  "no_data",
];

/** Stop polling the index state after this long if the resync produced no new index row. */
export const RESYNC_POLL_TIMEOUT_MS = 120_000;
