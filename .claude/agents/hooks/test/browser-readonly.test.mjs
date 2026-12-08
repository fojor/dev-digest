// Allow/deny table for browser-readonly.mjs (spec-creator looks at the local UI, never changes it).
// Run: node --test '.claude/agents/hooks/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkBrowserCall } from '../browser-readonly.mjs';

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'browser-readonly.mjs');
const B = 'mcp__Claude_Browser__';

const table = [
  // navigate allow
  [`${B}navigate`, { url: 'http://localhost:3000/repos/1/pulls/5' }, true],
  [`${B}navigate`, { url: 'localhost:3000' }, true],
  [`${B}navigate`, { url: 'http://127.0.0.1:3001/health' }, true],
  [`${B}navigate`, { url: 'http://[::1]:3000/' }, true],
  [`${B}navigate`, { url: 'back' }, true],
  [`${B}navigate`, { url: 'forward' }, true],
  ['mcp__remote-devices__Claude_Browser__navigate', { url: 'http://localhost:3000' }, true],
  // navigate deny
  [`${B}navigate`, { url: 'https://github.com/fojor/dev-digest' }, false],
  [`${B}navigate`, { url: 'http://localhost.evil.com:3000' }, false],
  [`${B}navigate`, { url: 'http://evil.com/?next=localhost' }, false],
  [`${B}navigate`, { url: 'http://user@evil.com' }, false],
  [`${B}navigate`, { url: 'file:///etc/passwd' }, false],
  [`${B}navigate`, { url: 'javascript:alert(1)' }, false],
  [`${B}navigate`, { url: '' }, false],
  [`${B}navigate`, {}, false],
  // computer allow
  ...['screenshot', 'zoom', 'scroll', 'scroll_to', 'hover', 'wait'].map((a) => [`${B}computer`, { action: a }, true]),
  // computer deny
  ...['left_click', 'right_click', 'double_click', 'triple_click', 'type', 'key', 'left_click_drag', '']
    .map((a) => [`${B}computer`, { action: a }, false]),
  [`${B}computer`, {}, false],
  // other tools reaching the hook
  [`${B}javascript_tool`, { text: '1' }, false],
  [`${B}form_input`, { ref: 'ref_1', value: 'x' }, false],
  ['', {}, false],
];

for (const [tool, input, allow] of table) {
  test(`${allow ? 'allow' : 'deny'}: ${tool.replace(/^.*__/, '')} ${JSON.stringify(input)}`, () => {
    const reason = checkBrowserCall(tool, input);
    if (allow) assert.equal(reason, null);
    else assert.equal(typeof reason, 'string');
  });
}

const run = (input) => execFileSync('node', [HOOK], { input }).toString();
test('stdin: a click is denied', () => {
  const out = run(JSON.stringify({ tool_name: `${B}computer`, tool_input: { action: 'left_click', coordinate: [1, 1] } }));
  const d = JSON.parse(out).hookSpecificOutput;
  assert.equal(d.permissionDecision, 'deny');
  assert.match(d.permissionDecisionReason, /^spec-creator may only look at the local UI/);
});
test('stdin: a localhost screenshot flow is allowed', () => {
  assert.equal(run(JSON.stringify({ tool_name: `${B}navigate`, tool_input: { url: 'http://localhost:3000' } })), '');
  assert.equal(run(JSON.stringify({ tool_name: `${B}computer`, tool_input: { action: 'screenshot' } })), '');
});
test('stdin: unparseable input is denied', () => {
  assert.equal(JSON.parse(run('not json')).hookSpecificOutput.permissionDecision, 'deny');
});
