import { snapLine } from './ranges.js';
import type {
  BlastFact,
  BriefAnswerEntity,
  BriefFactId,
  BriefFocus,
  BriefRecord,
  BriefRisk,
  ContextDoc,
  LineRange,
} from './types.js';

export const MAX_RISKS = 5;
export const MAX_FOCUS = 5;
export const MAX_SUMMARY_SENTENCES = 3;
export const MAX_TEXT_CHARS = 500;
export const GENERATION_TIMEOUT_MS = 60_000;

const SEVERITY_ORDER: Record<BriefRisk['severity'], number> = { high: 0, medium: 1, low: 2 };

/**
 * Over-cap text keeps whole sentences that fit; when not even the first sentence fits it is cut
 * at a word boundary and ends with "…". Never ends mid-word.
 */
function cap(text: string): string {
  if (text.length <= MAX_TEXT_CHARS) return text;
  let lastEnd = -1;
  for (let i = 0; i < MAX_TEXT_CHARS; i++) {
    const ch = text[i];
    if (ch === '.' || ch === '!' || ch === '?') {
      const next = text[i + 1];
      if (next === undefined || /\s/.test(next)) lastEnd = i + 1;
    }
  }
  if (lastEnd > 0) return text.slice(0, lastEnd);
  const head = text.slice(0, MAX_TEXT_CHARS - 1);
  const ws = head.search(/\s\S*$/);
  const cut = ws > 0 ? head.slice(0, ws) : head;
  return `${cut.trimEnd()}…`;
}

/** The first `n` sentences; a sentence ends at `.`, `!` or `?` followed by whitespace or the end. */
export function firstSentences(text: string, n: number): string {
  const trimmed = text.trim();
  let count = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '.' || ch === '!' || ch === '?') {
      const next = trimmed[i + 1];
      if (next === undefined || /\s/.test(next)) {
        count++;
        if (count >= n) return trimmed.slice(0, i + 1);
      }
    }
  }
  return trimmed;
}

/** Trim and strip a leading `./`; absolute paths, `../` and URLs are left as they are (and never match). */
export function normalizeModelPath(path: string): string {
  let p = path.trim();
  while (p.startsWith('./')) p = p.slice(2);
  return p;
}

export interface ValidationContext {
  changed: Set<string>;
  blastFiles: Set<string>;
  /** ALL new-side ranges per changed file (independent of what the prompt carried). */
  ranges: Map<string, LineRange[]>;
}

export interface ValidatedAnswer {
  summary: string;
  risks: BriefRisk[];
  reviewFocus: BriefFocus[];
  removedItems: number;
}

/** AC13 → AC36 → de-duplicate → caps. */
export function validateAnswer(answer: BriefAnswerEntity, ctx: ValidationContext): ValidatedAnswer {
  const allowed = (p: string) => ctx.changed.has(p) || ctx.blastFiles.has(p);
  let removed = 0;

  const risks: BriefRisk[] = [];
  for (const r of answer.risks) {
    const seen = new Set<string>();
    const kept: string[] = [];
    let stripped = 0;
    for (const raw of r.fileRefs) {
      const p = normalizeModelPath(raw);
      if (!allowed(p)) {
        stripped++;
        continue;
      }
      if (seen.has(p)) continue;
      seen.add(p);
      kept.push(p);
    }
    if (kept.length === 0) {
      removed++;
      continue;
    }
    removed += stripped;
    risks.push({
      kind: cap(r.kind),
      title: cap(r.title),
      explanation: cap(r.explanation),
      severity: r.severity,
      fileRefs: kept,
    });
  }
  const sortedRisks = risks
    .map((r, i) => ({ r, i }))
    .sort((a, b) => SEVERITY_ORDER[a.r.severity] - SEVERITY_ORDER[b.r.severity] || a.i - b.i)
    .map((x) => x.r)
    .slice(0, MAX_RISKS);

  const focus: BriefFocus[] = [];
  const seenFocus = new Set<string>();
  for (const f of answer.reviewFocus) {
    const file = normalizeModelPath(f.file);
    if (!allowed(file)) {
      removed++;
      continue;
    }
    let line = f.line < 1 ? 1 : f.line;
    if (ctx.changed.has(file)) {
      const snapped = snapLine(line, ctx.ranges.get(file) ?? []);
      if (snapped === null) {
        removed++;
        continue;
      }
      line = snapped;
    }
    const key = `${file}:${line}`;
    if (seenFocus.has(key)) continue;
    seenFocus.add(key);
    focus.push({ file, line, reason: cap(firstSentences(f.reason, 1)) });
  }

  return {
    summary: cap(firstSentences(answer.summary, MAX_SUMMARY_SENTENCES)),
    risks: sortedRisks,
    reviewFocus: focus.slice(0, MAX_FOCUS),
    removedItems: removed,
  };
}

/** Whether the blast read carries information (a degraded read with nothing in it does not). */
export function blastAvailable(blast: BlastFact | null): boolean {
  if (!blast) return false;
  return !(blast.degraded && blast.changedSymbolCount === 0 && blast.callerCount === 0);
}

const ALL_FACTS: BriefFactId[] = [
  'pr_title',
  'pr_description',
  'intent',
  'blast_radius',
  'changed_files',
  'changed_line_ranges',
  'linked_issue',
  'project_context',
];

export function factsReport(present: Record<BriefFactId, boolean>): {
  used: BriefFactId[];
  missing: BriefFactId[];
} {
  return {
    used: ALL_FACTS.filter((f) => present[f]),
    missing: ALL_FACTS.filter((f) => !present[f]),
  };
}

/** Agents sorted by name (case-insensitive), then id. */
export function sortAgents<T extends { id: string; name: string }>(agents: T[]): T[] {
  return [...agents].sort((a, b) => {
    const an = a.name.toLowerCase();
    const bn = b.name.toLowerCase();
    if (an < bn) return -1;
    if (an > bn) return 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Merge per-agent docs in agent order; a path already taken is skipped. */
export function mergeContextDocs(perAgent: ContextDoc[][]): ContextDoc[] {
  const seen = new Set<string>();
  const out: ContextDoc[] = [];
  for (const docs of perAgent) {
    for (const d of docs) {
      if (seen.has(d.path)) continue;
      seen.add(d.path);
      out.push(d);
    }
  }
  return out;
}

/** AC20 / AC33 / NFR11: an automatic run is allowed at most once per head and never over a running one. */
export function isAutoEligible(
  record: BriefRecord | null | undefined,
  headSha: string,
  inFlight: boolean,
  autoStarted: boolean,
  keyConfigured: boolean,
): boolean {
  if (!keyConfigured) return false;
  if (!record?.brief) return false;
  if (record.brief.provenance.headSha === headSha) return false;
  if (record.autoAttemptedSha === headSha) return false;
  return !inFlight && !autoStarted;
}
