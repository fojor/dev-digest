import { describe, it, expect } from 'vitest';
import { toJson, toRecord } from '../src/modules/brief/infrastructure/mappers.js';
import type { BriefRecord } from '../src/modules/brief/domain/types.js';

const record: BriefRecord = {
  brief: {
    summary: 'S',
    risks: [{ kind: 'k', title: 't', explanation: 'e', severity: 'high', fileRefs: ['a.ts'] }],
    reviewFocus: [{ file: 'a.ts', line: 3, reason: 'r' }],
    provenance: {
      headSha: 'abc',
      trigger: 'auto',
      generatedAt: '2026-12-05T10:00:00.000Z',
      provider: 'openai',
      model: 'gpt-4.1',
      factsUsed: ['pr_title'],
      factsMissing: ['intent'],
      factsShortened: [],
      intentFromEarlierCommit: false,
      omittedFiles: 0,
      removedItems: 2,
    },
  },
  autoAttemptedSha: 'abc',
  lastFailure: { headSha: 'abc', trigger: 'auto', reason: 'timeout', at: '2026-12-05T10:01:00.000Z' },
};

describe('brief mappers', () => {
  it('round-trips a record', () => {
    expect(toRecord(JSON.parse(JSON.stringify(toJson(record))))).toEqual(record);
  });
  it('E20: a legacy row or a row without head_sha reads as no row', () => {
    expect(toRecord({ intent: {}, blast: {}, risks: [], history: [] })).toBeUndefined();
    const json = JSON.parse(JSON.stringify(toJson(record)));
    delete json.brief.provenance.head_sha;
    expect(toRecord(json)).toBeUndefined();
  });
});
