#!/usr/bin/env node
// workflow-retro collector: reads Claude Code session transcripts (main session + subagents/*.jsonl)
// and writes a compact digest of a multi-agent run: tokens, order, timeline, tools, errors,
// duplicated reads/commands, briefs and reports. Read-only on the transcripts; no dependencies.
//
// Usage:
//   node collect.mjs [<session-id | path/to/session.jsonl> ...] [--slug <slug>] [--out <dir>]
//                    [--project-dir <dir>] [--keep-retro]
//   no session and no --slug → the most recently modified session of this project (the current one)
//   --slug <slug>   → every session whose main transcript mentions docs/features/<slug>/
//   --keep-retro    → don't cut the main session at the /workflow-retro invocation
//   --since/--until → ISO time window (local time ok, e.g. 2026-12-01T19:00); agents outside it are dropped
//
// Output: <out>/digest.md, <out>/data.json, <out>/briefs/*.md, <out>/reports/*.md; prints the paths.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ---------- args ----------
const argv = process.argv.slice(2);
const opts = { sessions: [], slug: null, out: null, projectDir: null, keepRetro: false, since: -Infinity, until: Infinity };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--slug') opts.slug = argv[++i];
  else if (a === '--out') opts.out = argv[++i];
  else if (a === '--project-dir') opts.projectDir = argv[++i];
  else if (a === '--keep-retro') opts.keepRetro = true;
  else if (a === '--since') opts.since = Date.parse(argv[++i]);
  else if (a === '--until') opts.until = Date.parse(argv[++i]);
  else if (a === '-h' || a === '--help') { usage(); process.exit(0); }
  else if (a.startsWith('--')) { console.error(`unknown option ${a}`); usage(); process.exit(2); }
  else opts.sessions.push(a);
}
function usage() {
  console.log('node collect.mjs [<session-id|path.jsonl> ...] [--slug <slug>] [--since ISO] [--until ISO] [--out <dir>] [--project-dir <dir>] [--keep-retro]');
}

const projectDir = opts.projectDir
  ?? path.join(os.homedir(), '.claude', 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
if (!fs.existsSync(projectDir)) fail(`no transcript folder ${projectDir} (run from the repo root or pass --project-dir)`);

// ---------- session selection ----------
const allMain = fs.readdirSync(projectDir)
  .filter((f) => f.endsWith('.jsonl'))
  .map((f) => ({ id: f.slice(0, -6), file: path.join(projectDir, f), mtime: fs.statSync(path.join(projectDir, f)).mtimeMs }))
  .sort((a, b) => a.mtime - b.mtime);

let selected;
if (opts.sessions.length) {
  selected = opts.sessions.map((s) => {
    if (s.endsWith('.jsonl') && fs.existsSync(s)) return { id: path.basename(s, '.jsonl'), file: path.resolve(s) };
    const hit = allMain.find((m) => m.id === s || m.id.startsWith(s));
    if (!hit) fail(`session ${s} not found in ${projectDir}`);
    return hit;
  });
} else if (opts.slug) {
  const needle = `docs/features/${opts.slug}/`;
  selected = allMain.filter((m) => fs.readFileSync(m.file, 'utf8').includes(needle));
  if (!selected.length) fail(`no session mentions ${needle}`);
} else {
  selected = [allMain.at(-1)];
}

// ---------- helpers ----------
function fail(msg) { console.error(`workflow-retro: ${msg}`); process.exit(1); }
function readJsonl(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* partial line of a live session */ }
  }
  return out;
}
const blocks = (r) => (Array.isArray(r?.message?.content) ? r.message.content : []);
function textOf(r) {
  const c = r?.message?.content;
  if (typeof c === 'string') return c;
  return blocks(r).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}
