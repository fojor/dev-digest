import { EvalNoHostAgent } from '../domain/errors.js';
import { agentConfigCanonical, skillConfigCanonical } from '../domain/fingerprints.js';
import type {
  AgentConfigReader,
  AgentConfigSource,
  Hasher,
  SkillEvalSettingsRepository,
  SkillSource,
} from '../domain/ports.js';
import type { AgentRunConfig, HostAgentConfig, SkillRunConfig } from '../domain/types.js';

/** Frozen config of an agent run, with its fingerprint (AC-16). Skills keep prompt order. */
export function buildAgentConfig(agent: AgentConfigSource, hasher: Hasher): AgentRunConfig {
  const skills = agent.skills.map((s) => ({ id: s.id, name: s.name, version: s.version, body: s.body }));
  const fingerprint = hasher.hash(
    agentConfigCanonical({
      provider: agent.provider,
      model: agent.model,
      systemPrompt: agent.systemPrompt,
      strategy: agent.strategy,
      skills,
    }),
  );
  return {
    kind: 'agent',
    agentVersion: agent.version,
    fingerprint,
    provider: agent.provider,
    model: agent.model,
    strategy: agent.strategy,
    systemPrompt: agent.systemPrompt,
    skills,
  };
}

export function hostOf(agent: AgentConfigSource): HostAgentConfig {
  return {
    id: agent.id,
    name: agent.name,
    version: agent.version,
    provider: agent.provider,
    model: agent.model,
    strategy: agent.strategy,
    systemPrompt: agent.systemPrompt,
  };
}

/** Frozen config of a skill run: the host agent's settings plus this one skill (AC-79). */
export function buildSkillConfig(
  skill: SkillSource,
  host: AgentConfigSource,
  hasher: Hasher,
): SkillRunConfig {
  const hostFingerprint = buildAgentConfig(host, hasher).fingerprint;
  return {
    kind: 'skill',
    skillId: skill.id,
    skillName: skill.name,
    skillVersion: skill.version,
    skillBody: skill.body,
    hostAgent: hostOf(host),
    fingerprint: hasher.hash(
      skillConfigCanonical({
        skillId: skill.id,
        skillVersion: skill.version,
        skillBody: skill.body,
        hostAgentId: host.id,
        hostAgentFingerprint: hostFingerprint,
      }),
    ),
  };
}

/**
 * Host agent of a skill (AC-77): the stored choice when that agent still exists, otherwise the
 * first agent (by name, then id) that links the skill. Undefined when none exists (AC-78).
 */
export async function resolveHost(
  deps: { agents: AgentConfigReader; skillSettings: SkillEvalSettingsRepository },
  workspaceId: string,
  skillId: string,
): Promise<AgentConfigSource | undefined> {
  const storedId = await deps.skillSettings.getHostAgentId(skillId);
  if (storedId) {
    const stored = await deps.agents.get(workspaceId, storedId);
    if (stored) return stored;
  }
  const hosting = await deps.agents.listHostingSkill(workspaceId, skillId);
  const sorted = [...hosting].sort((a, b) => {
    const an = a.name.toLowerCase();
    const bn = b.name.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return sorted[0];
}

export async function requireHost(
  deps: { agents: AgentConfigReader; skillSettings: SkillEvalSettingsRepository },
  workspaceId: string,
  skillId: string,
): Promise<AgentConfigSource> {
  const host = await resolveHost(deps, workspaceId, skillId);
  if (!host) throw new EvalNoHostAgent();
  return host;
}
