export type HistoryState = "loading" | "error" | "empty" | "data";

export function historyState(
  query: { isLoading: boolean; isError: boolean },
  data: { history: unknown[] } | undefined,
): HistoryState {
  if (query.isLoading) return "loading";
  if (query.isError || !data) return "error";
  return data.history.length === 0 ? "empty" : "data";
}

export interface NoteSegment {
  kind: "text" | "code" | "bold";
  text: string;
}

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;

/** Splits untrusted PR text into plain / `code` / **bold** segments; unclosed markers stay text. */
export function noteSegments(text: string): NoteSegment[] {
  const out: NoteSegment[] = [];
  for (const part of text.split(INLINE)) {
    if (!part) continue;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) out.push({ kind: "code", text: part.slice(1, -1) });
    else if (part.startsWith("**") && part.endsWith("**") && part.length > 4) out.push({ kind: "bold", text: part.slice(2, -2) });
    else out.push({ kind: "text", text: part });
  }
  return out;
}

/**
 * Merge date as `YYYY-MM-DD` (the design shows `2026-03-18`). Taken from the ISO
 * string in UTC, so server and client render the same text without a time-zone
 * setting (next-intl's dateTime needs one and warns ENVIRONMENT_FALLBACK).
 */
export function mergedDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 10);
}
