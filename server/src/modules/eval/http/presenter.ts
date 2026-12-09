import type {
  EvalCase as EvalCaseDto,
  EvalCaseCreate,
  EvalCaseDraft as EvalCaseDraftDto,
  EvalCaseInput,
  EvalCaseLink,
  EvalCaseUpdate,
  EvalExpectation,
  EvalMetricName,
  EvalOwnerDashboard,
  EvalPromotePreview,
  EvalRegression,
  EvalRun as EvalRunDto,
  EvalRunAllResult,
  EvalRunCaseResult,
  EvalRunComparison,
  EvalRunConfig,
  EvalRunMetrics,
  EvalTrendPoint as EvalTrendPointDto,
  EvalWorkspaceDashboard,
  PromoteResult,
  SkillEvalSettings,
} from '@devdigest/shared';
import type {
  CreateEvalCaseInput,
  EvalCaseDraft,
  EvalCaseView,
  UpdateEvalCaseInput,
} from '../application/eval-cases.service.js';
import type { OwnerCard, OwnerDashboard, WorkspaceDashboard } from '../application/eval-dashboard.service.js';
import type { PromoteOutcome, PromotePreview } from '../application/eval-promote.service.js';
import type { RunAllResult, RunComparison, RunDetail } from '../application/eval-runs.service.js';
import type { SkillEvalSettingsView } from '../application/skill-eval-settings.service.js';
import type {
  CaseResult,
  Comparison,
  EvalCaseInputSnapshot,
  EvalRun,
  Expectation,
  OwnerRef,
  Regression,
  RunConfig,
  RunMetrics,
  ScoredMetric,
  TrendPoint,
} from '../domain/types.js';

const iso = (d: Date): string => d.toISOString();

// ---------- request → domain ----------

export function toExpectation(e: EvalExpectation): Expectation {
  return {
    kind: e.kind,
    file: e.file,
    startLine: e.start_line,
    endLine: e.end_line,
    ...(e.severity ? { severity: e.severity } : {}),
    ...(e.category ? { category: e.category } : {}),
    ...(e.title ? { title: e.title } : {}),
    ...(e.note ? { note: e.note } : {}),
  };
}

export function toInputSnapshot(i: EvalCaseInput): EvalCaseInputSnapshot {
  return {
    diff: i.diff,
    files: i.files,
    meta: {
      repo: i.meta.repo,
      prNumber: i.meta.pr_number,
      title: i.meta.title,
      ...(i.meta.body ? { body: i.meta.body } : {}),
      base: i.meta.base,
      headSha: i.meta.head_sha,
      ...(i.meta.source_review_id ? { sourceReviewId: i.meta.source_review_id } : {}),
      ...(i.meta.source_finding_id ? { sourceFindingId: i.meta.source_finding_id } : {}),
    },
  };
}

export function toCreateInput(body: EvalCaseCreate): CreateEvalCaseInput {
  return {
    owner: { kind: body.owner_kind, id: body.owner_id },
    name: body.name,
    status: body.status,
    input: toInputSnapshot(body.input),
    expectations: body.expectations.map(toExpectation),
    ...(body.notes ? { notes: body.notes } : {}),
    ...(body.source_finding_id ? { sourceFindingId: body.source_finding_id } : {}),
  };
}

export function toUpdateInput(body: EvalCaseUpdate): UpdateEvalCaseInput {
  return {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.expectations !== undefined ? { expectations: body.expectations.map(toExpectation) } : {}),
    ...(body.notes != null ? { notes: body.notes } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
  };
}

// ---------- domain → DTO ----------

function fromExpectation(e: Expectation): EvalExpectation {
  return {
    kind: e.kind,
    file: e.file,
    start_line: e.startLine,
    end_line: e.endLine,
    ...(e.severity ? { severity: e.severity } : {}),
    ...(e.category ? { category: e.category } : {}),
    ...(e.title ? { title: e.title } : {}),
    ...(e.note ? { note: e.note } : {}),
  };
}

