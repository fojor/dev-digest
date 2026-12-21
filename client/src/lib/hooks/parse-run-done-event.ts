/* hooks/parse-run-done-event.ts — local guard for one `run_done` SSE frame of
   /multi-agent-runs/:id/events. No runtime import from @devdigest/shared
   (the barrel breaks the Next build); the shape is `{ run_id: string }`. */

/** Returns `{ run_id }` or null (never throws) for non-JSON / wrong-shaped data. */
export function parseRunDoneEvent(raw: unknown): { run_id: string } | null {
  if (typeof raw !== "string" || raw === "") return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof json !== "object" || json === null) return null;
  const id = (json as { run_id?: unknown }).run_id;
  return typeof id === "string" && id !== "" ? { run_id: id } : null;
}
