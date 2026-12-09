import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  BlastRadius,
  Risks,
  PrHistory,
  SmartDiff,
  Conformance,
  OnboardingView,
  EvalRun,
  EvalExpectations,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ summary: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('OnboardingView round-trips a partial tour and a failed generation, rejects unknown readiness', () => {
    const base = {
      repo_full_name: 'o/r',
      repo_name: 'r',
      readiness: 'ready',
      provider: 'openai',
      latest_indexed_sha: 'a'.repeat(40),
      stale: false,
    };
    const tour = {
      commit_sha: 'a'.repeat(40),
      files_indexed: 12,
      index_partial: false,
      generated_at: '2026-12-04T10:00:00.000Z',
      architecture: {
        status: 'ok',
        paragraphs: ['p'],
        diagram: {
          components: [{ id: 'c0', label: 'api', path: 'src/api' }],
          connections: [{ from: 'c0', to: 'c0' }],
        },
      },
      critical_paths: { status: 'ok', items: [{ path: 'src/a.ts', kind: 'file', reason: 'r' }] },
      run_locally: { status: 'failed' },
      reading_path: { status: 'ok', items: [] },
    };
    const idle = { status: 'idle', trigger: null, started_at: null, failure: null };
    const parsed = OnboardingView.parse({ ...base, generation: idle, tour });
    expect(parsed.tour?.run_locally.status).toBe('failed');
    expect(() =>
      OnboardingView.parse({
        ...base,
        generation: { status: 'failed', trigger: 'auto', started_at: null, failure: 'timeout' },
        tour: null,
      }),
    ).not.toThrow();
    expect(() =>
      OnboardingView.parse({ ...base, readiness: 'bogus', generation: idle, tour: null }),
    ).toThrow();
  });

  it('Conformance / EvalRun / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      EvalRun.parse({
        id: 'r1',
        owner_kind: 'agent',
        owner_id: 'a1',
        owner_name: 'Security Reviewer',
        scope: 'full',
        status: 'completed',
        started_at: '2026-12-09T10:00:00.000Z',
        finished_at: '2026-12-09T10:00:12.000Z',
        duration_ms: 12000,
        progress: { done: 2, total: 2 },
        dataset: { version: 'ds-abc123', case_count: 2 },
        config: {
          kind: 'agent',
          agent_version: 3,
          fingerprint: 'fp1',
          provider: 'openrouter',
          model: 'gpt-4.1',
          strategy: 'auto',
          system_prompt: 'You review code.',
          skills: [{ id: 's1', name: 'Skill', version: 1 }],
        },
        config_version: 3,
        metrics: {
          recall: 0.82,
          precision: null,
          grounding_pass_rate: 1,
          invalid_citations: 0,
          cases_passed: 1,
          cases_total: 2,
          cases_errored: 0,
          tp: 4,
          fp_must_not_flag: 0,
          fp_unlabelled: 1,
          duplicates: 0,
        },
        cost_usd: 0.23,
        cost_partial: false,
        trials: 1,
      }),
    ).not.toThrow();
    const expectation = { kind: 'must_find', file: 'a.ts', start_line: 3, end_line: 5 };
    expect(EvalExpectations.safeParse([expectation]).success).toBe(true);
    expect(EvalExpectations.safeParse([{ ...expectation, start_line: 9, end_line: 5 }]).success).toBe(false);
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, cost_usd: 0.06, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });
});
