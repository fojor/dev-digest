// Shared helpers for the workflow-retro scripts. No dependencies; every git/gh call is best-effort
// (returns null on failure) because a retro must still be written when a tool is missing.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

export const ROOT = process.cwd();

export function run(cmd, args, { input, cwd = ROOT, env } = {}) {
  try {
    return execFileSync(cmd, args, { cwd, input, env: env ? { ...process.env, ...env } : process.env,
      encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();
  } catch { return null; }
}
export const git = (...args) => run('git', args);

export const fmtN = (n) => (!Number.isFinite(n) ? '—' : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
export const pct = (x, total) => (total ? `${Math.round((100 * x) / total)}%` : '—');
export const oneLine = (s, n = 160) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const iso = (t) => new Date(t).toISOString();

/** Minimal frontmatter reader: scalar `key: value` lines and `key:` followed by `  - item` lists. */
export function frontmatter(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return { text, fm: {} };
  const fm = {};
  let listKey = null;
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (kv) { listKey = kv[2] === '' ? kv[1] : null; fm[kv[1]] = kv[2] === '' ? [] : kv[2].replace(/^['"]|['"]$/g, ''); continue; }
    const item = line.match(/^\s+-\s+(.+)$/);
    if (item && listKey && Array.isArray(fm[listKey])) fm[listKey].push(item[1].trim());
  }
  // the Bash PreToolUse hook command, if any
  const hook = m[1].match(/matcher:\s*["']?Bash["']?[\s\S]*?command:\s*'([^']+)'/);
  fm.bashHook = hook ? hook[1] : null;
  return { text, fm, raw: m[1] };
}

export const agentFile = (type) => path.join(ROOT, '.claude', 'agents', `${type}.md`);

/** Path of a skill's SKILL.md (project first, then user skills), or null. */
export function skillFile(name) {
  const base = name.includes(':') ? name.split(':').pop() : name;
  for (const dir of [path.join(ROOT, '.claude', 'skills', base), path.join(process.env.HOME ?? '', '.claude', 'skills', base)]) {
    const f = path.join(dir, 'SKILL.md');
    if (fs.existsSync(f)) return f;
  }
  return null;
}

/** Glob (`**`, `*`, `?`, `{a,b}`) → RegExp over repo-relative forward-slash paths, as skill-map.json uses them. */
export function globRe(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') { re += glob[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += glob[i + 2] === '/' ? 2 : 1; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') { const end = glob.indexOf('}', i); re += `(?:${glob.slice(i + 1, end).split(',').map(escapeRe).join('|')})`; i = end; }
    else re += escapeRe(c);
  }
  return new RegExp(`^${re}$`);
}
const escapeRe = (s) => s.replace(/[.+^$()|[\]\\]/g, '\\$&');

/** skill name → { match(path) } built from pr-self-review/skill-map.json; null when the skill is not mapped. */
export function skillMatchers() {
  let map;
  try { map = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude/skills/pr-self-review/skill-map.json'), 'utf8')); } catch { return {}; }
  const out = {};
  for (const [name, s] of Object.entries(map.skills ?? {})) {
    const inc = [...(s.paths ?? []), ...(s.triggers?.scope ?? [])].map(globRe);
    const exc = (s.exclude ?? []).map(globRe);
    out[name] = (p) => inc.some((r) => r.test(p)) && !exc.some((r) => r.test(p));
  }
  return out;
}

/** Last commit touching `file` at or before time t (ms) and how many commits touched it after t. */
export function revAt(file, t) {
  const relFile = path.relative(ROOT, file);
  const before = git('log', '-1', `--before=${iso(t)}`, '--format=%h', '--', relFile);
  const after = git('log', `--since=${iso(t)}`, '--format=%h', '--', relFile);
  return { rev: before || null, changedSince: after ? after.split('\n').filter(Boolean).length : 0 };
}

/** Replays a Bash command through an agent's PreToolUse hook command line; returns the deny reason or null (allowed). */
export function replayHook(hookCmd, command) {
  const line = hookCmd.replace(/"?\$\{CLAUDE_PROJECT_DIR\}"?/g, ROOT);
  const parts = line.match(/'[^']*'|"[^"]*"|\S+/g).map((w) => w.replace(/^['"]|['"]$/g, ''));
  const res = spawnSync(parts[0], parts.slice(1), { cwd: ROOT, encoding: 'utf8',
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT } });
  const out = `${res.stdout ?? ''}`.trim();
  if (res.status === 2) return (res.stderr || 'denied (exit 2)').trim();
  if (!out) return null;
  try {
    const j = JSON.parse(out);
    const d = j.hookSpecificOutput ?? j;
    if (d.permissionDecision === 'deny' || j.decision === 'block') return d.permissionDecisionReason ?? j.reason ?? 'denied';
  } catch { /* plain text = no decision */ }
  return null;
}

/** Unified diff for a proposed whole-file change, with a/ b/ repo paths, ready for `git apply`. */
export function makePatch(file, newText, tmpDir) {
  const relFile = path.relative(ROOT, file);
  const tmp = path.join(tmpDir, `.${path.basename(file)}.${process.pid}.new`);
  fs.writeFileSync(tmp, newText);
  const res = spawnSync('git', ['diff', '--no-index', '--no-color', '--', relFile, tmp], { cwd: ROOT, encoding: 'utf8' });
  fs.rmSync(tmp, { force: true });
  if (!res.stdout) return null;
  return res.stdout
    .replace(/^diff --git .*$/m, `diff --git a/${relFile} b/${relFile}`)
    .replace(/^--- .*$/m, `--- a/${relFile}`)
    .replace(/^\+\+\+ .*$/m, `+++ b/${relFile}`)
    .replace(/^index [0-9a-f]+\.\.[0-9a-f]+.*$/m, (l) => l); // index line kept as is
}

/** Markdown table rows → array of objects keyed by the header cells (for files this skill writes). */
export function parseTable(lines) {
  const rows = lines.filter((l) => l.startsWith('|'));
  if (rows.length < 2) return [];
  const cells = (l) => l.slice(1, -1).split(' | ').map((c) => c.trim());
  const head = cells(rows[0]);
  return rows.slice(2).map((l) => Object.fromEntries(cells(l).map((c, i) => [head[i], c])));
}

// ---------- trend history: docs/features/retros.md ----------
export const TREND_FILE = path.join(ROOT, 'docs', 'features', 'retros.md');
export const RUN_COLS = ['Run', 'Date', 'Feature', 'Branch', 'Prompts', 'Agents', 'Turns', 'Input processed', 'Tokens/AC', 'Agent tok/line',
  'Fix agents', 'Fix share', 'After-run share', 'First pass', 'Verdict', 'Escapes', 'Hook denials', 'Wall', 'Applied proposals'];
export const ROLE_COLS = ['Run', 'Role', 'Model', 'Prompt rev', 'Agents', 'Turns', 'Input processed', 'Easy', 'Hard', 'Hard (size)', 'Turn limits'];

/** Reads the two tables of retros.md → { runs: [...], roles: [...] } (empty when the file does not exist yet). */
export function readTrend(file = TREND_FILE) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return { runs: [], roles: [] }; }
  const section = (name) => {
    const i = text.indexOf(`## ${name}`);
    if (i < 0) return [];
    const rest = text.slice(i).split('\n').slice(1);
    const end = rest.findIndex((l) => l.startsWith('## '));
    return parseTable(end < 0 ? rest : rest.slice(0, end));
  };
  return { runs: section('Runs'), roles: section('Roles by run') };
}

/** "9.42M" / "115.6K" / "512" → number */
export const parseN = (s) => { const m = String(s ?? '').match(/^([\d.]+)\s*([KM]?)/); return m ? Number(m[1]) * (m[2] === 'M' ? 1e6 : m[2] === 'K' ? 1e3 : 1) : NaN; };

// ---------- proposal ops (shared by proposals.mjs, apply.mjs and proposals the model adds by hand) ----------
// { file, type: 'replace', old, new }            — `old` must occur exactly once
// { file, type: 'insertAfterLine', anchor, text } — after the bullet/paragraph whose line contains `anchor` (body, not frontmatter)
// { file, type: 'appendSection', heading, text } — a bullet at the end of `## heading` (created at the end of the file if missing)
// { file, type: 'removeLine', line }             — the exact line, once
/** Applies one op to `text`; returns the new text or throws with a reason. */
export function applyOp(text, op) {
  if (op.type === 'replace') {
    const n = text.split(op.old).length - 1;
    if (n !== 1) throw new Error(`replace: 'old' occurs ${n} times`);
    return text.replace(op.old, () => op.new);
  }
  if (op.type === 'removeLine') {
    const lines = text.split('\n');
    const i = lines.indexOf(op.line);
    if (i < 0) throw new Error(`removeLine: line not found: ${op.line}`);
    lines.splice(i, 1);
    return lines.join('\n');
  }
  if (op.type === 'insertAfterLine') {
    const lines = text.split('\n');
    const fmEnd = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
    let i = lines.findIndex((l, k) => k > fmEnd && l.includes(op.anchor));
    if (i < 0) throw new Error(`insertAfterLine: anchor not found: ${op.anchor}`);
    // end of the bullet (every following line indented deeper, sub-bullets included) or of the paragraph (up to a blank line / list / heading)
    const bullet = /^(\s*)[-*]\s/.exec(lines[i]);
    const indentOf = (l) => l.match(/^\s*/)[0].length;
    while (i + 1 < lines.length && lines[i + 1].trim()
      && (bullet ? indentOf(lines[i + 1]) > bullet[1].length : !/^\s*([-*]\s|#|\|)/.test(lines[i + 1]))) i++;
    const indent = bullet ? bullet[1] : '';
    lines.splice(i + 1, 0, ...op.text.split('\n').map((l) => (l ? indent + l : l)));
    return lines.join('\n');
  }
  if (op.type === 'appendSection') {
    const lines = text.replace(/\n+$/, '').split('\n');
    const h = lines.findIndex((l) => l.trim() === `## ${op.heading}`);
    if (h < 0) return `${lines.join('\n')}\n\n## ${op.heading}\n\n${op.text}\n`;
    let end = lines.findIndex((l, k) => k > h && /^#{1,2} /.test(l));
    if (end < 0) end = lines.length;
    while (end > h + 1 && !lines[end - 1].trim()) end--;
    lines.splice(end, 0, op.text);
    return `${lines.join('\n')}\n`;
  }
  throw new Error(`unknown op type ${op.type}`);
}

/** A Roles-by-run row → its agents as a fit sequence: E easy, H hard by quality, S hard by size, n normal. */
export const fitSeq = (r) => {
  const n = (c) => Number(r[c]) || 0;
  return [...Array(n('Easy')).fill('E'), ...Array(n('Hard')).fill('H'), ...Array(n('Hard (size)')).fill('S'),
    ...Array(Math.max(0, n('Agents') - n('Easy') - n('Hard') - n('Hard (size)'))).fill('n')];
};
