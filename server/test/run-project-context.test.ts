import { describe, it, expect } from 'vitest';
import { renderProjectDoc } from '@devdigest/reviewer-core';
import type { RunTrace } from '@devdigest/shared';
import { runOneAgent, type AgentRunDeps } from '../src/modules/reviews/application/run-agent.js';
import type { ProjectContextSource, RunLog } from '../src/modules/reviews/domain/ports.js';
import type { PullRequest, ReviewAgent } from '../src/modules/reviews/domain/types.js';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';

const REVIEW = { verdict: 'approve', summary: 'ok', score: 90, findings: [] };
const pull: PullRequest = {
  id: 'p1',
  workspaceId: 'w1',
  repoId: 'r1',
  number: 7,
  title: 'T',
  author: 'me',
  base: 'main',
  headSha: 'c'.repeat(40),
  body: null,
};
const agent = {
  id: 'a1',
  name: 'Reviewer',
  provider: 'openai',
  model: 'gpt-4.1',
  systemPrompt: 'sys',
  strategy: 'single-pass',
  ciFailOn: 'critical',
  repoIntel: false,
  version: 1,
} as ReviewAgent;
const count = (t: string) => t.length;

function setup(projectContext?: ProjectContextSource) {
  const llm = new MockLLMProvider('openai', { structured: REVIEW });
  const lines: string[] = [];
  let trace: RunTrace | undefined;
  const log: RunLog = {
    forRun: () => log,
    event: (_k, m) => void lines.push(m),
    info: (m) => void lines.push(m),
    tool: (m) => void lines.push(m),
    result: (m) => void lines.push(m),
    error: (m) => void lines.push(m),
    step: (_l, fn) => fn(),
    logFor: () => [],
  };
  const deps = {
    repo: {
      recordRunSkills: async () => undefined,
      insertReview: async () => ({ id: 'rev1' }),
      insertFindings: async () => [],
      markReviewed: async () => undefined,
      completeAgentRun: async () => undefined,
      saveRunTrace: async (_id: string, t: RunTrace) => void (trace = t),
    },
    runBus: { isCancelled: () => false, complete: () => undefined, buffer: () => [] },
    llmFor: async () => llm,
    repoIntel: {},
    skills: { listEnabledForAgent: async () => [] },
    countTokens: count,
    projectContext,
  } as unknown as AgentRunDeps;
  const run = async () => {
    const diff = await new MockGitClient().diff();
    return runOneAgent(deps, 'w1', pull, { owner: 'o', name: 'r' }, diff, agent, 'run1', log);
  };
  const userMessage = () => JSON.stringify(llm.calls.filter((c) => c.method === 'completeStructured').map((c) => c.req));
  return { run, lines, llm, userMessage, trace: () => trace! };
}

describe('runOneAgent — project context', () => {
  it('injects docs (agent before skill), records trace, tokens and the live-log line', async () => {
    const source: ProjectContextSource = {
      resolveForRun: async () => ({
        docs: [
          { path: 'docs/own.md', text: 'OWN', origin: 'agent', skillName: null },
          { path: 'docs/skill.md', text: 'SKILL', origin: 'skill', skillName: 'Security rules' },
        ],
        skipped: [{ path: 'docs/old.md', reason: 'not_found', origin: 'agent', skillName: null }],
      }),
    };
    const t = setup(source);
    await t.run();
    const msg = t.userMessage();
    expect(msg).toContain('## Project context');
    expect(msg).toContain('project-context:docs/own.md');
    expect(msg.indexOf('docs/own.md')).toBeLessThan(msg.indexOf('docs/skill.md'));
    expect(t.llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);

    const own = count(renderProjectDoc({ path: 'docs/own.md', text: 'OWN' }));
    const skill = count(renderProjectDoc({ path: 'docs/skill.md', text: 'SKILL' }));
    const tr = t.trace();
    expect(tr.specs_read).toEqual(['docs/own.md', 'docs/skill.md']);
    expect(tr.project_context).toEqual({
      total_tokens: own + skill,
      docs: [
        { path: 'docs/own.md', tokens: own, origin: 'agent', skill_name: null },
        { path: 'docs/skill.md', tokens: skill, origin: 'skill', skill_name: 'Security rules' },
      ],
      skipped: [{ path: 'docs/old.md', reason: 'not_found', origin: 'agent', skill_name: null }],
    });
    expect(t.lines).toContain(`Project context: 2 document(s), ${own + skill} tokens attached; 1 skipped`);
  });

  it('no attachments: no section, project_context null, log line with zeros', async () => {
    const t = setup({ resolveForRun: async () => ({ docs: [], skipped: [] }) });
    await t.run();
    expect(t.userMessage()).not.toContain('## Project context');
    expect(t.trace().project_context).toBeNull();
    expect(t.trace().specs_read).toEqual([]);
    expect(t.lines).toContain('Project context: 0 document(s), 0 tokens attached; 0 skipped');
  });

  it('only skipped docs: run completes and the skip is recorded', async () => {
    const t = setup({
      resolveForRun: async () => ({
        docs: [],
        skipped: [{ path: 'a.md', reason: 'outside_roots', origin: 'skill', skillName: 'S' }],
      }),
    });
    await t.run();
    expect(t.userMessage()).not.toContain('## Project context');
    expect(t.trace().project_context?.skipped).toHaveLength(1);
  });

  it('a throwing resolver does not fail the run', async () => {
    const t = setup({
      resolveForRun: async () => {
        throw new Error('boom');
      },
    });
    const out = await t.run();
    expect(out.review.id).toBe('rev1');
    expect(t.trace().project_context).toBeNull();
    expect(t.lines.some((l) => l.includes('Project context failed'))).toBe(true);
    expect(t.lines).toContain('Project context: 0 document(s), 0 tokens attached; 0 skipped');
  });
});
