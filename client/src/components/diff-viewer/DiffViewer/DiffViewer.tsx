/* DiffViewer — basic GitHub-style unified diff viewer. Renders real PrFile.patch
   (unified-diff text from the F1 API) as a list of collapsible FileCards.
   Optional inline comments (Files changed tab): hover a line → "+" → comment,
   posted live to GitHub; existing GitHub review comments render inline. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PrFile } from "@/lib/types";
import { type DiffCommentApi } from "../comments";
import type { DiffFindingsApi } from "../findings";
import { s } from "../styles";
import { FileCard } from "../FileCard";
import { fileKeys } from "../helpers";
import type { DiffFocus } from "../types";

export function DiffViewer({
  files,
  commenting,
  findings,
  defaultCollapsed,
  focus,
  onFocusApplied,
}: {
  files: PrFile[];
  commenting?: DiffCommentApi;
  /** Review findings shown in the diff (bars, dots, cards). */
  findings?: DiffFindingsApi;
  /** Start every file card collapsed (overrides the auto-expand size rule). */
  defaultCollapsed?: boolean;
  /** Open this file, scroll to it (and to a line) and highlight the line; applies to the matching file only. */
  focus?: DiffFocus;
  /** Called once the focused file card has applied the focus. */
  onFocusApplied?: () => void;
}) {
  const t = useTranslations("shell");
  if (!files || files.length === 0) {
    return <div style={s.empty}>{t("diffViewer.noChangedFiles")}</div>;
  }
  const keys = fileKeys(files);
  return (
    <div style={s.list}>
      {files.map((f, i) => (
        <FileCard
          key={keys[i]}
          file={f}
          commenting={commenting}
          findings={findings}
          defaultCollapsed={defaultCollapsed}
          focus={focus && focus.path === f.path ? focus : undefined}
          onFocusApplied={focus && focus.path === f.path ? onFocusApplied : undefined}
        />
      ))}
    </div>
  );
}
