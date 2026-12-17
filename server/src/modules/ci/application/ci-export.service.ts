import type {
  CiInstallRequest,
  CiInstallResult,
  CiPreview,
  CiPreviewRequest,
  CiTargetCheck,
  CiWorkflowCheck,
} from '@devdigest/shared';
import { RepoNotFound } from '../../_shared/domain/errors.js';
import {
  CiAgentNotFound,
  CiInstallFailed,
  CiModelNotOnOpenRouter,
  CiNoTriggers,
  CiReplaceNotConfirmed,
  CiRunnerBundleMissing,
  CiWorkflowUnsafe,
} from '../domain/errors.js';
import {
  AGENTS_DIR,
  buildFileSet,
  buildManifestInput,
  replacedPaths,
  slugify,
  uniqueSlugs,
} from '../domain/files.js';
import { toOpenRouterId } from '../domain/model-map.js';
import type {
  CiAgentSource,
  CiGitHub,
  CiInstallationsRepository,
  CiRepoRef,
  CiRepoSource,
  Clock,
  ManifestCodec,
  RunnerBundle,
  YamlCodec,
  ZipWriter,
} from '../domain/ports.js';
import { otherAgent } from '../domain/states.js';
import type {
  AgentForExport,
  CiFileSet,
  ExportChoices,
  GhResult,
  RepoForExport,
} from '../domain/types.js';
import { checkWorkflowText } from '../domain/workflow-safety.js';
import { CI_CHECK_NAME, EXPORT_BRANCH, WORKFLOW_PATH, renderWorkflow } from '../domain/workflow.js';
import { toInstallationView } from './views.js';

export interface CiExportDeps {
  installs: CiInstallationsRepository;
  agents: CiAgentSource;
  repos: CiRepoSource;
  github: CiGitHub;
  yaml: YamlCodec;
  manifest: ManifestCodec;
  zip: ZipWriter;
  runner: RunnerBundle;
  clock: Clock;
}

interface BuiltExport {
  agent: AgentForExport;
  repo: RepoForExport;
  ref: CiRepoRef;
  openrouterId: string;
  fileSet: CiFileSet;
  workflowEdited: boolean;
}

const PR_TITLE = 'Add DevDigest CI review';
const PR_BODY = [
  'Adds the DevDigest review agent to this repository.',
  '',
  '- `.devdigest/agents/` and `.devdigest/skills/` — the agent configuration',
  '- `.devdigest/runner/index.js` — the bundled CI runner',
  '- `.github/workflows/devdigest-review.yml` — runs the review on pull requests',
  '',
  'Add the `OPENROUTER_API_KEY` repository secret before the first run.',
].join('\n');
const MANIFEST_MAX_BYTES = 64 * 1024;

function unwrap<T>(r: GhResult<T>): T {
  if (!r.ok) throw new CiInstallFailed(r.reason);
  return r.value;
}

export class CiExportService {
  constructor(private readonly deps: CiExportDeps) {}

  /** Wizard step 1 facts for a repo pick (AC3, AC41, AC42, AC44, AC46, AC48). GitHub failures degrade to "unknown". */
  async target(workspaceId: string, agentId: string, repoId: string): Promise<CiTargetCheck> {
    const agent = await this.requireAgent(workspaceId, agentId);
    const repo = await this.requireRepo(workspaceId, repoId);
    const ref = toRef(repo);

    let visibility: CiTargetCheck['repo']['visibility'] = 'unknown';
    let defaultBranch = repo.defaultBranch;
    const info = await this.safe(() => this.deps.github.getRepoInfo(ref));
    if (info?.ok) {
      visibility = info.value.visibility;
      defaultBranch = info.value.defaultBranch;
    }

    const names = await this.safe(() => this.deps.github.listActionsSecretNames(ref));
    const secret: CiTargetCheck['secrets']['OPENROUTER_API_KEY'] =
      names == null ? 'unknown' : names.includes('OPENROUTER_API_KEY') ? 'set' : 'not_set';

    return {
      repo: { id: repo.id, full_name: repo.fullName, default_branch: defaultBranch, visibility },
      model: {
        provider: agent.provider,
        model: agent.model,
        openrouter_id: toOpenRouterId(agent.provider, agent.model),
      },
      other_agent: await this.findOtherAgent(workspaceId, agent, repo, defaultBranch),
      secrets: { OPENROUTER_API_KEY: secret },
      check_name: CI_CHECK_NAME,
    };
  }

