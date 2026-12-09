export type PassingTone = "ok" | "warn" | "muted";

/** Tone of the "N / M passing" chip: all passing → ok, some failing or not run → warn, no confirmed cases → muted. */
export function passingTone(passed: number, total: number): PassingTone {
  if (total === 0) return "muted";
  return passed === total ? "ok" : "warn";
}
