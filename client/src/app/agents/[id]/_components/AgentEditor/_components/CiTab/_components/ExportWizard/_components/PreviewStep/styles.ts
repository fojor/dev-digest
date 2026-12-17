import type { CSSProperties } from "react";

const fileBase = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  width: "100%",
  textAlign: "left",
  padding: "8px 10px",
  borderRadius: 6,
  fontSize: 12.5,
  color: "var(--text-secondary)",
} satisfies CSSProperties;

export const s = {
  panes: {
    display: "grid",
    gridTemplateColumns: "280px 1fr",
    border: "1px solid var(--border)",
    borderRadius: 8,
    minHeight: 320,
    overflow: "hidden",
  } satisfies CSSProperties,
  list: { padding: 14, borderRight: "1px solid var(--border)", overflow: "auto" } satisfies CSSProperties,
  listLabel: {
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.08em",
    color: "var(--text-muted)",
    marginBottom: 10,
  } satisfies CSSProperties,
  ul: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 } satisfies CSSProperties,
  file: fileBase,
  fileActive: { ...fileBase, background: "var(--accent-bg)", color: "var(--accent)" } satisfies CSSProperties,
  path: { wordBreak: "break-all" } satisfies CSSProperties,
  viewer: { display: "flex", flexDirection: "column", minWidth: 0 } satisfies CSSProperties,
  viewerHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    padding: "10px 14px",
    borderBottom: "1px solid var(--border)",
    fontSize: 13,
  } satisfies CSSProperties,
  viewerBody: { padding: 14, overflow: "auto", flex: 1 } satisfies CSSProperties,
  pre: { margin: 0, fontSize: 12.5, lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)", marginTop: 8 } satisfies CSSProperties,
  errors: {
    margin: "12px 0 0",
    padding: "10px 12px 10px 28px",
    borderRadius: 7,
    border: "1px solid var(--crit)",
    fontSize: 13,
  } satisfies CSSProperties,
  warnings: {
    margin: "12px 0 0",
    padding: "10px 12px 10px 28px",
    borderRadius: 7,
    border: "1px solid var(--warn)",
    background: "var(--warn-bg)",
    fontSize: 13,
  } satisfies CSSProperties,
} as const;
