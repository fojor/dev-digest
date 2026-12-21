"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button, type Severity } from "@devdigest/ui";
import {
  DiffViewer,
  type DiffCommentApi,
  type DiffFinding,
  type DiffFindingsApi,
  type DiffFocus,
} from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment, usePrReviews, usePrSmartDiff, useFindingAction } from "@/lib/hooks/reviews";
import { useEvalCaseLinks } from "@/lib/hooks/eval";
import { notify } from "@/lib/toast";
import type { PrFile, SmartDiffRole } from "@devdigest/shared";
import { FindingCard } from "@/components/finding-card";
import { DiffGroupHeader } from "./_components/DiffGroupHeader";
import { OrderToggle } from "./_components/OrderToggle";
import { COLLAPSED_ROLES, ROLE_COLOR, ROLE_LABEL_KEY, type DiffOrder } from "./constants";
import {
  countFindingsBySeverity,
  filesWithSeverity,
  groupFiles,
  reviewState,
  selectDiffFindings,
  toDiffFindings,
} from "./helpers";
import { s } from "./styles";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  repoFullName?: string | null;
  headSha?: string | null;
  /** Sticky offset of the group headers = height of the sticky PR header. */
  stickyTop?: number;
  /** Deep link target (file and optional new-side line): open that file, scroll to it, highlight the line. */
  focus?: { path: string; line: number | null } | null;
  /** Called once the focused file has applied the focus (the caller clears it from the URL). */
  onFocusApplied?: () => void;
}

