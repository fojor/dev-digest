import type { ContextDoc } from "@devdigest/shared";
import type { Translate } from "@/components/context-doc-list";
import { ApiError } from "@/lib/api";
import { REJECT_REASONS, ROOT_REASONS } from "./constants";

export interface TreeFolder {
  /** Folder path relative to the repo root; "" = the root. */
  folder: string;
  docs: ContextDoc[];
}

/** Group docs by folder (folders and docs sorted by path). */
export function buildTree(docs: ContextDoc[]): TreeFolder[] {
  const byFolder = new Map<string, ContextDoc[]>();
  for (const d of docs) byFolder.set(d.folder, [...(byFolder.get(d.folder) ?? []), d]);
  return [...byFolder.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, list]) => ({ folder, docs: [...list].sort((x, y) => x.path.localeCompare(y.path)) }));
}

/** UTF-8 byte length of a string. */
export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** True when the content is over the upload limit. */
export function overLimit(text: string, limit: number): boolean {
  return byteLength(text) > limit;
}

/** "1 MB" for exact megabytes, otherwise "N KB". */
export function formatLimit(bytes: number): string {
  return bytes % (1024 * 1024) === 0 ? `${bytes / (1024 * 1024)} MB` : `${Math.round(bytes / 1024)} KB`;
}

/** The file name without a folder part and with a `.md` check. */
export function isMdName(name: string): boolean {
  return /\.md$/i.test(name.trim());
}

export type WriteError =
  | { kind: "exists" }
  | { kind: "too_large" }
  | { kind: "not_ready" }
  | { kind: "rejected"; reason: string }
  | { kind: "other" };

function detailReason(details: unknown): string | null {
  const r = (details as { reason?: unknown } | null | undefined)?.reason;
  return typeof r === "string" ? r : null;
}

/** Classify an error of the create/upload call into what the UI must show. */
export function classifyWriteError(err: unknown): WriteError {
  if (!(err instanceof ApiError)) return { kind: "other" };
  if (err.code === "context_doc_exists") return { kind: "exists" };
  if (err.code === "context_doc_too_large") return { kind: "too_large" };
  if (err.code === "context_repo_not_ready") return { kind: "not_ready" };
  if (err.code === "context_path_rejected") {
    const reason = detailReason(err.details);
    return { kind: "rejected", reason: (REJECT_REASONS as readonly string[]).includes(reason ?? "") ? reason! : "unknown" };
  }
  return { kind: "other" };
}

export interface RootsError {
  /** Row of the offending pattern, or null for a list-level error. */
  index: number | null;
  pattern: string | null;
  reason: string;
}

/** Read an `invalid_context_roots` error; null for any other failure. */
export function rootsError(err: unknown): RootsError | null {
  if (!(err instanceof ApiError) || err.code !== "invalid_context_roots") return null;
  const d = (err.details ?? {}) as { index?: unknown; pattern?: unknown; reason?: unknown };
  const reason = typeof d.reason === "string" && (ROOT_REASONS as readonly string[]).includes(d.reason) ? d.reason : "invalid_char";
  return {
    index: typeof d.index === "number" ? d.index : null,
    pattern: typeof d.pattern === "string" ? d.pattern : null,
    reason,
  };
}

/** Translated text for a failed create/upload (the "exists" case is handled by the caller). */
export function describeWriteError(e: WriteError, t: Translate, limit: string): string {
  switch (e.kind) {
    case "too_large":
      return t("rejected.tooLarge", { limit });
    case "not_ready":
      return t("rejected.notReady");
    case "rejected":
      return t(`rejected.${e.reason}`);
    default:
      return t("rejected.other");
  }
}
