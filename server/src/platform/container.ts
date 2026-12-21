import type {
  AuthProvider,
  SecretsProvider,
  GitHubClient,
  GitClient,
  CodeIndex,
  Embedder,
  LLMProvider,
} from '@devdigest/shared';
import type { AppConfig } from './config.js';
import type { Db } from '../db/client.js';
import { JobRunner } from './jobs.js';
import { runBus, type RunBus } from './sse.js';
import { RunLogger } from './run-logger.js';
import { LocalSecretsProvider } from '../adapters/secrets/local.js';
import { LocalNoAuthProvider } from '../adapters/auth/local.js';
import { OctokitGitHubClient } from '../adapters/github/octokit.js';
import { SimpleGitClient } from '../adapters/git/simple-git.js';
import { parseUnifiedDiff } from '../adapters/git/diff-parser.js';
import { RipgrepCodeIndex } from '../adapters/codeindex/ripgrep.js';
import { OpenAIProvider } from '../adapters/llm/openai.js';
import { AnthropicProvider } from '../adapters/llm/anthropic.js';
import { OpenAIEmbedder } from '../adapters/embedder/openai.js';
import {
  OpenRouterProvider,
  groundFindings,
  renderProjectDoc,
  renderSkillBlock,
  toJsonSchema,
} from '@devdigest/reviewer-core';
import { AgentsService } from '../modules/agents/application/agents.service.js';
import { SkillsService } from '../modules/skills/application/skills.service.js';
import { EvalCasesService } from '../modules/eval/application/eval-cases.service.js';
import { EvalRunsService } from '../modules/eval/application/eval-runs.service.js';
import { EvalDashboardService } from '../modules/eval/application/eval-dashboard.service.js';
import { EvalPromoteService } from '../modules/eval/application/eval-promote.service.js';
import { RunExecutor } from '../modules/eval/application/run-executor.js';
import { SkillEvalSettingsService } from '../modules/eval/application/skill-eval-settings.service.js';
import type {
  EvalCasesRepository,
  EvalRunsRepository,
  SkillEvalSettingsRepository,
} from '../modules/eval/domain/ports.js';
import { DrizzleEvalCasesRepository } from '../modules/eval/infrastructure/eval-cases.repository.js';
import { DrizzleEvalRunsRepository } from '../modules/eval/infrastructure/eval-runs.repository.js';
import { DrizzleSkillEvalSettingsRepository } from '../modules/eval/infrastructure/skill-eval-settings.repository.js';
import {
  makeAgentConfigReader,
  makeEvalEngine,
  makeFindingSourceReader,
  makeSkillReader,
  sha256Hasher,
  systemClock,
} from './eval-adapters.js';
import { estimateCost } from '../adapters/llm/pricing.js';
import { PriceBook } from './price-book.js';
import { ConfigError } from './errors.js';
import type { AgentsRepository, AgentsUnitOfWork } from '../modules/agents/domain/ports.js';
import { DrizzleAgentsRepository } from '../modules/agents/infrastructure/agents.repository.js';
import { DrizzleAgentsUnitOfWork } from '../modules/agents/infrastructure/agents.uow.js';
import type { SkillStatsReader, SkillsRepository, SkillsUnitOfWork } from '../modules/skills/domain/ports.js';
import { DrizzleSkillsRepository } from '../modules/skills/infrastructure/skills.repository.js';
import { DrizzleSkillsUnitOfWork } from '../modules/skills/infrastructure/skills.uow.js';
import { DrizzleSkillStatsReader } from '../modules/skills/infrastructure/skills-stats.reader.js';
import { type ArchiveReader, FflateArchiveReader, zipFiles } from '../adapters/archive/index.js';
import { type YamlCodec, createYamlCodec } from '../adapters/yaml/index.js';
import { type RunnerBundle, createRunnerBundle } from '../adapters/runner-bundle/index.js';
import { ReviewRepository } from '../modules/reviews/infrastructure/review.repository.js';
import { ReviewService } from '../modules/reviews/application/service.js';
import type { RepoIntel } from '../modules/repo-intel/types.js';
import { RepoIntelService } from '../modules/repo-intel/service.js';
import { RepoIntelRepository } from '../modules/repo-intel/repository.js';
import { type DepGraph, DepCruiseGraph } from '../adapters/depgraph/index.js';
import { type Tokenizer, TiktokenTokenizer } from '../adapters/tokenizer/index.js';
import { FEATURE_MODELS, type FeatureModelChoice, type FeatureModelId, type Provider } from '@devdigest/shared';
import { DrizzleSettingsRepository } from '../modules/settings/infrastructure/settings.repository.js';
import { createHash } from 'node:crypto';
import { SafeFetcher } from '../adapters/safe-fetch/index.js';
import { IntentService } from '../modules/intent/application/intent.service.js';
import { DrizzleIntentRepository } from '../modules/intent/infrastructure/intent.repository.js';
import { LlmIntentClassifier } from '../modules/intent/infrastructure/intent-classifier.js';
import { GitSourceReader } from '../modules/intent/infrastructure/source-reader.js';
import { ProjectContextService } from '../modules/project-context/application/project-context.service.js';
import {
  DrizzleProjectContextRepository,
  DrizzleRepoLookup,
} from '../modules/project-context/infrastructure/project-context.repository.js';
import { FsWorkingTreeDocs } from '../modules/project-context/infrastructure/working-tree.js';
import { GitCommitDocs } from '../modules/project-context/infrastructure/commit-docs.js';
import { BlastService } from '../modules/blast/application/blast.service.js';
import { DrizzleBlastRepository } from '../modules/blast/infrastructure/blast.repository.js';
import { BriefService } from '../modules/brief/application/brief.service.js';
import { DrizzleBriefRepository } from '../modules/brief/infrastructure/brief.repository.js';
import { LlmBriefGenerator } from '../modules/brief/infrastructure/brief-generator.js';
import { GitHubLinkedIssueReader } from '../modules/brief/infrastructure/linked-issue-reader.js';
import { BRIEF_ANSWER_SCHEMA_NAME, BriefAnswer } from '../modules/brief/infrastructure/brief-answer.schema.js';
import { extractReferences } from '../modules/intent/domain/links.js';
import { SECRET_KEY_BY_PROVIDER, featureModelDefaults } from '../modules/settings/domain/policies.js';
import { InProcessIndexEvents } from './index-events.js';
import type { IndexEvents } from '../modules/_shared/domain/index-events.js';
import { resolveFeatureModel } from '../modules/settings/application/feature-models.js';