function fromInput(i: EvalCaseInputSnapshot): EvalCaseInput {
  return {
    diff: i.diff,
    files: i.files,
    meta: {
      repo: i.meta.repo,
      pr_number: i.meta.prNumber,
      title: i.meta.title,
      ...(i.meta.body !== undefined ? { body: i.meta.body } : {}),
      base: i.meta.base,
      head_sha: i.meta.headSha,
      ...(i.meta.sourceReviewId ? { source_review_id: i.meta.sourceReviewId } : {}),
      ...(i.meta.sourceFindingId ? { source_finding_id: i.meta.sourceFindingId } : {}),
    },
  };
}

export function presentCase(c: EvalCaseView): EvalCaseDto {
  return {
    id: c.id,
    owner_kind: c.owner.kind,
    owner_id: c.owner.id,
    name: c.name,
    status: c.status,
    input: fromInput(c.input),
    expectations: c.expectations.map(fromExpectation),
    notes: c.notes ?? null,
    source_finding_id: c.sourceFindingId ?? null,
    created_at: iso(c.createdAt),
    updated_at: iso(c.updatedAt),
    last_result: c.lastResult
      ? {
          run_id: c.lastResult.runId,
          status: c.lastResult.status,
          expected_count: c.lastResult.expectedCount,
          got_count: c.lastResult.gotCount,
          duration_ms: c.lastResult.durationMs,
          cost_usd: c.lastResult.costUsd,
          cost_partial: c.lastResult.costPartial,
        }
      : null,
  };
}

export function presentDraft(d: EvalCaseDraft): EvalCaseDraftDto {
  return {
    owner_kind: d.owner.kind,
    owner_id: d.owner.id,
    name: d.name,
    status: d.status,
    input: fromInput(d.input),
    expectations: d.expectations.map(fromExpectation),
    notes: d.notes ?? null,
    source_finding_id: d.sourceFindingId,
    warnings: d.warnings,
    owner_options: d.ownerOptions.map((o) => ({ kind: o.kind, id: o.id, name: o.name })),
  };
}

export function presentLink(l: { findingId: string; caseId: string; owner: OwnerRef }): EvalCaseLink {
  return { finding_id: l.findingId, case_id: l.caseId, owner_kind: l.owner.kind, owner_id: l.owner.id };
}

/** Frozen skill text (`body`) is internal and never leaves the server. */
function presentConfig(c: RunConfig): EvalRunConfig {
  if (c.kind === 'agent') {
    return {
      kind: 'agent',
      agent_version: c.agentVersion,
      fingerprint: c.fingerprint,
      provider: c.provider,
      model: c.model,
      strategy: c.strategy,
      system_prompt: c.systemPrompt,
      skills: c.skills.map((s) => ({ id: s.id, name: s.name, version: s.version })),
    };
  }
  return {
    kind: 'skill',
    skill_id: c.skillId,
    skill_version: c.skillVersion,
    skill_body: c.skillBody,
    fingerprint: c.fingerprint,
    host_agent: {
      id: c.hostAgent.id,
      name: c.hostAgent.name,
      version: c.hostAgent.version,
      provider: c.hostAgent.provider,
      model: c.hostAgent.model,
      strategy: c.hostAgent.strategy,
      system_prompt: c.hostAgent.systemPrompt,
    },
  };
}

function presentMetrics(m: RunMetrics | null): EvalRunMetrics | null {
  if (!m) return null;
  return {
    recall: m.recall,
    precision: m.precision,
    grounding_pass_rate: m.groundingPassRate,
    invalid_citations: m.invalidCitations,
    cases_passed: m.casesPassed,
    cases_total: m.casesTotal,
    cases_errored: m.casesErrored,
    tp: m.tp,
    fp_must_not_flag: m.fpMustNotFlag,
    fp_unlabelled: m.fpUnlabelled,
    duplicates: m.duplicates,
  };
}

