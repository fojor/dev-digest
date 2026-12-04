/* DocPreview — the right panel of Project Context: a header bar with the
   selected document's path, type, uncommitted flag, size and "Used by N agents ·
   M skills", then its rendered Markdown (max 720px, scrolls inside the panel).
   The Markdown primitive renders no raw HTML, so a <script> in a document is
   shown as text, never run. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Markdown, Skeleton } from "@devdigest/ui";
import type { ContextDoc } from "@devdigest/shared";
import { useContextDoc } from "@/lib/hooks/project-context";
import { MARKDOWN_CSS, s } from "./styles";

export function DocPreview({ repoId, doc }: { repoId: string; doc: ContextDoc | null }) {
  const t = useTranslations("context");
  const content = useContextDoc(repoId, doc?.readable ? doc.path : null);
  if (!doc) {
    return (
      <div style={s.pane}>
        <div style={s.scroll}>
          <span style={s.muted}>{t("preview.empty")}</span>
        </div>
      </div>
    );
  }
  return (
    <div style={s.pane}>
      <div style={s.head}>
        <h2 className="mono" style={s.title}>
          {doc.path}
        </h2>
        <Badge>{t(`types.${doc.type}`)}</Badge>
        {doc.uncommitted && (
          <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
            {t("uncommitted")}
          </Badge>
        )}
        <span style={s.tokens}>{doc.readable && doc.tokens != null ? t("tokens", { count: doc.tokens }) : t("unreadable")}</span>
        <span style={s.usedBy}>
          <Icon.Cpu size={14} />
          {t("usedBy", { agents: doc.used_by.agents, skills: doc.used_by.skills })}
        </span>
      </div>
      <div style={s.scroll}>
        <style>{MARKDOWN_CSS}</style>
        {doc.uncommitted && <p style={s.hint}>{t("uncommittedHint")}</p>}
        <div className="pc-md" style={s.body}>
          {!doc.readable && <span style={s.muted}>{t("unreadable")}</span>}
          {doc.readable && content.isLoading && <Skeleton height={120} />}
          {doc.readable && content.isError && <span style={s.muted}>{t("preview.loadError")}</span>}
          {content.data && <Markdown>{content.data.content}</Markdown>}
        </div>
      </div>
    </div>
  );
}
