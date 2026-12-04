/* ContextSidebar — the left panel of Project Context: title with the context
   roots, the icon toolbar (New document, Edit roots, Upload, Refresh), the
   document tree and the pinned "N documents · last scan …" footer (AC8). */
"use client";

import React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { IconBtn } from "@devdigest/ui";
import type { ContextDoc } from "@devdigest/shared";
import { buildTree } from "../../helpers";
import { DocTree } from "../DocTree";
import { s } from "./styles";

export type SidebarDialog = "new" | "upload" | "roots";

export function ContextSidebar({
  roots,
  docs,
  scannedAt,
  selected,
  refreshing,
  onSelect,
  onRefresh,
  onOpenDialog,
}: {
  roots: string[];
  docs: ContextDoc[];
  scannedAt: string | null;
  selected: string | null;
  refreshing: boolean;
  onSelect: (path: string) => void;
  onRefresh: () => void;
  onOpenDialog: (dialog: SidebarDialog) => void;
}) {
  const t = useTranslations("context");
  const format = useFormatter();
  return (
    <aside style={s.panel}>
      <div style={s.head}>
        <h1 style={s.title}>{t("title")}</h1>
        <div style={s.roots}>
          {roots.map((r) => (
            <span key={r} className="mono" style={s.root}>
              {r}
            </span>
          ))}
        </div>
      </div>
      <div style={s.toolbar}>
        <IconBtn icon="Plus" label={t("toolbar.newDoc")} onClick={() => onOpenDialog("new")} />
        <IconBtn icon="Folder" label={t("toolbar.editRoots")} onClick={() => onOpenDialog("roots")} />
        <IconBtn icon="Upload" label={t("toolbar.upload")} onClick={() => onOpenDialog("upload")} />
        <IconBtn
          icon="RefreshCw"
          label={refreshing ? t("toolbar.refreshing") : t("toolbar.refresh")}
          onClick={refreshing ? undefined : onRefresh}
        />
      </div>
      <div style={s.scroll}>
        <DocTree folders={buildTree(docs)} selected={selected} onSelect={onSelect} />
      </div>
      <div style={s.footer}>
        <span style={s.dot} aria-hidden />
        <span>
          {scannedAt
            ? t("footer", {
                count: docs.length,
                time: format.dateTime(new Date(scannedAt), { dateStyle: "medium", timeStyle: "short" }),
              })
            : t("footerNever", { count: docs.length })}
        </span>
      </div>
    </aside>
  );
}
