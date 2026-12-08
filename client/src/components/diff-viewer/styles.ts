import type { CSSProperties } from "react";
import type { Line } from "./helpers";

/** Co-located styles for the DiffViewer (extracted from inline styles). */
export const s = {
  list: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  empty: { padding: "24px", fontSize: 14, color: "var(--text-muted)", textAlign: "center" } satisfies CSSProperties,
  fileCard: {
    border: "1px solid var(--border)",
    borderRadius: 7,
    overflow: "hidden",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  fileHeader: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    cursor: "pointer",
  } satisfies CSSProperties,
  fileIcon: { color: "var(--text-muted)" } satisfies CSSProperties,
  filePath: {
    fontSize: 13,
    fontWeight: 500,
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  fileStat: { fontSize: 12 } satisfies CSSProperties,
  addText: { color: "var(--code-add-text)" } satisfies CSSProperties,
  delText: { color: "var(--code-del-text)" } satisfies CSSProperties,
  fileBody: {
    borderTop: "1px solid var(--border)",
    padding: "8px 0",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  noDiff: {
    padding: "14px 18px",
    fontSize: 13,
    color: "var(--text-muted)",
    textAlign: "center",
  } satisfies CSSProperties,
  hunk: {
    fontSize: 12,
    lineHeight: "20px",
    color: "var(--accent-text)",
    background: "var(--accent-bg)",
    padding: "0 14px",
  } satisfies CSSProperties,
  lineNo: {
    width: 44,
    textAlign: "right",
    padding: "0 10px 0 0",
    color: "var(--text-muted)",
    userSelect: "none",
    flexShrink: 0,
  } satisfies CSSProperties,
  lineText: {
    flex: 1,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    color: "var(--text-primary)",
    paddingRight: 12,
  } satisfies CSSProperties,
} as const;

/** Chevron rotates 90deg when the file card is open. */
export function chevronFor(open: boolean): CSSProperties {
  return {
    color: "var(--text-muted)",
    transform: open ? "rotate(90deg)" : "none",
    transition: "transform .12s",
  };
}

/** Row background per line kind (add/del tinted, others transparent). */
export function lineRowFor(kind: Line["kind"]): CSSProperties {
  const background = kind === "add" ? "var(--code-add)" : kind === "del" ? "var(--code-del)" : "transparent";
  return { display: "flex", alignItems: "stretch", position: "relative", fontSize: 13, lineHeight: "20px", background };
}

/** Extra row style of the deep-linked line: tinted background, accent bar on the left, scroll offset. */
export function focusedRow(scrollMarginTop: number): CSSProperties {
  return {
    background: "var(--accent-bg)",
    boxShadow: "inset 3px 0 0 var(--accent)",
    scrollMarginTop,
  };
}

/** Note shown in a focused file when the requested line is not in its diff. */
export const focusNote: CSSProperties = {
  margin: "0 14px 8px",
  padding: "6px 10px",
  fontSize: 12.5,
  color: "var(--text-muted)",
  background: "var(--accent-bg)",
  borderRadius: 5,
};

/** Gutter sign colour per line kind. */
export function lineSignFor(kind: Line["kind"]): CSSProperties {
  return {
    width: 14,
    textAlign: "center",
    color: kind === "add" ? "var(--code-add-text)" : kind === "del" ? "var(--code-del-text)" : "var(--text-muted)",
    flexShrink: 0,
  };
}

/** Left bar of a line that hosts an active finding (own element, no border shorthand). */
export function findingBar(color: string): CSSProperties {
  return { position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: color };
}

/** Right-hand severity label of a line with a finding. */
export function findingLabel(color: string): CSSProperties {
  return {
    marginLeft: "auto",
    padding: "0 10px",
    fontSize: 10.5,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color,
    flexShrink: 0,
  };
}

/** Dot in the file header when the file has an active finding. */
export function fileFindingDot(color: string): CSSProperties {
  return { width: 8, height: 8, borderRadius: "50%", background: color, flexShrink: 0 };
}

/** Rail for finding cards, same indent as the comment threads. */
export const findingRail: CSSProperties = {
  margin: "6px 14px 8px 58px",
  display: "flex",
  flexDirection: "column",
  gap: 8,
};
