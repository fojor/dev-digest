import type { RunEvent } from '@devdigest/shared';
import { describe, expect, it } from 'vitest';
import { readRunEvents } from '../src/api/run-events.js';
import { sseResponse } from './helpers/fake-api.js';

const frame = (seq: number, msg: string, kind = 'info'): string =>
  `id: ${seq}\nevent: ${kind}\ndata: ${JSON.stringify({ runId: 'r', seq, kind, msg, t: '00.0' })}\n\n`;

async function collect(res: Response): Promise<RunEvent[]> {
  const out: RunEvent[] = [];
  await readRunEvents(res, (e) => out.push(e));
  return out;
}

describe('readRunEvents', () => {
  it('parses frames', async () => {
    const events = await collect(sseResponse([frame(1, 'a'), frame(2, 'b', 'tool')]));
    expect(events.map((e) => [e.seq, e.msg, e.kind])).toEqual([[1, 'a', 'info'], [2, 'b', 'tool']]);
  });

  it('handles a frame split across chunks and CRLF separators', async () => {
    const whole = frame(1, 'split').replace(/\n/g, '\r\n');
    const events = await collect(sseResponse([whole.slice(0, 20), whole.slice(20)]));
    expect(events.map((e) => e.msg)).toEqual(['split']);
  });

  it('skips comments, invalid JSON and non-RunEvent data', async () => {
    const events = await collect(
      sseResponse([': keep-alive\n\n', 'data: {not json\n\n', 'data: {"x":1}\n\n', frame(3, 'ok')]),
    );
    expect(events.map((e) => e.msg)).toEqual(['ok']);
  });

  it('parses a final frame without a trailing blank line', async () => {
    const events = await collect(sseResponse([frame(1, 'a').trimEnd()]));
    expect(events).toHaveLength(1);
  });

  it('rejects when the stream errors', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.error(new Error('boom'));
      },
    });
    await expect(readRunEvents(new Response(stream), () => undefined)).rejects.toThrow('boom');
  });
});
