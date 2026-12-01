// Error classes and the single mapping table (spec §4.7). Pure: no I/O.
// Every message has the shape "<what happened>. Next: <step>." and is plain text.

export class ApiUnreachable extends Error {
  constructor(
    readonly baseUrl: string,
    readonly cause?: unknown,
  ) {
    super(`DevDigest API is not reachable at ${baseUrl}`);
    this.name = 'ApiUnreachable';
  }
}

export class ApiHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly retryAfterS?: number,
  ) {
    super(message);
    this.name = 'ApiHttpError';
  }
}

export class ContractMismatch extends Error {
  constructor(
    readonly path: string,
    readonly issue: string,
  ) {
    super(`Unexpected response from ${path} (contract mismatch): ${issue}`);
    this.name = 'ContractMismatch';
  }
}

/** Conditions detected inside the MCP (not by an HTTP status). */
export type Condition =
  | { kind: 'lost_contact'; runId: string }
  | { kind: 'malformed_repo' }
  | { kind: 'repo_not_found'; repo: string; known: string[] }
  | { kind: 'pr_not_found'; repo: string; prNumber: number; known: number[] }
  | { kind: 'agent_not_uuid' }
  | { kind: 'agent_not_found'; agentId: string }
  | { kind: 'agent_disabled'; name: string }
  | { kind: 'run_failed'; runId: string; error: string | null }
  | { kind: 'run_cancelled'; runId: string }
  | { kind: 'run_deleted'; runId: string }
  | { kind: 'run_not_of_pr'; runId: string; repo: string; prNumber: number }
  | { kind: 'blast_radius' };

/** Thrown by resolution / tools; mapped by `toToolError`. */
export class ToolFailure extends Error {
  constructor(readonly condition: Condition) {
    super(condition.kind);
    this.name = 'ToolFailure';
  }
}

export interface ErrorContext {
  baseUrl: string;
  repo?: string;
  prNumber?: number;
  agentId?: string;
  runId?: string;
  /** 429 on POST review has its own message and default wait. */
  op?: 'review' | 'read';
}

const MAX_ERROR_CHARS = 300;
const KEY_MISSING = /_API_KEY is not configured/;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function knownList(items: string[], max = 5): string {
  if (items.length === 0) return 'none';
  const shown = items.slice(0, max).join(', ');
  return items.length > max ? `${shown}…` : shown;
}

function providerOf(error: string): string {
  const m = /([A-Z][A-Z0-9]*)_API_KEY is not configured/.exec(error);
  return m?.[1] ?? 'PROVIDER';
}

function firstIssue(details: unknown): string {
  const list = Array.isArray(details)
    ? details
    : details && typeof details === 'object' && 'issues' in details && Array.isArray((details as { issues: unknown }).issues)
      ? (details as { issues: unknown[] }).issues
      : [];
  const first: unknown = list[0];
  if (first && typeof first === 'object') {
    const issue = first as { path?: unknown; message?: unknown };
    const path = Array.isArray(issue.path) ? issue.path.join('.') : '';
    const message = typeof issue.message === 'string' ? issue.message : 'invalid value';
    return path ? `${path}: ${message}` : message;
  }
  return 'invalid request';
}

function conditionMessage(c: Condition): string {
  switch (c.kind) {
    case 'lost_contact':
      return `Lost contact with the API while run ${c.runId} was running. Next: restart ./scripts/dev.sh, then call get_findings(repo, pr_number) to read the result.`;
    case 'malformed_repo':
      return "repo must be 'owner/name'. Next: retry with e.g. acme/payments-api.";
    case 'repo_not_found':
      return `Repository ${c.repo} is not added to DevDigest (known: ${knownList(c.known)}). Next: add it in the DevDigest UI (Add repository); this server cannot.`;
    case 'pr_not_found':
      return `PR #${c.prNumber} not found in ${c.repo} (known: ${knownList(c.known.map((n) => `#${n}`))}). Next: check the number; open the repo in the DevDigest UI to sync PRs (needs a GitHub token in Settings).`;
    case 'agent_not_uuid':
      return 'agent must be an agent id (uuid) from list_agents, not a name. Next: call list_agents and pass one of its ids.';
    case 'agent_not_found':
      return `Agent ${c.agentId} not found. Next: call list_agents and pass one of its ids.`;
    case 'agent_disabled':
      return `Agent ${c.name} is disabled. Next: enable it on the Agents page, or pick an enabled id from list_agents.`;
    case 'run_failed': {
      const err = c.error?.trim() ? clip(c.error.trim(), MAX_ERROR_CHARS) : null;
      if (err && KEY_MISSING.test(err)) {
        return `Run ${c.runId} failed: ${providerOf(err)}_API_KEY is not configured. Next: add the provider key in DevDigest Settings, then call run_agent_on_pr again.`;
      }
      return `Run ${c.runId} failed: ${err ?? 'no error recorded'}. Next: see the run log in the DevDigest UI; fix and retry run_agent_on_pr.`;
    }
    case 'run_cancelled':
      return `Run ${c.runId} was cancelled. Next: call run_agent_on_pr again.`;
    case 'run_deleted':
      return `Run ${c.runId} was deleted. Next: call run_agent_on_pr again.`;
    case 'run_not_of_pr':
      return `Run ${c.runId} is not a run of ${c.repo}#${c.prNumber}. Next: omit run_id to get the latest run per agent.`;
    case 'blast_radius':
      return `get_blast_radius is not implemented yet (DevDigest M4 homework); no impact data is available — do not infer impact from this call. Next: use get_findings for review results.`;
  }
}

