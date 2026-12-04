// Allow/deny table for write-scope.mjs (test-writer → tests, doc-writer → docs, spec-creator → specs).
// Run: node --test '.claude/agents/hooks/test/*.test.mjs'
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkWritePath } from '../write-scope.mjs';

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-scope.mjs');

// A throwaway project and scratch dir, realpath'd (macOS /var → /private/var).
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'write-scope-')));
const projectDir = path.join(base, 'repo');
const scratch = path.join(base, 'scratchpad');
for (const d of ['client/src/app/skills/_components/SkillCard', 'server/test/helpers', 'server/src/modules/repo-intel',
  'reviewer-core/test', 'mcp/test/tools', 'mcp/src', 'docs/features/run-cost', 'docs/features/new-feat', 'docs/features/mine', 'docs/adr', 'docs/agent-prompts', scratch]) {
  fs.mkdirSync(path.isAbsolute(d) ? d : path.join(projectDir, d), { recursive: true });
}
after(() => fs.rmSync(base, { recursive: true, force: true }));
// A legacy spec (no Spec ID line) and a spec-creator spec.
fs.writeFileSync(path.join(projectDir, 'docs/features/run-cost/spec.md'), '# Run cost — spec & implementation plan\n\nStatus: implemented\n');
fs.writeFileSync(path.join(projectDir, 'docs/features/mine/spec.md'), '# Spec: Mine\n\nSpec ID: mine\nStatus: draft\n');
const opts = { projectDir, tempRoots: [base] };

const table = [
  // tests allow
  ['tests', 'client/src/app/skills/_components/SkillCard/SkillCard.test.tsx', true],
  ['tests', 'client/src/components/BlockList/BlockList.test.tsx', true],
  ['tests', 'server/test/foo.it.test.ts', true],
  ['tests', 'server/test/helpers/runs.ts', true],
  ['tests', 'reviewer-core/test/x.test.ts', true],
  ['tests', 'mcp/test/x.test.ts', true],
  ['tests', 'mcp/test/tools/get-findings.test.ts', true],
  ['tests', path.join(scratch, 'tsconfig.rc-tests.json'), true],
  // tests deny
  ['tests', 'server/src/adapters/mocks.ts', false],
  ['tests', 'mcp/src/wait.ts', false],
  ['tests', 'mcp/INSIGHTS.md', false],
  ['tests', 'client/src/lib/api.ts', false],
  ['tests', 'client/src/vendor/ui/x.test.tsx', false],
  ['tests', 'server/test/../src/app.ts', false],
  ['tests', 'server/package.json', false],
  ['tests', 'server/pnpm-lock.yaml', false],
  ['tests', 'server/INSIGHTS.md', false],
  ['tests', '/etc/hosts', false],
  ['tests', path.join(scratch, 'x.ts'), false],
  ['tests', '', false],
  ['foo', 'server/test/foo.test.ts', false],
  // docs allow
  ['docs', 'docs/features/run-cost/spec.md', true],
  ['docs', 'docs/adr/0005-x.md', true],
  ['docs', 'server/README.md', true],
  ['docs', 'server/src/modules/repo-intel/README.md', true],
  ['docs', 'TESTING.md', true],
  ['docs', 'mcp/README.md', true],
  ['docs', 'docs/agent-prompts/README.md', true],
  ['docs', 'docs/ONBOARDING.md', true],
  // docs deny
  ['docs', 'CLAUDE.md', false],
  ['docs', 'server/CLAUDE.md', false],
  ['docs', 'INSIGHTS.md', false],
  ['docs', 'docs/improvement-plan.md', false],
  ['docs', 'docs/research/x.md', false],
  ['docs', 'docs/demos/lab-02.md', false],
  ['docs', 'docs/agent-prompts/security-reviewer.md', false],
  ['docs', '.claude/agents/README.md', false],
  ['docs', 'server/src/app.ts', false],
  ['docs', 'docs/features/x/tasks.json', false],
  ['docs', 'client/src/vendor/ui/README.md', false],
  ['docs', path.join(scratch, 'x.json'), false],
  // specs allow
  ['specs', 'docs/features/new-feat/spec.md', true],
  ['specs', 'docs/features/mine/spec.md', true],
  ['specs', 'docs/features/brand-new/spec.md', true],
  // specs deny
  ['specs', 'docs/features/run-cost/spec.md', false],
  ['specs', 'docs/features/new-feat/plan.md', false],
  ['specs', 'docs/features/new-feat/design/notes.md', false],
  ['specs', 'docs/features/New Feat/spec.md', false],
  ['specs', 'docs/features/new_feat/spec.md', false],
  ['specs', 'docs/features/spec.md', false],
  ['specs', 'docs/features/a/b/spec.md', false],
  ['specs', 'docs/features/new-feat/../../ONBOARDING.md', false],
  ['specs', 'docs/adr/0005-x.md', false],
  ['specs', 'server/src/app.ts', false],
  ['specs', '.claude/agents/spec-creator.md', false],
  ['specs', path.join(scratch, 'spec.md'), false],
  // plans (implementation-planner)
  ['plans', 'docs/features/project-context/plan.md', true],
  ['plans', 'docs/features/new-feat/plan.md', true],
  ['plans', 'docs/features/new-feat/spec.md', false],
  ['plans', 'docs/features/new-feat/run.md', false],
  ['plans', 'docs/features/New_Feat/plan.md', false],
  ['plans', 'docs/features/a/b/plan.md', false],
  ['plans', 'docs/features/x/../../ONBOARDING.md', false],
  ['plans', 'server/src/app.ts', false],
  ['plans', '.claude/agents/implementation-planner.md', false],
  ['plans', path.join(scratch, 'plan.md'), false],
];

