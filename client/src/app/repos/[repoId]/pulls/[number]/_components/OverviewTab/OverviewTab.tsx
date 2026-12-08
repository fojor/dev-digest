"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import type { ReviewRecord } from "@devdigest/shared";
import { IntentCard } from "../IntentCard";
import { BlastRadiusCard } from "../BlastRadiusCard";
import { PrBriefSummary, ReviewFocusCard, RiskAreasCard, latestVerdict, usePrBriefView } from "../PrBrief";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  prBody: string | null | undefined;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
  /** Paths of the PR's changed files: the only files the brief may link to. */
  changedPaths: readonly string[];
  /** Opens Files changed on a file (and line). */
  onOpenFile: (path: string, line: number | null) => void;
  /** Reviews of the PR, newest first (for the verdict banner). */
  reviews: readonly ReviewRecord[] | undefined;
}

export function OverviewTab({
  prId,
  prBody,
  repoId,
  repoFullName,
  headSha,
  changedPaths,
  onOpenFile,
  reviews,
}: OverviewTabProps) {
  const t = useTranslations("prReview");
  const brief = usePrBriefView(prId, headSha);
  // "Prior PRs" open → the Blast radius card grows on its own; PR Intent keeps its height.
  const [blastGrown, setBlastGrown] = React.useState(false);
  return (
    <>
      {brief.visible && <PrBriefSummary view={brief} verdict={latestVerdict(reviews)} />}
      <div style={s.briefRow}>
        <div style={s.leftColumn}>
          <div style={blastGrown ? s.intentCellTop : s.intentCell}>
            <IntentCard prId={prId} />
          </div>
          {brief.visible && brief.brief && (
            <RiskAreasCard risks={brief.brief.risks} changedPaths={changedPaths} onOpenFile={onOpenFile} />
          )}
        </div>
        <div style={s.blastCell}>
          <div style={blastGrown ? s.blastFlow : s.blastFill}>
            <BlastRadiusCard
              prId={prId}
              repoId={repoId}
              repoFullName={repoFullName}
              headSha={headSha}
              onGrowChange={setBlastGrown}
            />
          </div>
        </div>
      </div>
      {brief.visible && brief.brief && (
        <ReviewFocusCard items={brief.brief.review_focus} changedPaths={changedPaths} onOpenFile={onOpenFile} />
      )}
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">{t("overview.description")}</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
