import { mostActionableFailure, parseSyncFailure } from '../src/modules/ci/domain/sync-failure.js';
import { describe, it, expect } from 'vitest';
import { LineCounter, parseDocument, isMap, isSeq, isPair, type Node } from 'yaml';
import type { YamlCodec } from '../src/modules/ci/domain/ports.js';
import { checkWorkflowText } from '../src/modules/ci/domain/workflow-safety.js';
import {
  buildFileSet,
  buildManifestInput,
  replacedPaths,
  uniqueSlugs,
} from '../src/modules/ci/domain/files.js';
import { toOpenRouterId } from '../src/modules/ci/domain/model-map.js';
import { matchResult } from '../src/modules/ci/domain/result-match.js';
import {
  activeCount,
  classifyRun,
  displayState,
  onPrState,
  otherAgent,
  replacedBy,
} from '../src/modules/ci/domain/states.js';
import type {
  AgentForExport,
  CiResult,
  Installation,
  WorkflowRun,
} from '../src/modules/ci/domain/types.js';

/** Test-only YamlCodec over the real `yaml` package. */
const codec: YamlCodec = {
  parseWithLines(text) {
    const lc = new LineCounter();
    const doc = parseDocument(text, { lineCounter: lc });
    if (doc.errors.length > 0) {
      const pos = doc.errors[0]!.pos[0];
      return { ok: false, line: lc.linePos(pos).line, message: doc.errors[0]!.message };
    }
    return {
      ok: true,
      value: doc.toJS(),
      lineOf(path) {
        let node: unknown = doc.contents;
        let at: Node | null = null;
        for (const seg of path) {
          if (isMap(node)) {
            const pair = node.items.find((p) => isPair(p) && String((p.key as { value?: unknown }).value) === String(seg));
            if (!pair) break;
            at = pair.key as Node;
            node = pair.value;
          } else if (isSeq(node)) {
            const item = node.items[Number(seg)];
            if (!item) break;
            at = item as Node;
            node = item;
          } else break;
        }
        const start = at?.range?.[0] ?? 0;
        return lc.linePos(start).line;
      },
    };
  },
  stringify: (v) => JSON.stringify(v),
};

const base = `name: x
on:
  pull_request:
    types: [opened]
permissions:
  contents: read
  pull-requests: write
jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${'a'.repeat(40)}
`;

describe('workflow safety (AC7, AC45)', () => {
  it('accepts a safe workflow', () => {
    expect(checkWorkflowText(base, codec)).toEqual({ errors: [], warnings: [] });
  });

  it('AC7 reports invalid YAML with its line', () => {
    const r = checkWorkflowText('a: 1\nb: [1, 2\n', codec);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]!.rule).toBe('invalid_yaml');
    expect(r.errors[0]!.line).toBeGreaterThanOrEqual(2);
  });

  it.each(['pull_request_target', 'issue_comment', 'workflow_run'])(
    'AC7 forbids the %s trigger, with its line',
    (trigger) => {
      const text = base.replace('  pull_request:\n    types: [opened]', `  ${trigger}:\n    types: [opened]`);
      const r = checkWorkflowText(text, codec);
      expect(r.errors).toEqual([{ line: 3, rule: 'forbidden_trigger' }]);
    },
  );

  it('AC7 flags contents: write, write-all and a missing permissions block', () => {
    const write = checkWorkflowText(base.replace('contents: read', 'contents: write'), codec);
    expect(write.errors).toEqual([{ line: 6, rule: 'permission_too_broad' }]);
    const all = checkWorkflowText(
      base.replace('permissions:\n  contents: read\n  pull-requests: write', 'permissions: write-all'),
      codec,
    );
    expect(all.errors).toEqual([{ line: 5, rule: 'permission_too_broad' }]);
    const missing = checkWorkflowText(
      base.replace('permissions:\n  contents: read\n  pull-requests: write\n', ''),
      codec,
    );
    expect(missing.errors).toEqual([{ line: 1, rule: 'permissions_missing' }]);
  });

  it('AC7 flags a scope beyond contents and pull-requests', () => {
    const r = checkWorkflowText(base.replace('pull-requests: write', 'pull-requests: write\n  issues: read'), codec);
    expect(r.errors).toEqual([{ line: 8, rule: 'permission_too_broad' }]);
  });

  it('AC45 an unpinned action is a warning only', () => {
    const r = checkWorkflowText(base.replace(`actions/checkout@${'a'.repeat(40)}`, 'actions/checkout@v4'), codec);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([{ line: 12, rule: 'unpinned_action' }]);
  });
});