  /** Files the export would create. Makes no GitHub call (NFR3). */
  async preview(workspaceId: string, agentId: string, req: CiPreviewRequest): Promise<CiPreview> {
    const built = await this.build(workspaceId, agentId, req);
    return {
      files: built.fileSet.files.map((f) => ({
        path: f.path,
        kind: f.kind,
        editable: f.editable,
        contents: f.text,
        size_bytes: f.bytes.byteLength,
        runner_version: f.runnerVersion,
      })),
    };
  }

  checkWorkflow(text: string): CiWorkflowCheck {
    return checkWorkflowText(text, this.deps.yaml);
  }

  /** Commit the export to `devdigest/ci` and open or update its PR (AC13–AC15). */
  async install(workspaceId: string, agentId: string, req: CiInstallRequest): Promise<CiInstallResult> {
    const built = await this.build(workspaceId, agentId, req);
    const { agent, repo, ref } = built;
    await this.requireReplaceConfirmed(workspaceId, built, req.confirm_replace);

    const info = unwrap(await this.deps.github.getRepoInfo(ref));
    const existing = await this.defaultBranchFiles(ref, info.defaultBranch);
    unwrap(
      await this.deps.github.commitFiles(ref, {
        branch: EXPORT_BRANCH,
        base: info.defaultBranch,
        message: PR_TITLE,
        files: built.fileSet.files.map((f) => ({
          path: f.path,
          contents: f.text ?? new TextDecoder().decode(f.bytes),
        })),
        deletePaths: replacedPaths(existing, built.fileSet),
        resetToBase: true,
      }),
    );

    const open = unwrap(await this.deps.github.findOpenPr(ref, EXPORT_BRANCH));
    const pr =
      open ??
      unwrap(
        await this.deps.github.openPullRequest(ref, {
          title: PR_TITLE,
          head: EXPORT_BRANCH,
          base: info.defaultBranch,
          body: PR_BODY,
        }),
      );

    const installation = await this.deps.installs.upsert({
      workspaceId,
      agentId,
      repoId: repo.id,
      repo: repo.fullName,
      state: 'pr_open',
      exportedVersion: agent.version,
      exportedFailOn: agent.ciFailOn,
      exportedAgentName: agent.name,
      choices: choicesOf(req, 'pr'),
      prNumber: pr.number,
      prUrl: pr.url,
      ingestAfter: this.deps.clock.now(),
    });
    return {
      installation: toInstallationView(installation, agent, null, null),
      pr_url: pr.url,
      pr_number: pr.number,
      updated_existing_pr: open !== null,
    };
  }

  /** The same file set as a zip; records a `manual` installation (AC16, AC17). */
  async zip(
    workspaceId: string,
    agentId: string,
    req: CiInstallRequest,
  ): Promise<{ fileName: string; bytes: Uint8Array }> {
    const built = await this.build(workspaceId, agentId, req);
    await this.requireReplaceConfirmed(workspaceId, built, req.confirm_replace);
    const { agent, repo } = built;
    await this.deps.installs.upsert({
      workspaceId,
      agentId,
      repoId: repo.id,
      repo: repo.fullName,
      state: 'manual',
      exportedVersion: agent.version,
      exportedFailOn: agent.ciFailOn,
      exportedAgentName: agent.name,
      choices: choicesOf(req, 'zip'),
      prNumber: null,
      prUrl: null,
      ingestAfter: this.deps.clock.now(),
    });
    return {
      fileName: `devdigest-ci-${slugify(repo.name)}.zip`,
      bytes: this.deps.zip.zip(built.fileSet.files.map((f) => ({ path: f.path, bytes: f.bytes }))),
    };
  }

  // ---------- internals ----------

  private async requireAgent(workspaceId: string, agentId: string): Promise<AgentForExport> {
    const agent = await this.deps.agents.get(workspaceId, agentId);
    if (!agent) throw new CiAgentNotFound();
    return agent;
  }

  /** Only repositories imported into the workspace may be targeted (UT6). */
  private async requireRepo(workspaceId: string, repoId: string): Promise<RepoForExport> {
    const repo = await this.deps.repos.get(workspaceId, repoId);
    if (!repo) throw new RepoNotFound();
    return repo;
  }

