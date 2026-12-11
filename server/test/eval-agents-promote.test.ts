import { describe, it, expect } from 'vitest';
import { AgentsService } from '../src/modules/agents/application/agents.service.js';
import { AgentNotFound } from '../src/modules/agents/domain/errors.js';
import { promotedAgent } from '../src/modules/agents/domain/policies.js';
import type { AgentsRepository } from '../src/modules/agents/domain/ports.js';
import type {
  Agent,
  AgentConfigSnapshot,
  AgentVersion,
  PromoteTarget,
  SkillLink,
  SkillLinkInput,
} from '../src/modules/agents/domain/types.js';

const base: Agent = {
  id: 'a1',
  workspaceId: 'w1',
  name: 'Reviewer',
  description: 'desc',
  provider: 'openrouter',
  model: 'model-old',
  systemPrompt: 'old prompt',
  outputSchema: { type: 'object' },
  strategy: 'single-pass',
  ciFailOn: 'major',
  repoIntel: false,
  enabled: false,
  version: 4,
  createdBy: 'u1',
  createdAt: new Date(0),
};

const target: PromoteTarget = {
  provider: 'anthropic',
  model: 'model-new',
  systemPrompt: 'new prompt',
  strategy: 'multi-pass' as Agent['strategy'],
  skillIds: ['s2', 's1'],
};

/** Minimal in-memory repository covering what promote touches. */
class FakeAgents implements Partial<AgentsRepository> {
  agent: Agent | undefined = { ...base };
  versions: AgentVersion[] = [
    { agentId: 'a1', version: 3, config: {} as AgentConfigSnapshot, note: null, createdAt: new Date(0) },
  ];
  links: SkillLink[] = [{ skillId: 'old', order: 0, enabled: true }];

  async getById(ws: string, id: string) {
    return this.agent && this.agent.workspaceId === ws && this.agent.id === id
      ? { ...this.agent }
      : undefined;
  }
  async save(a: Agent) {
    this.agent = { ...a };
    return { ...a };
  }
  async setSkills(_id: string, links: SkillLinkInput[]) {
    this.links = links.map((l, order) => ({ ...l, order }));
  }
  async appendVersion(agentId: string, version: number, config: AgentConfigSnapshot, note?: string | null) {
    this.versions.push({ agentId, version, config, note: note ?? null, createdAt: new Date(0) });
  }
}

function setup() {
  const repo = new FakeAgents();
  const service = new AgentsService({
    agents: repo as unknown as AgentsRepository,
    uow: { run: (fn: (r: { agents: AgentsRepository }) => Promise<unknown>) => fn({ agents: repo as unknown as AgentsRepository }) } as never,
    modelsFor: (() => Promise.reject(new Error('unused'))) as never,
  });
  return { repo, service };
}

describe('promotedAgent policy', () => {
  it('copies provider/model/prompt/strategy, bumps the version, keeps everything else', () => {
    const next = promotedAgent(base, target);
    expect(next).toMatchObject({
      provider: 'anthropic',
      model: 'model-new',
      systemPrompt: 'new prompt',
      version: 5,
      name: 'Reviewer',
      description: 'desc',
      ciFailOn: 'major',
      repoIntel: false,
      enabled: false,
      outputSchema: { type: 'object' },
    });
  });
});

describe('AgentsService.promote', () => {
  it('records version M+1 with the target config and the note (AC-70)', async () => {
    const { repo, service } = setup();
    const res = await service.promote('w1', 'a1', target, 'Promoted from v3');
    expect(res).toEqual({ version: 5 });
    const added = repo.versions.at(-1)!;
    expect(added).toMatchObject({ agentId: 'a1', version: 5, note: 'Promoted from v3' });
    expect(added.config).toMatchObject({ model: 'model-new', systemPrompt: 'new prompt', skills: ['s2', 's1'] });
  });

  it('leaves untouched fields and earlier versions alone (AC-71)', async () => {
    const { repo, service } = setup();
    await service.promote('w1', 'a1', target, 'Promoted from v3');
    expect(repo.agent).toMatchObject({
      name: 'Reviewer',
      description: 'desc',
      ciFailOn: 'major',
      repoIntel: false,
      enabled: false,
      outputSchema: { type: 'object' },
    });
    expect(repo.versions[0]).toMatchObject({ version: 3, note: null });
    expect(repo.versions).toHaveLength(2);
  });

  it('replaces the skill set in the given order, all enabled (AC-72 input)', async () => {
    const { repo, service } = setup();
    await service.promote('w1', 'a1', target, 'n');
    expect(repo.links).toEqual([
      { skillId: 's2', order: 0, enabled: true },
      { skillId: 's1', order: 1, enabled: true },
    ]);
  });

  it('throws AgentNotFound for another workspace', async () => {
    const { service } = setup();
    await expect(service.promote('w2', 'a1', target, 'n')).rejects.toBeInstanceOf(AgentNotFound);
  });
});