const agent: AgentForExport = {
  id: 'a1',
  name: 'Security Agent',
  version: 3,
  provider: 'openai',
  model: 'gpt-4.1',
  systemPrompt: 'Review it.',
  strategy: 'auto',
  ciFailOn: 'critical',
  skills: [],
};
const runner = { bytes: new Uint8Array([1, 2, 3]), version: '1.0.0' };

describe('file set (AC4, AC5, AC6)', () => {
  const build = (skillNames: string[]) => {
    const slugs = uniqueSlugs(skillNames);
    return buildFileSet({
      agentSlug: 'security-agent',
      manifestText: 'name: x\n',
      skills: slugs.map((slug) => ({ slug, body: `# ${slug}` })),
      runner,
      workflowText: 'name: wf\n',
      workflowPath: '.github/workflows/devdigest-review.yml',
    });
  };

  it('AC4 lists the exact paths for 2 skills and for 0 skills', () => {
    expect(build(['Naming', 'Naming']).files.map((f) => f.path)).toEqual([
      '.devdigest/agents/security-agent.yaml',
      '.devdigest/skills/naming.md',
      '.devdigest/skills/naming-2.md',
      '.devdigest/memory.jsonl',
      '.devdigest/runner/index.js',
      '.github/workflows/devdigest-review.yml',
    ]);
    expect(build([]).files.map((f) => f.path)).toEqual([
      '.devdigest/agents/security-agent.yaml',
      '.devdigest/memory.jsonl',
      '.devdigest/runner/index.js',
      '.github/workflows/devdigest-review.yml',
    ]);
  });

  it('AC4 the runner shows only version and size, memory is empty', () => {
    const files = build([]).files;
    const run = files.find((f) => f.kind === 'runner')!;
    expect(run.text).toBeNull();
    expect(run.runnerVersion).toBe('1.0.0');
    expect(run.bytes.byteLength).toBe(3);
    expect(files.find((f) => f.kind === 'memory')!.bytes.byteLength).toBe(0);
  });

  it('AC5 only the workflow is editable', () => {
    const editable = build(['a']).files.filter((f) => f.editable);
    expect(editable.map((f) => f.kind)).toEqual(['workflow']);
  });

  it('AC6 manifest input carries the full field set', () => {
    expect(buildManifestInput(agent, 'openai/gpt-4.1', ['naming'])).toEqual({
      name: 'Security Agent',
      version: 3,
      provider: 'openrouter',
      model: 'openai/gpt-4.1',
      system_prompt: 'Review it.',
      skills: ['naming'],
      strategy: 'auto',
      ci_fail_on: 'critical',
    });
  });

  it('AC42 replaced paths are agent and skill files the export does not write', () => {
    const set = build(['a']);
    const existing = [
      '.devdigest/agents/security-agent.yaml',
      '.devdigest/agents/old-agent.yaml',
      '.devdigest/skills/a.md',
      '.devdigest/skills/old-skill.md',
      '.devdigest/memory.jsonl',
      'README.md',
    ];
    expect(replacedPaths(existing, set)).toEqual([
      '.devdigest/agents/old-agent.yaml',
      '.devdigest/skills/old-skill.md',
    ]);
  });
});

describe('model map (AC40, AC41)', () => {
  it('AC40 maps openai ids and keeps openrouter ids', () => {
    expect(toOpenRouterId('openai', 'gpt-4.1')).toBe('openai/gpt-4.1');
    expect(toOpenRouterId('openrouter', 'z-ai/glm-4.7-flash')).toBe('z-ai/glm-4.7-flash');
    expect(toOpenRouterId('anthropic', 'claude-3-5-sonnet-latest')).toBe('anthropic/claude-3.5-sonnet');
  });
  it('AC41 an unknown model has no OpenRouter id', () => {
    expect(toOpenRouterId('openai', 'gpt-99')).toBeNull();
    expect(toOpenRouterId('anthropic', 'claude-x')).toBeNull();
    expect(toOpenRouterId('ollama', 'llama')).toBeNull();
  });
});

const sha = 'b'.repeat(40);
const result: CiResult = {
  schema_version: 1,
  repository: 'Acme/App',
  pr_number: 7,
  commit_sha: sha,
  agent: 'Security Agent',
  agent_version: 3,
  model: 'm',
  runner_version: '1.0.0',
  verdict: 'APPROVE',
  blockers: 0,
  findings_count: 0,
  critical: 0,
  warning: 0,
  suggestion: 0,
  cost_usd: null,
  duration_ms: 10,
};
const run: WorkflowRun = {
  id: 1,
  attempt: 1,
  status: 'completed',
  conclusion: 'success',
  headSha: sha,
  repoFullName: 'acme/app',
  prNumbers: [7],
  htmlUrl: 'https://x',
  createdAt: '2026-01-01T00:00:00Z',
  runStartedAt: null,
  updatedAt: '2026-01-01T00:01:00Z',
};
const inst = { repo: 'acme/app', exportedAgentName: 'Security Agent' };

