import { describe, it, expect } from 'vitest';
import { canTransition, finalStatus, isActive, isTerminal } from '../src/modules/eval/domain/run-state.js';
import type { RunStatus } from '../src/modules/eval/domain/types.js';

describe('run state machine (AC-21)', () => {
  it('allows queued -> running|failed and running -> completed|failed only', () => {
    expect(canTransition('queued', 'running')).toBe(true);
    expect(canTransition('queued', 'failed')).toBe(true);
    expect(canTransition('running', 'completed')).toBe(true);
    expect(canTransition('running', 'failed')).toBe(true);
    expect(canTransition('queued', 'completed')).toBe(false);
    expect(canTransition('running', 'queued')).toBe(false);
  });

  it('has no way out of a terminal state', () => {
    const all: RunStatus[] = ['queued', 'running', 'completed', 'failed'];
    for (const to of all) {
      expect(canTransition('completed', to)).toBe(false);
      expect(canTransition('failed', to)).toBe(false);
    }
    expect(isTerminal('completed')).toBe(true);
    expect(isActive('queued')).toBe(true);
    expect(isActive('running')).toBe(true);
    expect(isActive('failed')).toBe(false);
  });

  it('finalStatus is failed only when every case errored', () => {
    expect(finalStatus([{ status: 'errored' }, { status: 'errored' }])).toBe('failed');
    expect(finalStatus([{ status: 'errored' }, { status: 'passed' }])).toBe('completed');
    expect(finalStatus([{ status: 'failed' }])).toBe('completed');
  });
});
