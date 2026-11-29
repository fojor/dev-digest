"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFinding, type DiffFindingsApi } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment, usePrReviews, usePrSmartDiff, useFindingAction } from "@/lib/hooks/reviews";
import { notify } from "@/lib/toast";
import type { PrFile, SmartDiffRole } from "@devdigest/shared";
import { FindingCard } from "../FindingCard";
import { DiffGroupHeader } from "./_components/DiffGroupHeader";
import { COLLAPSED_ROLES, ROLE_COLOR, ROLE_LABEL_KEY } from "./constants";
import {
  countFilesWithFindings,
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
}

export function DiffTab({ prId, filesCount, files, canComment, repoFullName, headSha, stickyTop }: DiffTabProps) {
  const t = useTranslations("prReview");
  const { data: comments } = usePrComments(prId);
  const { data: reviews } = usePrReviews(prId);
  const { data: smartDiff } = usePrSmartDiff(prId);
  const create = useCreatePrComment(prId);
  const action = useFindingAction();
  // Comments start hidden so the diff is clean by default — toggle to reveal.
  const [showComments, setShowComments] = React.useState(false);
  const [order, setOrder] = React.useState<"grouped" | "original">("grouped");
  // Groups start open; a closed group hides its whole file list.
  const [closedGroups, setClosedGroups] = React.useState<ReadonlySet<SmartDiffRole>>(() => new Set());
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
        />
      );
    },
  };

  const groups = smartDiff ? groupFiles(files, smartDiff) : null;
  const toggleCount = commentCount + activeFindings;

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <div style={s.headRight}>
            {state === "not_run" && <span style={s.hint}>{t("smartDiff.reviewNotRun")}</span>}
            {groups && (
              <Button
                kind="ghost"
                size="sm"
                icon="Code"
                onClick={() => setOrder((o) => (o === "grouped" ? "original" : "grouped"))}
              >
                {order === "grouped" ? t("smartDiff.originalOrder") : t("smartDiff.groupedByRole")}
              </Button>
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
          {groups.map((g) => (
            <section key={g.role}>
              <DiffGroupHeader
                label={t(`smartDiff.${ROLE_LABEL_KEY[g.role]}`)}
                countLabel={t("smartDiff.filesCount", { count: g.files.length })}
                filesWithFindings={state === "reviewed" ? countFilesWithFindings(g.files, items) : null}
                findingsLabel={t("smartDiff.filesWithFindings", {
                  count: countFilesWithFindings(g.files, items),
                })}
                stickyTop={stickyTop}
                color={ROLE_COLOR[g.role]}
                open={!closedGroups.has(g.role)}
                onToggle={() => toggleGroup(g.role)}
              />
              {!closedGroups.has(g.role) && (
                <DiffViewer
                  files={g.files}
                  commenting={commenting}
                  findings={findings}
                  defaultCollapsed={COLLAPSED_ROLES.has(g.role)}
                />
              )}
            </section>
          ))}
        </div>
      ) : (
        <DiffViewer files={files} commenting={commenting} findings={findings} />
      )}
    </section>
  );
}
