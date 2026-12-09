import type { CSSProperties } from "react";
import type { DiffLineKind } from "./helpers";

const diffLine: CSSProperties = { display: "block", minWidth: "100%", width: "max-content", padding: "0 4px" };

/** Unified-diff line highlighting of the read-only input diff: + green, - red, @@ accent (screen 06). */
export const DIFF_LINE_STYLE: Record<DiffLineKind, CSSProperties> = {
  add: { ...diffLine, background: "var(--code-add)", color: "var(--code-add-text)" },
  del: { ...diffLine, background: "var(--code-del)", color: "var(--code-del-text)" },
  hunk: { ...diffLine, color: "var(--accent)" },
  file: { ...diffLine, color: "var(--text-secondary)", fontWeight: 600 },
  context: diffLine,
};

const pill: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  fontSize: 12.5,
  fontWeight: 600,
  padding: "2px 8px",
  borderRadius: 6,
};

export const s = {
  body: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
    gap: 0,
  } satisfies CSSProperties,
  column: { padding: 20, display: "flex", flexDirection: "column", gap: 14, minWidth: 0 } satisfies CSSProperties,
  columnRight: {
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 14,
    minWidth: 0,
    borderLeft: "1px solid var(--border)",
  } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" } satisfies CSSProperties,
  input: {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    fontSize: 14,
    outline: "none",
  } satisfies CSSProperties,
  pre: {
    margin: 0,
    padding: 12,
    maxHeight: 320,
    overflow: "auto",
    fontSize: 12.5,
    lineHeight: 1.5,
    background: "var(--bg-surface)",
    border: "1px solid var(--border)",
    borderRadius: 7,
    whiteSpace: "pre",
  } satisfies CSSProperties,
  list: { margin: 0, padding: "0 0 0 18px", fontSize: 13, lineHeight: 1.6 } satisfies CSSProperties,
  metaRow: { display: "flex", gap: 8, fontSize: 13 } satisfies CSSProperties,
  metaKey: { color: "var(--text-muted)", minWidth: 110 } satisfies CSSProperties,
  expectedHead: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  expectedLabel: { fontSize: 14, fontWeight: 600 } satisfies CSSProperties,
  textarea: {
    width: "100%",
    minHeight: 260,
    resize: "vertical",
    padding: 12,
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    fontSize: 13,
    lineHeight: 1.5,
    outline: "none",
  } satisfies CSSProperties,
  valid: { ...pill, color: "var(--ok)", background: "var(--ok-bg)" } satisfies CSSProperties,
  invalid: { ...pill, color: "var(--crit)", background: "var(--crit-bg)" } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)", lineHeight: 1.45 } satisfies CSSProperties,
  notice: { fontSize: 13, color: "var(--warn, #f59e0b)", lineHeight: 1.45 } satisfies CSSProperties,
  lastRun: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    fontSize: 13,
    flexWrap: "wrap",
  } satisfies CSSProperties,
  /** Last-run area tinted by outcome (screen 06: passed = green panel). */
  lastRunPassed: { border: "1px solid var(--ok)", background: "var(--ok-bg)" } satisfies CSSProperties,
  lastRunFailed: { border: "1px solid var(--crit)", background: "var(--crit-bg)" } satisfies CSSProperties,
  lastRunErrored: { border: "1px solid var(--warn)", background: "var(--warn-bg)" } satisfies CSSProperties,
  muted: { color: "var(--text-secondary)" } satisfies CSSProperties,
  strong: { fontWeight: 700 } satisfies CSSProperties,
  radioGroup: { border: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  radio: { display: "flex", alignItems: "center", gap: 8, fontSize: 13 } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  footerToggle: { display: "flex", alignItems: "center", gap: 8, marginRight: "auto", fontSize: 13 } satisfies CSSProperties,
};
