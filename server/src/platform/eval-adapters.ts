import { createHash } from 'node:crypto';
import { reviewPullRequest } from '@devdigest/reviewer-core';
import type { AgentsRepository } from '../modules/agents/domain/ports.js';
import type { Agent } from '../modules/agents/domain/types.js';
import type { SkillsRepository } from '../modules/skills/domain/ports.js';
import type { FindingSource as ReviewFindingSource } from '../modules/reviews/domain/types.js';
import type {
  AgentConfigReader,
  AgentConfigSource,
  Clock,
  EvalEngine,
  FindingSource,
  FindingSourceReader,
  Hasher,
  SkillReader,
} from '../modules/eval/domain/ports.js';

/**
 * Adapters that turn other modules' services / repositories into the narrow
 * ports the eval module declares. Eval never imports another module; this
 * file (composition-root side) is where the two meet.
 */

export const sha256Hasher: Hasher = { hash: (text) => createHash('sha256').update(text).digest('hex') };

export const systemClock: Clock = { now: () => new Date() };

/** The later of accepted_at / dismissed_at decides the label (edge case in the spec). */
function decisionOf(f: ReviewFindingSource['finding']): Pick<FindingSource, 'decision' | 'decidedAt'> {
  const { acceptedAt, dismissedAt } = f;
  if (acceptedAt && dismissedAt) {
    return dismissedAt.getTime() > acceptedAt.getTime()
      ? { decision: 'dismissed', decidedAt: dismissedAt }
      : { decision: 'accepted', decidedAt: acceptedAt };
  }
  if (acceptedAt) return { decision: 'accepted', decidedAt: acceptedAt };
  if (dismissedAt) return { decision: 'dismissed', decidedAt: dismissedAt };
  return { decision: null, decidedAt: null };
}

export function makeFindingSourceReader(reviews: {
  findingSource(workspaceId: string, findingId: string): Promise<ReviewFindingSource>;
}): FindingSourceReader {
  return {
    async load(workspaceId, findingId) {
      let src: ReviewFindingSource;
      try {
        src = await reviews.findingSource(workspaceId, findingId);
      } catch (err) {
        if ((err as { code?: unknown } | null)?.code === 'finding_not_found') return undefined;
        throw err;
      }
      return {
        findingId: src.finding.id,
        reviewId: src.review.id,
        agentId: src.review.agentId,
        skillId: src.finding.skillId,
        ...decisionOf(src.finding),
        file: src.finding.file,
        startLine: src.finding.startLine,
        endLine: src.finding.endLine,
        title: src.finding.title,
        severity: src.finding.severity,
        category: src.finding.category,
        rationale: src.finding.rationale,
        // The findings table has no evidence column yet (plan R6): only the finding's own file is captured.
        evidenceFiles: [],
        pr: {
          repo: `${src.repo.owner}/${src.repo.name}`,
          number: src.pull.number,
          title: src.pull.title,
          ...(src.pull.body ? { body: src.pull.body } : {}),
          base: src.pull.base,
          headSha: src.pull.headSha,
        },
        diff: src.diffRaw,
      };
    },
  };
}

export function makeAgentConfigReader(agents: AgentsRepository, skills: SkillsRepository): AgentConfigReader {
  const toSource = async (agent: Agent): Promise<AgentConfigSource> => {
    const [linked, version] = await Promise.all([
      skills.listEnabledForAgent(agent.id),
      agents.getVersion(agent.id, agent.version),
    ]);
    return {
      id: agent.id,
      name: agent.name,
      version: agent.version,
      enabled: agent.enabled,
      provider: agent.provider,
      model: agent.model,
      strategy: agent.strategy,
      systemPrompt: agent.systemPrompt,
      skills: linked.map((s) => ({ id: s.id, name: s.name, version: s.version, body: s.body })),
      versionNote: version?.note ?? null,
    };
  };
  return {
    async get(workspaceId, agentId) {
      const agent = await agents.getById(workspaceId, agentId);
      return agent ? toSource(agent) : undefined;
    },
    async listEnabled(workspaceId) {
      return Promise.all((await agents.listEnabled(workspaceId)).map(toSource));
    },
    async listAll(workspaceId) {
      return Promise.all((await agents.list(workspaceId)).map(toSource));
    },
    async listHostingSkill(workspaceId, skillId) {
      const hosting: Agent[] = [];
      for (const agent of await agents.list(workspaceId)) {
        const links = await agents.skillLinks(agent.id);
        if (links.some((l) => l.skillId === skillId)) hosting.push(agent);
      }
      hosting.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id));
      return Promise.all(hosting.map(toSource));
    },
    async exists(workspaceId, agentId) {
      return (await agents.getById(workspaceId, agentId)) !== undefined;
    },
  };
}

export function makeSkillReader(skills: SkillsRepository): SkillReader {
  return {
    async get(workspaceId, skillId) {
      const s = await skills.getById(workspaceId, skillId);
      return s ? { id: s.id, name: s.name, version: s.version, body: s.body } : undefined;
    },
  };
}

/**
 * The review engine as the eval executor sees it. Only the frozen values reach
 * `reviewPullRequest`: never memory, project docs, callers, repo map or intent (AC-18).
 */
export function makeEvalEngine(): EvalEngine {
  return {
    async review(input) {
      const outcome = await reviewPullRequest({
        systemPrompt: input.systemPrompt,
        model: input.model,
        strategy: input.strategy,
        skills: input.skills,
        diff: input.diff,
        prDescription: input.prDescription,
        task: input.task,
        llm: input.llm,
        sessionId: input.sessionId,
      });
      return {
        findings: outcome.review.findings.map((f) => ({
          file: f.file,
          startLine: f.start_line,
          endLine: f.end_line,
          title: f.title,
          severity: f.severity,
          category: f.category,
          rationale: f.rationale,
        })),
        dropped: outcome.dropped.map((d) => ({
          finding: {
            file: d.finding.file,
            startLine: d.finding.start_line,
            endLine: d.finding.end_line,
            title: d.finding.title,
          },
          reason: d.reason,
        })),
        tokensIn: outcome.tokensIn,
        tokensOut: outcome.tokensOut,
        costUsd: outcome.costUsd,
      };
    },
  };
}
