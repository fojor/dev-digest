#!/usr/bin/env node
// workflow-retro apply: applies the chosen proposals from <out>/proposals.json (script-generated and the model's own)
// in order, re-validating each op against the current file. Proposals that touch .claude/agents/hooks run the hook
// tests afterwards. Writes <out>/applied.json (read by trend.mjs). Nothing is committed.
// Usage: node apply.mjs <out-dir> P1 P3 … | all  [--dry-run]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, applyOp, run } from './lib.mjs';

const [outDir, ...rest] = process.argv.slice(2);
const dry = rest.includes('--dry-run');
const ids = rest.filter((x) => x !== '--dry-run');
const pfile = path.join(outDir ?? '', 'proposals.json');
if (!outDir || !fs.existsSync(pfile) || !ids.length) { console.error('usage: node apply.mjs <out-dir> P1 P3 … | all [--dry-run]'); process.exit(2); }
const doc = JSON.parse(fs.readFileSync(pfile, 'utf8'));
const chosen = ids[0] === 'all' ? doc.proposals.filter((p) => p.status === 'proposed') : ids.map((id) => doc.proposals.find((p) => p.id === id) ?? (() => { throw new Error(`no proposal ${id}`); })());

const texts = {};
const results = [];
for (const p of chosen) {
  const snapshot = { ...texts };
  try {
    for (const op of p.ops) {
      const f = path.join(ROOT, op.file);
      if (!f.startsWith(ROOT + '/')) throw new Error(`file outside the repo: ${op.file}`);
      texts[op.file] = applyOp(texts[op.file] ?? (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''), op);
    }
    results.push({ id: p.id, ok: true });
  } catch (e) {
    Object.keys(texts).forEach((k) => { if (!(k in snapshot)) delete texts[k]; else texts[k] = snapshot[k]; });
    results.push({ id: p.id, ok: false, error: e.message });
  }
}
for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.id}${r.error ? ` — ${r.error}` : ''}`);
if (dry) { console.log(`dry run: would change ${Object.keys(texts).join(', ') || 'nothing'}`); process.exit(results.every((r) => r.ok) ? 0 : 1); }
for (const [f, text] of Object.entries(texts)) fs.writeFileSync(path.join(ROOT, f), text);
const okIds = results.filter((r) => r.ok).map((r) => r.id);
for (const p of doc.proposals) if (okIds.includes(p.id)) p.status = 'applied';
fs.writeFileSync(pfile, JSON.stringify(doc, null, 1));
const appliedFile = path.join(outDir, 'applied.json');
const prev = fs.existsSync(appliedFile) ? JSON.parse(fs.readFileSync(appliedFile, 'utf8')) : [];
fs.writeFileSync(appliedFile, JSON.stringify([...new Set([...prev, ...okIds])], null, 1));
console.log(`changed: ${Object.keys(texts).join(', ') || 'nothing'}`);
if (Object.keys(texts).some((f) => f.startsWith('.claude/agents/hooks/'))) {
  const out = run('node', ['--test', '.claude/agents/hooks/test/*.test.mjs']);
  console.log(out === null ? 'hook tests: FAILED — run node --test \'.claude/agents/hooks/test/*.test.mjs\' and fix or revert' : `hook tests: pass ${out.match(/\bpass (\d+)/)?.[1] ?? '?'}, fail ${out.match(/\bfail (\d+)/)?.[1] ?? '?'}`);
}
process.exit(results.every((r) => r.ok) ? 0 : 1);
