import type { FirstIndexCompleted, IndexEvents } from '../modules/_shared/domain/index-events.js';

type Listener = (e: FirstIndexCompleted) => void | Promise<void>;

/** Single-process `IndexEvents`: calls every listener, isolating sync throws and async rejections. */
export class InProcessIndexEvents implements IndexEvents {
  private readonly listeners: Listener[] = [];

  constructor(private readonly logError: (event: string, err: unknown) => void) {}

  onFirstIndexCompleted(listener: Listener): void {
    this.listeners.push(listener);
  }

  emitFirstIndexCompleted(e: FirstIndexCompleted): void {
    for (const listener of this.listeners) {
      try {
        const result = listener(e);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch((err) => this.logError('index-events: listener rejected', err));
        }
      } catch (err) {
        this.logError('index-events: listener threw', err);
      }
    }
  }
}
