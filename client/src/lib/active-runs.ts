/** A run that was in the previous in-flight list and is missing from the next
    one has settled (done, failed or cancelled), so data that depends on its
    result must be refreshed. A newly started run alone is not a settle. */
export function hasSettledRun(
  prev: readonly { run_id: string }[],
  next: readonly { run_id: string }[],
): boolean {
  const live = new Set(next.map((n) => n.run_id));
  return prev.some((p) => !live.has(p.run_id));
}
