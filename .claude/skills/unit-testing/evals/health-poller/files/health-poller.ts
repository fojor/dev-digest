export type Status = 'up' | 'degraded' | 'down';

export interface PollerOptions {
  url: string;
  intervalMs: number;
  timeoutMs: number;
  onChange: (status: Status, at: number) => void;
}

export class HealthPoller {
  private timer: ReturnType<typeof setInterval> | undefined;
  private last: Status | undefined;
  private failures = 0;

  constructor(private readonly opts: PollerOptions) {}

  get running(): boolean {
    return this.timer !== undefined;
  }

  start(): void {
    if (this.timer) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.opts.intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async tick(): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.opts.timeoutMs);
    let status: Status;
    try {
      const startedAt = Date.now();
      const res = await fetch(this.opts.url, { signal: controller.signal });
      const elapsed = Date.now() - startedAt;
      if (!res.ok) {
        status = 'down';
        this.failures++;
      } else {
        status = elapsed > this.opts.timeoutMs / 2 ? 'degraded' : 'up';
        this.failures = 0;
      }
    } catch {
      this.failures++;
      status = this.failures >= 3 ? 'down' : (this.last ?? 'up');
    } finally {
      clearTimeout(timeout);
    }
    if (status !== this.last) {
      this.last = status;
      this.opts.onChange(status, Date.now());
    }
  }
}