/**
 * DI container. One per app instance. Holds config, db, the JobRunner,
 * the SSE bus, and lazily-constructed adapters resolved through SecretsProvider.
 *
 * Tests construct a container with `overrides` to inject mock adapters; the
 * Services depend on these interfaces, not the concrete classes.
 */
/** The narrow structured logger the composition root hands to services (app.log satisfies it). */
export interface AppLogger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
}

const silentLogger: AppLogger = { info: () => undefined, warn: () => undefined };

/** Error → loggable fields: message and code only, never a stack with request content. */
function errFields(err: unknown): { err: string; code?: string } {
  const e = err as { message?: unknown; code?: unknown } | null;
  return {
    err: String(e?.message ?? err),
    ...(typeof e?.code === 'string' ? { code: e.code } : {}),
  };
}

export interface ContainerOverrides {
  secrets?: SecretsProvider;
  auth?: AuthProvider;
  github?: GitHubClient;
  git?: GitClient;
  codeIndex?: CodeIndex;
  embedder?: Embedder;
  /** Pre-built providers by id (skip key lookup). */
  llm?: Partial<Record<'openai' | 'anthropic' | 'openrouter', LLMProvider>>;
  /** repo-intel facade (T1.1+) — tests inject mock RepoIntel implementations. */
  repoIntel?: RepoIntel;
  /** repo-intel T3 adapters — only the indexer pipeline reads these. */
  depgraph?: DepGraph;
  tokenizer?: Tokenizer;
}

