import { describe, it, expect } from 'vitest';
import { InProcessIndexEvents } from '../src/platform/index-events.js';

const event = { repoId: 'r1', sha: 'a'.repeat(40), filesIndexed: 3 };

describe('InProcessIndexEvents', () => {
  it('delivers the event to every listener', () => {
    const bus = new InProcessIndexEvents(() => undefined);
    const got: string[] = [];
    bus.onFirstIndexCompleted((e) => void got.push(`a:${e.repoId}`));
    bus.onFirstIndexCompleted((e) => void got.push(`b:${e.repoId}`));
    bus.emitFirstIndexCompleted(event);
    expect(got).toEqual(['a:r1', 'b:r1']);
  });

  it('logs a throwing and a rejecting listener without stopping the others or throwing', async () => {
    const logged: string[] = [];
    const bus = new InProcessIndexEvents((name) => void logged.push(name));
    const got: string[] = [];
    bus.onFirstIndexCompleted(() => {
      throw new Error('boom');
    });
    bus.onFirstIndexCompleted(async () => {
      throw new Error('async boom');
    });
    bus.onFirstIndexCompleted(() => void got.push('last'));
    expect(() => bus.emitFirstIndexCompleted(event)).not.toThrow();
    await new Promise((r) => setImmediate(r));
    expect(got).toEqual(['last']);
    expect(logged).toEqual(['index-events: listener threw', 'index-events: listener rejected']);
  });
});
