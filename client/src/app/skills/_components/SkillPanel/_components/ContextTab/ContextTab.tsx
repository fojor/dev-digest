/* ContextTab — project documents attached to this skill for the ACTIVE repo.
   Any agent using the skill inherits them. Same list behaviour as the agent tab;
   below it a "Serializes as" preview of the attached order. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, ErrorState, Skeleton } from "@devdigest/ui";
import { ContextDocList, attachedPaths, buildDocListLabels, orderRows } from "@/components/context-doc-list";
import { useContextListing, useSetSkillContext, useSkillContext } from "@/lib/hooks/project-context";
import { useActiveRepo } from "@/lib/repo-context";
import { serializeAs } from "./helpers";
import { s } from "./styles";

export function ContextTab({ skillId }: { skillId: string }) {
  const t = useTranslations("skills");
  const { repoId } = useActiveRepo();
  if (!repoId) return <p style={s.hint}>{t("contextTab.noRepo")}</p>;
  return <ContextTabBody skillId={skillId} repoId={repoId} />;
}

function ContextTabBody({ skillId, repoId }: { skillId: string; repoId: string }) {
  const t = useTranslations("skills");
  const tc = useTranslations("context");
  const listing = useContextListing(repoId);
  const context = useSkillContext(skillId, repoId);
  const save = useSetSkillContext(skillId, repoId, t("contextTab.saveError"));

  if (listing.isLoading || context.isLoading) return <Skeleton height={240} />;
  if (listing.isError || context.isError || !listing.data || !context.data) {
    return (
      <ErrorState
        body={t("contextTab.loadError")}
        onRetry={() => void Promise.all([listing.refetch(), context.refetch()])}
      />
    );
  }
  if (listing.data.status === "not_ready") return <p style={s.hint}>{t("contextTab.notReady")}</p>;

  const rows = orderRows(listing.data.docs, context.data.attached);
  const paths = attachedPaths(rows);

  return (
    <div style={s.wrap}>
      <ContextDocList
        rows={rows}
        repoId={repoId}
        onChange={(next) => save.mutate(next)}
        labels={buildDocListLabels(tc)}
        previewIconOnly
        header={
          <>
            <h3 style={s.h3}>{t("contextTab.title")}</h3>
            <Badge color="var(--accent)">{t("contextTab.attachedCount", { count: paths.length })}</Badge>
          </>
        }
        intro={<p style={s.hint}>{t("contextTab.hint")}</p>}
        footer={
          <div style={s.serializes}>
            <div style={s.serializesLabel}>{t("contextTab.serializesAs")}</div>
            <pre className="mono" data-testid="skill-context-serialized" style={s.pre}>
              {serializeAs(paths)}
            </pre>
          </div>
        }
      />
    </div>
  );
}
