import { describe, it, expect } from 'vitest';
import {
  autoRunAllowed,
  isStale,
  outcomeOf,
  readinessOf,
} from '../src/modules/onboarding/domain/policies.js';
import type { IndexSnapshot, TourSections } from '../src/modules/onboarding/domain/types.js';

const index = (over: Partial<IndexSnapshot> = {}): IndexSnapshot => ({
  status: 'full',
  degraded: false,
  sha: 'a'.repeat(40),
  filesIndexed: 10,
  partial: false,
  ...over,
});
const base = { repo: { cloned: true }, busy: false, index: index(), hasKey: true };

describe('readinessOf', () => {
  it('is ready when everything is in place', () => {
    expect(readinessOf(base)).toBe('ready');
    expect(readinessOf({ ...base, index: index({ status: 'partial', partial: true }) })).toBe('ready');
  });

  it('AC22: not cloned, busy, failed index, degraded and empty sha are not_ready', () => {
    expect(readinessOf({ ...base, repo: { cloned: false } })).toBe('not_ready');
    expect(readinessOf({ ...base, busy: true })).toBe('not_ready');
    expect(readinessOf({ ...base, index: index({ status: 'failed' }) })).toBe('not_ready');
    expect(readinessOf({ ...base, index: index({ degraded: true }) })).toBe('not_ready');
    expect(readinessOf({ ...base, index: index({ sha: '' }) })).toBe('not_ready');
  });

  it('AC23: no source files is nothing_to_tour', () => {
    expect(readinessOf({ ...base, index: index({ filesIndexed: 0 }) })).toBe('nothing_to_tour');
  });

  it('AC27: no key is no_api_key', () => {
    expect(readinessOf({ ...base, hasKey: false })).toBe('no_api_key');
  });

  it('precedence: not_ready > nothing_to_tour > no_api_key', () => {
    expect(readinessOf({ repo: { cloned: false }, busy: false, index: index({ filesIndexed: 0 }), hasKey: false })).toBe(
      'not_ready',
    );
    expect(readinessOf({ ...base, index: index({ filesIndexed: 0 }), hasKey: false })).toBe('nothing_to_tour');
  });
});

describe('isStale', () => {
  it('AC24: true only when the shas differ', () => {
    expect(isStale({ commitSha: 'a'.repeat(40) }, index())).toBe(false);
    expect(isStale({ commitSha: 'b'.repeat(40) }, index())).toBe(true);
    expect(isStale(null, index())).toBe(false);
  });
});

describe('autoRunAllowed', () => {
  it('AC26: only for a ready repo with no tour and no generation row', () => {
    expect(autoRunAllowed({ readiness: 'ready', hasTour: false, hasGeneration: false })).toBe(true);
    expect(autoRunAllowed({ readiness: 'ready', hasTour: true, hasGeneration: false })).toBe(false);
    expect(autoRunAllowed({ readiness: 'ready', hasTour: false, hasGeneration: true })).toBe(false);
    expect(autoRunAllowed({ readiness: 'no_api_key', hasTour: false, hasGeneration: false })).toBe(false);
  });
});

describe('outcomeOf', () => {
  const ok = { status: 'ok' as const };
  const failed = { status: 'failed' as const };
  const sections = (n: number): TourSections => {
    const flags = [0, 1, 2, 3].map((i) => i < n);
    return {
      architecture: flags[0] ? { ...ok, paragraphs: ['x'], diagram: null } : failed,
      criticalPaths: flags[1] ? { ...ok, items: [] } : failed,
      runLocally: flags[2] ? { ...ok, items: [] } : failed,
      readingPath: flags[3] ? { ...ok, items: [] } : failed,
    };
  };
  it('classifies 4 / 1-3 / 0 usable sections', () => {
    expect(outcomeOf(sections(4))).toBe('ok');
    expect(outcomeOf(sections(2))).toBe('partial');
    expect(outcomeOf(sections(0))).toBe('failed');
  });
});
