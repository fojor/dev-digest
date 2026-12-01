import { describe, expect, it } from 'vitest';
import {
  ApiHttpError,
  ApiUnreachable,
  ContractMismatch,
  ToolFailure,
  toToolError,
  type ErrorContext,
} from '../src/errors.js';

const ctx: ErrorContext = { baseUrl: 'http://127.0.0.1:3001', repo: 'acme/api', prNumber: 7, agentId: 'a-1', runId: 'r-1' };
const http = (status: number, code: string, message = 'msg', details?: unknown, retry?: number): ApiHttpError =>
  new ApiHttpError(status, code, message, details, retry);

// One case per spec §4.7 row: [label, error, context, next-step keyword].
const rows: Array<[string, unknown, ErrorContext, string]> = [
  ['fetch throws', new ApiUnreachable('http://127.0.0.1:3001'), ctx, './scripts/dev.sh'],
  ['lost contact', new ToolFailure({ kind: 'lost_contact', runId: 'r-1' }), ctx, 'get_findings'],
  ['403 forbidden_host', http(403, 'forbidden_host'), ctx, 'DEVDIGEST_API_URL'],
  ['403 forbidden_origin', http(403, 'forbidden_origin'), ctx, 'DEVDIGEST_API_URL'],
  ['malformed repo', new ToolFailure({ kind: 'malformed_repo' }), ctx, 'acme/payments-api'],
  ['repo missing (list)', new ToolFailure({ kind: 'repo_not_found', repo: 'a/b', known: ['c/d'] }), ctx, 'Add repository'],
  ['404 repo_not_found', http(404, 'repo_not_found'), ctx, 'Add repository'],
  ['pr missing (list)', new ToolFailure({ kind: 'pr_not_found', repo: 'a/b', prNumber: 3, known: [1, 2] }), ctx, 'Settings'],
  ['404 pull_not_found', http(404, 'pull_not_found'), ctx, 'Settings'],
  ['agent not uuid', new ToolFailure({ kind: 'agent_not_uuid' }), ctx, 'list_agents'],
  ['agent unknown', new ToolFailure({ kind: 'agent_not_found', agentId: 'x' }), ctx, 'list_agents'],
  ['404 agent_not_found', http(404, 'agent_not_found'), ctx, 'list_agents'],
  ['agent disabled', new ToolFailure({ kind: 'agent_disabled', name: 'Sec' }), ctx, 'Agents page'],
  ['400 invalid_run_request', http(400, 'invalid_run_request'), ctx, 'report it'],
  ['422 validation_error', http(422, 'validation_error', 'bad', [{ path: ['id'], message: 'Invalid uuid' }]), ctx, 'argument formats'],
  ['429 on POST review', http(429, 'rate_limited', 'x', undefined, 30), { ...ctx, op: 'review' }, 'get_findings'],
  ['429 on read', http(429, 'rate_limited'), { ...ctx, op: 'read' }, 'retry'],
  ['500 config_error', http(500, 'config_error', 'no key'), ctx, 'Settings'],
  ['400 github_unavailable', http(400, 'github_unavailable', 'offline'), ctx, 'Settings'],
  ['409 conventions_repo_not_indexed', http(409, 'conventions_repo_not_indexed'), ctx, 'Indexed badge'],
  ['409 conventions_scan_in_progress', http(409, 'conventions_scan_in_progress'), ctx, 'get_conventions'],
  ['502 conventions_extraction_failed', http(502, 'conventions_extraction_failed', 'llm'), ctx, 'Conventions page'],
  ['502 external_service_error', http(502, 'external_service_error', 'gh'), ctx, 'Conventions page'],
  ['other 5xx', http(500, 'internal_error', 'boom'), ctx, 'dev.sh'],
  ['run failed: missing key', new ToolFailure({ kind: 'run_failed', runId: 'r-1', error: 'OPENAI_API_KEY is not configured' }), ctx, 'Settings'],
  ['run failed: other', new ToolFailure({ kind: 'run_failed', runId: 'r-1', error: null }), ctx, 'run_agent_on_pr'],
  ['run cancelled', new ToolFailure({ kind: 'run_cancelled', runId: 'r-1' }), ctx, 'run_agent_on_pr'],
  ['run deleted', new ToolFailure({ kind: 'run_deleted', runId: 'r-1' }), ctx, 'run_agent_on_pr'],
  ['run not of PR', new ToolFailure({ kind: 'run_not_of_pr', runId: 'r-1', repo: 'a/b', prNumber: 3 }), ctx, 'omit run_id'],
  ['contract mismatch', new ContractMismatch('/agents', 'x'), ctx, './scripts/dev.sh'],
  ['blast radius', new ToolFailure({ kind: 'blast_radius' }), ctx, 'get_findings'],
];

describe('toToolError (spec §4.7)', () => {
  it.each(rows)('%s -> "Next:" and its step keyword', (_label, err, c, keyword) => {
    const text = toToolError(err, c);
    expect(text).toContain('Next:');
    expect(text.slice(text.indexOf('Next:'))).toContain(keyword);
  });

  it('names the base URL when the API is unreachable', () => {
    expect(toToolError(new ApiUnreachable('http://127.0.0.1:3001'), ctx)).toContain('http://127.0.0.1:3001');
  });

  it('missing provider key names the provider', () => {
    const text = toToolError(new ToolFailure({ kind: 'run_failed', runId: 'r', error: 'OPENAI_API_KEY is not configured' }), ctx);
    expect(text).toContain('OPENAI_API_KEY is not configured');
  });

  it('failed run text is clipped to 300 chars', () => {
    const text = toToolError(new ToolFailure({ kind: 'run_failed', runId: 'r', error: 'x'.repeat(2000) }), ctx);
    expect(text.length).toBeLessThan(450);
  });

  it('429 on POST uses retry-after, defaulting to 60', () => {
    expect(toToolError(http(429, 'x', 'm', undefined, 30), { ...ctx, op: 'review' })).toContain('30 s');
    expect(toToolError(http(429, 'x'), { ...ctx, op: 'review' })).toContain('60 s');
  });

  it('blast radius says not implemented and not to infer impact', () => {
    const text = toToolError(new ToolFailure({ kind: 'blast_radius' }), ctx);
    expect(text).toContain('not implemented yet');
    expect(text).toContain('do not infer impact');
  });

  it('unknown errors still lead somewhere', () => {
    expect(toToolError(new Error('weird'), ctx)).toContain('Next:');
  });
});