function resultText(b) {
  if (typeof b.content === 'string') return b.content;
  if (Array.isArray(b.content)) return b.content.filter((x) => x.type === 'text').map((x) => x.text).join('\n');
  return '';
}
const ts = (r) => (r?.timestamp ? Date.parse(r.timestamp) : NaN);
const fmtN = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));
const fmtDur = (ms) => {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const s = Math.round(ms / 1000); const m = Math.floor(s / 60); const h = Math.floor(m / 60);
  return h ? `${h}h${String(m % 60).padStart(2, '0')}m` : m ? `${m}m${String(s % 60).padStart(2, '0')}s` : `${s}s`;
};
const hhmm = (t) => new Date(t).toTimeString().slice(0, 8);
const oneLine = (s, n = 160) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const rel = (p) => (p && p.startsWith(process.cwd() + '/') ? p.slice(process.cwd().length + 1) : p);
const normCmd = (c) => oneLine(c, 400).replace(/\s*2>&1\s*\|\s*tail -n?\s*\d+\s*$/, '');
// file paths a read-only shell command prints (cat/sed -n/head/tail/nl/wc/less) — agents often read this way
function bashReads(cmd) {
  const out = [];
  for (const part of cmd.split(/&&|\|\||;|\n/)) {
    const m = part.trim().match(/^(cat|sed\s+-n\s+(?:'[^']*'|"[^"]*"|\S+)|head|tail|nl|less|wc)\s+(.*)$/);
    if (!m) continue;
    for (const tok of m[2].split(/\s+/)) {
      if (/^[|>]/.test(tok)) break;
      if (tok.startsWith('-') || /^\d+$/.test(tok)) continue;
      if (/^[\w@.\/\[\]-]+\.[a-z]{1,5}$/i.test(tok)) out.push(rel(tok.replace(/^\.\//, '')));
    }
  }
  return out;
}
function errorKind(s) {
  if (/PreToolUse|hook error|not in the read-only allowlist|is read-only/i.test(s)) return 'hook-denied';
  if (/denied by the Claude Code auto mode|Permission for this action was denied|user doesn't want|rejected/i.test(s)) return 'permission';
  if (/String to replace not found|old_string|File has not been read yet|modified since read/i.test(s)) return 'edit-mismatch';
  if (/no such file|ENOENT|does not exist/i.test(s)) return 'missing-path';
  if (/Exit code \d+/.test(s)) return 'command-failed';
  return 'other';
}
const isRetroCall = (r) => r.type === 'user' && /<command-name>\/?workflow-retro<\/command-name>/.test(textOf(r));

// ---------- transcript analysis (shared by main session and agents) ----------
function analyse(records, { cutoff = Infinity, since = -Infinity } = {}) {
  const t = {
    requests: new Map(), toolUses: new Map(), toolCounts: {}, errors: [], reads: [], writes: [], bash: [],
    skills: [], agentCalls: [], start: NaN, end: NaN, models: {},
  };
  for (const r of records) {
    const time = ts(r);
    if (time >= cutoff) break;
    if (time < since) continue;
    if (Number.isFinite(time)) {
      if (!(t.start <= time)) t.start = Number.isFinite(t.start) ? Math.min(t.start, time) : time;
      t.end = Number.isFinite(t.end) ? Math.max(t.end, time) : time;
    }
    if (r.type === 'assistant' && r.message?.usage) {
      const key = r.requestId ?? r.message.id ?? r.uuid;
      t.requests.set(key, { usage: r.message.usage, model: r.message.model, time });
    }
    for (const b of blocks(r)) {
      if (r.type === 'assistant' && b.type === 'tool_use') {
        t.toolUses.set(b.id, { name: b.name, input: b.input ?? {}, time });
        t.toolCounts[b.name] = (t.toolCounts[b.name] ?? 0) + 1;
        const inp = b.input ?? {};
        if (b.name === 'Read' && inp.file_path) t.reads.push({ file: rel(inp.file_path), offset: inp.offset ?? 0 });
        if ((b.name === 'Edit' || b.name === 'Write' || b.name === 'NotebookEdit') && inp.file_path) t.writes.push(rel(inp.file_path));
        if (b.name === 'Bash' && inp.command) {
          t.bash.push(normCmd(inp.command));
          for (const f of bashReads(inp.command)) t.reads.push({ file: f, offset: 0, via: 'bash' });
        }
        if (b.name === 'Skill' && inp.skill) t.skills.push(inp.skill);
        if (b.name === 'Agent' || b.name === 'Task') {
          t.agentCalls.push({ id: b.id, type: inp.subagent_type ?? 'general-purpose', description: inp.description,
            model: inp.model, briefChars: (inp.prompt ?? '').length, time });
        }
      }
      if (r.type === 'user' && b.type === 'tool_result' && b.is_error) {
        const use = t.toolUses.get(b.tool_use_id);
        const inp = use?.input ?? {};
        t.errors.push({ kind: errorKind(resultText(b)), tool: use?.name ?? '?', target: oneLine(inp.command ?? inp.file_path ?? inp.pattern ?? inp.skill ?? '', 100),
          error: oneLine(resultText(b), 220), time });
      }
    }
  }
  let input = 0, cacheCreate = 0, cacheRead = 0, output = 0, peak = 0, first = 0;
  const ordered = [...t.requests.values()].sort((a, b) => a.time - b.time);
  for (const [i, q] of ordered.entries()) {
    const u = q.usage;
    input += u.input_tokens ?? 0; cacheCreate += u.cache_creation_input_tokens ?? 0;
    cacheRead += u.cache_read_input_tokens ?? 0; output += u.output_tokens ?? 0;
    const ctx = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    if (i === 0) first = ctx;
    peak = Math.max(peak, ctx);
    if (q.model) t.models[q.model] = (t.models[q.model] ?? 0) + 1;
  }
  t.tokens = { input, cacheCreate, cacheRead, output, processed: input + cacheCreate + cacheRead, firstContext: first, peakContext: peak,
    cacheHit: input + cacheCreate + cacheRead ? cacheRead / (input + cacheCreate + cacheRead) : 0 };
  t.turns = t.requests.size;
  return t;
}

function parseNotifications(records, cutoff) {
  const out = [];
  for (const r of records) {
    if (r.type !== 'user' || ts(r) >= cutoff) continue;
    const s = textOf(r);
    for (const m of s.matchAll(/<task-notification>([\s\S]*?)<\/task-notification>/g)) {
      const tag = (n) => (m[1].match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`)) ?? [])[1]?.trim();
      out.push({ taskId: tag('task-id'), toolUseId: tag('tool-use-id'), status: tag('status'), summary: tag('summary'), time: ts(r) });
    }
  }
  return out;
}

function userInterventions(records, cutoff) {
  const out = [];
  for (const r of records) {
    if (r.type !== 'user' || r.isMeta || r.isSidechain || ts(r) >= cutoff) continue;
    if (blocks(r).some((b) => b.type === 'tool_result')) continue;
    const s = textOf(r).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
    if (!s || s.includes('<task-notification>') || /^<(local-command|bash-input|bash-stdout|artifact-content-authored)/.test(s) || s.startsWith('Caveat:')) continue;
    if (/^This session is being continued from a previous conversation/.test(s)) continue;
    out.push({ time: ts(r), text: oneLine(s.replace(/<\/?command-[a-z]+>/g, ' '), 200) });
  }
  return out;
}

// ---------- collect ----------
const sessions = [];
const agents = [];
for (const s of selected) {
  const records = readJsonl(s.file).filter((r) => !r.isSidechain);
  const retro = opts.keepRetro ? null : records.find(isRetroCall);
  const cutoff = Math.min(retro ? ts(retro) : Infinity, opts.until);
  const main = analyse(records, { cutoff, since: opts.since });
  const title = (() => { try { return JSON.parse(fs.readFileSync(path.join(projectDir, s.id, 'custom-title.json'), 'utf8')).customTitle; } catch { return ''; } })();
  const notifications = parseNotifications(records, cutoff);
  sessions.push({ id: s.id, title, main, records, notifications, interventions: userInterventions(records, cutoff).filter((i) => i.time >= opts.since), cutoff });

  const subDir = path.join(projectDir, s.id, 'subagents');
  if (!fs.existsSync(subDir)) continue;
  for (const f of fs.readdirSync(subDir).filter((x) => /^agent-.*\.jsonl$/.test(x))) {
    const agentId = f.slice(6, -6);
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(subDir, `agent-${agentId}.meta.json`), 'utf8')); } catch { /* old run */ }
    const recs = readJsonl(path.join(subDir, f));
    const a = analyse(recs);
    if (!(a.start < cutoff) || a.start < opts.since) continue; // spawned by the retro itself, or outside the window
    const firstUser = recs.find((r) => r.type === 'user');
    const brief = textOf(firstUser);
    let report = '';
    for (const r of recs) for (const b of blocks(r)) if (b.type === 'tool_use' && b.name === 'SubagentHandback') report = b.input?.message ?? report;
    if (!report) { const last = [...recs].reverse().find((r) => r.type === 'assistant' && textOf(r).trim()); report = textOf(last); }
    const notes = notifications.filter((n) => n.taskId === agentId || (meta.toolUseId && n.toolUseId === meta.toolUseId));
    const turnLimit = notes.some((n) => /turn limit|max(imum)? turns/i.test(n.summary ?? '')) || /stopped at its \d+-turn limit/.test(report.slice(0, 300));
    agents.push({ session: s.id, agentId, type: meta.agentType ?? '?', description: meta.description ?? '', toolUseId: meta.toolUseId,
      depth: meta.spawnDepth ?? 1, background: meta.requestShape === 'background', finished: meta.finished,
      model: meta.model ?? Object.keys(a.models)[0] ?? '?', ...a, brief, report, notes, turnLimit });
  }
}
if (!sessions.length) fail('nothing selected');

agents.sort((x, y) => x.start - y.start);
// the orchestrator's share while agents ran: from the first launch to the last agent's end (per session)
for (const s of sessions) {
  const mine = agents.filter((a) => a.session === s.id);
  s.window = mine.length ? analyse(s.records, { since: Math.min(...mine.map((a) => a.start)) - 60_000, cutoff: Math.min(s.cutoff, Math.max(...mine.map((a) => a.end)) + 1) }) : null;
  delete s.records;
}
agents.forEach((a, i) => { a.n = i + 1; a.label = `#${a.n} ${a.type}`; });
// parent: the transcript whose Agent tool_use id is this agent's toolUseId
for (const a of agents) {
  const parent = agents.find((p) => p.agentCalls.some((c) => c.id === a.toolUseId));
  a.parent = parent ? parent.label : 'main';
  // agents started again with the same description = retries / fix rounds
  a.attempt = agents.filter((o) => o.type === a.type && o.description === a.description && o.start <= a.start).length;
}
// concurrency: agents whose [start,end] overlap
for (const a of agents) a.parallelWith = agents.filter((o) => o !== a && o.start < a.end && a.start < o.end).map((o) => `#${o.n}`);

// ---------- duplication ----------
const transcripts = [
  ...sessions.map((s) => ({ label: sessions.length > 1 ? `main ${s.id.slice(0, 8)}` : 'main', t: s.main })),
  ...agents.map((a) => ({ label: a.label, t: a })),
];
const readers = new Map();
for (const { label, t } of transcripts) for (const r of t.reads) {
  if (!readers.has(r.file)) readers.set(r.file, new Map());
  const m = readers.get(r.file); m.set(label, (m.get(label) ?? 0) + 1);
}
const crossReads = [...readers.entries()].filter(([, m]) => m.size >= 2)
  .map(([file, m]) => ({ file, by: [...m.entries()].map(([l, c]) => (c > 1 ? `${l}×${c}` : l)), readers: m.size, total: [...m.values()].reduce((x, y) => x + y, 0) }))
  .sort((x, y) => y.readers - x.readers || y.total - x.total);
const reReads = [];
for (const { label, t } of transcripts) {
  const c = {};
  for (const r of t.reads) c[r.file] = (c[r.file] ?? 0) + 1;
  for (const [file, n] of Object.entries(c)) if (n >= 3) reReads.push({ who: label, file, n });
}
reReads.sort((x, y) => y.n - x.n);
const cmdBy = new Map();
for (const { label, t } of transcripts) for (const c of t.bash) {
  if (!cmdBy.has(c)) cmdBy.set(c, new Map());
  const m = cmdBy.get(c); m.set(label, (m.get(label) ?? 0) + 1);
}
const repeatedCmds = [...cmdBy.entries()]
  .map(([cmd, m]) => ({ cmd, by: [...m.entries()].map(([l, c]) => (c > 1 ? `${l}×${c}` : l)), total: [...m.values()].reduce((x, y) => x + y, 0) }))
  .filter((x) => x.total >= 2).sort((x, y) => y.total - x.total);

// ---------- totals ----------
const sum = (arr, f) => arr.reduce((acc, x) => acc + f(x), 0);
const all = [...sessions.map((s) => s.main), ...agents];
const totals = {
  agents: agents.length, sessions: sessions.length,
  processed: sum(all, (t) => t.tokens.processed), output: sum(all, (t) => t.tokens.output),
  cacheRead: sum(all, (t) => t.tokens.cacheRead), turns: sum(all, (t) => t.turns),
  start: Math.min(...all.map((t) => t.start).filter(Number.isFinite)), end: Math.max(...all.map((t) => t.end).filter(Number.isFinite)),
  errors: sum(all, (t) => t.errors.length),
};
const byType = {};
for (const a of agents) {
  const b = (byType[a.type] ??= { runs: 0, processed: 0, output: 0, turns: 0, ms: 0 });
  b.runs++; b.processed += a.tokens.processed; b.output += a.tokens.output; b.turns += a.turns; b.ms += a.end - a.start;
}

// ---------- write ----------
const outDir = opts.out ?? path.join(os.tmpdir(), 'workflow-retro', selected[0].id.slice(0, 8));
fs.mkdirSync(path.join(outDir, 'briefs'), { recursive: true });
fs.mkdirSync(path.join(outDir, 'reports'), { recursive: true });
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
for (const a of agents) {
  const base = `${String(a.n).padStart(2, '0')}-${a.type}-${slugify(a.description)}.md`;
  a.briefFile = path.join(outDir, 'briefs', base);
  a.reportFile = path.join(outDir, 'reports', base);
  fs.writeFileSync(a.briefFile, a.brief);
  fs.writeFileSync(a.reportFile, a.report);
}

const L = [];
const row = (...c) => L.push(`| ${c.join(' | ')} |`);
L.push(`# Workflow retro digest`, '');
L.push(`Sessions: ${sessions.map((s) => `${s.id.slice(0, 8)}${s.title ? ` "${s.title}"` : ''}`).join(', ')}`);
L.push(`Window: ${new Date(totals.start).toISOString().slice(0, 16)} → ${new Date(totals.end).toISOString().slice(0, 16)} (${fmtDur(totals.end - totals.start)} wall)`);
if (!opts.keepRetro && sessions.some((s) => Number.isFinite(s.cutoff))) L.push('Main session cut at the /workflow-retro call (the retro itself is not counted).');
L.push('', '## Totals', '');
row('Agents', 'Turns (API calls)', 'Input processed', 'of it cache reads', 'Output', 'Tool errors');
row('---', '---', '---', '---', '---', '---');
row(totals.agents, totals.turns, fmtN(totals.processed), `${fmtN(totals.cacheRead)} (${Math.round((100 * totals.cacheRead) / (totals.processed || 1))}%)`, fmtN(totals.output), totals.errors);
L.push('', '"Input processed" = input + cache writes + cache reads summed over every API call: the real cost driver (turns × context).', '');

L.push('## Token split', '');
row('Who', 'Runs', 'Turns', 'Input processed', 'Share', 'Output', 'Wall time');
row('---', '---', '---', '---', '---', '---', '---');
for (const s of sessions) row(sessions.length > 1 ? `main ${s.id.slice(0, 8)}` : 'main (orchestrator)', 1, s.main.turns, fmtN(s.main.tokens.processed),
  `${Math.round((100 * s.main.tokens.processed) / (totals.processed || 1))}%`, fmtN(s.main.tokens.output), fmtDur(s.main.end - s.main.start));
for (const s of sessions) if (s.window) row(`↳ main while agents ran${sessions.length > 1 ? ` ${s.id.slice(0, 8)}` : ''}`, '', s.window.turns, fmtN(s.window.tokens.processed),
  `${Math.round((100 * s.window.tokens.processed) / (totals.processed || 1))}%`, fmtN(s.window.tokens.output), fmtDur(s.window.end - s.window.start));
for (const [type, b] of Object.entries(byType).sort((x, y) => y[1].processed - x[1].processed)) row(type, b.runs, b.turns, fmtN(b.processed),
  `${Math.round((100 * b.processed) / (totals.processed || 1))}%`, fmtN(b.output), fmtDur(b.ms));
L.push('');

L.push('## Agents in launch order', '');
row('#', 'Agent', 'Task', 'Model', 'Parent', 'Start', 'Duration', 'Turns', 'Ctx first→peak', 'Input processed', 'Output', 'Errors', 'Parallel with', 'Brief', 'Report', 'Flags');
row(...Array(16).fill('---'));
for (const a of agents) {
  const flags = [a.turnLimit && 'TURN LIMIT', a.attempt > 1 && `attempt ${a.attempt}`, a.finished === false && 'not finished',
    a.notes.find((n) => n.status && n.status !== 'completed')?.status, a.skills.length && `skills: ${[...new Set(a.skills)].join(', ')}`].filter(Boolean).join('; ');
  row(a.n, a.type, oneLine(a.description, 50), a.model.replace('claude-', ''), a.parent, hhmm(a.start), fmtDur(a.end - a.start), a.turns,
    `${fmtN(a.tokens.firstContext)}→${fmtN(a.tokens.peakContext)}`, fmtN(a.tokens.processed), fmtN(a.tokens.output), a.errors.length,
    a.parallelWith.join(' ') || '—', `${fmtN(a.brief.length)} ch`, `${fmtN(a.report.length)} ch`, flags || '—');
}
L.push('');

if (agents.length) {
  L.push('## Timeline', '', '```mermaid', 'gantt', '  dateFormat x', '  axisFormat %H:%M', '  section main');
  for (const s of sessions) L.push(`  orchestrator ${s.id.slice(0, 8)} : ${s.main.start}, ${Math.max(s.main.end, s.main.start + 1000)}`);
  const sections = [...new Set(agents.map((a) => a.type))];
  for (const sec of sections) {
    L.push(`  section ${sec}`);
    for (const a of agents.filter((x) => x.type === sec)) L.push(`  #${a.n} ${oneLine(a.description, 40).replace(/[:#;]/g, ' ')} : ${a.start}, ${Math.max(a.end, a.start + 1000)}`);
  }
  L.push('```', '');
}

L.push('## Tools per transcript', '');
row('Who', 'Tool calls', 'Top tools', 'Files read (unique)', 'Files written', 'Bash');
row('---', '---', '---', '---', '---', '---');
for (const { label, t } of transcripts) {
  const top = Object.entries(t.toolCounts).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(', ');
  row(label, sum(Object.values(t.toolCounts), (x) => x), top || '—', `${t.reads.length} (${new Set(t.reads.map((r) => r.file)).size})`,
    new Set(t.writes).size, t.bash.length);
}
L.push('');

L.push('## Struggle signals', '');
const errs = transcripts.flatMap(({ label, t }) => t.errors.map((e) => ({ who: label, ...e })));
if (errs.length) {
  const kinds = [...new Set(errs.map((e) => e.kind))];
  L.push('### Tool errors by kind', '');
  row('Who', ...kinds);
  row('---', ...kinds.map(() => '---'));
  for (const who of [...new Set(errs.map((e) => e.who))]) row(who, ...kinds.map((k) => errs.filter((e) => e.who === who && e.kind === k).length || ''));
  L.push('', 'hook-denied = a turn spent on a command the agent\'s hook forbids (the prompt or skill does not tell it the allowlist); '
    + 'edit-mismatch = stale file view; command-failed = non-zero exit (a real failing check or a bad command).', '');
  L.push('### Tool errors (is_error results)', '');
  row('Who', 'Time', 'Kind', 'Tool', 'Target', 'Error');
  row('---', '---', '---', '---', '---', '---');
  for (const e of errs.slice(0, 60)) row(e.who, hhmm(e.time), e.kind, e.tool, `\`${e.target.replace(/\|/g, '\\|')}\``, e.error.replace(/\|/g, '\\|'));
  if (errs.length > 60) L.push(`… ${errs.length - 60} more in data.json`);
  L.push('');
}
const limits = agents.filter((a) => a.turnLimit);
if (limits.length) L.push(`- Turn limit hit: ${limits.map((a) => a.label).join(', ')} — the result is partial.`);
const retries = agents.filter((a) => a.attempt > 1);
if (retries.length) L.push(`- Re-launched with the same task: ${retries.map((a) => `${a.label} (attempt ${a.attempt})`).join(', ')}.`);
const nonDone = agents.flatMap((a) => a.notes.filter((n) => n.status && n.status !== 'completed').map((n) => `${a.label}: ${n.status} — ${oneLine(n.summary, 120)}`));
for (const x of nonDone) L.push(`- ${x}`);
const ivs = sessions.flatMap((s) => s.interventions.filter((i) => i.time >= (agents[0]?.start ?? 0)));
if (ivs.length) {
  L.push('', '### User messages after the first agent started (human interventions)', '');
  const lastAgentEnd = Math.max(...agents.map((a) => a.end));
  const during = ivs.filter((i) => i.time <= lastAgentEnd), after = ivs.filter((i) => i.time > lastAgentEnd);
  for (const i of during) L.push(`- ${hhmm(i.time)} — ${i.text}`);
  if (after.length) {
    L.push('', `After the last agent finished: ${after.length} message(s) — rework, polish or follow-ups done by the orchestrator, not by the agents:`, '');
    for (const i of after.slice(0, 25)) L.push(`- ${hhmm(i.time)} — ${i.text}`);
    if (after.length > 25) L.push(`- … ${after.length - 25} more in data.json`);
  }
}
if (!errs.length && !limits.length && !retries.length && !nonDone.length && !ivs.length) L.push('None detected.');
L.push('');

L.push('## Duplication', '');
L.push('### Files read by 2+ transcripts', '');
if (crossReads.length) { for (const x of crossReads.slice(0, 25)) L.push(`- \`${x.file}\` — ${x.by.join(', ')}`); }
else L.push('None.');
L.push('', '### Files read 3+ times by the same transcript', '');
if (reReads.length) { for (const x of reReads.slice(0, 20)) L.push(`- ${x.who}: \`${x.file}\` ×${x.n}`); }
else L.push('None.');
L.push('', '### Commands run 2+ times', '');
if (repeatedCmds.length) { for (const x of repeatedCmds.slice(0, 20)) L.push(`- \`${x.cmd.replace(/`/g, "'").slice(0, 160)}\` — ${x.by.join(', ')}`); }
else L.push('None.');
L.push('');

L.push('## Briefs and reports', '');
for (const a of agents) L.push(`- ${a.label} "${oneLine(a.description, 60)}": brief ${a.briefFile} · report ${a.reportFile}`);
L.push('');

fs.writeFileSync(path.join(outDir, 'digest.md'), L.join('\n'));
const strip = ({ brief, report, toolUses, requests, ...rest }) => rest;
fs.writeFileSync(path.join(outDir, 'data.json'), JSON.stringify({
  totals, byType, sessions: sessions.map((s) => ({ ...s, main: strip(s.main) })), agents: agents.map(strip), crossReads, reReads, repeatedCmds,
}, null, 1));

console.log(`digest: ${path.join(outDir, 'digest.md')}`);
console.log(`data:   ${path.join(outDir, 'data.json')}`);
console.log(`agents: ${totals.agents} · turns ${totals.turns} · input processed ${fmtN(totals.processed)} · output ${fmtN(totals.output)} · errors ${totals.errors} · wall ${fmtDur(totals.end - totals.start)}`);
