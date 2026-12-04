import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';
import { OnboardingService } from './application/onboarding.service.js';
import { registerOnboardingRoutes } from './http/routes.js';
import { GitRepoFactsSource } from './infrastructure/facts-source.js';
import { DrizzleOnboardingRepository } from './infrastructure/onboarding.repository.js';
import { LlmTourModel } from './infrastructure/tour-model.js';

/**
 * Onboarding Tour module factory — the only place that wires concrete dependencies.
 * repo-intel, git, the LLM providers, the feature-model resolver and the tokenizer
 * come from the container; the service lives once per app instance.
 */
export default async function onboardingModule(app: FastifyInstance): Promise<void> {
  const c = app.container;
  const logError = (event: string, err: unknown) =>
    app.log.warn({ event, err: String((err as { message?: unknown } | null)?.message ?? err) }, 'onboarding: unawaited failure');

  const service = new OnboardingService({
    repo: new DrizzleOnboardingRepository(c.db, (repoId) =>
      app.log.warn({ repoId }, 'onboarding: stored tour is unreadable, treating as no tour'),
    ),
    index: {
      state: async (repoId) => {
        const s = await c.repoIntel.getIndexState(repoId);
        return {
          status: s.status,
          degraded: s.degraded === true,
          sha: s.lastIndexedSha ?? '',
          filesIndexed: s.filesIndexed ?? 0,
          partial: s.status === 'partial',
        };
      },
    },
    models: {
      resolve: (workspaceId) => c.featureModel(workspaceId, 'onboarding'),
      hasKey: (provider) => c.hasLlmKey(provider),
    },
    facts: new GitRepoFactsSource({
      git: () => c.git,
      ranked: (repoId, n) => c.repoIntel.getTopFilesByRank(repoId, n),
      chains: (repoId) => c.repoIntel.getCriticalPaths(repoId),
      repoMap: async (repoId) => {
        const map = await c.repoIntel.getRepoMap(repoId);
        return map.degraded ? '' : map.text;
      },
    }),
    model: new LlmTourModel({
      resolveModel: (workspaceId) => c.featureModel(workspaceId, 'onboarding'),
      llmFor: (provider) => c.llm(provider),
      countTokens: (text) => c.tokenizer.count(text),
    }),
    log: (line) => app.log.info({ onboardingRun: line }, 'onboarding generation'),
    logError,
  });

  try {
    const n = await service.reapInterrupted();
    if (n > 0) app.log.info({ count: n }, 'onboarding: marked interrupted generations as failed');
  } catch (err) {
    app.log.warn({ err: String((err as { message?: unknown } | null)?.message ?? err) }, 'onboarding: reaper failed');
  }

  c.indexEvents.onFirstIndexCompleted((e) => service.startAutomatic(e.repoId, e.jobId));

  await registerOnboardingRoutes(app, { service, context: (req) => getContext(c, req) });
}