export function presentRun(r: EvalRun): EvalRunDto {
  return {
    id: r.id,
    owner_kind: r.owner.kind,
    owner_id: r.owner.id,
    owner_name: r.ownerName ?? '',
    scope: r.scope,
    case_id: r.caseId,
    case_name: r.caseName ?? null,
    status: r.status,
    error: r.error ?? null,
    started_at: iso(r.startedAt),
    finished_at: r.finishedAt ? iso(r.finishedAt) : null,
    duration_ms: r.durationMs,
    progress: r.progress,
    dataset: { version: r.datasetVersion, case_count: r.caseCount },
    config: presentConfig(r.config),
    config_version: r.config.kind === 'agent' ? r.config.agentVersion : r.config.skillVersion,
    config_note: r.configNote ?? null,
    metrics: presentMetrics(r.metrics),
    cost_usd: r.costUsd,
    cost_partial: r.costPartial,
    trials: 1,
  };
}

/** The contract result status has no `pending`: rows the executor did not reach are left out. */
function presentResult(r: CaseResult): EvalRunCaseResult[] {
  if (r.status === 'pending') return [];
  return [
    {
      case_id: r.caseId,
      case_name: r.caseName,
      status: r.status,
      error: r.error ?? null,
      expectations: r.expectations.map((m) => ({
        expectation: fromExpectation(m),
        matched_finding_index: m.matchedFindingIndex,
      })),
      findings: r.findings.map((f) => ({
        file: f.file,
        start_line: f.startLine,
        end_line: f.endLine,
        title: f.title,
        severity: f.severity,
        category: f.category,
        rationale: f.rationale,
        classification: f.classification,
      })),
      dropped: r.dropped.map((d) => ({
        finding: {
          file: d.finding.file,
          start_line: d.finding.startLine,
          end_line: d.finding.endLine,
          title: d.finding.title,
        },
        reason: d.reason,
      })),
      duration_ms: r.durationMs,
      tokens_in: r.tokensIn,
      tokens_out: r.tokensOut,
      cost_usd: r.costUsd,
    },
  ];
}

export function presentRunDetail(d: RunDetail) {
  return { run: presentRun(d.run), results: d.results.flatMap(presentResult) };
}

const METRIC_NAME: Record<ScoredMetric, EvalMetricName> = {
  recall: 'recall',
  precision: 'precision',
  groundingPassRate: 'grounding_pass_rate',
};

export function presentComparison(r: RunComparison): EvalRunComparison {
  const { comparison: c, base, head } = r;
  const d = c.configDiff;
  return {
    base: presentRun(base),
    head: presentRun(head),
    same_dataset: c.sameDataset,
    dataset_diff: c.datasetDiff,
    metric_deltas: {
      recall: c.metricDeltas.recall,
      precision: c.metricDeltas.precision,
      grounding_pass_rate: c.metricDeltas.groundingPassRate,
    },
    config_diff: {
      system_prompt_changed: d.systemPromptChanged,
      model_changed: d.modelChanged,
      provider_changed: d.providerChanged,
      strategy_changed: d.strategyChanged,
      skills_added: d.skillsAdded.map((s) => s.name),
      skills_removed: d.skillsRemoved.map((s) => s.name),
      skills_version_changed: d.skillsVersionChanged.map((s) => `${s.name} (v${s.from} → v${s.to})`),
    },
    case_changes: c.sameDataset
      ? c.caseChanges.map((p) => ({
          case_id: p.caseId,
          case_name: p.caseName,
          base_status: p.base,
          head_status: p.head,
        }))
      : null,
  };
}

function presentTrendPoint(p: TrendPoint): EvalTrendPointDto {
  return {
    run_id: p.runId,
    started_at: iso(p.startedAt),
    recall: p.recall,
    precision: p.precision,
    grounding_pass_rate: p.groundingPassRate,
    model: p.model,
    config_version: p.configVersion,
    fingerprint: p.fingerprint,
    dataset_version: p.datasetVersion,
    case_count: p.caseCount,
    cost_usd: p.costUsd,
    cost_partial: p.costPartial,
    trials: p.trials,
    dataset_changed_from_previous: p.datasetChangedFromPrevious,
  };
}

