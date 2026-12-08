import type {
  AgentContext,
  ContextDoc,
  ContextDocContent,
  ContextListing,
  SkillContext,
} from '@devdigest/shared';
import type {
  AgentContextView,
  ContextSnapshot,
  DocContent,
  ProjectDocInfo,
  SkillContextView,
} from '../domain/types.js';

export function presentDoc(d: ProjectDocInfo): ContextDoc {
  return {
    path: d.path,
    folder: d.folder,
    type: d.type,
    tokens: d.tokens,
    readable: d.readable,
    uncommitted: d.uncommitted,
    used_by: { agents: d.usedBy.agents, skills: d.usedBy.skills },
  };
}

export function presentListing(s: ContextSnapshot): ContextListing {
  return {
    repo_id: s.repoId,
    status: s.status,
    roots: s.roots,
    roots_default: s.rootsDefault,
    scanned_at: s.scannedAt ? s.scannedAt.toISOString() : null,
    docs: s.docs.map(presentDoc),
  };
}

export function presentContent(c: DocContent): ContextDocContent {
  return { path: c.path, type: c.type, content: c.content, tokens: c.tokens, uncommitted: c.uncommitted };
}

export function presentAgentContext(v: AgentContextView): AgentContext {
  return {
    repo_id: v.repoId,
    attached: v.attached,
    inherited: v.inherited.map((i) => ({
      path: i.path,
      state: i.state,
      skill_id: i.skillId,
      skill_name: i.skillName,
    })),
  };
}

export function presentSkillContext(v: SkillContextView): SkillContext {
  return { repo_id: v.repoId, attached: v.attached };
}
