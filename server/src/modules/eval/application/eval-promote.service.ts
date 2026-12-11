import { EvalPromoteNotAllowed, EvalRunNotFound } from '../domain/errors.js';
import type {
  AgentConfigReader,
  Hasher,
  AgentPromoter,
  EvalRunsRepository,
  SkillReader,
  SkillRestorer,
} from '../domain/ports.js';
import type { AgentRunConfig, EvalRun, RunConfig, SkillRunConfig } from '../domain/types.js';
import { buildAgentConfig, buildSkillConfig } from './owner-config.js';

export interface PromotePreview {
  runId: string;
  /** The run's configuration equals the current one: nothing to promote (AC-69). */
  isCurrent: boolean;
  frozen: RunConfig;
  current: RunConfig;
  /** Skills of the run that no longer exist; they are left out of the promoted version (AC-72). */
  omittedSkills: { id: string; name: string }[];
  /** Skills that exist at another version than the run used; promote cannot roll them back (AC-72). */
  skillsNotRolledBack: { id: string; name: string; frozenVersion: number; currentVersion: number }[];
}

export interface PromoteOutcome {
  kind: 'agent' | 'skill';
  /** The promoted run and its owner, so the response is built from this one result. */
  runId: string;
  ownerId: string;
  newVersion: number;
  note: string;
  omittedSkills: PromotePreview['omittedSkills'];
  skillsNotRolledBack: PromotePreview['skillsNotRolledBack'];
}

export interface EvalPromoteDeps {
  runs: EvalRunsRepository;
  agents: AgentConfigReader;
  skills: SkillReader;
  promoter: AgentPromoter;
  restorer: SkillRestorer;
  hasher: Hasher;
}

/**
 * Promote vN / sN (AC-69..AC-74). Reads runs and current owners, writes only through the
 * promoter / restorer ports; eval cases and runs are never touched (AC-71).
 */
export class EvalPromoteService {
  constructor(private readonly d: EvalPromoteDeps) {}

  async preview(workspaceId: string, runId: string): Promise<PromotePreview> {
    const run = await this.load(workspaceId, runId);
    return run.config.kind === 'agent'
      ? this.agentPreview(workspaceId, run, run.config)
      : this.skillPreview(workspaceId, run, run.config);
  }

  async promote(workspaceId: string, runId: string): Promise<PromoteOutcome> {
    const run = await this.load(workspaceId, runId);
    if (run.config.kind === 'agent') {
      const cfg = run.config;
      const preview = await this.agentPreview(workspaceId, run, cfg);
      if (preview.isCurrent) throw new EvalPromoteNotAllowed('the run equals the current configuration');
      const omitted = new Set(preview.omittedSkills.map((s) => s.id));
      const note = `Promoted from v${cfg.agentVersion}`;
      const { newVersion } = await this.d.promoter.promote(
        workspaceId,
        run.owner.id,
        {
          provider: cfg.provider,
          model: cfg.model,
          systemPrompt: cfg.systemPrompt,
          strategy: cfg.strategy,
          skillIds: cfg.skills.filter((s) => !omitted.has(s.id)).map((s) => s.id),
        },
        note,
      );
      return {
        kind: 'agent',
        runId: run.id,
        ownerId: run.owner.id,
        newVersion,
        note,
        omittedSkills: preview.omittedSkills,
        skillsNotRolledBack: preview.skillsNotRolledBack,
      };
    }

    const cfg = run.config;
    const preview = await this.skillPreview(workspaceId, run, cfg);
    if (preview.isCurrent) throw new EvalPromoteNotAllowed('the run equals the current skill version');
    const { newVersion } = await this.d.restorer.restoreVersion(workspaceId, run.owner.id, cfg.skillVersion);
    return {
      kind: 'skill',
      runId: run.id,
      ownerId: run.owner.id,
      newVersion,
      note: `Restored from v${cfg.skillVersion}`,
      omittedSkills: [],
      skillsNotRolledBack: [],
    };
  }

  private async load(workspaceId: string, runId: string): Promise<EvalRun> {
    const run = await this.d.runs.getById(workspaceId, runId);
    if (!run) throw new EvalRunNotFound();
    if (run.scope !== 'full' || run.status !== 'completed') {
      throw new EvalPromoteNotAllowed('only a completed full run can be promoted');
    }
    return run;
  }

  private async agentPreview(
    workspaceId: string,
    run: EvalRun,
    frozen: AgentRunConfig,
  ): Promise<PromotePreview> {
    const agent = await this.d.agents.get(workspaceId, run.owner.id);
    if (!agent) throw new EvalPromoteNotAllowed('the agent no longer exists');
    const current = buildAgentConfig(agent, this.d.hasher);

    const omittedSkills: PromotePreview['omittedSkills'] = [];
    const skillsNotRolledBack: PromotePreview['skillsNotRolledBack'] = [];
    for (const s of frozen.skills) {
      const now = await this.d.skills.get(workspaceId, s.id);
      if (!now) omittedSkills.push({ id: s.id, name: s.name });
      else if (now.version !== s.version) {
        skillsNotRolledBack.push({ id: s.id, name: s.name, frozenVersion: s.version, currentVersion: now.version });
      }
    }
    return {
      runId: run.id,
      isCurrent: frozen.fingerprint === current.fingerprint,
      frozen,
      current,
      omittedSkills,
      skillsNotRolledBack,
    };
  }

  private async skillPreview(
    workspaceId: string,
    run: EvalRun,
    frozen: SkillRunConfig,
  ): Promise<PromotePreview> {
    const skill = await this.d.skills.get(workspaceId, run.owner.id);
    if (!skill) throw new EvalPromoteNotAllowed('the skill no longer exists');
    const host = await this.d.agents.get(workspaceId, frozen.hostAgent.id);
    const current: SkillRunConfig = host
      ? buildSkillConfig(skill, host, this.d.hasher)
      : { ...frozen, skillName: skill.name, skillVersion: skill.version, skillBody: skill.body };
    return {
      runId: run.id,
      // Restoring promotes the skill text only, so "current" means the same version and body.
      isCurrent: skill.version === frozen.skillVersion && skill.body === frozen.skillBody,
      frozen,
      current,
      omittedSkills: [],
      skillsNotRolledBack: [],
    };
  }
}