for (const [profile, file, allow] of table) {
  test(`${profile}: ${allow ? 'allow' : 'deny'}: ${file || '<empty>'}`, () => {
    const reason = checkWritePath(file, profile, opts);
    if (allow) assert.equal(reason, null);
    else assert.equal(typeof reason, 'string');
  });
}

test('specs: a Write needs the Spec ID line in its content', () => {
  const file = 'docs/features/new-feat/spec.md';
  assert.equal(checkWritePath(file, 'specs', { ...opts, content: '# Spec: X\n\nSpec ID: new-feat\nStatus: draft\n' }), null);
  assert.match(checkWritePath(file, 'specs', { ...opts, content: '# Spec: X\n\nStatus: draft\n' }), /no "Spec ID/);
});
test('specs: an edit may not delete the Spec ID line', () => {
  const file = 'docs/features/mine/spec.md';
  assert.equal(checkWritePath(file, 'specs', { ...opts, edits: [{ old_string: 'Status: draft', new_string: 'Status: approved' }] }), null);
  assert.equal(checkWritePath(file, 'specs', { ...opts, edits: [{ old_string: 'Spec ID: mine\n', new_string: 'Spec ID: mine\n' }] }), null);
  assert.match(checkWritePath(file, 'specs', { ...opts, edits: [{ old_string: 'Spec ID: mine\n', new_string: '' }] }), /removes/);
});
test('specs: the legacy guard does not apply to other profiles', () => {
  assert.equal(checkWritePath('docs/features/run-cost/spec.md', 'docs', opts), null);
});

test('absolute repo paths are accepted like relative ones', () => {
  assert.equal(checkWritePath(path.join(projectDir, 'server/test/a.test.ts'), 'tests', opts), null);
});

if (process.platform === 'darwin') {
  test('the same temp file spelled /tmp/… and /private/tmp/… is treated alike', () => {
    const dir = fs.mkdtempSync('/tmp/claude-ws-');
    try {
      const real = fs.realpathSync(dir);
      const o = { projectDir, tempRoots: [real] };
      assert.equal(checkWritePath(path.join(dir, 't.json'), 'tests', o), null);
      assert.equal(checkWritePath(path.join(real, 't.json'), 'tests', o), null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('stdin: a production file is denied for tests', () => {
  const out = execFileSync('node', [HOOK, 'tests'], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: 'server/src/app.ts' } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  }).toString();
  const decision = JSON.parse(out).hookSpecificOutput;
  assert.equal(decision.permissionDecision, 'deny');
  assert.match(decision.permissionDecisionReason, /^test-writer may only write test files/);
});
test('stdin: a doc path is allowed for docs', () => {
  const out = execFileSync('node', [HOOK, 'docs'], {
    input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: 'TESTING.md' } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  }).toString();
  assert.equal(out, '');
});
test('stdin: missing file_path is denied', () => {
  const out = execFileSync('node', [HOOK, 'docs'], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: {} }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  }).toString();
  assert.equal(JSON.parse(out).hookSpecificOutput.permissionDecision, 'deny');
});
test('stdin: spec-creator cannot overwrite a legacy spec', () => {
  const out = execFileSync('node', [HOOK, 'specs'], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: 'docs/features/run-cost/spec.md', content: 'Spec ID: run-cost\n' } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  }).toString();
  const decision = JSON.parse(out).hookSpecificOutput;
  assert.equal(decision.permissionDecision, 'deny');
  assert.match(decision.permissionDecisionReason, /^spec-creator may only write feature specs.*legacy spec/);
});
test('stdin: spec-creator may write a new spec with a Spec ID line', () => {
  const out = execFileSync('node', [HOOK, 'specs'], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: 'docs/features/brand-new/spec.md', content: '# Spec: B\n\nSpec ID: brand-new\n' } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  }).toString();
  assert.equal(out, '');
});
test('stdin: spec-creator Edit that drops the Spec ID line is denied', () => {
  const out = execFileSync('node', [HOOK, 'specs'], {
    input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: 'docs/features/mine/spec.md', old_string: 'Spec ID: mine', new_string: 'Spec: mine' } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  }).toString();
  assert.equal(JSON.parse(out).hookSpecificOutput.permissionDecision, 'deny');
});
