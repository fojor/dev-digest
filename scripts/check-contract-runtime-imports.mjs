#!/usr/bin/env node
// Fails when client code imports a VALUE from a vendored contract file that
// itself imports anything but zod. Next's webpack cannot resolve the `.js`
// relative imports inside vendor/shared, so such a page 500s at runtime while
// tsc, vitest and eslint all pass (client INSIGHTS 2026-11-20 / 2026-11-25,
// project-context run J2). Type-only imports are erased and are fine.
// Run from anywhere; called by scripts/check-contracts.sh.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const clientSrc = join(root, 'client/src');
const contractsDir = join(root, 'client/src/vendor/shared/contracts');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || p === join(clientSrc, 'vendor')) continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

// `import type {…}` and `import { type A, type B }` are erased; anything else is a value import.
function isValueImport(clause) {
  if (/^type\s/.test(clause)) return false;
  const named = clause.match(/\{([^}]*)\}/);
  if (named && !/^\s*[\w$]+\s*,/.test(clause) && !/\*\s+as/.test(clause)) {
    const specs = named[1].split(',').map((s) => s.trim()).filter(Boolean);
    if (specs.length > 0 && specs.every((s) => /^type\s/.test(s))) return false;
  }
  return true;
}

const importRe = /import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
const contractRe = /(?:@\/vendor\/shared|vendor\/shared)\/contracts\/([\w-]+)(?:\.js|\.ts)?$/;

const problems = [];
const checked = new Map();
for (const file of walk(clientSrc)) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(importRe)) {
    const hit = m[2].match(contractRe);
    if (!hit || !isValueImport(m[1].trim())) continue;
    const name = hit[1];
    if (!checked.has(name)) {
      const contract = readFileSync(join(contractsDir, `${name}.ts`), 'utf8');
      const deps = [...contract.matchAll(/(?:import|export)\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]/g)]
        .map((d) => d[1])
        .filter((d) => d !== 'zod');
      checked.set(name, deps);
    }
    const deps = checked.get(name);
    if (deps.length > 0) {
      problems.push(`${relative(root, file)} imports a value from contracts/${name}.ts, which imports ${deps.join(', ')} (only 'zod' is allowed for a runtime-imported contract)`);
    }
  }
}

if (problems.length > 0) {
  for (const p of problems) console.log(`::error::${p}`);
  console.log('Fix: move the needed schemas into the imported contract file (zod-only), or make the client import type-only.');
  process.exit(1);
}
console.log(`runtime-imported contracts import only zod (${checked.size} checked)`);
