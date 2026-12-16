import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import {
  renderWorkflow,
  CI_CHECK_NAME,
  SKIP_FORK_LINE,
  SKIP_NOT_INSTALLED_LINE,
  PINNED_ACTIONS,
} from '../src/modules/ci/domain/workflow.js';
import { checkWorkflow } from '../src/modules/ci/domain/workflow-safety.js';

interface Step {
  name?: string;
  id?: string;
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Wf {
  on: { pull_request: { types: string[] } } & Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: { review: { name: string; steps: Step[] } };
}

const render = (over: Partial<Parameters<typeof renderWorkflow>[0]> = {}) =>
  renderWorkflow({ triggers: ['opened', 'synchronize'], postAs: 'github_review', ...over });
const parsed = (text: string) => parse(text) as Wf;
const steps = (text: string) => parsed(text).jobs.review.steps;

describe('renderWorkflow', () => {
  it('AC18 starts only on the chosen pull_request types', () => {
    const wf = parsed(render({ triggers: ['reopened', 'opened'] }));
    expect(Object.keys(wf.on)).toEqual(['pull_request']);
    expect(wf.on.pull_request.types).toEqual(['opened', 'reopened']);
  });

  it('AC19 permissions are contents: read + pull-requests: write, read with none', () => {
    expect(parsed(render()).permissions).toEqual({ contents: 'read', 'pull-requests': 'write' });
    expect(parsed(render({ postAs: 'none' })).permissions).toEqual({
      contents: 'read',
      'pull-requests': 'read',
    });
  });

  it('AC20 secrets.OPENROUTER_API_KEY appears once, in the review step env', () => {
    const text = render();
    expect(text.match(/secrets\.OPENROUTER_API_KEY/g)).toHaveLength(1);
    const review = steps(text).find((s) => s.id === 'review')!;
    expect(review.env?.OPENROUTER_API_KEY).toContain('secrets.OPENROUTER_API_KEY');
  });

  it('AC21 fork PRs log the skip line and every review step is guarded', () => {
    const list = steps(render());
    const fork = list.find((s) => s.run?.includes(SKIP_FORK_LINE))!;
    expect(fork.if).toBe('github.event.pull_request.head.repo.fork == true');
    for (const id of ['review']) {
      expect(list.find((s) => s.id === id)!.if).toContain('head.repo.fork != true');
    }
  });

  it('AC22 every external uses is pinned to a 40-hex SHA', () => {
    const uses = steps(render()).flatMap((s) => (s.uses ? [s.uses] : []));
    expect(uses).toHaveLength(3);
    for (const u of uses) expect(u).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    for (const a of Object.values(PINNED_ACTIONS)) expect(a.sha).toMatch(/^[0-9a-f]{40}$/);
  });

  it('AC23 checks out the base SHA without persisting credentials', () => {
    const checkout = steps(render()).find((s) => s.uses?.startsWith('actions/checkout'))!;
    expect(checkout.with?.ref).toBe('${{ github.event.pull_request.base.sha }}');
    expect(checkout.with?.['persist-credentials']).toBe(false);
  });

  it('AC43 skips with a log line when the runner is not on the base branch', () => {
    const text = render();
    expect(text).toContain(SKIP_NOT_INSTALLED_LINE);
    const review = steps(text).find((s) => s.id === 'review')!;
    expect(review.if).toContain("steps.installed.outputs.ok == 'true'");
  });

  it('AC8 DEVDIGEST_POST_AS equals the choice', () => {
    for (const postAs of ['github_review', 'pr_comment', 'none'] as const) {
      const review = steps(render({ postAs })).find((s) => s.id === 'review')!;
      expect(review.env?.DEVDIGEST_POST_AS).toBe(postAs);
    }
  });

  it('NFR2 no expression appears inside a run: script', () => {
    for (const s of steps(render())) if (s.run) expect(s.run).not.toContain('${{');
  });

  it('AC46 the job name is the required-check name', () => {
    expect(parsed(render()).jobs.review.name).toBe(CI_CHECK_NAME);
  });

  it('AC7 the generated workflow passes its own safety check', () => {
    const value = parse(render());
    const result = checkWorkflow({ value, lineOf: () => 1 });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });
});
