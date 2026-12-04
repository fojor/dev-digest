import { describe, it, expect, expectTypeOf } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BlastService, type BlastServiceDeps } from '../src/modules/blast/application/blast.service.js';
import { PullNotFound } from '../src/modules/blast/domain/errors.js';
import type { BlastRepository, IndexReader } from '../src/modules/blast/domain/ports.js';
import type { BlastReadLog, IndexSnapshot, RawBlast } from '../src/modules/blast/domain/types.js';

const PULL = { id: 'pr1', repoId: 'r1', number: 7, headSha: 'h', owner: 'o', name: 'n' };
const RAW: RawBlast = {
  changedSymbols: [{ name: 'f', file: 'src/a.ts', kind: 'function' }],
  callers: [{ file: 'src/b.ts', symbol: 'g', viaSymbol: 'f', line: 3, rank: 1 }],
  impactedEndpoints: ['GET /x'],
  factsByFile: { 'src/b.ts': { endpoints: ['GET /x'], crons: [] } },
  maxCallersPerSymbol: 20,
};

function setup(opts: {
  status?: IndexSnapshot['status'];
  enabled?: boolean;
  files?: string[];
  pull?: boolean;
}) {
  const calls = { blast: 0 };
  const logs: BlastReadLog[] = [];
  const repo: BlastRepository = {
    findPull: async () => (opts.pull === false ? undefined : PULL),
    changedFiles: async () => (opts.files ?? ['src/a.ts']).map((path) => ({ path, additions: 1, deletions: 0 })),
  };
  const index: IndexReader = {
    state: async () => ({ status: opts.status ?? 'full', lastIndexedSha: 'sha1' }),
    blast: async () => {
      calls.blast++;
      return RAW;
    },
  };
  const service = new BlastService({
    repo,
    index,
    enabled: opts.enabled ?? true,
    log: (l) => logs.push(l),
  });
  return { service, calls, logs };
}

describe('BlastService.forPull', () => {
  it('throws PullNotFound for an unknown PR', async () => {
    await expect(setup({ pull: false }).service.forPull('w', 'x')).rejects.toBeInstanceOf(PullNotFound);
  });

  it('full index: one facade call, not degraded', async () => {
    const { service, calls, logs } = setup({});
    const v = await service.forPull('w', 'pr1');
    expect(calls.blast).toBe(1);
    expect(v.degraded).toBe(false);
    expect(v.reason).toBeNull();
    expect(v.indexedSha).toBe('sha1');
    expect(v.stats).toEqual({ symbols: 1, callers: 1, endpoints: 1, crons: 0 });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ source: 'index', indexStatus: 'full' });
  });

  it('partial: called once, reason index_partial', async () => {
    const { service, calls } = setup({ status: 'partial' });
    const v = await service.forPull('w', 'pr1');
    expect(calls.blast).toBe(1);
    expect(v).toMatchObject({ degraded: true, reason: 'index_partial' });
    expect(v.summary).toContain('(index partial)');
  });

  it('flag off: not called, reason flag_off', async () => {
    const { service, calls, logs } = setup({ enabled: false });
    const v = await service.forPull('w', 'pr1');
    expect(calls.blast).toBe(0);
    expect(v).toMatchObject({ degraded: true, reason: 'flag_off', changedSymbols: [], downstream: [] });
    expect(logs[0]).toMatchObject({ source: 'skipped' });
  });

  it('failed: not called', async () => {
    const { service, calls } = setup({ status: 'failed' });
    const v = await service.forPull('w', 'pr1');
    expect(calls.blast).toBe(0);
    expect(v.reason).toBe('index_failed');
  });

  it('empty file list: not called, not degraded', async () => {
    const { service, calls } = setup({ files: [] });
    const v = await service.forPull('w', 'pr1');
    expect(calls.blast).toBe(0);
    expect(v).toMatchObject({ degraded: false, downstream: [] });
  });
});

describe('blast module has no LLM, git or clone dependency (AC9, C12)', () => {
  it('BlastServiceDeps exposes only repo, index, enabled, log and now', () => {
    expectTypeOf<keyof BlastServiceDeps>().toEqualTypeOf<'repo' | 'index' | 'enabled' | 'log' | 'now'>();
  });

  it('no file under modules/blast imports an llm, git or clone module', () => {
    const root = join(__dirname, '../src/modules/blast');
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.flatMap((f) =>
      [...readFileSync(join(root, f), 'utf8').matchAll(/from\s+'([^']+)'/g)]
        .map((m) => m[1]!)
        .filter((spec) => /(^|\/)(llm|git|simple-git|clone[\w-]*)(\/|\.|$)/.test(spec))
        .map((spec) => `${f}: ${spec}`),
    );
    expect(offenders).toEqual([]);
  });
});