describe('result matching (AC29)', () => {
  it('accepts a matching result, case-insensitive on the repository', () => {
    expect(matchResult(result, run, inst)).toEqual({ ok: true });
  });
  it.each([
    ['repository_mismatch', { ...result, repository: 'other/app' }, run],
    ['pr_mismatch', { ...result, pr_number: 8 }, run],
    ['commit_mismatch', { ...result, commit_sha: 'c'.repeat(40) }, run],
    ['agent_mismatch', { ...result, agent: 'Other' }, run],
    ['repository_mismatch', result, { ...run, repoFullName: 'other/app' }],
  ])('rejects with %s', (reason, r, w) => {
    expect(matchResult(r, w, inst)).toEqual({ ok: false, reason });
  });
});

const installation = (over: Partial<Installation> = {}): Installation => ({
  id: 'i1',
  workspaceId: 'w',
  agentId: 'a1',
  repoId: 'r1',
  repo: 'acme/app',
  state: 'active',
  exportedVersion: 3,
  exportedFailOn: 'critical',
  exportedAgentName: 'Security Agent',
  choices: { triggers: ['opened'], post_as: 'github_review', install_method: 'pr', workflow_override: null },
  prNumber: null,
  prUrl: null,
  exportedAt: new Date(0),
  activatedAt: null,
  replacedByAgentId: null,
  ingestAfter: null,
  lastSyncedAt: null,
  lastSyncError: null,
  lastRejectionReason: null,
  lastRejectionAt: null,
  ...over,
});

describe('installation states (AC33, AC34, AC36, AC42)', () => {
  it('AC36 version or fail-on drift makes an active installation outdated', () => {
    const a = { version: 3, ciFailOn: 'critical' as const };
    expect(displayState(installation(), a)).toBe('active');
    expect(displayState(installation(), { ...a, version: 4 })).toBe('outdated');
    expect(displayState(installation(), { ...a, ciFailOn: 'any' })).toBe('outdated');
    expect(displayState(installation({ state: 'manual' }), { ...a, version: 4 })).toBe('manual');
  });

  it('AC33 counts active and outdated', () => {
    expect(activeCount(['active', 'outdated', 'pr_open', 'replaced'])).toBe(2);
  });

  it('AC34 merged activates, closed closes, open changes nothing', () => {
    const now = new Date(5);
    expect(onPrState('pr_open', 'merged', now)).toEqual({ state: 'active', activatedAt: now });
    expect(onPrState('pr_open', 'closed', now)).toEqual({ state: 'pr_closed', activatedAt: null });
    expect(onPrState('pr_open', 'open', now)).toBeNull();
    expect(onPrState('active', 'closed', now)).toBeNull();
  });

  it('AC42 finds the other agent and the installations an activation replaces', () => {
    const mine = installation({ id: 'i1', agentId: 'a1' });
    const theirs = installation({ id: 'i2', agentId: 'a2', repo: 'Acme/App', state: 'manual' });
    const closed = installation({ id: 'i3', agentId: 'a3', state: 'pr_closed' });
    const list = [mine, theirs, closed];
    expect(otherAgent(list, 'a1', 'acme/app')?.id).toBe('i2');
    expect(replacedBy(list, { agentId: 'a1', repo: 'acme/app' }).map((i) => i.id)).toEqual(['i2']);
  });

  it('classifies runs by result file and conclusion', () => {
    expect(classifyRun({ conclusion: 'success' }, 'ok')).toBe('parse');
    expect(classifyRun({ conclusion: 'failure' }, 'ok')).toBe('parse');
    expect(classifyRun({ conclusion: 'success' }, 'too_large')).toBe('too_large');
    expect(classifyRun({ conclusion: 'failure' }, 'missing')).toBe('failed');
    expect(classifyRun({ conclusion: 'cancelled' }, 'missing')).toBe('cancelled');
    expect(classifyRun({ conclusion: 'success' }, 'missing')).toBe('skip');
  });
});

describe('sync failure reasons (NFR12)', () => {
  it('reads stored reason codes; legacy free-text errors count as unreachable', () => {
    expect(parseSyncFailure(null)).toBeNull();
    expect(parseSyncFailure('permission')).toBe('permission');
    expect(parseSyncFailure('GitHub request failed')).toBe('unreachable');
  });
  it('picks the most actionable reason across repos', () => {
    expect(mostActionableFailure([null, 'unreachable', 'permission', 'rate_limited'])).toBe('permission');
    expect(mostActionableFailure(['unreachable', 'no_token'])).toBe('no_token');
    expect(mostActionableFailure([null, null])).toBeNull();
  });
});
