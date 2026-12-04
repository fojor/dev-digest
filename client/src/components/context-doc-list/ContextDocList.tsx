/* ContextDocList — the documents of a repo as a checkable, ordered list for an
   agent or skill. Own attached rows come first in saved order (drag, or Alt+↑/↓ on
   the handle, to reorder); inherited rows are read-only; each row has a Preview
   that opens the rendered Markdown. Presentational about text: every string is a
   prop, and onChange receives the ordered own attached paths. */
"use client";

import React from "react";
import { Checkbox, Icon, Markdown, Modal, Skeleton } from "@devdigest/ui";
import { useContextDoc } from "@/lib/hooks/project-context";
import { attachedPaths, filterRows, moveRow, splitPath, toggledPaths } from "./helpers";
import { s } from "./styles";
import type { ContextDocListLabels, ContextDocRow } from "./types";

function PreviewModal({
  repoId,
  path,
  labels,
  onClose,
}: {
  repoId: string;
  path: string;
  labels: ContextDocListLabels;
  onClose: () => void;
}) {
  const doc = useContextDoc(repoId, path);
  return (
    <Modal title={<span className="mono">{path}</span>} onClose={onClose}>
      <div style={s.previewBody}>
        {doc.isLoading && <Skeleton height={120} />}
        {doc.isError && <span style={s.warn}>{labels.loadError}</span>}
        {doc.data && <Markdown>{doc.data.content}</Markdown>}
      </div>
    </Modal>
  );
}

export function ContextDocList({
  rows,
  repoId,
  onChange,
  labels,
  header,
  intro,
  footer,
  previewIconOnly = false,
}: {
  rows: ContextDocRow[];
  repoId: string;
  onChange: (paths: string[]) => void;
  labels: ContextDocListLabels;
  /** Left side of the top row (title + counter); the filter sits on its right. */
  header?: React.ReactNode;
  /** Muted line under the top row. */
  intro?: React.ReactNode;
  /** Rendered below the list. */
  footer?: React.ReactNode;
  /** Preview as an icon-only button (its aria-label stays "Preview <path>"). */
  previewIconOnly?: boolean;
}) {
  const [filter, setFilter] = React.useState("");
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const [overIndex, setOverIndex] = React.useState<number | null>(null);
  const [previewPath, setPreviewPath] = React.useState<string | null>(null);

  const visible = filterRows(rows, filter);
  const reorderable = filter.trim() === "";
  const move = (from: number, to: number) => {
    const next = attachedPaths(moveRow(rows, from, to));
    if (next.join("\n") !== attachedPaths(rows).join("\n")) onChange(next);
  };

  return (
    <div style={s.wrap}>
      <div style={s.top}>
        <div style={s.header}>{header}</div>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={labels.filterPlaceholder}
          aria-label={labels.filterPlaceholder}
          style={s.filter}
        />
      </div>
      {intro}
      {rows.length === 0 && <p style={s.hint}>{labels.empty}</p>}
      {rows.length > 0 && visible.length === 0 && <p style={s.hint}>{labels.noMatch}</p>}
      <ul style={s.list}>
        {visible.map((row) => {
          const index = rows.indexOf(row);
          const canMove = reorderable && row.attached && !row.readOnly;
          const { name, folder } = splitPath(row.path);
          return (
            <li
              key={row.path}
              data-testid="context-doc-row"
              draggable={canMove}
              onDragStart={(e) => {
                setDragIndex(index);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (dragIndex === null) return;
                e.preventDefault();
                setOverIndex(index);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null) move(dragIndex, index);
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              style={s.row(dragIndex === index, overIndex === index && dragIndex !== index, row.attached)}
            >
              <button
                type="button"
                aria-label={labels.dragHandle(row.path)}
                disabled={!canMove}
                onKeyDown={(e) => {
                  if (!e.altKey) return;
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    move(index, index - 1);
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    move(index, index + 1);
                  }
                }}
                style={s.handle(canMove)}
              >
                <Icon.Menu size={15} />
              </button>
              <span aria-disabled={row.readOnly || undefined} style={row.readOnly ? s.readOnly : undefined}>
                <Checkbox
                  checked={row.attached}
                  onChange={row.readOnly ? undefined : () => onChange(toggledPaths(rows, row.path))}
                  label={
                    <span aria-label={row.path} style={s.pathWrap}>
                      <span className="mono" style={s.name}>
                        {name}
                      </span>
                      {folder && (
                        <span className="mono" style={s.folder}>
                          {folder}
                        </span>
                      )}
                    </span>
                  }
                />
              </span>
              <span style={s.right}>
                {row.via && <span style={s.muted}>{labels.via(row.via)}</span>}
                {row.state !== "ok" && (
                  <span style={s.warn}>
                    <Icon.AlertTriangle size={12} /> {labels.states[row.state]}
                  </span>
                )}
                <span style={s.type(row.type)}>{labels.types[row.type]}</span>
                <span style={s.tokens}>{row.tokens == null ? labels.uncountable : labels.tokens(row.tokens)}</span>
                <button
                  type="button"
                  aria-label={labels.previewAria(row.path)}
                  onClick={() => setPreviewPath(row.path)}
                  title={previewIconOnly ? labels.preview : undefined}
                  style={s.previewBtn}
                >
                  <Icon.Eye size={14} />
                  {!previewIconOnly && <span>{labels.preview}</span>}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {footer}
      {previewPath && (
        <PreviewModal repoId={repoId} path={previewPath} labels={labels} onClose={() => setPreviewPath(null)} />
      )}
    </div>
  );
}