  private async build(
    workspaceId: string,
    agentId: string,
    req: { repo_id: string; triggers: ExportChoices['triggers']; post_as: ExportChoices['post_as']; workflow?: string },
  ): Promise<BuiltExport> {
    const agent = await this.requireAgent(workspaceId, agentId);
    const repo = await this.requireRepo(workspaceId, req.repo_id);
    if (req.triggers.length === 0) throw new CiNoTriggers();
    const openrouterId = toOpenRouterId(agent.provider, agent.model);
    if (!openrouterId) throw new CiModelNotOnOpenRouter(agent.provider, agent.model);
    const runner = await this.deps.runner.read();
    if (!runner) throw new CiRunnerBundleMissing();

    const workflowEdited = req.workflow !== undefined;
    if (req.workflow !== undefined) {
      const check = checkWorkflowText(req.workflow, this.deps.yaml);
      if (check.errors.length > 0) throw new CiWorkflowUnsafe(check.errors);
    }
    const workflowText = req.workflow ?? renderWorkflow({ triggers: req.triggers, postAs: req.post_as });

    const slugs = uniqueSlugs(agent.skills.map((s) => s.name));
    const manifestText = this.deps.manifest.render(buildManifestInput(agent, openrouterId, slugs));
    const fileSet = buildFileSet({
      agentSlug: slugify(agent.name),
      manifestText,
      skills: agent.skills.map((s, i) => ({ slug: slugs[i]!, body: s.body })),
      runner: { bytes: runner.bytes, version: runner.version },
      workflowText,
      workflowPath: WORKFLOW_PATH,
    });
    return { agent, repo, ref: toRef(repo), openrouterId, fileSet, workflowEdited };
  }

  private async requireReplaceConfirmed(
    workspaceId: string,
    built: BuiltExport,
    confirmed: boolean,
  ): Promise<void> {
    if (confirmed) return;
    const other = await this.findOtherAgent(workspaceId, built.agent, built.repo, built.repo.defaultBranch);
    if (other) throw new CiReplaceNotConfirmed(other.name);
  }

  /** Another agent in the repo: a live installation first, else a manifest on the default branch (AC42). */
  private async findOtherAgent(
    workspaceId: string,
    agent: AgentForExport,
    repo: RepoForExport,
    defaultBranch: string,
  ): Promise<CiTargetCheck['other_agent']> {
    const installs = await this.deps.installs.listByRepo(workspaceId, repo.fullName);
    const inst = otherAgent(installs, agent.id, repo.fullName);
    if (inst) return { name: inst.exportedAgentName, source: 'installation' };

    const ref = toRef(repo);
    const entries = await this.safe(() =>
      this.deps.github.listDirectory(ref, AGENTS_DIR.replace(/\/$/, ''), defaultBranch),
    );
    for (const e of entries ?? []) {
      if (e.type !== 'file' || !/\.ya?ml$/.test(e.name)) continue;
      const text = await this.safe(() =>
        this.deps.github.readTextFile(ref, e.path, MANIFEST_MAX_BYTES, defaultBranch),
      );
      if (text == null) continue;
      const parsed = this.deps.yaml.parseWithLines(text);
      const name =
        parsed.ok && typeof parsed.value === 'object' && parsed.value !== null
          ? (parsed.value as { name?: unknown }).name
          : undefined;
      if (typeof name === 'string' && name !== agent.name) return { name, source: 'default_branch' };
    }
    return null;
  }

  /** Agent and skill files on the default branch (for the AC42 deletions). */
  private async defaultBranchFiles(ref: CiRepoRef, branch: string): Promise<string[]> {
    const dirs = ['.devdigest/agents', '.devdigest/skills'];
    const lists = await Promise.all(
      dirs.map((d) => this.safe(() => this.deps.github.listDirectory(ref, d, branch))),
    );
    return lists.flatMap((l) => (l ?? []).filter((e) => e.type === 'file').map((e) => e.path));
  }

  private async safe<T>(fn: () => Promise<T>): Promise<T | null> {
    try {
      return await fn();
    } catch {
      return null;
    }
  }
}

function toRef(repo: RepoForExport): CiRepoRef {
  return { owner: repo.owner, name: repo.name };
}

function choicesOf(
  req: { triggers: ExportChoices['triggers']; post_as: ExportChoices['post_as']; workflow?: string },
  method: ExportChoices['install_method'],
): ExportChoices {
  return {
    triggers: req.triggers,
    post_as: req.post_as,
    install_method: method,
    workflow_override: req.workflow ?? null,
  };
}