function presentRegression(r: Regression | null): EvalRegression | null {
  if (!r) return null;
  const change = (c: { metric: ScoredMetric; deltaPoints: number }) => ({
    metric: METRIC_NAME[c.metric],
    delta_points: c.deltaPoints,
  });
  return {
    base_run_id: r.baseRunId,
    head_run_id: r.headRunId,
    newly_failing_cases: r.newlyFailingCases,
    regressed: r.regressed.map(change),
    improved: r.improved.map(change),
  };
}

const presentSpark = (s: OwnerDashboard['sparkline'][number]) => ({
  run_id: s.runId,
  recall: s.recall,
  precision: s.precision,
  grounding_pass_rate: s.groundingPassRate,
});

export function presentOwnerDashboard(d: OwnerDashboard): EvalOwnerDashboard {
  return {
    owner: {
      kind: d.owner.kind,
      id: d.owner.id,
      name: d.owner.name,
      model: d.owner.model,
      host_agent: d.owner.hostAgent ?? null,
    },
    current_config: {
      version: d.currentConfig.version,
      fingerprint: d.currentConfig.fingerprint,
      note: d.currentConfig.note,
    },
    confirmed_cases: d.confirmedCases,
    latest: d.latest ? presentRun(d.latest) : null,
    deltas: d.deltas
      ? {
          recall: d.deltas.recall,
          precision: d.deltas.precision,
          grounding_pass_rate: d.deltas.groundingPassRate,
        }
      : null,
    sparkline: d.sparkline.map(presentSpark),
    trend: d.trend.map(presentTrendPoint),
    regression: presentRegression(d.regression),
    runs: d.runs.map(presentRun),
  };
}

function presentCard(c: OwnerCard) {
  return {
    owner_kind: c.ownerKind,
    owner_id: c.ownerId,
    name: c.name,
    model: c.model,
    last_run: c.lastRun ? presentRun(c.lastRun) : null,
    last_completed: c.lastCompleted ? presentRun(c.lastCompleted) : null,
    sparkline: c.sparkline.map(presentSpark),
  };
}

export function presentWorkspaceDashboard(d: WorkspaceDashboard): EvalWorkspaceDashboard {
  return {
    agents: d.agents.map(presentCard),
    skills: d.skills.map(presentCard),
    recent_runs: d.recentRuns.map(presentRun),
  };
}

export function presentRunAll(r: RunAllResult): EvalRunAllResult {
  return {
    started: r.started.map((s) => ({ agent_id: s.agentId, agent_name: s.agentName, run_id: s.runId })),
    skipped: r.skipped.map((s) => ({ agent_id: s.agentId, agent_name: s.agentName, reason: s.reason })),
  };
}

const presentNotRolledBack = (list: PromotePreview['skillsNotRolledBack']) =>
  list.map((s) => ({
    id: s.id,
    name: s.name,
    run_version: s.frozenVersion,
    current_version: s.currentVersion,
  }));

export function presentPromotePreview(p: PromotePreview): EvalPromotePreview {
  return {
    run_id: p.runId,
    is_current: p.isCurrent,
    frozen: presentConfig(p.frozen),
    current: presentConfig(p.current),
    omitted_skills: p.omittedSkills,
    skills_not_rolled_back: presentNotRolledBack(p.skillsNotRolledBack),
  };
}

export function presentPromoteResult(o: PromoteOutcome): PromoteResult {
  return {
    owner_kind: o.kind,
    owner_id: o.ownerId,
    new_version: o.newVersion,
    promoted_from_run_id: o.runId,
    omitted_skills: o.omittedSkills,
    skills_not_rolled_back: presentNotRolledBack(o.skillsNotRolledBack),
  };
}

export function presentSkillSettings(s: SkillEvalSettingsView): SkillEvalSettings {
  return {
    skill_id: s.skillId,
    host_agent_id: s.hostAgentId,
    host_agent_is_default: s.hostAgentIsDefault,
  };
}
