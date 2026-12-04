import type { RunSummary } from '@devdigest/shared';
import type { ApiClient } from './api/client.js';
import { readRunEvents } from './api/run-events.js';
import { ApiHttpError, ApiUnreachable } from './errors.js';

export type WaitOutcome =
  | { kind: 'ended'; run: RunSummary }
  | { kind: 'timeout' }
  | { kind: 'lost' }
  | { kind: 'deleted' }
  | { kind: 'aborted' };

export interface WaitOptions {
  api: ApiClient;
  prId: string;
  runId: string;
  /** Shown in heartbeat messages. */
  label: string;
  /** `progress` is strictly increasing; `message` is at most 120 chars. */
  onProgress: (message: string, progress: number) => void;
  signal?: AbortSignal;
  now: () => number;
  /** Must resolve (not reject) when `signal` aborts. */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  timeoutMs: number;
  pollWithSseMs?: number;
  pollNoSseMs?: number;
  heartbeatMs?: number;
  unreachableGraceMs?: number;
}

const MESSAGE_MAX = 120;
const DEFAULT_RATE_LIMIT_WAIT_S = 10;

/**
 * Waits for a run to leave `running`. Polling `GET /pulls/:id/runs` is authoritative; the SSE
 * stream only produces progress messages and wakes the loop early when it ends (the server's
 * run buffer is in memory and an unknown run's stream never ends, so SSE alone could hang).
 * Never cancels the server run.
 */
export async function waitForRun(opts: WaitOptions): Promise<WaitOutcome> {
  const {
    api, prId, runId, label, onProgress, signal, now, sleep, timeoutMs,
    pollWithSseMs = 15_000,
    pollNoSseMs = 5_000,
    heartbeatMs = 30_000,
    unreachableGraceMs = 60_000,
  } = opts;

  const start = now();
  const deadline = start + timeoutMs;
  let progress = 0;
  let lastActivity = start;
  let sseAlive = false;
  let wakeRequested = false;
  let wakeSleep: (() => void) | null = null;

  const emit = (message: string): void => {
    progress += 1;
    onProgress(message.length > MESSAGE_MAX ? `${message.slice(0, MESSAGE_MAX - 1)}…` : message, progress);
  };
  const wake = (): void => {
    wakeRequested = true;
    wakeSleep?.();
  };

  const sse = new AbortController();
  const onAbort = (): void => {
    sse.abort();
    wake();
  };
  signal?.addEventListener('abort', onAbort);

  // Best-effort SSE reader; every failure only marks SSE as down.
  api
    .openRunEvents(runId, sse.signal)
    .then(async (res) => {
      if (!res.ok || !res.body) return;
      sseAlive = true;
      await readRunEvents(res, (event) => {
        lastActivity = now();
        emit(event.msg);
      });
      wake(); // stream ended: the run completed (or the server dropped us) -> poll now
    })
    .catch(() => undefined)
    .finally(() => {
      sseAlive = false;
    });

  const sleepOrWake = async (ms: number): Promise<void> => {
    const timer = new AbortController();
    await new Promise<void>((resolve) => {
      wakeSleep = resolve;
      sleep(ms, timer.signal).then(resolve, resolve);
    });
    wakeSleep = null;
    timer.abort();
  };

  let unreachableSince: number | null = null;
  try {
    for (;;) {
      if (signal?.aborted) return { kind: 'aborted' };

      wakeRequested = false; // a wake during the poll below must survive until the sleep
      let delay = sseAlive ? pollWithSseMs : pollNoSseMs;
      try {
        const runs = await api.listRuns(prId, { retry: false });
        unreachableSince = null;
        const run = runs.find((r) => r.run_id === runId);
        if (!run) return { kind: 'deleted' };
        if (run.status !== null && run.status !== 'running') return { kind: 'ended', run };
      } catch (err) {
        if (signal?.aborted) return { kind: 'aborted' };
        if (err instanceof ApiHttpError && err.status === 429) {
          delay = (err.retryAfterS ?? DEFAULT_RATE_LIMIT_WAIT_S) * 1000;
        } else if (err instanceof ApiUnreachable) {
          unreachableSince ??= now();
          if (now() - unreachableSince >= unreachableGraceMs) return { kind: 'lost' };
          delay = pollNoSseMs;
        } else {
          throw err;
        }
      }

      if (now() >= deadline) return { kind: 'timeout' };

      const target = now() + delay;
      while (now() < target && now() < deadline) {
        if (signal?.aborted) return { kind: 'aborted' };
        if (wakeRequested) break;
        const heartbeatDue = lastActivity + heartbeatMs;
        const wait = Math.min(target, heartbeatDue, deadline) - now();
        if (wait > 0) await sleepOrWake(wait);
        if (signal?.aborted) return { kind: 'aborted' };
        if (wakeRequested) break;
        if (now() >= heartbeatDue) {
          emit(`waiting for ${label} (${Math.round((now() - start) / 1000)}s)`);
          lastActivity = now();
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    sse.abort();
  }
}
