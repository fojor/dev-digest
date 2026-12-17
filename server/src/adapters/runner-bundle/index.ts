/**
 * runner-bundle adapter — reads the built agent-runner (`dist/index.js` + the
 * version from its package.json) so the CI export can ship it to a repository.
 * Bytes are cached after the first successful read.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface RunnerBundleContents {
  bytes: Uint8Array;
  version: string;
  sizeBytes: number;
}

export interface RunnerBundle {
  /** The bundle, or `null` when `dist/index.js` has not been built. */
  read(): Promise<RunnerBundleContents | null>;
}

export function createRunnerBundle(dir: string): RunnerBundle {
  let cached: RunnerBundleContents | null = null;
  return {
    async read() {
      if (cached) return cached;
      let bytes: Buffer;
      try {
        bytes = await readFile(join(dir, 'dist', 'index.js'));
      } catch {
        return null;
      }
      let version: string;
      try {
        const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as {
          version?: unknown;
        };
        if (typeof pkg.version !== 'string' || pkg.version === '') return null;
        version = pkg.version;
      } catch {
        return null;
      }
      cached = { bytes: new Uint8Array(bytes), version, sizeBytes: bytes.byteLength };
      return cached;
    },
  };
}