export class Container {
  readonly config: AppConfig;
  readonly db: Db;
  readonly secrets: SecretsProvider;
  readonly auth: AuthProvider;
  readonly jobs: JobRunner;
  readonly runBus: RunBus;

  private _git?: GitClient;
  private _github?: GitHubClient;
  private _codeIndex?: CodeIndex;
  private _embedder?: Embedder;
  private llmCache = new Map<string, LLMProvider>();

  // Shared repositories for cross-cutting entities (agents, reviews/pulls,
  // runs). Constructed here, in the composition root, so consuming modules use
  // `container.agentsRepo` instead of reaching into another module's folder.
  private _agentsRepo?: AgentsRepository;
  private _agentsUow?: AgentsUnitOfWork;
  private _skillsRepo?: SkillsRepository;
  private _skillsUow?: SkillsUnitOfWork;
  private _archive?: ArchiveReader;
  private _skillStats?: SkillStatsReader;
  private _agentsService?: AgentsService;
  private _skillsService?: SkillsService;
  private _evalCasesRepo?: EvalCasesRepository;
  private _evalRunsRepo?: EvalRunsRepository;
  private _skillEvalSettingsRepo?: SkillEvalSettingsRepository;
  private _evalExecutor?: RunExecutor;
  private _evalCasesService?: EvalCasesService;
  private _evalRunsService?: EvalRunsService;
  private _evalDashboardService?: EvalDashboardService;
  private _evalPromoteService?: EvalPromoteService;
  private _skillEvalSettingsService?: SkillEvalSettingsService;
  private _reviewRepo?: ReviewRepository;
  private _reviewService?: ReviewService;
  private _repoIntelService?: RepoIntelService;
  private _depgraph?: DepGraph;
  private _tokenizer?: Tokenizer;
  private _priceBook?: PriceBook;
  private _indexEvents?: IndexEvents;
  private _intentService?: IntentService;
  private _projectContextService?: ProjectContextService;
  private _blastService?: BlastService;
  private _briefService?: BriefService;
  private _ciYaml?: YamlCodec;
  private _ciRunnerBundle?: RunnerBundle;

  constructor(
    config: AppConfig,
    db: Db,
    private overrides: ContainerOverrides = {},
    /** Injected at construction so every service gets the real logger regardless of plugin order. */
    private readonly logger: AppLogger = silentLogger,
  ) {
    this.config = config;
    this.db = db;
    this.secrets = overrides.secrets ?? new LocalSecretsProvider(config.secretsPath);
    this.auth = overrides.auth ?? new LocalNoAuthProvider(db);
    this.runBus = runBus;
    this.jobs = new JobRunner(db);
  }

  get git(): GitClient {
    if (this.overrides.git) return this.overrides.git;
    this._git ??= new SimpleGitClient(this.config.cloneDir, {
      getToken: () => this.secrets.get('GITHUB_TOKEN'),
    });
    return this._git;
  }

  /** Agents persistence port (also read by reviews to pick review targets). */
  get agentsRepo(): AgentsRepository {
    return (this._agentsRepo ??= new DrizzleAgentsRepository(this.db));
  }

  /** Transaction boundary for multi-write agents use cases. */
  get agentsUow(): AgentsUnitOfWork {
    return (this._agentsUow ??= new DrizzleAgentsUnitOfWork(this.db));
  }

  /** Skills persistence port (also read by reviews to build the prompt). */
  get skillsRepo(): SkillsRepository {
    return (this._skillsRepo ??= new DrizzleSkillsRepository(this.db));
  }

  get skillsUow(): SkillsUnitOfWork {
    return (this._skillsUow ??= new DrizzleSkillsUnitOfWork(this.db));
  }

  /** Read-only skill usage numbers (Skills page cards, Stats tab). */
  get skillStats(): SkillStatsReader {
    return (this._skillStats ??= new DrizzleSkillStatsReader(this.db));
  }

