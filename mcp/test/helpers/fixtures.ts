// Plain-JSON builders for API payloads (what the fake API serves).
export const UUID_A = '11111111-1111-4111-8111-111111111111';
export const UUID_B = '22222222-2222-4222-8222-222222222222';

export function agent(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: UUID_A,
    name: 'Security Reviewer',
    description: 'Finds security problems',
    provider: 'openai',
    model: 'gpt-4o',
    system_prompt: 'SECRET PROMPT',
    output_schema: { secret: true },
    enabled: true,
    version: 3,
    ...over,
  };
}

export function repo(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'repo-1',
    workspace_id: 'ws',
    owner: 'acme',
    name: 'api',
    full_name: 'acme/api',
    default_branch: 'main',
    clone_path: null,
    last_polled_at: null,
    created_by: null,
    ...over,
  };
}

export function pull(number: number, id: string | null = `pr-${number}`): Record<string, unknown> {
  return {
    id,
    number,
    title: `PR ${number}`,
    author: 'dev',
    branch: 'feat',
    base: 'main',
    head_sha: 'abc',
    additions: 1,
    deletions: 1,
    files_count: 1,
    status: 'open',
  };
}

export function run(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    run_id: 'run-1',
    agent_id: UUID_A,
    agent_name: 'Security Reviewer',
    provider: 'openai',
    model: 'gpt-4o',
    status: 'done',
    error: null,
    duration_ms: 1000,
    tokens_in: 1,
    tokens_out: 1,
    cost_usd: null,
    findings_count: 1,
    grounding: null,
    ran_at: '2026-11-30T10:00:00.000Z',
    score: 40,
    blockers: 1,
    ...over,
  };
}

export function finding(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'f-1',
    severity: 'CRITICAL',
    category: 'security',
    title: 'SQL injection in query builder',
    file: 'src/db.ts',
    start_line: 10,
    end_line: 14,
    rationale: 'User input is concatenated into SQL.',
    suggestion: 'Use parameterised queries.',
    confidence: 0.9,
    review_id: 'rev-1',
    accepted_at: null,
    dismissed_at: null,
    ...over,
  };
}

export function review(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'rev-1',
    pr_id: 'pr-3',
    agent_id: UUID_A,
    run_id: 'run-1',
    agent_name: 'Security Reviewer',
    kind: 'review',
    verdict: 'request_changes',
    summary: 'Needs work.',
    score: 40,
    model: 'gpt-4o',
    created_at: '2026-11-30T10:00:01.000Z',
    findings: [finding()],
    ...over,
  };
}

export function candidate(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'c-1',
    rule: 'Use named exports',
    original_rule: 'Use named exports',
    category: 'style',
    evidence_path: 'src/a.ts',
    evidence_snippet: 'export const a',
    evidence_start_line: 3,
    evidence_end_line: 5,
    evidence_commit_sha: null,
    confidence: 0.8,
    status: 'accepted',
    ...over,
  };
}

export function blast(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    pr_id: 'pr-3',
    changed_symbols: [{ name: 'rateLimit', file: 'src/mw/ratelimit.ts', kind: 'function' }],
    downstream: [
      {
        symbol: 'rateLimit',
        callers: [{ name: 'publicRouter', file: 'src/api/index.ts', line: 23 }],
        endpoints_affected: ['GET /api/items'],
        crons_affected: [],
      },
    ],
    summary: '1 changed symbol → 1 caller, 1 endpoint, 0 crons',
    stats: { symbols: 1, callers: 1, endpoints: 1, crons: 0 },
    degraded: false,
    reason: null,
    indexed_sha: 'idx123',
    max_callers_per_symbol: 20,
    facts_by_file: { 'src/api/index.ts': { endpoints: ['GET /api/items'], crons: [] } },
    ...over,
  };
}
