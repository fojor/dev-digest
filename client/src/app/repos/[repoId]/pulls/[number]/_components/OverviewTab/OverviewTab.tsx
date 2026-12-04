"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import { IntentCard } from "../IntentCard";
import { BlastRadiusCard } from "../BlastRadiusCard";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  prBody: string | null | undefined;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
}

export function OverviewTab({ prId, prBody, repoId, repoFullName, headSha }: OverviewTabProps) {
  const t = useTranslations("prReview");
  // "Prior PRs" open → the Blast radius card grows on its own; PR Intent keeps its height.
  const [blastGrown, setBlastGrown] = React.useState(false);
  return (
    <>
      <div style={s.briefRow}>
        <div style={blastGrown ? s.intentCellTop : s.intentCell}>
          <IntentCard prId={prId} />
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
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">{t("overview.description")}</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
