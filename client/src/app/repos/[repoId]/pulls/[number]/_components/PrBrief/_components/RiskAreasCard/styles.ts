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
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  item: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    paddingBottom: 12,
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  head: { display: "flex", alignItems: "flex-start", gap: 8 } satisfies CSSProperties,
  title: { flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600, color: "var(--text-primary)", ...wrap } satisfies CSSProperties,
  toggle: {
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    fontSize: 12,
    color: "var(--accent-text)",
    flexShrink: 0,
  } satisfies CSSProperties,
  explanation: { margin: 0, fontSize: 13, lineHeight: 1.55, color: "var(--text-secondary)", ...wrap } satisfies CSSProperties,
  files: { display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" } satisfies CSSProperties,
  fileRow: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 8, minWidth: 0 } satisfies CSSProperties,
  pathButton: {
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    fontSize: 12,
    textAlign: "left",
    color: "var(--accent-text)",
    ...wrap,
  } satisfies CSSProperties,
  pathText: { fontSize: 12, color: "var(--text-secondary)", ...wrap } satisfies CSSProperties,
  notInDiff: { fontSize: 12, color: "var(--text-muted)", ...wrap } satisfies CSSProperties,
} as const;

/** Severity icon and label take the severity colour; the label text keeps the meaning without colour (NFR5). */
export function severityLabel(color: string): CSSProperties {
  return { fontSize: 11.5, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color, flexShrink: 0 };
}
