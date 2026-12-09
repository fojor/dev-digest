import { EvalAgentNotFound, EvalSkillNotFound } from '../domain/errors.js';
import type { AgentConfigReader, SkillEvalSettingsRepository, SkillReader } from '../domain/ports.js';
import { resolveHost } from './owner-config.js';

export interface SkillEvalSettingsDeps {
  skills: SkillReader;
  agents: AgentConfigReader;
  settings: SkillEvalSettingsRepository;
}

export interface SkillEvalSettingsView {
  skillId: string;
  /** The agent a skill run would use right now; null when no agent hosts the skill. */
  hostAgentId: string | null;
  /** True when that agent is the default (first by name linking the skill), not a stored choice. */
  hostAgentIsDefault: boolean;
}

/** Host agent choice of a skill's eval runs (AC-77). */
export class SkillEvalSettingsService {
  constructor(private readonly d: SkillEvalSettingsDeps) {}

  async get(workspaceId: string, skillId: string): Promise<SkillEvalSettingsView> {
    if (!(await this.d.skills.get(workspaceId, skillId))) throw new EvalSkillNotFound();
    const stored = await this.d.settings.getHostAgentId(skillId);
    const storedValid = stored !== null && (await this.d.agents.exists(workspaceId, stored));
    const host = await resolveHost(
      { agents: this.d.agents, skillSettings: this.d.settings },
      workspaceId,
      skillId,
    );
    return { skillId, hostAgentId: host?.id ?? null, hostAgentIsDefault: !storedValid };
  }

  async set(workspaceId: string, skillId: string, hostAgentId: string | null): Promise<SkillEvalSettingsView> {
    if (!(await this.d.skills.get(workspaceId, skillId))) throw new EvalSkillNotFound();
    if (hostAgentId !== null && !(await this.d.agents.exists(workspaceId, hostAgentId))) {
      throw new EvalAgentNotFound();
    }
    await this.d.settings.setHostAgentId(skillId, hostAgentId);
    return this.get(workspaceId, skillId);
  }
}
