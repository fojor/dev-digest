import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { createYamlCodec } from '../src/adapters/yaml/index.js';
import { createRunnerBundle } from '../src/adapters/runner-bundle/index.js';
import { zipFiles } from '../src/adapters/archive/index.js';

describe('yaml codec', () => {
  const codec = createYamlCodec();

  it('AC7: reports the line of a syntax error', () => {
    const res = codec.parseWithLines('name: x\non:\n  pull_request: [\n');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.line).toBeGreaterThanOrEqual(3);
      expect(res.message.length).toBeGreaterThan(0);
    }
  });

  it('AC7: lineOf finds a key under a map and an item of a list', () => {
    const res = codec.parseWithLines(
      'name: x\non:\n  pull_request:\n    types: [opened]\n  pull_request_target:\n    types: [opened]\n',
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.lineOf(['on', 'pull_request_target'])).toBe(5);
      expect(res.lineOf(['on', 'pull_request', 'types', 'opened'])).toBe(4);
      expect(res.lineOf(['missing'])).toBeUndefined();
    }
    const listForm = codec.parseWithLines('on: [push, pull_request_target]\n');
    expect(listForm.ok && listForm.lineOf(['on', 'pull_request_target'])).toBe(1);
  });

  it('stringifies a value', () => {
    expect(codec.stringify({ a: 1 })).toBe('a: 1\n');
  });
});

describe('runner bundle', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'runner-bundle-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('AC4: returns version and size from the folder', async () => {
    await mkdir(join(dir, 'dist'));
    await writeFile(join(dir, 'dist', 'index.js'), 'console.log(1)');
    await writeFile(join(dir, 'package.json'), JSON.stringify({ version: '1.2.3' }));
    const out = await createRunnerBundle(dir).read();
    expect(out?.version).toBe('1.2.3');
    expect(out?.sizeBytes).toBe(14);
    expect(out?.bytes.byteLength).toBe(14);
  });

  it('AC4: returns null when dist/index.js is missing', async () => {
    await writeFile(join(dir, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    expect(await createRunnerBundle(dir).read()).toBeNull();
  });
});

describe('zipFiles', () => {
  it('AC16: round-trips paths and contents', () => {
    const enc = new TextEncoder();
    const zip = zipFiles([
      { path: '.github/workflows/a.yml', bytes: enc.encode('A') },
      { path: '.devdigest/b.txt', bytes: enc.encode('B') },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(['.devdigest/b.txt', '.github/workflows/a.yml']);
    expect(new TextDecoder().decode(files['.devdigest/b.txt'])).toBe('B');
  });
});
