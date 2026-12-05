import type { BriefFactId, ContextDoc, IntentFact, LineRange, LinkedIssue } from './types.js';

export const INPUT_TOKEN_BUDGET = 8_000;
/** Kept free for the re-ask: the answer (≤1,200) + the reprompt (≤400). */
export const REASK_RESERVE_TOKENS = 1_600;
/** Target for the FIRST request so that the re-ask also stays within INPUT_TOKEN_BUDGET. */
export const FIRST_REQUEST_BUDGET = INPUT_TOKEN_BUDGET - REASK_RESERVE_TOKENS;

export interface PromptFile {
  path: string;
  additions: number;
  deletions: number;
  role: string;
  ranges: LineRange[];
}

export interface BriefPromptInput {
  title: string;
  description: string;
  intent: IntentFact | null;
  intentFromEarlierCommit: boolean;
  blast: { summary: string; callerFiles: string[] } | null;
  files: PromptFile[];
  omitted: { count: number; additions: number; deletions: number } | null;
  issue: LinkedIssue | null;
  docs: ContextDoc[];
  missing: BriefFactId[];
}

export interface FitResult {
  input: BriefPromptInput;
  shortened: BriefFactId[];
  tokens: number;
  fits: boolean;
}

/** Largest n in [lo, hi] with ok(n), ok being monotone (true then false); lo - 1 when none. */
function largest(lo: number, hi: number, ok: (n: number) => boolean): number {
  let best = lo - 1;
  let a = lo;
  let b = hi;
  while (a <= b) {
    const mid = Math.floor((a + b) / 2);
    if (ok(mid)) {
      best = mid;
      a = mid + 1;
    } else {
      b = mid - 1;
    }
  }
  return best;
}

const size = (f: { additions: number; deletions: number }) => f.additions + f.deletions;

/**
 * Shorten the input in the order of AC7 until `measure(input) <= budget`:
 * (1) docs last-first, (2) issue body, (3) callers from the end, (4) changed line ranges
 * (smallest-change files first), (5) changed files (smallest first → "N more files"),
 * (6) description. Instructions, title, intent and the blast summary are never shortened.
 */
export function fitBriefInput(
  start: BriefPromptInput,
  measure: (input: BriefPromptInput) => number,
  budget: number,
): FitResult {
  let cur = start;
  const shortened = new Set<BriefFactId>();
  const fits = (i: BriefPromptInput) => measure(i) <= budget;
  const done = (): FitResult => {
    const tokens = measure(cur);
    return { input: cur, shortened: [...shortened], tokens, fits: tokens <= budget };
  };
  if (fits(cur)) return done();

  // (1) project docs, last first.
  for (let i = cur.docs.length - 1; i >= 0; i--) {
    const withDoc = (text: string | null): BriefPromptInput => ({
      ...cur,
      docs: text === null ? cur.docs.slice(0, i) : [...cur.docs.slice(0, i), { ...cur.docs[i]!, text }],
    });
    shortened.add('project_context');
    if (!fits(withDoc(null))) {
      cur = withDoc(null);
      continue;
    }
    const full = cur.docs[i]!.text;
    const n = largest(1, full.length, (c) => fits(withDoc(full.slice(0, c))));
    cur = n >= 1 ? withDoc(full.slice(0, n)) : withDoc(null);
    return done();
  }

  // (2) issue body.
  if (cur.issue) {
    const issue = cur.issue;
    const withBody = (c: number): BriefPromptInput => ({ ...cur, issue: { ...issue, body: issue.body.slice(0, c) } });
    shortened.add('linked_issue');
    const n = largest(0, issue.body.length, (c) => fits(withBody(c)));
    cur = withBody(Math.max(n, 0));
    if (n >= 0) return done();
  }

  // (3) callers from the end.
  if (cur.blast && cur.blast.callerFiles.length > 0) {
    const blast = cur.blast;
    const withCallers = (k: number): BriefPromptInput => ({
      ...cur,
      blast: { ...blast, callerFiles: blast.callerFiles.slice(0, k) },
    });
    shortened.add('blast_radius');
    const n = largest(0, blast.callerFiles.length, (k) => fits(withCallers(k)));
    cur = withCallers(Math.max(n, 0));
    if (n >= 0) return done();
  }

  // (4) changed line ranges, smallest-change files first; find how many files lose them.
  const withRanges = cur.files.filter((f) => f.ranges.length > 0);
  if (withRanges.length > 0) {
    const order = [...withRanges].sort((a, b) => size(a) - size(b)).map((f) => f.path);
    const cleared = (m: number): BriefPromptInput => {
      const drop = new Set(order.slice(0, m));
      return { ...cur, files: cur.files.map((f) => (drop.has(f.path) ? { ...f, ranges: [] } : f)) };
    };
    shortened.add('changed_line_ranges');
    // Smallest m that fits == largest "keep" count.
    const keep = largest(0, order.length, (k) => fits(cleared(order.length - k)));
    cur = cleared(keep >= 0 ? order.length - keep : order.length);
    if (keep >= 0) return done();
  }

  // (5) changed files, smallest change first, replaced by "N more files".
  if (cur.files.length > 0) {
    const files = cur.files;
    const order = files.map((f, idx) => ({ f, idx })).sort((a, b) => size(a.f) - size(b.f) || a.idx - b.idx);
    const prior = cur.omitted ?? { count: 0, additions: 0, deletions: 0 };
    const omit = (m: number): BriefPromptInput => {
      const drop = new Set(order.slice(0, m).map((x) => x.idx));
      const gone = order.slice(0, m).map((x) => x.f);
      return {
        ...cur,
        files: files.filter((_, idx) => !drop.has(idx)),
        omitted:
          m === 0 && !cur.omitted
            ? null
            : {
                count: prior.count + gone.length,
                additions: prior.additions + gone.reduce((s, f) => s + f.additions, 0),
                deletions: prior.deletions + gone.reduce((s, f) => s + f.deletions, 0),
              },
      };
    };
    shortened.add('changed_files');
    const keep = largest(0, files.length, (k) => fits(omit(files.length - k)));
    cur = omit(keep >= 0 ? files.length - keep : files.length);
    if (keep >= 0) return done();
  }

  // (6) description.
  if (cur.description.length > 0) {
    const desc = cur.description;
    const withDesc = (c: number): BriefPromptInput => ({ ...cur, description: desc.slice(0, c) });
    shortened.add('pr_description');
    const n = largest(0, desc.length, (c) => fits(withDesc(c)));
    cur = withDesc(Math.max(n, 0));
  }
  return done();
}