  /** In-memory zip reader for skill import (never extracts or executes). */
  get archive(): ArchiveReader {
    return (this._archive ??= new FflateArchiveReader());
  }

  get reviewRepo(): ReviewRepository {
    return (this._reviewRepo ??= new ReviewRepository(this.db));
  }

  /** Review runs + findings; adapters resolved lazily per call, as before. */
  get reviewService(): ReviewService {
    const c = this; // the getters below read the live container
    this._reviewService ??= new ReviewService({
      repo: this.reviewRepo,
      agents: this.agentsRepo,
      runBus: this.runBus,
      openRunLog: (runIds, logger, ctx) => new RunLogger(this.runBus, runIds, logger, ctx),
      parseDiff: parseUnifiedDiff,
      llmFor: (provider) => this.llm(provider),
      get repoIntel() {
        return c.repoIntel;
      },
      get git() {
        return c.git;
      },
      skills: this.skillsRepo,
      countTokens: (text) => this.tokenizer.count(text),
      intent: { forReview: (workspaceId, prId) => this.intentService.forReview(workspaceId, prId) },
      projectContext: { resolveForRun: (input) => this.projectContextService.resolveForRun(input) },
    });
    return this._reviewService;
  }

  /** Agents use cases; also the target of eval's "Promote vN" (AgentPromoter port). */
  get agentsService(): AgentsService {
    this._agentsService ??= new AgentsService({
      agents: this.agentsRepo,
      uow: this.agentsUow,
      modelsFor: (provider) => this.llm(provider),
    });
    return this._agentsService;
  }

  /** Skills use cases; also the target of eval's "Promote sN" (SkillRestorer port). */
  get skillsService(): SkillsService {
    this._skillsService ??= new SkillsService({
      skills: this.skillsRepo,
      uow: this.skillsUow,
      archive: this.archive,
      stats: this.skillStats,
      countTokens: (text) => this.tokenizer.count(text),
    });
    return this._skillsService;
  }

  // ---- Eval pipeline: services are built here because the boot reaper needs them before modules register ----

  private get evalAgentReader() {
    return makeAgentConfigReader(this.agentsRepo, this.skillsRepo);
  }

  get evalCasesService(): EvalCasesService {
    this._evalCasesService ??= new EvalCasesService({
      cases: this.evalCasesRepo,
      findings: makeFindingSourceReader(this.reviewService),
      agents: this.evalAgentReader,
      skills: makeSkillReader(this.skillsRepo),
      parseDiff: parseUnifiedDiff,
      ground: groundFindings,
      clock: systemClock,
    });
    return this._evalCasesService;
  }

  get evalRunsService(): EvalRunsService {
    this._evalRunsService ??= new EvalRunsService({
      runs: this.evalRunsRepo,
      cases: this.evalCasesRepo,
      agents: this.evalAgentReader,
      skills: makeSkillReader(this.skillsRepo),
      skillSettings: this.skillEvalSettingsRepo,
      hasher: sha256Hasher,
      executor: this.evalExecutor,
      clock: systemClock,
      logError: (err, ctx) =>
        this.logger.warn({ event: 'eval.run.unawaited', runId: ctx.runId, ...errFields(err) }, 'eval: unawaited failure'),
    });
    return this._evalRunsService;
  }

  get evalDashboardService(): EvalDashboardService {
    this._evalDashboardService ??= new EvalDashboardService({
      runs: this.evalRunsRepo,
      cases: this.evalCasesRepo,
      agents: this.evalAgentReader,
      skills: makeSkillReader(this.skillsRepo),
      skillSettings: this.skillEvalSettingsRepo,
      hasher: sha256Hasher,
      clock: systemClock,
    });
    return this._evalDashboardService;
  }

