// Virtual time for wait-loop tests: `sleep` advances the clock instead of waiting.
export interface TestClock {
  now: () => number;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  /** Total virtual ms slept. */
  elapsed: () => number;
}

export function makeClock(): TestClock {
  let t = 1_000_000;
  const t0 = t;
  return {
    now: () => t,
    sleep: (ms, signal) => {
      if (signal.aborted) return Promise.resolve();
      t += ms;
      return Promise.resolve();
    },
    elapsed: () => t - t0,
  };
}

/** A sleep that only returns when its signal aborts (to test the SSE wake-up). */
export const hangingSleep = (_ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener('abort', () => resolve());
  });
