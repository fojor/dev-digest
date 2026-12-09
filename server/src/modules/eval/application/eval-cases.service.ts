import type { Finding, UnifiedDiff } from '@devdigest/shared';
import {
  EvalAgentNotFound,
  EvalCaseExists,
  EvalCaseNotFound,
  EvalContradictoryExpectations,
  EvalDiffTooLarge,
  EvalDiffUnavailable,
  EvalFindingNotEligible,
  EvalFindingNotFound,
  EvalInvalidExpectations,
  EvalSkillNotFound,
} from '../domain/errors.js';
import { filesMissingFromDiff, findContradictions, structuralIssues } from '../domain/expectations.js';
import type {
  AgentConfigReader,
  CaseLastResult,
  DiffParser,
  EvalCasePatch,
  EvalCasesRepository,
  FindingSource,
  FindingSourceReader,
  SkillReader,
  Clock,
} from '../domain/ports.js';
import { normalizePath } from '../domain/scoring.js';
import type {
  CaseStatus,
  EvalCase,
  EvalCaseInputSnapshot,
  Expectation,
  OwnerRef,
} from '../domain/types.js';
import {
  MAX_DIFF_BYTES,
  diffByteLength,
  diffFilePaths,
  restrictDiff,
  slugify,
} from './capture.js';

/** Shape of reviewer-core `groundFindings`; injected so this ring never imports platform code. */
export type GroundFn = (
  findings: Finding[],
  diff: UnifiedDiff,
) => { kept: Finding[]; dropped: { finding: Finding; reason: string }[] };

export type DraftWarning = 'diff_unavailable' | 'diff_too_large' | 'anchor_outside_diff';

export interface OwnerOption {
  kind: OwnerRef['kind'];
  id: string;
  name: string;
}

/** Pre-filled, unsaved case (AC-3). */
export interface EvalCaseDraft {
  name: string;
  status: CaseStatus;
  owner: OwnerRef;
  ownerOptions: OwnerOption[];
  input: EvalCaseInputSnapshot;
  expectations: Expectation[];
  notes?: string;
  sourceFindingId: string;
  warnings: DraftWarning[];
}

export interface EvalCaseView extends EvalCase {
  lastResult?: CaseLastResult;
}

export interface CreateEvalCaseInput {
  owner: OwnerRef;
  name: string;
  status?: CaseStatus;
  input: EvalCaseInputSnapshot;
  expectations: Expectation[];
  notes?: string;
  sourceFindingId?: string;
}

export interface UpdateEvalCaseInput {
  name?: string;
  expectations?: Expectation[];
  notes?: string;
  status?: 'confirmed';
}

export interface EvalCasesDeps {
  cases: EvalCasesRepository;
  findings: FindingSourceReader;
  agents: Pick<AgentConfigReader, 'get'>;
  skills: SkillReader;
  parseDiff: DiffParser['parse'];
  ground: GroundFn;
  clock: Clock;
}

export class EvalCasesService {
  constructor(private readonly d: EvalCasesDeps) {}

  /** Read-only: nothing is persisted until the user saves (AC-3). */
  async draftFromFinding(workspaceId: string, findingId: string): Promise<EvalCaseDraft> {
    const src = await this.d.findings.load(workspaceId, findingId);
    if (!src) throw new EvalFindingNotFound();
    if (!src.decision) throw new EvalFindingNotEligible('the finding is neither accepted nor dismissed');
    if (!src.agentId) throw new EvalFindingNotEligible('the finding has no agent');
    const agent = await this.d.agents.get(workspaceId, src.agentId);
    if (!agent) throw new EvalFindingNotEligible('the agent no longer exists');

    const ownerOptions: OwnerOption[] = [{ kind: 'agent', id: agent.id, name: agent.name }];
    if (src.skillId) {
      const skill = await this.d.skills.get(workspaceId, src.skillId);
      if (skill) ownerOptions.push({ kind: 'skill', id: skill.id, name: skill.name });
    }

    const expectation = this.anchorOf(src);
    const warnings: DraftWarning[] = [];
    const input = this.snapshotOf(src, warnings);
    if (input.files.length > 0 && !this.groundsAll([expectation], input.diff)) {
      warnings.push('anchor_outside_diff');
    }

    return {
      name: slugify(src.title),
      status: src.decision === 'accepted' ? 'confirmed' : 'draft',
      owner: { kind: 'agent', id: agent.id },
      ownerOptions,
      input,
      expectations: [expectation],
      sourceFindingId: src.findingId,
      warnings,
    };
  }

  async create(workspaceId: string, body: CreateEvalCaseInput): Promise<EvalCaseView> {
    await this.assertOwner(workspaceId, body.owner);
    this.validate(body.expectations, body.input);
    const status: CaseStatus =
      body.status ?? (body.expectations.every((e) => e.kind === 'must_not_flag') ? 'draft' : 'confirmed');
    const res = await this.d.cases.create({
      workspaceId,
      owner: body.owner,
      name: body.name,
      status,
      input: body.input,
      expectations: body.expectations,
      notes: body.notes,
      sourceFindingId: body.sourceFindingId,
    });
    if ('conflict' in res) throw new EvalCaseExists(res.conflict);
    return res.case;
  }

  async get(workspaceId: string, id: string): Promise<EvalCaseView> {
    const found = await this.d.cases.getById(workspaceId, id);
    if (!found) throw new EvalCaseNotFound();
    const last = (await this.d.cases.lastResults([id])).get(id);
    return last ? { ...found, lastResult: last } : found;
  }

