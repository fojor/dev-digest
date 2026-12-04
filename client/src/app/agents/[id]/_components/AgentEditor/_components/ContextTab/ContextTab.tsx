/* ContextTab — project documents attached to this agent for the ACTIVE repo.
   Own attachments are ordered and editable; documents inherited from enabled
   skills are shown read-only ("via <skill>"). Each change saves the whole ordered
   path list. Nothing is blocked when the total is large — only a warning shows. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { ContextDocList, buildDocListLabels, orderRows } from "@/components/context-doc-list";
import { useAgentContext, useContextListing, useSetAgentContext } from "@/lib/hooks/project-context";
import { useActiveRepo } from "@/lib/repo-context";
import { attachedCount, isLargeContext, totalTokens } from "./helpers";
import { s } from "./styles";

export function ContextTab({ agentId }: { agentId: string }) {
  const t = useTranslations("agents");
  const tc = useTranslations("context");
  const { repoId } = useActiveRepo();
  if (!repoId) return <p style={s.hint}>{t("contextTab.noRepo")}</p>;
  return <ContextTabBody agentId={agentId} repoId={repoId} t={t} tc={tc} />;
}

type Translator = ReturnType<typeof useTranslations>;

function ContextTabBody({ agentId, repoId, t, tc }: { agentId: string; repoId: string; t: Translator; tc: Translator }) {
  const listing = useContextListing(repoId);
  const context = useAgentContext(agentId, repoId);
  const save = useSetAgentContext(agentId, repoId, t("contextTab.saveError"));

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

  const rows = orderRows(listing.data.docs, context.data.attached, context.data.inherited);
  const total = totalTokens(rows);

  return (
    <div style={s.wrap}>
      <ContextDocList
        rows={rows}
        repoId={repoId}
        onChange={(paths) => save.mutate(paths)}
        labels={buildDocListLabels(tc)}
        header={
          <>
            <h2 style={s.h2}>{t("contextTab.title")}</h2>
            <Badge color="var(--accent)">
              {t("contextTab.attachedCount", { attached: attachedCount(rows), total: rows.length })}
            </Badge>
          </>
        }
        intro={<p style={s.hint}>{t("contextTab.hint")}</p>}
        footer={
          <div style={s.footer}>
            <span style={s.footerLeft}>
              <span className="mono" style={s.total}>
                {t("contextTab.total", { count: total })}
              </span>
              {isLargeContext(total) && (
                <span role="status" style={s.warning}>
                  <Icon.AlertTriangle size={14} /> {t("contextTab.largeWarning")}
                </span>
              )}
            </span>
            <span style={s.note}>{t("contextTab.injectedNote")}</span>
          </div>
        }
      />
    </div>
  );
}