export function DiffTab({
  prId,
  filesCount,
  files,
  canComment,
  repoFullName,
  headSha,
  stickyTop,
  focus,
  onFocusApplied,
}: DiffTabProps) {
  const t = useTranslations("prReview");
  const { data: comments } = usePrComments(prId);
  const { data: reviews } = usePrReviews(prId);
  const { data: smartDiff, isLoading: smartDiffLoading } = usePrSmartDiff(prId);
  const create = useCreatePrComment(prId);
  const action = useFindingAction();
  // Comments and finding cards start shown; "Hide comments" collapses them to
  // the line bars and labels.
  const [showComments, setShowComments] = React.useState(true);
  const [order, setOrder] = React.useState<DiffOrder>("grouped");
  // Groups start open; a closed group hides its whole file list.
  const [closedGroups, setClosedGroups] = React.useState<ReadonlySet<SmartDiffRole>>(() => new Set());
  // Per-group severity filter (like the review-run counters): one level at a
  // time, clicking the active level again clears it.
  const [sevFilter, setSevFilter] = React.useState<Partial<Record<SmartDiffRole, Severity>>>({});
  const toggleSevFilter = (role: SmartDiffRole, sev: Severity) =>
    setSevFilter((prev) => ({ ...prev, [role]: prev[role] === sev ? undefined : sev }));
  const toggleGroup = (role: SmartDiffRole) =>
    setClosedGroups((prev) => {
      const next = new Set(prev);
      if (!next.delete(role)) next.add(role);
      return next;
    });

  const commentCount = comments?.length ?? 0;
  const state = reviewState(reviews);
  const findingRecords = selectDiffFindings(reviews ?? []);
  const findingById = new Map(findingRecords.map((f) => [f.id, f]));
  const agentByReview = new Map((reviews ?? []).map((r) => [r.id, r.agent_id]));
  // One links query per PR (all shown findings), not one per card.
  const { data: caseLinks } = useEvalCaseLinks(findingRecords.map((f) => f.id));
  const linkByFinding = new Map((caseLinks ?? []).map((l) => [l.finding_id, l]));
  const items = toDiffFindings(findingRecords);
  const activeFindings = items.filter((f) => !f.muted).length;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setShowComments(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : t("diffTab.commentPostFailed"));
        throw err;
      }
    },
  };

  const findings: DiffFindingsApi = {
    items,
    show: showComments,
    severityLabels: {
      CRITICAL: t("smartDiff.severity.CRITICAL"),
      WARNING: t("smartDiff.severity.WARNING"),
      SUGGESTION: t("smartDiff.severity.SUGGESTION"),
      INFO: t("smartDiff.severity.INFO"),
    },
    outsideDiffTitle: t("smartDiff.findingsOutsideDiff"),
    fileDotLabel: t("smartDiff.fileHasFindings"),
    renderFinding: (f: DiffFinding) => {
      const record = findingById.get(f.id);
      if (!record) return null;
      return (
        <FindingCard
          f={record}
          defaultExpanded
          pending={action.isPending && action.variables?.findingId === f.id}
          onAction={(act) => action.mutate({ findingId: f.id, action: act, prId: prId ?? undefined })}
          repoFullName={repoFullName}
          headSha={headSha}
          agentId={agentByReview.get(record.review_id) ?? null}
          evalLink={linkByFinding.get(f.id)}
        />
      );
    },
  };

  const groups = smartDiff ? groupFiles(files, smartDiff) : null;
  const toggleCount = commentCount + activeFindings;

  // The focus is handed to the viewers only once the final file list is on screen
  // (Smart Diff settled, or the original order), so the focused card mounts once.
  const listSettled = order === "original" || !smartDiffLoading;
  const diffFocus: DiffFocus | undefined =
    focus && listSettled
      ? {
          path: focus.path,
          line: focus.line,
          lineNote: focus.line != null ? t("diffTab.focusLineNotInDiff", { line: focus.line }) : "",
          scrollMarginTop: (stickyTop ?? 0) + 48,
        }
      : undefined;

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <div style={s.headRight}>
            {state === "not_run" && <span style={s.hint}>{t("smartDiff.reviewNotRun")}</span>}
            {groups && (
              <OrderToggle
                value={order}
                onChange={setOrder}
                labels={{ grouped: t("smartDiff.smartOrder"), original: t("smartDiff.originalOrder") }}
              />
            )}
            {toggleCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showComments ? "EyeOff" : "Eye"}
                onClick={() => setShowComments((v) => !v)}
              >
                {t(showComments ? "diffTab.hideComments" : "diffTab.showComments", { count: toggleCount })}
              </Button>
            )}
          </div>
        }
      >
        {t("diffTab.filesChanged", { count: filesCount })}
      </SectionLabel>
      {groups && order === "grouped" ? (
        <div style={s.groups}>
          {groups.map((g) => {
            const counts = state === "reviewed" ? countFindingsBySeverity(g.files, items) : [];
            // A filter whose severity has no active finding left (e.g. after Dismiss) drops.
            const requested = sevFilter[g.role];
            const activeSev = requested && counts.some((c) => c.severity === requested) ? requested : null;
            const shown = activeSev ? filesWithSeverity(g.files, items, activeSev) : g.files;
            return (
              <section key={g.role}>
                <DiffGroupHeader
                  label={t(`smartDiff.${ROLE_LABEL_KEY[g.role]}`)}
                  countLabel={
                    activeSev
                      ? t("smartDiff.filesShown", { shown: shown.length, count: g.files.length })
                      : t("smartDiff.filesCount", { count: g.files.length })
                  }
                  severityCounts={
                    state === "reviewed"
                      ? counts.map((c) => ({
                          ...c,
                          label: t("smartDiff.severityCount", {
                            count: c.count,
                            severity: t(`smartDiff.severity.${c.severity}`),
                          }),
                        }))
                      : null
                  }
                  activeSeverity={activeSev}
                  onSelectSeverity={(sev) => toggleSevFilter(g.role, sev)}
                  filterLabel={t("smartDiff.severityFilter")}
                  stickyTop={stickyTop}
                  color={ROLE_COLOR[g.role]}
                  open={!closedGroups.has(g.role)}
                  onToggle={() => toggleGroup(g.role)}
                />
                {!closedGroups.has(g.role) && (
                  <DiffViewer
                    files={shown}
                    commenting={commenting}
                    findings={findings}
                    defaultCollapsed={COLLAPSED_ROLES.has(g.role)}
                    focus={diffFocus}
                    onFocusApplied={onFocusApplied}
                  />
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <DiffViewer
          files={files}
          commenting={commenting}
          findings={findings}
          focus={diffFocus}
          onFocusApplied={onFocusApplied}
        />
      )}
    </section>
  );
}
