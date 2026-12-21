import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';
import { makeCiAgentSource, makeCiGitHub, makeCiYaml } from '../../platform/ci-adapters.js';
import { CiExportService } from './application/ci-export.service.js';
import { CiQueryService } from './application/ci-query.service.js';
import { CiSyncService } from './application/ci-sync.service.js';
import { registerCiRoutes } from './http/routes.js';
import { DrizzleCiInstallationsRepository } from './infrastructure/ci-installations.repository.js';
import { DrizzleCiRepoReader } from './infrastructure/ci-repos.reader.js';
import { DrizzleCiRunsRepository } from './infrastructure/ci-runs.repository.js';
import { createManifestCodec, createResultParser } from './infrastructure/manifest-codec.js';

/** CI export module factory: builds the repositories and services from the container's shared parts. */
export default async function ciModule(app: FastifyInstance): Promise<void> {
  const c = app.container;
  const installs = new DrizzleCiInstallationsRepository(c.db);
  const runs = new DrizzleCiRunsRepository(c.db);
  const agents = makeCiAgentSource(c.agentsRepo, c.skillsRepo);
  const github = makeCiGitHub(() => c.github());
  const clock = { now: () => new Date() };
  const yaml = makeCiYaml(c.ciYaml);

  const exporter = new CiExportService({
    installs,
    agents,
    repos: new DrizzleCiRepoReader(c.db),
    github,
    yaml,
    manifest: createManifestCodec(yaml),
    zip: c.ciZip,
    runner: c.ciRunnerBundle,
    clock,
  });
  const sync = new CiSyncService({
    installs,
    runs,
    github,
    results: createResultParser(),
    clock,
    // Entries carry ids and reason codes only (NFR10).
    log: { info: (entry) => app.log.info(entry, 'ci') },
  });
  const query = new CiQueryService({ installs, runs, agents });

  await registerCiRoutes(app, { exporter, sync, query, context: (req) => getContext(c, req) });
}