  async listByOwner(workspaceId: string, owner: OwnerRef): Promise<EvalCaseView[]> {
    await this.assertOwner(workspaceId, owner);
    const list = await this.d.cases.listByOwner(workspaceId, owner);
    const last = await this.d.cases.lastResults(list.map((c) => c.id));
    return list.map((c) => {
      const r = last.get(c.id);
      return r ? { ...c, lastResult: r } : c;
    });
  }

  /** Only name / expectations / notes / status->confirmed; the frozen input is never touched (AC-13). */
  async update(workspaceId: string, id: string, body: UpdateEvalCaseInput): Promise<EvalCaseView> {
    const existing = await this.d.cases.getById(workspaceId, id);
    if (!existing) throw new EvalCaseNotFound();
    if (body.expectations) this.validate(body.expectations, existing.input);
    const patch: EvalCasePatch = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.expectations !== undefined) patch.expectations = body.expectations;
    if (body.notes !== undefined) patch.notes = body.notes;
    if (body.status === 'confirmed') patch.status = 'confirmed';
    const updated = await this.d.cases.update(workspaceId, id, patch);
    if (!updated) throw new EvalCaseNotFound();
    return this.get(workspaceId, id);
  }

  async confirm(workspaceId: string, id: string): Promise<EvalCaseView> {
    return this.update(workspaceId, id, { status: 'confirmed' });
  }

  /** Past run results keep their frozen copy; only the case row goes (AC-14). */
  async delete(workspaceId: string, id: string): Promise<void> {
    const ok = await this.d.cases.delete(workspaceId, id);
    if (!ok) throw new EvalCaseNotFound();
  }

  linksForFindings(workspaceId: string, findingIds: string[]) {
    return this.d.cases.linksForFindings(workspaceId, findingIds);
  }

  // ---------- helpers ----------

  private async assertOwner(workspaceId: string, owner: OwnerRef): Promise<void> {
    if (owner.kind === 'agent') {
      if (!(await this.d.agents.get(workspaceId, owner.id))) throw new EvalAgentNotFound();
    } else if (!(await this.d.skills.get(workspaceId, owner.id))) {
      throw new EvalSkillNotFound();
    }
  }

  /** The later of the two decision timestamps already decided `decision` (see FindingSource). */
  private anchorOf(src: FindingSource): Expectation {
    return {
      kind: src.decision === 'accepted' ? 'must_find' : 'must_not_flag',
      file: src.file,
      startLine: src.startLine,
      endLine: src.endLine,
      severity: src.severity,
      category: src.category,
      title: src.title,
    };
  }

  /** Freeze the diff of the finding's file plus its evidence files (AC-4). */
  private snapshotOf(src: FindingSource, warnings: DraftWarning[]): EvalCaseInputSnapshot {
    const wanted = [src.file, ...src.evidenceFiles];
    const diff = restrictDiff(src.diff, wanted);
    const meta = {
      repo: src.pr.repo,
      prNumber: src.pr.number,
      title: src.pr.title,
      ...(src.pr.body !== undefined ? { body: src.pr.body } : {}),
      base: src.pr.base,
      headSha: src.pr.headSha,
      sourceReviewId: src.reviewId,
      sourceFindingId: src.findingId,
    };
    if (diff === '') {
      warnings.push('diff_unavailable');
      return { diff: '', files: [], meta };
    }
    if (diffByteLength(diff) > MAX_DIFF_BYTES) warnings.push('diff_too_large');
    return { diff, files: diffFilePaths(diff), meta };
  }

  private syntheticFindings(expectations: readonly Expectation[]): Finding[] {
    return expectations.map((e, i) => ({
      id: `exp-${i}`,
      severity: 'WARNING',
      category: 'bug',
      title: e.title ?? 'expectation',
      file: normalizePath(e.file),
      start_line: e.startLine,
      end_line: e.endLine,
      rationale: '',
      confidence: 1,
    }));
  }

  /** True when every expectation intersects a hunk, using the engine's own grounding gate. */
  private groundsAll(expectations: readonly Expectation[], diffText: string): boolean {
    const parsed = this.d.parseDiff(diffText);
    return this.d.ground(this.syntheticFindings(expectations), parsed).dropped.length === 0;
  }

  /** Structural + contradiction + frozen-diff rules (AC-11, AC-12, NFR Size cap). */
  private validate(expectations: Expectation[], input: EvalCaseInputSnapshot): void {
    const issues = structuralIssues(expectations);
    if (issues.length > 0) {
      throw new EvalInvalidExpectations('Expectations are structurally invalid', issues);
    }
    const contradictions = findContradictions(expectations);
    if (contradictions.length > 0) throw new EvalContradictoryExpectations(contradictions);

    if (diffByteLength(input.diff) > MAX_DIFF_BYTES) throw new EvalDiffTooLarge(MAX_DIFF_BYTES);
    if (input.diff.trim() === '') throw new EvalDiffUnavailable();

    const parsed = this.d.parseDiff(input.diff);
    const known = parsed.files.map((f) => f.path);
    const missing = filesMissingFromDiff(expectations, known);
    if (missing.length > 0) {
      throw new EvalInvalidExpectations('Expectation file is not in the captured diff', {
        indexes: missing,
      });
    }
    const { dropped } = this.d.ground(this.syntheticFindings(expectations), parsed);
    if (dropped.length > 0) {
      const indexes = dropped.map((x) => Number(x.finding.id.slice('exp-'.length)));
      throw new EvalInvalidExpectations('Expectation lines do not intersect any diff hunk', { indexes });
    }
  }
}
