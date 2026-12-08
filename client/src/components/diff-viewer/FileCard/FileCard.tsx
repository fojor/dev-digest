/* FileCard — one collapsible file in the diff: header (path, +/- stat, comment
   count) and, when open, its parsed lines plus any outdated comments. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES, FOCUS_HIGHLIGHT_MS } from "../constants";
import { focusLineIndex, lineKeys, parsePatch, type Line } from "../helpers";
import type { DiffFocus } from "../types";
import {
  buildThreads,
  keysForLine,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
} from "../comments";
import { findingLineKey, partitionFindings, strongestActive, type DiffFinding, type DiffFindingsApi } from "../findings";
import { s, chevronFor, fileFindingDot, focusNote } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";
import { OutsideDiffFindings } from "../OutsideDiffFindings";

/** Threads anchored to a given parsed line (RIGHT=new, LEFT=old). */
function threadsForLine(ln: Line, matched: Map<string, CommentThread[]>): CommentThread[] {
  if (matched.size === 0) return [];
  const out: CommentThread[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

export function FileCard({
  file,
  commenting,
  findings,
  defaultCollapsed,
  focus,
  onFocusApplied,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  findings?: DiffFindingsApi;
  defaultCollapsed?: boolean;
  /** Deep link aimed at this file: starts open, scrolls itself into view, highlights the line. */
  focus?: DiffFocus;
  onFocusApplied?: () => void;
}) {
  const t = useTranslations("shell");
  // The focus is read once, at mount: the caller clears it from the URL right after it
  // is applied, and the card must keep its open state, note and highlight until then.
  const [focusAtMount] = React.useState(focus);
  const [open, setOpen] = React.useState(
    focusAtMount
      ? true
      : !defaultCollapsed && (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);
  const keys = React.useMemo(() => lineKeys(lines), [lines]);
  const focusIndex = focusAtMount ? focusLineIndex(lines, focusAtMount.line) : null;
  const [highlight, setHighlight] = React.useState(focusAtMount != null);
  const cardRef = React.useRef<HTMLDivElement>(null);
  const appliedRef = React.useRef(onFocusApplied);
  appliedRef.current = onFocusApplied;

  // Runs once per mount: bring the focused line (or the card) into view, drop the
  // highlight after FOCUS_HIGHLIGHT_MS and tell the caller the focus was used.
  React.useEffect(() => {
    if (!focusAtMount) return;
    const line = cardRef.current?.querySelector<HTMLElement>('[data-focused="true"]');
    // A focused line is centered so it clears the sticky group/file headers and keeps
    // its hunk header in view; a file-only focus aligns the card to the top.
    if (line) line.scrollIntoView({ block: "center" });
    else cardRef.current?.scrollIntoView({ block: "start" });
    const timer = setTimeout(() => setHighlight(false), FOCUS_HIGHLIGHT_MS);
    appliedRef.current?.();
    return () => clearTimeout(timer);
  }, [focusAtMount]);

  // Group this file's comments into threads, then split into ones we can anchor
  // to a rendered line vs. "outdated" (GitHub dropped the line / it's not here).
  const comments = commenting?.comments;
  const { matched, outdated } = React.useMemo(() => {
    if (!comments) return { matched: new Map<string, CommentThread[]>(), outdated: [] };
    const fileThreads = buildThreads(comments.filter((c) => c.path === file.path));
    const renderedKeys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) renderedKeys.add(k);
    return partitionThreads(fileThreads, renderedKeys);
  }, [comments, file.path, lines]);

  // This file's findings: anchored to a rendered new-side line, or "outside the diff".
  const findingItems = findings?.items;
  const { matched: matchedFindings, outside: outsideFindings } = React.useMemo(() => {
    const own: DiffFinding[] = (findingItems ?? []).filter((f) => f.path === file.path);
    const renderedKeys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) renderedKeys.add(k);
    return partitionFindings(own, renderedKeys);
  }, [findingItems, file.path, lines]);
  const fileSeverity = strongestActive(findingItems?.filter((f) => f.path === file.path));

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div
      ref={cardRef}
      style={focusAtMount ? { ...s.fileCard, scrollMarginTop: focusAtMount.scrollMarginTop } : s.fileCard}
    >
      <div onClick={() => setOpen((o) => !o)} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.filePath}>
          {file.path}
        </span>
        <span className="mono tnum" style={s.fileStat}>
          <span style={s.addText}>+{file.additions}</span>{" "}
          <span style={s.delText}>−{file.deletions}</span>
        </span>
        {fileSeverity && findings && (
          <span
            data-testid="file-finding-dot"
            title={findings.fileDotLabel}
            aria-label={findings.fileDotLabel}
            style={fileFindingDot(SEV[fileSeverity].c)}
          />
        )}
        {commentCount > 0 && (
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)" }}
          >
            <Icon.MessageSquare size={12} />
            {commentCount}
          </span>
        )}
      </div>
      {open && (
        <div style={s.fileBody}>
          {focusAtMount && focusAtMount.line != null && focusIndex === null && (
            <div role="note" style={focusNote}>
              {focusAtMount.lineNote}
            </div>
          )}
          {lines.length === 0 ? (
            <div style={s.noDiff}>{t("diffViewer.noDiffText")}</div>
          ) : (
            lines.map((ln, i) => (
              <CodeLine
                key={keys[i]}
                ln={ln}
                path={file.path}
                threads={threadsForLine(ln, matched)}
                commenting={commenting}
                findings={
                  ln.kind === "add" || ln.kind === "ctx"
                    ? matchedFindings.get(findingLineKey(ln.newNo as number))
                    : undefined
                }
                findingsApi={findings}
                addCommentLabel={t("diffViewer.addComment")}
                highlighted={highlight && focusIndex === i}
                scrollMarginTop={focusAtMount?.scrollMarginTop}
              />
            ))
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
          {findings && findings.show && (
            <OutsideDiffFindings
              title={findings.outsideDiffTitle}
              items={outsideFindings}
              render={findings.renderFinding}
            />
          )}
        </div>
      )}
    </div>
  );
}
