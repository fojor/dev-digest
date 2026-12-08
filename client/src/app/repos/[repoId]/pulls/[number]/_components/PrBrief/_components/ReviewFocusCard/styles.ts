import type { CSSProperties } from "react";

const wrap = { overflowWrap: "anywhere", whiteSpace: "normal" } satisfies CSSProperties;

export const s = {
  card: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 12,
    minWidth: 0,
  } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { margin: 0, paddingLeft: 22, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    textAlign: "left",
    fontSize: 13,
    lineHeight: 1.5,
    color: "var(--text-secondary)",
    ...wrap,
  } satisfies CSSProperties,
  plainRow: { fontSize: 13, lineHeight: 1.5, color: "var(--text-secondary)", ...wrap } satisfies CSSProperties,
  location: { color: "var(--accent-text)" } satisfies CSSProperties,
  notInDiff: { marginLeft: 8, fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
