import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDb, type DbHandle } from '../../src/db/client.js';
import { runMigrations } from '../../src/db/migrate.js';

/**
 * Testcontainers helper: spin a Postgres + pgvector container, run migrations,
 * return a Drizzle client. Uses the same `pgvector/pgvector:pg16` image as
 * docker-compose so the `vector` extension is available.
 *
 * Integration tests gate on `dockerAvailable()` and skip cleanly when Docker is
 * not reachable (CI/sandbox without a Docker daemon).
 */
export interface PgFixture {
  container: StartedPostgreSqlContainer;
  handle: DbHandle;
  url: string;
  stop: () => Promise<void>;
}

let dockerCache: boolean | undefined;

/**
 * The daemon endpoint of the active `docker` CLI context (OrbStack, Colima and Rancher Desktop live
 * behind a context and there is no /var/run/docker.sock), or null when it cannot be read.
 */
async function contextEndpoint(): Promise<string | null> {
  const { execFileSync } = await import('node:child_process');
  try {
    const out = execFileSync('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim();
    return out || null;
  } catch {
    return null;
  }
}

/**
 * Can we reach a Docker daemon *that Testcontainers can use too*? `docker info` alone is not enough: the
 * CLI resolves the active context while Testcontainers only reads DOCKER_HOST and /var/run/docker.sock,
 * so the gate said "available" and the suites then failed instead of skipping. When DOCKER_HOST is unset
 * the context endpoint is exported for this process so both sides use the same daemon.
 */
export async function dockerAvailable(): Promise<boolean> {
  if (dockerCache !== undefined) return dockerCache;
  try {
    const { execFileSync } = await import('node:child_process');
    if (!process.env.DOCKER_HOST) {
      const endpoint = await contextEndpoint();
      if (endpoint) process.env.DOCKER_HOST = endpoint;
    }
    execFileSync('docker', ['info'], { stdio: 'ignore', timeout: 5000, env: process.env });
    dockerCache = true;
  } catch {
    dockerCache = false;
  }
  return dockerCache;
}

export async function startPg(): Promise<PgFixture> {
  const container = await new PostgreSqlContainer('pgvector/pgvector:pg16')
    .withDatabase('devdigest')
    .withUsername('devdigest')
    .withPassword('devdigest')
    .start();
  const url = container.getConnectionUri();
  await runMigrations(url);
  const handle = createDb(url, { max: 5 });
  return {
    container,
    handle,
    url,
    stop: async () => {
      await handle.close();
      await container.stop();
    },
  };
}