  get evalPromoteService(): EvalPromoteService {
    this._evalPromoteService ??= new EvalPromoteService({
      runs: this.evalRunsRepo,
      agents: this.evalAgentReader,
      skills: makeSkillReader(this.skillsRepo),
      promoter: {
        promote: async (workspaceId, agentId, target, note) => ({
          newVersion: (await this.agentsService.promote(workspaceId, agentId, target, note)).version,
        }),
      },
      restorer: {
        restoreVersion: async (workspaceId, skillId, version) => ({
          newVersion: (await this.skillsService.restoreVersion(workspaceId, skillId, version)).version,
        }),
      },
      hasher: sha256Hasher,
    });
    return this._evalPromoteService;
  }

  get skillEvalSettingsService(): SkillEvalSettingsService {
    this._skillEvalSettingsService ??= new SkillEvalSettingsService({
      skills: makeSkillReader(this.skillsRepo),
      agents: this.evalAgentReader,
      settings: this.skillEvalSettingsRepo,
    });
    return this._skillEvalSettingsService;
  }

  private get evalCasesRepo(): EvalCasesRepository {
    return (this._evalCasesRepo ??= new DrizzleEvalCasesRepository(this.db));
  }

  private get evalRunsRepo(): EvalRunsRepository {
    return (this._evalRunsRepo ??= new DrizzleEvalRunsRepository(this.db));
  }

  private get skillEvalSettingsRepo(): SkillEvalSettingsRepository {
    return (this._skillEvalSettingsRepo ??= new DrizzleSkillEvalSettingsRepository(this.db));
  }

  /** Background executor of eval runs. Logs carry ids, statuses and error codes only. */
  private get evalExecutor(): RunExecutor {
    this._evalExecutor ??= new RunExecutor({
      runs: this.evalRunsRepo,
      engine: makeEvalEngine(),
      llm: { resolve: (provider) => this.llm(provider) },
      parseDiff: parseUnifiedDiff,
      renderSkill: ({ name, body }) => renderSkillBlock({ name, description: '', body }),
      clock: systemClock,
      log: {
        info: (msg, ctx) => this.logger.info({ event: msg, ...ctx }, 'eval'),
        error: (msg, ctx) => this.logger.warn({ event: msg, ...ctx }, 'eval'),
      },
    });
    return this._evalExecutor;
  }

  // ---- CI export: adapters for the ci module (its index.ts wires the services) ----

  get ciYaml(): YamlCodec {
    return (this._ciYaml ??= createYamlCodec());
  }

  get ciZip(): { zip(files: { path: string; bytes: Uint8Array }[]): Uint8Array } {
    return { zip: zipFiles };
  }

  /** The built agent-runner; the bytes are cached after the first read. */
  get ciRunnerBundle(): RunnerBundle {
    return (this._ciRunnerBundle ??= createRunnerBundle(this.config.ciRunnerDir));
  }

  /** PR intent classification (M3): one instance, shared by the intent routes and review runs. */
  get intentService(): IntentService {
    const c = this; // the getters below read the live container
    this._intentService ??= new IntentService({
      repo: new DrizzleIntentRepository(this.db),
      sources: new GitSourceReader({
        github: () => c.github(),
        get git() {
          return c.git;
        },
        fetcher: new SafeFetcher(),
      }),
      classifier: new LlmIntentClassifier({
        resolveModel: (workspaceId) => c.featureModel(workspaceId, 'review_intent'),
        llmFor: (provider) => c.llm(provider),
        logError: (event, err) => this.logger.warn({ event, ...errFields(err) }, 'intent: unawaited failure'),
      }),
      countTokens: (text) => this.tokenizer.count(text),
      hash: (text) => createHash('sha256').update(text).digest('hex'),
      log: (line) => this.logger.info({ intentRun: line }, 'intent classification run'),
      logError: (event, err) => this.logger.warn({ event, ...errFields(err) }, 'intent: unawaited failure'),
    });
    return this._intentService;
  }

