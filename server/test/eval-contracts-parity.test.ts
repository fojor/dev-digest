import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SERVER = resolve(__dirname, '../src/vendor/shared');
const CLIENT = resolve(__dirname, '../../client/src/vendor/shared');
const FILES = ['contracts/eval.ts', 'contracts/knowledge.ts', 'contracts/eval-ci.ts', 'index.ts'];

/** AC-46: the client copy of the eval contracts is byte-identical and `eval.ts` is zod-only. */
describe('eval contract parity (AC-46)', () => {
  it.each(FILES)('%s is identical in server and client', (file) => {
    const server = readFileSync(resolve(SERVER, file));
    const client = readFileSync(resolve(CLIENT, file));
    expect(client.equals(server)).toBe(true);
  });

  it('contracts/eval.ts imports nothing but zod', () => {
    const src = readFileSync(resolve(SERVER, 'contracts/eval.ts'), 'utf8');
    const specifiers = [...src.matchAll(/^\s*import\s[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    expect(specifiers.length).toBeGreaterThan(0);
    expect(new Set(specifiers)).toEqual(new Set(['zod']));
  });
});
