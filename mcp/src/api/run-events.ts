import { RunEvent } from '@devdigest/shared';

function parseFrame(frame: string): RunEvent | undefined {
  const data: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
  }
  if (data.length === 0) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(data.join('\n'));
  } catch {
    return undefined;
  }
  const parsed = RunEvent.safeParse(json);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Parses SSE frames (`event:` / `data:` lines, blank-line separated) from a response body into
 * `RunEvent`s. Frames that are not a valid RunEvent are skipped. Resolves when the stream ends;
 * rejects if the stream errors (the caller treats that as "SSE is down").
 */
export async function readRunEvents(response: Response, onEvent: (event: RunEvent) => void): Promise<void> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const drain = (final: boolean): void => {
    buffer = buffer.replace(/\r\n/g, '\n');
    let idx = buffer.indexOf('\n\n');
    while (idx !== -1) {
      const event = parseFrame(buffer.slice(0, idx));
      if (event) onEvent(event);
      buffer = buffer.slice(idx + 2);
      idx = buffer.indexOf('\n\n');
    }
    if (final && buffer.trim() !== '') {
      const event = parseFrame(buffer);
      if (event) onEvent(event);
      buffer = '';
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    drain(false);
  }
  buffer += decoder.decode();
  drain(true);
}
