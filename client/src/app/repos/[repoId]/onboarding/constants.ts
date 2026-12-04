import type { IconName } from "@devdigest/ui";

/** The five tour sections in page order. `key` is the message key under `sections.*`. */
export const TOUR_SECTIONS: ReadonlyArray<{
  key: "architecture" | "criticalPaths" | "runLocally" | "readingPath" | "firstTasks";
  id: string;
  icon: IconName;
}> = [
  { key: "architecture", id: "architecture", icon: "Boxes" },
  { key: "criticalPaths", id: "critical-paths", icon: "Activity" },
  { key: "runLocally", id: "run-locally", icon: "Command" },
  { key: "readingPath", id: "reading-path", icon: "ListChecks" },
  { key: "firstTasks", id: "first-tasks", icon: "CheckCircle" },
];

/** Failure reasons with a message under `errors.*`; keep in step with OnboardingFailureReason. */
export const KNOWN_FAILURES: ReadonlySet<string> = new Set([
  "timeout",
  "no_credentials",
  "model_unavailable",
  "unreadable_answer",
  "no_usable_sections",
  "interrupted",
  "internal_error",
]);