  /** Project Context: shared by the module's routes and review runs (reviews reads it through its own port). */
  get projectContextService(): ProjectContextService {
    const c = this; // the getters below read the live container
    this._projectContextService ??= new ProjectContextService({
      repo: new DrizzleProjectContextRepository(this.db),
      repos: new DrizzleRepoLookup(this.db),
      owners: {
        agentExists: async (workspaceId, id) => (await c.agentsRepo.getById(workspaceId, id)) !== undefined,
        skillExists: async (workspaceId, id) => (await c.skillsRepo.getById(workspaceId, id)) !== undefined,
        enabledSkillsForAgent: async (agentId) =>
          (await c.skillsRepo.listEnabledForAgent(agentId)).map((s) => ({ id: s.id, name: s.name })),
      },
      tree: new FsWorkingTreeDocs(),
      commits: new GitCommitDocs(() => c.git),
      countTokens: (text) => this.tokenizer.count(text),
      renderDoc: renderProjectDoc,
    });
    return this._projectContextService;
  }

  /** Blast radius read model: shared by the blast routes and the PR brief. */
  get blastService(): BlastService {
    const c = this; // the repo-intel facade may be overridden after construction
    this._blastService ??= new BlastService({
      repo: new DrizzleBlastRepository(this.db),
      index: {
        state: (repoId) => c.repoIntel.getIndexState(repoId),
        blast: (repoId, files) => c.repoIntel.getBlastRadius(repoId, files),
      },
      enabled: this.config.repoIntelEnabled,
      log: (line) => this.logger.info({ blastRead: line }, 'blast radius read from repo-intel index'),
    });
    return this._blastService;
  }

