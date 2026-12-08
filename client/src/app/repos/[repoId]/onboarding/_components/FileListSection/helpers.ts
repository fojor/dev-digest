import type { OnboardingFileItem } from "@devdigest/shared";
import { githubBlobUrl, githubTreeUrl } from "@/lib/github-urls";

/** GitHub URL of a grounded item at the tour's commit: blob for a file, tree for a folder. */
export function openUrl(item: OnboardingFileItem, repoFullName: string, sha: string): string {
  return item.kind === "dir" ? githubTreeUrl(repoFullName, sha, item.path) : githubBlobUrl(repoFullName, sha, item.path);
}

export interface ReasonSegment {
  text: string;
  code: boolean;
}

const CODE_SPAN = /`([^`\n]+)`/g;

/** Same heuristic as the server's paragraph grounding (AC17): a span that looks like a repository path. */
function looksLikePath(span: string): boolean {
  if (/\s/.test(span)) return false;
  return span.includes("/") || /\.[A-Za-z0-9]{1,8}$/.test(span) || /[*?]/.test(span);
}

/** A path span is grounded when it is a listed path or lies under a listed folder. */
function isGrounded(span: string, grounded: readonly OnboardingFileItem[]): boolean {
  const p = span.replace(/^\.\//, "").replace(/\/$/, "");
  return grounded.some((g) => g.path === p || (g.kind === "dir" && p.startsWith(`${g.path}/`)));
}

/**
 * Split a reason line into text and inline-code segments (never HTML or links, UT2).
 * Path-like spans keep code style only when grounded in the list (AC17); the rest, and any
 * unmatched backtick, become plain text.
 */
export function splitReason(reason: string, grounded: readonly OnboardingFileItem[]): ReasonSegment[] {
  const out: ReasonSegment[] = [];
  const push = (text: string, code: boolean) => {
    if (text === "") return;
    const last = out[out.length - 1];
    if (last && last.code === code) last.text += text;
    else out.push({ text, code });
  };
  let at = 0;
  for (const m of reason.matchAll(CODE_SPAN)) {
    push(reason.slice(at, m.index), false);
    const span = m[1] ?? "";
    push(span, !looksLikePath(span) || isGrounded(span, grounded));
    at = (m.index ?? 0) + m[0].length;
  }
  push(reason.slice(at), false);
  return out;
}
