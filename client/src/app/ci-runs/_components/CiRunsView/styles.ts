import type { CSSProperties } from "react";

export const s = {
  page: { padding: "28px 32px", display: "flex", flexDirection: "column", gap: 20, maxWidth: 1240 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" } satisfies CSSProperties,
  title: { fontSize: 26, fontWeight: 600, margin: 0 } satisfies CSSProperties,
  subtitle: { fontSize: 14, color: "var(--text-secondary)", margin: "6px 0 0" } satisfies CSSProperties,
  actions: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-secondary)", margin: 0 } satisfies CSSProperties,
  notice: {
    fontSize: 13,
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  empty: { display: "flex", flexDirection: "column", gap: 6, padding: "40px 0", alignItems: "center" } satisfies CSSProperties,
  emptyTitle: { fontSize: 16, fontWeight: 600, margin: 0 } satisfies CSSProperties,
  scroll: { overflowX: "auto", border: "1px solid var(--border)", borderRadius: 10 } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: { textAlign: "left", padding: "10px 12px", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-muted)" } satisfies CSSProperties,
  td: { padding: "10px 12px", borderTop: "1px solid var(--border)", whiteSpace: "nowrap" } satisfies CSSProperties,
  badge: {
    display: "inline-block",
    padding: "1px 8px",
    borderRadius: 999,
    border: "1px solid var(--border)",
    fontSize: 12,
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  more: { display: "flex", justifyContent: "center" } satisfies CSSProperties,
} as const;