  /** PR Brief: reads intent, blast, Smart Diff and Project Context through narrow ports (no cross-module imports). */
  get briefService(): BriefService {
    const c = this; // the getters below read the live container
    this._briefService ??= new BriefService({
      repo: new DrizzleBriefRepository(this.db),
      intent: {
        forPull: async (workspaceId, prId) => {
          const { intent } = await c.intentService.get(workspaceId, prId);
          return intent && intent.status === 'ok'
            ? {
                summary: intent.summary,
                inScope: intent.inScope,
                outOfScope: intent.outOfScope,
                headSha: intent.headSha,
                status: intent.status,
              }
            : null;
        },
      },
      blast: {
        forPull: async (workspaceId, prId) => {
          const v = await c.blastService.forPull(workspaceId, prId);
          return {
            summary: v.summary,
            degraded: v.degraded,
            reason: v.reason,
            callerFiles: v.downstream.flatMap((g) => g.callers.map((k) => k.file)),
            symbolFiles: v.changedSymbols.map((s) => s.file),
            changedSymbolCount: v.changedSymbols.length,
            callerCount: v.stats.callers,
          };
        },
      },
      diff: {
        forPull: async (workspaceId, prId) =>
          (await c.reviewService.smartDiff(workspaceId, prId)).groups.flatMap((g) =>
            g.files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions, role: g.role })),
          ),
      },
      context: {
        enabledAgents: async (workspaceId) =>
          (await c.agentsRepo.listEnabled(workspaceId)).map((a) => ({ id: a.id, name: a.name })),
        docsForAgent: async (input) =>
          (await c.projectContextService.resolveForRun(input)).docs.map((d) => ({ path: d.path, text: d.text })),
      },
      issues: new GitHubLinkedIssueReader({
        github: () => c.github(),
        issueRefs: (body, repo) =>
          extractReferences(body, repo).flatMap((r) =>
            r.type === 'issue'
              ? [{ owner: r.owner, name: r.name, number: r.number, relation: r.relation }]
              : [],
          ),
      }),
      generator: new LlmBriefGenerator({
        resolveModel: (workspaceId) => c.featureModel(workspaceId, 'risk_brief'),
        llmFor: (provider) => c.llm(provider),
        logError: (event, err) => this.logBriefError(event, err),
      }),
      model: {
        status: async (workspaceId) => {
          const m = await c.featureModel(workspaceId, 'risk_brief');
          return { provider: m.provider, model: m.model, keyConfigured: await c.hasLlmKey(m.provider) };
        },
      },
      answerSchemaJson: JSON.stringify(toJsonSchema(BriefAnswer, BRIEF_ANSWER_SCHEMA_NAME)),
      countTokens: (text) => this.tokenizer.count(text),
      log: (line) => this.logger.info({ briefRun: line }, 'pr brief generation'),
      logError: (event, err) => this.logBriefError(event, err),
    });
    return this._briefService;
  }

  /** Unawaited brief failures: error name and code only, never the message (it may carry provider text). */
  private logBriefError(event: string, err: unknown): void {
    const e = err as { name?: unknown; code?: unknown } | null;
    this.logger.warn(
      {
        event,
        errorName: typeof e?.name === 'string' ? e.name : undefined,
        errorCode: typeof e?.code === 'string' ? e.code : undefined,
      },
      'brief: unawaited failure',
    );
  }

  get codeIndex(): CodeIndex {
    if (this.overrides.codeIndex) return this.overrides.codeIndex;
    this._codeIndex ??= new RipgrepCodeIndex(this.git);
    return this._codeIndex;
  }

  /**
   * The repo-intel facade (T1.1). All higher-level features (reviews,
   * blast/onboarding migrations, phantom-gate) code against this interface.
   * Tests inject a mock via `ContainerOverrides.repoIntel`.
   */
  get repoIntel(): RepoIntel {
    return this.overrides.repoIntel ?? this.repoIntelService;
  }

  /**
   * The concrete facade + indexer (job handlers live here). Adapters are passed
   * as lazy getters so they are still built on first use, as before.
   */
  get repoIntelService(): RepoIntelService {
    const c = this; // the getters below read the live container
    this._repoIntelService ??= new RepoIntelService({
      repository: new RepoIntelRepository(this.db),
      get git() {
        return c.git;
      },
      get depgraph() {
        return c.depgraph;
      },
      get tokenizer() {
        return c.tokenizer;
      },
      get codeIndex() {
        return c.codeIndex;
      },
      jobs: this.jobs,
      enabled: this.config.repoIntelEnabled,
      indexEvents: this.indexEvents,
    });
    return this._repoIntelService;
  }

  /** Import-graph builder (dependency-cruiser). T3 indexer pipeline only. */
  get depgraph(): DepGraph {
    if (this.overrides.depgraph) return this.overrides.depgraph;
    this._depgraph ??= new DepCruiseGraph();
    return this._depgraph;
  }

  /** Token counter (js-tiktoken) for the repo-map budget search. */
  get tokenizer(): Tokenizer {
    if (this.overrides.tokenizer) return this.overrides.tokenizer;
    this._tokenizer ??= new TiktokenTokenizer();
    return this._tokenizer;
  }

  /**
   * Live OpenRouter pricing for cost attribution. The lister builds a bare
   * OpenRouter provider just for `/models` (no estimator needed) and degrades to
   * `[]` when no key is configured; the static `estimateCost` table is the
   * fallback for OpenAI/Anthropic and a cold/cold-failed cache.
   */
  get priceBook(): PriceBook {
    this._priceBook ??= new PriceBook(async () => {
      try {
        const key = await this.secrets.get('OPENROUTER_API_KEY');
        if (!key) return [];
        return await new OpenRouterProvider(key).listModels();
      } catch {
        return [];
      }
    }, estimateCost);
    return this._priceBook;
  }

  async github(): Promise<GitHubClient> {
    if (this.overrides.github) return this.overrides.github;
    if (this._github) return this._github;
    const token = await this.secrets.get('GITHUB_TOKEN');
    if (!token) throw new ConfigError('GITHUB_TOKEN is not configured');
    this._github = new OctokitGitHubClient(token);
    return this._github;
  }

  /**
   * The provider + model a system LLM feature (conventions, onboarding, …) runs
   * on: the workspace's Settings override, else the registry default.
   */
  async featureModel(workspaceId: string, id: FeatureModelId): Promise<FeatureModelChoice> {
    return resolveFeatureModel(
      { settings: new DrizzleSettingsRepository(this.db), defaults: featureModelDefaults(FEATURE_MODELS) },
      workspaceId,
      id,
    );
  }

  /** In-process index events (repo-intel emits, onboarding listens). */
  get indexEvents(): IndexEvents {
    this._indexEvents ??= new InProcessIndexEvents((event, err) =>
      this.logger.warn({ event, ...errFields(err) }, 'index-events: unawaited failure'),
    );
    return this._indexEvents;
  }

  /** Whether an LLM key for `provider` is available (injected provider or stored secret). */
  async hasLlmKey(provider: Provider): Promise<boolean> {
    if (this.overrides.llm?.[provider]) return true;
    return !!(await this.secrets.get(SECRET_KEY_BY_PROVIDER[provider]));
  }

  /** Resolve an LLM provider by id; constructs from the secret key, cached. */
  async llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    const cached = this.llmCache.get(id);
    if (cached) return cached;
    const provider = await this.buildLlm(id);
    this.llmCache.set(id, provider);
    return provider;
  }

  /**
   * S11 (security hardening) — a provider built from a CANDIDATE key,
   * neither read from nor written to the secrets store and not cached. Used
   * by "Test connection" so a typo is verified before it can overwrite a
   * working key.
   */
  async llmWithKey(id: 'openai' | 'anthropic' | 'openrouter', key: string): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    return this.buildLlm(id, key);
  }

  /** S11 — a GitHub client for a candidate token, not persisted or cached. */
  githubWithToken(token: string): GitHubClient {
    return this.overrides.github ?? new OctokitGitHubClient(token);
  }

  private async buildLlm(
    id: 'openai' | 'anthropic' | 'openrouter',
    keyOverride?: string,
  ): Promise<LLMProvider> {
    if (id === 'openai') {
      const key = keyOverride ?? (await this.secrets.get('OPENAI_API_KEY'));
      if (!key) throw new ConfigError('OPENAI_API_KEY is not configured');
      return new OpenAIProvider(key);
    }
    if (id === 'openrouter') {
      // Single OpenRouter provider lives in reviewer-core (shared with the CI
      // runner); inject the PriceBook so cost attribution uses LIVE OpenRouter
      // prices (with the static table as a fallback) rather than a hardcoded one.
      const key = keyOverride ?? (await this.secrets.get('OPENROUTER_API_KEY'));
      if (!key) throw new ConfigError('OPENROUTER_API_KEY is not configured');
      return new OpenRouterProvider(key, {
        estimateCost: (model, tokensIn, tokensOut) =>
          this.priceBook.estimate(model, tokensIn, tokensOut),
      });
    }
    const key = keyOverride ?? (await this.secrets.get('ANTHROPIC_API_KEY'));
    if (!key) throw new ConfigError('ANTHROPIC_API_KEY is not configured');
    return new AnthropicProvider(key);
  }

  async embedder(): Promise<Embedder> {
    // Injected embedders (tests) always win. Otherwise embeddings are gated by
    // config: when disabled we throw BEFORE constructing the OpenAI client, so
    // the app makes ZERO OpenAI requests. All callers wrap this in try/catch and
    // degrade gracefully (memory/RAG simply returns no hits).
    if (this.overrides.embedder) return this.overrides.embedder;
    if (!this.config.embeddingsEnabled) {
      throw new ConfigError('Embeddings are disabled (set EMBEDDINGS_ENABLED=true to enable memory/RAG)');
    }
    if (this._embedder) return this._embedder;
    const openai = await this.llm('openai');
    this._embedder = new OpenAIEmbedder(openai);
    return this._embedder;
  }

  /**
   * Drop cached provider clients so the next resolve picks up changed secrets.
   * Call after persisting a new API key/PAT via SecretsProvider.set.
   */
  invalidateSecretCaches(): void {
    this.llmCache.clear();
    this._github = undefined;
    this._embedder = undefined;
  }
}
