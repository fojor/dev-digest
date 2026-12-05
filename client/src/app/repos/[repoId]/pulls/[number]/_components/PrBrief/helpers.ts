/** Pure rules of the PR Brief block (no React). */
import type { BriefFact, BriefProvenance, BriefTrigger, PrBrief, PrBriefResponse, ReviewRecord, Verdict } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { CORE_FACTS, FALLBACK_FAILURE_REASON, KNOWN_FAILURE_REASONS } from "./constants";
import type { BriefStatus } from "./types";

/** First 7 characters of a commit SHA. */
export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

/** Which state the block is in. `trigger` is the trigger of the running generation, null when none runs. */
export function briefStatus(input: { loaded: boolean; hasBrief: boolean; trigger: BriefTrigger | null }): BriefStatus {
  if (!input.loaded) return "loading";
  if (input.trigger) {
    if (!input.hasBrief) return "first_generating";
    return input.trigger === "auto" ? "auto_regenerating" : "regenerating";
  }
  return input.hasBrief ? "ready" : "empty";
}

/** The stored brief is for another commit than the PR's head and no generation is running (AC34). */
export function isOutdated(brief: PrBrief | null, headSha: string, running: boolean): boolean {
  return !!brief && !running && brief.provenance.head_sha !== headSha;
}

/** `brief.errors.*` key of a failure: HTTP 429 → rate_limited, a known reason code → itself, anything else → unknown. */
export function failureReasonKey(reason: string | null | undefined, error?: unknown): string {
  if (error instanceof ApiError && error.status === 429) return "rate_limited";
  if (reason && KNOWN_FAILURE_REASONS.includes(reason)) return reason;
  return FALLBACK_FAILURE_REASON;
}

/** The server-recorded failure that is newer than the stored brief (it is cleared by the next success). */
export function currentFailure(state: PrBriefResponse | undefined): PrBriefResponse["last_failure"] {
  const failure = state?.last_failure;
  if (!failure) return null;
  const brief = state?.brief;
  return !brief || failure.at > brief.provenance.generated_at ? failure : null;
}

/** Core facts (Intent, Blast radius) the brief was generated without, in the order of CORE_FACTS. */
export function generatedWithout(missing: readonly BriefFact[]): BriefFact[] {
  return CORE_FACTS.filter((f) => missing.includes(f));
}

/** The parts of the "Based on" line, as data (the component translates them). */
export function basedOnParts(p: BriefProvenance) {
  return {
    model: p.model,
    sha: shortSha(p.head_sha),
    generatedAt: p.generated_at,
    used: p.facts_used,
    missing: p.facts_missing,
    shortened: p.facts_shortened,
    intentEarlier: p.intent_from_earlier_commit,
    removed: p.removed_items,
  };
}

/** Verdict banner data of the newest review that has a verdict (reviews come newest first), or null. */
export function latestVerdict(reviews: readonly ReviewRecord[] | undefined) {
  const r = reviews?.find((x) => x.verdict != null);
  if (!r || r.verdict == null) return null;
  return {
    verdict: r.verdict as Verdict,
    summary: r.summary,
    score: r.score,
    findingsCount: r.findings.length,
    blockers: r.findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length,
    agentName: r.agent_name ?? null,
  };
}

/** Whether `path` is one of the PR's changed files (the only files the brief may navigate to). */
export function isChangedFile(path: string, changedPaths: readonly string[]): boolean {
  return changedPaths.includes(path);
}

/** Auto rule input: a key is configured, the first result after mount asks for an automatic run and nothing already runs (AC38). */
export function shouldAutoRun(result: PrBriefResponse): boolean {
  return result.model_key_configured && result.auto_eligible && !result.generating;
}
