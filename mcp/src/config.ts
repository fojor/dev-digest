import { z } from 'zod';

export const DEFAULT_API_URL = 'http://127.0.0.1:3001';
export const DEFAULT_RUN_TIMEOUT_MS = 900_000;
export const MIN_RUN_TIMEOUT_MS = 60_000;
export const MAX_RUN_TIMEOUT_MS = 3_600_000;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export interface Config {
  apiBaseUrl: URL;
  runTimeoutMs: number;
}

export class ConfigInvalid extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigInvalid';
  }
}

const TimeoutSchema = z.coerce.number().int().min(MIN_RUN_TIMEOUT_MS).max(MAX_RUN_TIMEOUT_MS);

/** Reads exactly two env vars; nothing else (no files, no secrets). */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const rawUrl = env.DEVDIGEST_API_URL?.trim() || DEFAULT_API_URL;
  let apiBaseUrl: URL;
  try {
    apiBaseUrl = new URL(rawUrl);
  } catch {
    throw new ConfigInvalid(`DEVDIGEST_API_URL is not a valid URL: "${rawUrl}"`);
  }
  if (apiBaseUrl.protocol !== 'http:' && apiBaseUrl.protocol !== 'https:') {
    throw new ConfigInvalid(`DEVDIGEST_API_URL must be http(s), got "${apiBaseUrl.protocol}"`);
  }
  if (!LOOPBACK_HOSTS.has(apiBaseUrl.hostname)) {
    throw new ConfigInvalid(
      `DEVDIGEST_API_URL host must be 127.0.0.1, localhost or ::1 (local-only), got "${apiBaseUrl.hostname}"`,
    );
  }

  const rawTimeout = env.DEVDIGEST_MCP_RUN_TIMEOUT_MS?.trim();
  let runTimeoutMs = DEFAULT_RUN_TIMEOUT_MS;
  if (rawTimeout) {
    const parsed = TimeoutSchema.safeParse(rawTimeout);
    if (!parsed.success) {
      throw new ConfigInvalid(
        `DEVDIGEST_MCP_RUN_TIMEOUT_MS must be an integer between ${MIN_RUN_TIMEOUT_MS} and ${MAX_RUN_TIMEOUT_MS}, got "${rawTimeout}"`,
      );
    }
    runTimeoutMs = parsed.data;
  }
  return { apiBaseUrl, runTimeoutMs };
}