function httpMessage(e: ApiHttpError, ctx: ErrorContext): string {
  const repo = ctx.repo ?? 'the repository';
  switch (e.code) {
    case 'forbidden_host':
    case 'forbidden_origin':
      return 'API refused the request host. Next: point DEVDIGEST_API_URL at 127.0.0.1 or localhost.';
    case 'repo_not_found':
      return `Repository ${repo} is not added to DevDigest. Next: add it in the DevDigest UI (Add repository); this server cannot.`;
    case 'pull_not_found':
      return `PR${ctx.prNumber !== undefined ? ` #${ctx.prNumber}` : ''} not found in ${repo}. Next: check the number; open the repo in the DevDigest UI to sync PRs (needs a GitHub token in Settings).`;
    case 'agent_not_found':
      return `Agent${ctx.agentId ? ` ${ctx.agentId}` : ''} not found. Next: call list_agents and pass one of its ids.`;
    case 'invalid_run_request':
      return 'API rejected the run request (devdigest-mcp bug). Next: report it; meanwhile run the review from the UI.';
    case 'config_error':
      return `DevDigest is missing configuration: ${clip(e.message, MAX_ERROR_CHARS)}. Next: set it in DevDigest Settings, then retry.`;
    case 'github_unavailable':
      return `GitHub is unavailable: ${clip(e.message, MAX_ERROR_CHARS)}. Next: set a GitHub token in Settings or retry when online.`;
    case 'conventions_repo_not_indexed':
      return `${repo} is not cloned/indexed yet. Next: wait for the Indexed badge, then retry get_conventions.`;
    case 'conventions_scan_in_progress':
      return 'A conventions scan is running. Next: retry get_conventions in about 1 min.';
    case 'conventions_extraction_failed':
    case 'external_service_error':
      return `${e.code === 'external_service_error' ? 'An external service' : 'Conventions extraction'} failed: ${clip(e.message, MAX_ERROR_CHARS)}. Next: retry later; re-run Extract from the Conventions page.`;
    default:
      break;
  }
  if (e.status === 429) {
    if (ctx.op === 'review') {
      return `Review rate limit reached (10 runs/min). Next: wait ${e.retryAfterS ?? 60} s, then retry run_agent_on_pr, or read existing results with get_findings.`;
    }
    return 'DevDigest API is rate limiting requests. Next: wait about 1 min and retry.';
  }
  if (e.status === 422) {
    return `API rejected the request: ${firstIssue(e.details)}. Next: check argument formats (ids come from earlier tool results).`;
  }
  return `DevDigest API error ${e.status} (${e.code}): ${clip(e.message, MAX_ERROR_CHARS)}. Next: check the server log in the dev.sh terminal; retry once.`;
}

/** Maps any thrown value (or a `ToolFailure` condition) to the §4.7 message. */
export function toToolError(err: unknown, ctx: ErrorContext): string {
  if (err instanceof ToolFailure) return conditionMessage(err.condition);
  if (err instanceof ApiUnreachable) {
    return `DevDigest API is not reachable at ${err.baseUrl}. Next: start ./scripts/dev.sh (or pnpm dev in server/), then retry.`;
  }
  if (err instanceof ApiHttpError) return httpMessage(err, ctx);
  if (err instanceof ContractMismatch) {
    return `Unexpected response from ${err.path} (contract mismatch). Next: pull the latest code and restart ./scripts/dev.sh; report if it persists.`;
  }
  return `Unexpected error in devdigest-mcp: ${clip(err instanceof Error ? err.message : String(err), MAX_ERROR_CHARS)}. Next: retry once; report it if it persists.`;
}
